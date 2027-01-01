import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { modelConfig } from './chat-completions.mjs'
import { acknowledgeUnknown, defaultContext, modelFields, replan, restartCoding, rotate, taskForTurn } from './model-run.mjs'
import { prepareCodeGoal } from './code-workspace.mjs'
import { recoverCheck } from './check-history.mjs'
import { inspectEdits } from './code-files.mjs'
import { saveJson } from './persistence.mjs'

export class CommandError extends Error {}

function requiredText(value, limit, label) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > limit) {
    throw new CommandError(`${label}须为 1 至 ${limit} 个字符。`)
  }
  return value.trim()
}

function integer(value, min, max, label) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new CommandError(label + '须为 ' + min + ' 至 ' + max + ' 之间的整数。')
  }
  return value
}

function isCommand(argv) {
  return Array.isArray(argv) && argv.length > 0 && argv.every(arg => typeof arg === 'string' && !arg.includes('\0')) && Boolean(argv[0].trim())
}

function toolCommands(commands) {
  if (!Array.isArray(commands) || commands.length > 16 || !commands.every(isCommand)) {
    throw new CommandError('最多允许 16 条工具命令，每条为程序和参数组成的字符串数组。')
  }
  if (new Set(commands.map(argv => JSON.stringify(argv))).size !== commands.length) {
    throw new CommandError('请移除重复的工具命令。')
  }
  return commands
}

function limits(input, previous = {}) {
  const rounds = input.rounds === undefined ? previous.rounds ?? 100 : input.rounds
  const tokens = input.contextTokens === undefined ? previous.contextTokens ?? defaultContext : input.contextTokens
  return {
    rounds: integer(rounds, 1, 10000, '每会话轮数'),
    contextTokens: integer(tokens, 1, 10000000, '上下文 token 上限')
  }
}

function recordSuperseded(goal) {
  if ((goal.quality || goal.inFlight?.native) && goal.inFlight?.dispatchedAt) {
    const { id, threadId } = goal.inFlight
    goal.errors.push({ at: new Date().toISOString(), action: 'superseded', session: { ...goal.session },
      sessionId: goal.session.id, attemptId: id, threadId, task: taskForTurn(goal),
      ...(goal.inFlight.native && { native: goal.inFlight.native }),
      message: '收到新要求，已停止等待上一条请求，按新要求继续。' })
  }
}

// Invalidate only a pending model response. A write or check already underway must finish recording its outcome.
function reconsider(goal) {
  delete goal.failedCommand
  const restart = ['reviewing', 'repairing', 'passed'].includes(goal.quality?.stage)
  if (!restart && !goal.plan) return
  if (goal.inFlight && (goal.inFlight.phase || goal.state !== 'running')) {
    if (goal.plan) goal.plan.needsReplan = true
    return
  }
  recordSuperseded(goal)
  goal.inFlight = null
  if (restart) restartCoding(goal)
  else if (goal.plan.stage !== 'planning') replan(goal)
}

function resetRetries(goal) {
  goal.failures = 0
  delete goal.failedCommand
  delete goal.failedChecks
  if (goal.plan) delete goal.plan.failedChecks
  if (goal.quality) {
    delete goal.quality.rejections
    delete goal.quality.failedChecks
  }
}

function findGoal(goals, id) {
  const goal = goals.find(item => item.id === id)
  if (!goal) throw new CommandError('目标不存在。')
  return goal
}

function loadGoals(file) {
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  const data = JSON.parse(text)
  if (![1, 2, 3, 4, 5, 6, 7, 8, 9, 10].includes(data?.schema) || !Array.isArray(data.goals)) {
    throw new Error('无法识别 goals.json 的数据格式。')
  }
  return data.goals
}

// The two steps have no external side effects. Only a committed checkpoint counts.
function nextCheckpoint(goal) {
  const number = goal.checkpoints.length + 1
  const at = new Date().toISOString()
  const pid = process.pid
  if (number === 1) {
    return { number, at, pid, kind: 'capture', result: { title: goal.title, criteria: goal.criteria } }
  }
  if (number === 2) {
    const input = JSON.stringify(goal.checkpoints[0].result)
    const result = createHash('sha256').update(input, 'utf8').digest('hex')
    return { number, at, pid, kind: 'sha256', result }
  }
  throw new Error(`目标 ${goal.id} 的检查点数量异常。`)
}

export class GoalStore {
  constructor(home) {
    this.home = home
    this.file = join(home, 'goals.json')
    this.goals = loadGoals(this.file)
  }

  get(id) {
    return findGoal(this.goals, id)
  }

  list() {
    return this.goals.map(goal => ({
      id: goal.id, title: goal.title, state: goal.state, completedSteps: goal.checkpoints.length,
      ...(goal.plan && { stage: goal.plan.stage }),
      ...(goal.quality && { quality: { stage: goal.quality.stage } }),
      ...(goal.executor === 'code' && { project: goal.project, base: goal.base }),
      needsAttention: Boolean(goal.archiveTx)
    }))
  }

  commit(edit) {
    const goals = structuredClone(this.goals)
    const changed = edit(goals)
    if (!goals.some(goal => goal.state === 'running' || goal.state === 'retry')) {
      const next = goals.find(goal => goal.state === 'queued')
      if (next) next.state = next.retryAt > Date.now() ? 'retry' : 'running'
    }

    // Snapshot replacement adapted from Xucheng Desk (MIT, see LICENSES/xucheng-desk.txt).
    const schema = goals.some(goal => goal.finishExecutions?.length || goal.pendingSearch || goal.inFlight &&
      (Object.hasOwn(goal.inFlight, 'task') || goal.inFlight.editHashes || goal.inFlight.readRequests) ||
      goal.errors?.some(error => error.check?.id || error.editStates || error.readRequests) ||
      goal.checkpoints.some(step => step.input?.code?.checks?.some(check => check.execution) ||
        step.input?.code?.checkHistory?.checks?.some(check => check.execution))) ? 10 :
      goals.some(goal => goal.listChecks || goal.checkpoints.some(step => step.input?.code?.checkHistory)) ? 9 :
      goals.some(goal => goal.readChecks?.length || goal.checkpoints.some(step => step.input?.code?.checks?.length)) ? 8 :
      goals.some(goal => goal.quality) ? 7 :
      goals.some(goal => goal.toolCommands || goal.readFiles?.some(item => typeof item !== 'string')) ? 6 :
      goals.some(goal => goal.plan || goal.contextTokens && goal.contextTokens !== defaultContext) ? 5 :
      goals.some(goal => goal.archive || goal.archiveTx || goal.archiveHistory) ? 4 :
      goals.some(goal => goal.executor === 'code') ? 3 : goals.some(goal => goal.executor === 'model') ? 2 : 1
    saveJson(this.file, { schema, goals })
    this.goals = goals
    return changed
  }

  async submit(input) {
    const title = requiredText(input.title, 3000, '目标')
    const criteria = requiredText(input.criteria, 8000, '验收条件')
    const executor = input.executor === undefined ? 'demo' : input.executor
    const id = randomUUID()
    if (input.qualityReview !== undefined && (typeof input.qualityReview !== 'boolean' || executor !== 'code')) {
      throw new CommandError('独立质量复核仅适用于代码目标，请使用 --executor code --quality-review。')
    }
    if (executor !== 'code' && [input.project, input.testCmd, input.testTimeoutMs, input.toolCommands].some(value => value !== undefined)) {
      throw new CommandError('项目和验收命令需要 --executor code。')
    }
    let fields
    if (executor === 'demo') {
      if ([input.rounds, input.retries, input.workspace, input.expectText, input.contextTokens, input.plan].some(value => value !== undefined)) {
        throw new CommandError('会话、重试与工作区选项需要 --executor model。')
      }
      fields = { stepMs: integer(input.stepMs === undefined ? 1000 : input.stepMs, 1, 2147483647, '每步等待时间（毫秒）') }
    } else if (executor === 'model' || executor === 'code') {
      if (input.stepMs !== undefined) throw new CommandError('--step-ms 用于演示执行器。')
      if (input.plan !== undefined && typeof input.plan !== 'boolean') throw new CommandError('请指定是否由主会话安排子任务。')
      const { rounds, contextTokens } = limits(input)
      const retries = input.retries === 'forever' ? null : integer(input.retries === undefined ? 5 : input.retries, 0, 1000, '额外重试次数')
      const expectText = input.expectText === undefined ? null : requiredText(input.expectText, 2000, '预期文本')
      try {
        const workspace = input.workspace === undefined ? null : realpathSync.native(input.workspace)
        fields = modelFields(modelConfig(), workspace, rounds, retries, expectText, contextTokens, input.plan)
        if (executor === 'code') {
          if (input.workspace !== undefined || input.expectText !== undefined) throw new Error('代码目标使用 --project 和 --test 设置工作区与验收。')
          requiredText(input.project, 4000, '项目目录')
          if (!isCommand(input.testCmd)) {
            throw new Error('代码目标需要 --test JSON参数数组，例如 ["node","check.mjs"]。')
          }
          const testTimeoutMs = integer(input.testTimeoutMs ?? 120000, 100, 2147483647, '验收超时毫秒')
          if (input.toolCommands !== undefined) fields.toolCommands = toolCommands(input.toolCommands)
          if (input.qualityReview) {
            fields.quality = { stage: 'coding' }
            fields.session.qualityStage = 'coding'
          }
          fields = { ...fields, ...await prepareCodeGoal(input.project, this.home, id), testCmd: input.testCmd, testTimeoutMs, readFiles: [], lastRealTest: null }
        }
      } catch (error) { throw new CommandError(error.message) }
    } else {
      throw new CommandError('执行器须为 demo、model 或 code。')
    }
    return this.commit(goals => {
      const goal = {
        id, title, criteria, executor, ...fields,
        createdAt: new Date().toISOString(), state: 'queued', checkpoints: []
      }
      goals.push(goal)
      return goal
    })
  }

  change(id, edit) {
    return this.commit(goals => {
      const goal = findGoal(goals, id)
      edit(goal)
      return goal
    })
  }

  updateGuards(input) {
    if (input.rounds === undefined && input.contextTokens === undefined) throw new CommandError('请指定轮数或上下文上限。')
    return this.change(input.id, goal => {
      if (goal.executor === 'demo' || goal.state === 'archived' || goal.archiveTx) throw new CommandError('当前目标无法设置会话守护。')
      Object.assign(goal, limits(input, goal))
    })
  }

  updateCommands(input) {
    return this.change(input.id, goal => {
      if (goal.executor !== 'code' || goal.state === 'archived' || goal.archiveTx) throw new CommandError('只能为未归档的代码目标设置工具命令。')
      if (input.expectedToolCommands !== undefined && !isDeepStrictEqual(input.expectedToolCommands, goal.toolCommands || [])) {
        throw new CommandError('终端权限已变化，请重新打开核对最新的命令。')
      }
      goal.toolCommands = toolCommands(input.toolCommands)
    })
  }

  editTask({ id, taskId, title, description, revision }) {
    return this.change(id, goal => {
      const task = goal.plan?.tasks.find(item => item.id === taskId)
      if (!task || task.state === 'done' || goal.reviewTx || goal.archiveTx) throw new CommandError('只能调整当前计划中尚未完成的子任务。')
      if (revision !== undefined && revision !== task.revision) throw new CommandError('该任务已被更新，请重新打开核对最新要求。')
      const name = title === undefined ? task.title : requiredText(title, 100, '子任务名称')
      const text = description === undefined ? task.description : requiredText(description, 4000, '任务要求')
      if (name === task.title && text === task.description) return
      if (goal.inFlight && goal.state !== 'running') throw new CommandError('请先核对中断的执行。')
      task.title = name
      task.description = text
      task.revision++
      if (task.state === 'running' && !goal.inFlight?.phase) {
        delete goal.failedCommand
        recordSuperseded(goal)
        goal.inFlight = null
        if (goal.session.turns) rotate(goal, '子任务已调整')
      }
    })
  }

  note(id, text) {
    const value = requiredText(text, 4000, '用户补充')
    const current = this.get(id)
    if (current.executor === 'demo' || ['completed', 'archived'].includes(current.state) || current.archiveTx) throw new CommandError('只可补充未完成的模型目标。')
    return this.change(id, goal => {
      goal.notes.push({ at: new Date().toISOString(), text: value })
      if (goal.state !== 'review') reconsider(goal)
    })
  }

  message(id, text) {
    const value = requiredText(text, 4000, '消息')
    const current = this.get(id)
    if (current.executor === 'demo') throw new CommandError('后台演示不支持对话。')
    if (current.state === 'archived' || current.archiveTx || current.reviewTx) {
      throw new CommandError('请先恢复工作树或核对未完成的文件操作。')
    }
    const active = ['running', 'retry', 'queued'].includes(current.state)
    if (!active && current.inFlight) throw new CommandError('上次执行结果尚未确认，请先核对后继续。')
    // One commit: a follow-up must never be saved without waking the conversation.
    return this.change(id, goal => {
      goal.notes.push({ at: new Date().toISOString(), text: value })
      reconsider(goal)
      // Resuming a paused retry by message shares the same budget as resume.
      if (goal.state === 'blocked') resetRetries(goal)
      if (!active) goal.state = 'queued'
    })
  }

  recover() {
    const unresolved = goal => goal.inFlight && ['running', 'retry', 'queued', 'review'].includes(goal.state)
    const recovered = structuredClone(this.goals)
    let changed = false
    for (const goal of recovered) {
      changed = recoverCheck(goal) || changed
      if (!unresolved(goal)) continue
      changed = true
      goal.state = 'blocked'
      goal.errors.push({
        at: new Date().toISOString(), sessionId: goal.session.id, attemptId: goal.inFlight.id,
        ...(goal.inFlight.native && { native: goal.inFlight.native }),
        ...((goal.plan || goal.quality || goal.inFlight.native) && { session: { ...goal.session }, task: taskForTurn(goal) }),
        action: 'interrupted', code: 'UNKNOWN_OUTCOME', message: goal.inFlight.purpose === 'tool' ?
          '后台中断时工具命令结果尚未确认，请先核对现场。' : goal.inFlight.phase === 'check' ?
            '后台中断时验收结果尚未确认，请先核对现场。' : '后台中断时请求结果未知，请先核对现场。'
      })
    }
    if (changed) this.commit(goals => { goals.splice(0, goals.length, ...recovered) })
  }

  control(id, action, checked) {
    const current = this.get(id)
    if (current.archiveTx) throw new CommandError('请先用 archive-reconcile 核对中断的归档操作。')
    if (current.state === 'archived') throw new CommandError('目标已归档，请先恢复工作树。')
    if (current.state === 'completed') throw new CommandError('该目标已完成。')
    if (current.reviewTx) throw new CommandError('请先用 reconcile 核对中断的文件操作。')
    const pause = action === 'pause'
    if (pause && ['paused', 'blocked'].includes(current.state)) return current
    if (!pause && !['paused', 'blocked', 'review'].includes(current.state)) return current
    if (!pause && current.inFlight && !checked) {
      throw new CommandError('上次执行结果尚未确认。请核对后使用 resume 目标ID --checked "核对记录"。')
    }
    if (checked !== undefined && !current.inFlight) throw new CommandError('该目标没有待核对的请求。')
    return this.change(id, goal => {
      if (!pause && goal.inFlight) {
        const note = requiredText(checked, 4000, '核对记录')
        recoverCheck(goal)
        // A validated report confirms command completion even after the worker PID is reused.
        if (goal.inFlight.workerPid && (goal.inFlight.phase !== 'check' || goal.inFlight.reportError)) {
          try {
            process.kill(goal.inFlight.workerPid, 0)
            throw new CommandError('上次命令的工作进程仍在退出，请稍后再继续。')
          } catch (error) { if (error.code !== 'ESRCH') throw error }
        }
        if (goal.inFlight.reportError) {
          goal.errors.push({
            at: new Date().toISOString(), sessionId: goal.session.id, attemptId: goal.inFlight.id,
            action: 'interrupted', code: 'CHECK_REPORT_UNAVAILABLE',
            message: goal.inFlight.reportError + (goal.inFlight.purpose === 'tool' ? '本次工具命令结果未知。' : '本次验收结果未知，不能用以往结果代替。')
          })
        }
        acknowledgeUnknown(goal, note, inspectEdits(goal))
      }
      if (current.state === 'blocked') resetRetries(goal)
      goal.state = pause ? 'paused' : 'queued'
      if (pause) return
      const decision = goal.quality?.stage === 'reviewing' ? goal.checkpoints[goal.quality.candidateStep - 1] :
        goal.quality?.stage === 'repairing' && goal.checkpoints.findLast(step => step.review)
      const changed = decision && !isDeepStrictEqual(goal.notes, decision.input.notes)
      if (goal.quality?.stage === 'passed' || changed) restartCoding(goal)
      else if (goal.plan?.stage === 'done' || goal.plan?.needsReplan) replan(goal)
      else if (current.inFlight) rotate(goal, '用户已核对中断的请求')
    })
  }

  advance(id) {
    return this.commit(goals => {
      const goal = findGoal(goals, id)
      goal.checkpoints.push(nextCheckpoint(goal))
      if (goal.checkpoints.length === 2) goal.state = 'completed'
      return goal
    })
  }
}

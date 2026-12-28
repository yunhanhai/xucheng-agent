import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { disposition, retryTime } from './model-policy.mjs'
import { estimateTokens, fitContext } from './context.mjs'
import { activeTask, advancePlan, planBrief, planInstructions, repairPlan, restartPlan } from './plan.mjs'

export const defaultContext = 244000

const system = '你是续程 Agent 的文本执行器。每轮推进用户目标，按验收条件给出可读的文本成果。' +
  '工作区信息由后台从磁盘只读采集。你没有执行命令或修改文件的工具。需要实际操作、缺少材料或需要人工判断时报告 blocked。' +
  '核对累计进展、错误与最新证据，避免重放已发生或结果不明的操作。' +
  '仅输出 JSON 对象，status 为 working、done 或 blocked。summary 保留累计进展，next 说明待办或所需帮助，' +
  'evidence 写明事实依据。done 必须在 answer 中交付满足验收条件的完整文本。'

const codeSystem = '你是续程 Agent 的代码执行器，在目标专属 Git 工作树里推进用户目标。' +
  '遵守工作区 AGENTS.md，先核对已有文件、改动与实际测试记录，按事实更新累计进展。' +
  '只输出 JSON，含 status（working/done/blocked）、summary、next、evidence；done 还需 answer 说明改动。' +
  'code.files 是可用路径。需要读文件时返回 readFiles 字符串数组（最多16项），下一轮 code.contents 给出 UTF-8 文本和 SHA-256。'
const editing = '修改用 edits 数组（最多16项），每项含 path、beforeSha256、text。先读后改，摘要必须匹配；新增文件摘要为 null，删除文件 text 为 null。' +
  '文件上限128KiB。不要覆盖用户中途编辑。先读取子目录的 AGENTS.md 再修改其中代码。'

function instructions(goal) {
  let prompt = system
  if (goal.executor === 'code') {
    prompt = codeSystem
    if (!goal.plan || goal.plan.stage === 'executing') prompt += editing
    if (!goal.plan) prompt += '完成修改时返回 done，后台运行 testCmd，真实失败会出现在 lastRealTest，继续修正直到通过。'
  }
  if (goal.plan) prompt += planInstructions(goal.plan.stage, goal.executor === 'code')
  return prompt + 'title 是首条消息，notes 是按时间排列的用户追问。优先回应最新要求，结合之前的回复，不要重复已完成的操作。用用户的语言直接回答，代码用 Markdown 代码块。'
}

function session(number, reason, plan) {
  const value = { id: randomUUID(), number, turns: 0, reason }
  if (plan) {
    value.stage = plan.stage
    value.cycle = plan.cycle
    if (plan.stage === 'executing') value.taskId = activeTask(plan).id
  }
  return value
}

export function modelFields(config, workspace, rounds, retries, expectText, contextTokens, planned) {
  const plan = planned ? { stage: 'planning', cycle: 1, tasks: [] } : undefined
  return {
    model: config, workspace, rounds, contextTokens, retries, expectText, lastCheck: null, session: session(1, '目标开始', plan),
    ...(plan && { plan }),
    notes: [], errors: [], failures: 0, retryAt: 0, inFlight: null
  }
}

export function rotate(goal, reason) {
  goal.session = session(goal.session.number + 1, reason, goal.plan)
}

function changeRole(goal, reason) {
  if (goal.executor === 'code') goal.readFiles = []
  rotate(goal, reason)
}

export function replan(goal) {
  restartPlan(goal)
  changeRole(goal, '按新要求重新规划')
}

export function beginTurn(goal, workspace, code) {
  goal.contextTokens ??= defaultContext
  const limit = goal.contextTokens
  if (goal.session.turns >= goal.rounds) rotate(goal, '已达到每会话轮数上限')
  else if (goal.session.tokens >= limit) rotate(goal, '已达到上下文上限')
  // Pack the current handoff first. Replaying an oversized original instead of the sent summary
  // would force a new session on every subsequent turn of the child task.
  let turn = turnMessages(goal, workspace, code)
  const history = []
  for (const step of goal.checkpoints) {
    if (step.sessionId !== goal.session.id) continue
    history.push({ role: 'user', content: JSON.stringify(step.input) },
      { role: 'assistant', content: JSON.stringify(step.result) })
  }
  const tokens = turn.tokens + estimateTokens(history)
  if (history.length && tokens + (goal.session.overhead || 0) > limit) {
    rotate(goal, '已达到上下文上限')
    turn = turnMessages(goal, workspace, code)
  } else if (history.length) {
    turn.messages.splice(1, 0, ...history)
    turn.tokens = tokens
  }
  goal.state = 'running'
  goal.retryAt = 0
  goal.inFlight = { id: randomUUID(), sessionId: goal.session.id, at: new Date().toISOString(), inputTokens: turn.tokens }
  return turn
}

function turnMessages(goal, workspace, code = null) {
  const last = goal.checkpoints.at(-1)
  const handoff = {
    goalId: goal.id, title: goal.title, criteria: goal.criteria, notes: goal.notes,
    session: goal.session, completedTurns: goal.checkpoints.length,
    recentProgress: goal.checkpoints.slice(-8).map(({ number, result }) => ({
      number, summary: result.summary.slice(0, 1000), evidence: result.evidence.slice(0, 500)
    })),
    lastProgress: last?.result ?? null, next: last?.result.next || '按验收条件推进目标',
    recentErrors: goal.errors.filter(error => error.code !== 'CONTEXT_BUDGET').slice(-8), workspace, expectText: goal.expectText,
    lastTextCheck: goal.lastCheck, lastRealTest: goal.lastRealTest ?? null,
    ...(goal.plan && { plan: planBrief(goal) }),
    ...(goal.executor === 'code' && { code, testCmd: goal.testCmd })
  }
  const fresh = [{ role: 'system', content: instructions(goal) }, { role: 'user', content: JSON.stringify(handoff) }]
  const summaries = goal.plan?.tasks.map(task => task.completedStep && goal.checkpoints[task.completedStep - 1].result.summary)
  const { messages, tokens } = fitContext(fresh, goal.contextTokens, summaries)
  return { messages, tokens, handoff: messages === fresh ? handoff : JSON.parse(messages.at(-1).content) }
}

export function acknowledgeUnknown(goal, note) {
  goal.errors.push({
    ...(goal.plan && { session: goal.session, task: activeTask(goal.plan) }),
    at: new Date().toISOString(), sessionId: goal.session.id, action: 'reconciled',
    attemptId: goal.inFlight.id, message: note
  })
  if (!goal.plan?.needsReplan && goal.plan?.stage !== 'done') rotate(goal, '用户已核对中断的请求')
  goal.inFlight = null
}

export function completeTurn(goal, result, input, codeRun, usage, tasks) {
  const last = goal.checkpoints.at(-1)
  const newNotes = goal.notes.length !== input.notes.length
  goal.session.turns++
  const repeated = !codeRun?.changed && !codeRun?.readChanged && !newNotes && result.status === 'working' &&
    isDeepStrictEqual(last?.result, result) && last.check?.passed === codeRun?.check?.passed &&
    last.input.plan?.stage === input.plan?.stage && last.input.plan?.task?.id === input.plan?.task?.id &&
    last.input.plan?.task?.revision === input.plan?.task?.revision &&
    isDeepStrictEqual(last.input.workspace, input.workspace) && last.input.notes.length === input.notes.length
  const stalled = () => failTurn(goal, Object.assign(new Error('进度、工作区与用户补充均未变化，请核对上次结果再推进。'), { code: 'NO_PROGRESS' }), usage)
  // A repeated command still produced a new report. Commit it before applying the retry policy.
  if (repeated && !codeRun?.check) return stalled()
  Object.assign(goal.session, usage)
  goal.checkpoints.push({
    number: goal.checkpoints.length + 1, at: new Date().toISOString(), pid: process.pid, kind: 'model',
    sessionId: goal.session.id, attemptId: goal.inFlight.id, input, result, usage
  })
  if (goal.executor === 'code') {
    const step = goal.checkpoints.at(-1)
    if (!codeRun.error && goal.inFlight.edits?.length) step.editedFiles = goal.inFlight.edits
    if (codeRun.check) {
      const { id, passed, reason, exitCode } = codeRun.check
      step.check = { id, passed, reason, exitCode }
    }
    goal.readFiles = codeRun.reads
    if (codeRun.check) goal.lastRealTest = codeRun.check
  }
  const revised = input.plan?.task && activeTask(goal.plan)?.revision !== input.plan.task.revision
  if (goal.plan && (newNotes || revised)) {
    // A file write already in progress must be recorded before adopting a new brief.
    if (newNotes && goal.plan.stage !== 'planning') replan(goal)
    else if (revised) rotate(goal, '子任务已调整')
  } else if (codeRun?.error || codeRun?.check && !codeRun.check.passed) {
    const message = codeRun.error || '真实命令验收失败，请根据退出码和输出修正。'
    if (goal.plan?.stage === 'summarizing' && codeRun.check && !codeRun.check.passed) {
      // Count consecutive failed deliveries even when a repair itself spans multiple successful turns.
      goal.failures = goal.plan.failedChecks || 0
      goal.plan.failedChecks = goal.failures + 1
      failTurn(goal, Object.assign(new Error(message), { code: 'INVALID_PROGRESS' }))
      repairPlan(goal)
      changeRole(goal, '验收失败，交给子任务修复')
      return
    }
    return failTurn(goal, Object.assign(new Error(message), { code: 'INVALID_PROGRESS' }))
  } else if (repeated) return stalled()
  else if (result.status === 'done' && goal.plan && goal.plan.stage !== 'summarizing') {
    const reason = advancePlan(goal, tasks)
    changeRole(goal, reason)
  } else if (result.status === 'done' && goal.executor === 'model') {
    const passed = !goal.expectText || result.answer.includes(goal.expectText)
    goal.lastCheck = { at: new Date().toISOString(), kind: goal.expectText ? 'contains' : 'nonempty', passed }
    if (!passed) {
      return failTurn(goal, Object.assign(new Error('文本验收失败：成果缺少指定的预期文本。'), { code: 'INVALID_PROGRESS' }))
    }
    if (!newNotes) goal.state = 'completed'
  } else if (result.status === 'done' && !newNotes) goal.state = 'review'
  else if (result.status === 'blocked' && !newNotes) goal.state = 'blocked'
  if (goal.plan && ['review', 'completed'].includes(goal.state)) advancePlan(goal)
  goal.inFlight = null
  goal.failures = 0
  goal.retryAt = 0
}

export function failTurn(goal, error, usage) {
  const action = disposition(error)
  const at = Date.now()
  if (error.answered) goal.session.turns++
  if (usage) Object.assign(goal.session, usage)
  const record = {
    ...(goal.plan && { session: { ...goal.session }, task: activeTask(goal.plan) }),
    at: new Date(at).toISOString(), sessionId: goal.session.id, attemptId: goal.inFlight?.id ?? null,
    action, status: error.status ?? null, code: error.code || null, message: error.message
  }
  goal.errors.push(record)
  goal.inFlight = null
  goal.failures++
  goal.retryAt = error.notBefore || 0
  if (action === 'rotate') rotate(goal, '服务要求更换会话')
  if (action === 'stop' || (goal.retries !== null && goal.failures > goal.retries)) {
    goal.state = 'blocked'
    return
  }
  goal.retryAt = retryTime(error, goal.failures, at)
  goal.state = 'retry'
}

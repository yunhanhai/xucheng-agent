import { createServer } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import { chatCompletion, connectionFor, modelConfig } from './chat-completions.mjs'
import { magpieCompletion, magpiePath } from './magpie.mjs'
import { CommandError, GoalStore } from './goals.mjs'
import { home, pipeName } from './ipc.mjs'
import { beginTurn, completeTurn, failTurn, taskForTurn } from './model-run.mjs'
import { estimateTokens } from './context.mjs'
import { checkExecution, pastTaskExecutions, readPlan, taskExecution } from './plan.mjs'
import { readProgress } from './model-policy.mjs'
import { inspectWorkspace } from './workspace-evidence.mjs'
import { ensureWorktree, snapshot } from './code-workspace.mjs'
import { codeActions, codeContext, editHashes, searchCode, validateEdits, writeEdits } from './code-files.mjs'
import { verifyCode } from './acceptance.mjs'
import { CodeReview } from './code-review.mjs'
import { qualityEvidence } from './quality-evidence.mjs'
import { captureRepairLines, checkCandidate, hiddenEdits, readVerdict, removedRepairChanges, removedRepairLines, repairFiles } from './quality-review.mjs'
import { environmentChecks } from './diagnostics.mjs'
import { listChecks, readCheck } from './check-history.mjs'
import { isDeepStrictEqual } from 'node:util'

let store
let worker
let review
let stopping = false
const shutdown = new AbortController()
const pendingRequests = new Set()

function stop() {
  if (stopping) return
  stopping = true
  shutdown.abort()
  worker?.controller.abort()
  Promise.allSettled([...pendingRequests, ...(worker?.finished ? [worker.finished] : [])]).then(() => {
    if (server.listening) server.close()
  })
}

function authorizedCommand(goal, argv) {
  const command = goal.toolCommands?.find(item => isDeepStrictEqual(item, argv))
  if (!command) throw new CommandError('工具命令未授权或已撤销，请按最新 code.toolCommands 中的程序和参数逐项调用。')
  return command
}

async function modelTurn(id, signal, freshSearch) {
  const saved = store.get(id)
  const reviewing = saved.quality?.stage === 'reviewing'
  let connection, workspace, code, changes, view
  try {
    connection = connectionFor(saved)
    if (saved.executor === 'code') {
      // snapshot also verifies the worktree and covers new files that git diff alone omits.
      if (reviewing || saved.lastRealTest?.workspaceHash || saved.lastCommand?.workspaceHash) view = await snapshot(saved)
      else await ensureWorktree(saved)
      if (reviewing) {
        checkCandidate(saved, view.hash)
        changes = await qualityEvidence(saved, view, signal)
      }
      // Only the immediately preceding, uninterrupted turn can supply a fresh search.
      // A stored result also carries the original query, scope, mode and page offset.
      let search = saved.search
      const query = saved.pendingSearch ?? saved.search
      if (query && query !== freshSearch) {
        signal.throwIfAborted()
        const stillRequested = () => {
          const current = store.get(id)
          return saved.session.id === current.session.id && isDeepStrictEqual(query, current.pendingSearch ?? current.search)
        }
        if (!stillRequested()) return
        try {
          search = await searchCode(saved.workspace, query, signal)
        } catch (error) {
          signal.throwIfAborted()
          if (stillRequested()) store.change(id, goal => {
            delete goal.pendingSearch
            delete goal.search
            failTurn(goal, Object.assign(error, { code: 'INVALID_PROGRESS' }))
          })
          return
        }
        signal.throwIfAborted()
        if (!stillRequested()) return
        if (saved.pendingSearch != null || !isDeepStrictEqual(saved.search, search)) store.change(id, goal => {
          goal.search = search
          delete goal.pendingSearch
        })
      }
      code = await codeContext(saved, { tolerateReadErrors: true })
      if (search) code.search = search
      if (saved.lastRealTest?.workspaceHash) code.lastTestMatches = view.hash === saved.lastRealTest.workspaceHash
      if (saved.lastCommand?.workspaceHash) code.lastCommandMatches = view.hash === saved.lastCommand.workspaceHash
    }
    workspace = await inspectWorkspace(saved.workspace, signal)
  } catch (error) {
    signal.throwIfAborted()
    if (saved.session.id === store.get(id).session.id) store.change(id, goal => failTurn(goal, error))
    return
  }
  signal.throwIfAborted()
  if (saved.session.id !== store.get(id).session.id) return
  let turn
  const active = store.change(id, goal => {
    try { turn = beginTurn(goal, workspace, code, changes) }
    catch (error) {
      if (error.code !== 'CONTEXT_BUDGET') throw error
      failTurn(goal, error)
    }
  })
  if (!turn) return
  const { messages, handoff } = turn
  const current = () => store.get(id).inFlight?.id === active.inFlight.id
  const controller = new AbortController()
  worker.request = controller
  let progress, actions, usage, tasks, native, command, verdict
  const responseUsage = (raw, count) => {
    const input = native?.mode === 'resumed' ? turn.resumeTokens : active.inFlight.inputTokens
    const estimate = input + estimateTokens([{ content: raw }])
    const overhead = count == null ? active.session.overhead || 0 : Math.max(0, count - estimate)
    return { tokens: count ?? estimate + overhead, estimated: count == null, overhead }
  }
  try {
    const request = connection.transport === 'magpie' ? magpieCompletion : chatCompletion
    const requestSignal = AbortSignal.any([signal, controller.signal])
    const onDispatch = thread => {
      requestSignal.throwIfAborted()
      store.change(id, goal => {
        if (goal.inFlight?.id !== active.inFlight.id || goal.inFlight.dispatchedAt) throw new Error('当前轮次已变更或已发送。')
        goal.inFlight.dispatchedAt = new Date().toISOString()
        if (thread) goal.inFlight.threadId = thread.threadId
        if (goal.session.requests != null) goal.session.requests++
      })
    }
    let measured
    const raw = await request(connection, messages, requestSignal, (count, receipt, answer) => {
      measured = count
      native = receipt
      if (receipt) {
        requestSignal.throwIfAborted()
        const receivedUsage = responseUsage(answer, count)
        store.change(id, goal => {
          if (goal.inFlight?.id !== active.inFlight.id || goal.state !== 'running') {
            throw new Error('当前原生答复所属轮次已变更。')
          }
          if (!goal.inFlight.answered) goal.session.turns++
          goal.inFlight.answered = true
          goal.inFlight.native = receipt
          Object.assign(goal.session, receivedUsage)
        })
      }
    }, { previous: turn.previous, onDispatch, coding: active.executor === 'code' })
    if (!current()) return
    usage = responseUsage(raw, measured)
    progress = readProgress(raw)
    try {
      if (reviewing) verdict = readVerdict(raw, progress, view.files, active, handoff)
      else if (active.plan) tasks = readPlan(raw, active.plan.stage, progress.status)
      if (active.executor === 'code') {
        actions = codeActions(raw)
        if (actions.runCommand !== undefined) {
          if (progress.status !== 'working' || actions.runTest || active.plan && active.plan.stage !== 'executing') {
            throw new Error('仅可在编程执行阶段用 working 调用一条工具命令，请分轮使用 runCommand 和 runTest。')
          }
          command = authorizedCommand(active, actions.runCommand)
        }
      }
    } catch (error) { throw Object.assign(error, { code: 'INVALID_PROGRESS', answered: true }) }
  } catch (error) {
    signal.throwIfAborted()
    if (current()) store.change(id, goal => failTurn(goal, error, usage))
    return
  } finally { worker.request = null }
  signal.throwIfAborted()
  const complete = codeRun => store.change(id, goal => completeTurn(goal, progress, handoff, codeRun, { usage, tasks, native }))
  if (active.executor !== 'code') {
    complete()
    return
  }
  // A reply counts even if its edit, search or command is interrupted before the checkpoint.
  store.change(id, goal => {
    if (!goal.inFlight.answered) goal.session.turns++
    goal.inFlight.answered = true
    if (native) goal.inFlight.native = native
    Object.assign(goal.session, usage)
  })
  if (verdict) {
    try {
      const after = await snapshot(active)
      signal.throwIfAborted()
      if (!current()) return
      checkCandidate(store.get(id), after.hash)
    } catch (error) {
      signal.throwIfAborted()
      if (current()) store.change(id, goal => failTurn(goal, error))
      return
    }
    return complete({ reads: [], review: verdict })
  }
  let check, prepared
  try {
    prepared = await validateEdits(active, actions.edits, handoff.code.contents)
    // Pure reads resolve individually on the next turn. Preflight the whole batch before side effects.
    if (actions.reads.length && (actions.edits.length || command || actions.runTest)) {
      await codeContext({ ...active, readFiles: actions.reads, readChecks: [], listChecks: null })
    }
  } catch (error) {
    signal.throwIfAborted()
    if (current()) complete({ reads: [], error: error.message })
    return
  }
  signal.throwIfAborted()
  if (!current()) return
  const run = { reads: actions.reads, readChecks: actions.checks || [], listChecks: actions.listChecks }
  try {
    if (command) authorizedCommand(store.get(id), command)
    if (actions.reads.length || actions.checks?.length || actions.listChecks || actions.search != null) {
      store.change(id, goal => {
        goal.inFlight.readRequests = { readFiles: actions.reads, readChecks: actions.checks || [],
          ...(actions.listChecks && { listChecks: actions.listChecks }),
          ...(actions.search != null && { search: actions.search }) }
      })
    }
    if (prepared.edits.length) {
      store.change(id, goal => {
        goal.inFlight.phase = 'editing'
        goal.inFlight.edits = prepared.edits.map(edit => edit.path)
        goal.inFlight.editHashes = editHashes(prepared.edits)
        goal.inFlight.writtenFiles = []
        if (goal.quality?.stage === 'repairing' && !goal.quality.failedTest) {
          const added = prepared.edits.filter(edit => edit.beforeSha256 === null).map(edit => edit.path)
          if (added.length) goal.quality.addedFiles = [...new Set([...(goal.quality.addedFiles || []), ...added])]
        }
        const patches = actions.edits.filter(edit => edit.replacements)
        if (patches.length) goal.inFlight.patches = patches.map(edit => ({ path: edit.path, count: edit.replacements.length }))
      })
      await writeEdits(active, prepared.edits, active.inFlight.id, path => {
        if (!current()) return
        store.change(id, goal => { goal.inFlight.writtenFiles.push(path) })
      }, signal)
      run.changed = prepared.changed
      signal.throwIfAborted()
    }
    const finalCheck = !reviewing && progress.status === 'done' && (!active.plan || active.plan.stage === 'summarizing')
    let before
    if (finalCheck) {
      before = await snapshot(active)
      const hidden = await hiddenEdits(active, before, actions.edits.map(edit => edit.path), signal)
      signal.throwIfAborted()
      if (!current()) return
      if (hidden.length) return complete({ ...run, error: '以下已编辑的文件被 Git 忽略，无法交付，请核对忽略规则：' + hidden.slice(0, 16).join('、'), errorCode: 'NO_PROGRESS' })
      if (active.quality?.rejectedHash === before.hash) {
        return complete({ ...run, error: '文件与复核退回时一致，请根据反例修复或补充验证用例后再提交。', errorCode: 'NO_PROGRESS' })
      }
    }
    if (command || finalCheck || actions.runTest && (!active.plan || active.plan.stage === 'executing')) {
      const purpose = command ? 'tool' : 'model'
      const captureRepair = !command && active.quality?.stage === 'repairing' && !active.quality.failedTest
      const repairView = captureRepair && (before ?? await snapshot(active))
      signal.throwIfAborted()
      if (!current()) return
      store.change(id, goal => {
        goal.inFlight.phase = 'check'
        if (repairView) {
          goal.inFlight.repairFiles = repairFiles(goal, repairView.files)
          goal.inFlight.repairLines = captureRepairLines(repairView, goal.inFlight.repairFiles)
        }
        if (command) Object.assign(goal.inFlight, { purpose, argv: command })
      })
      check = await verifyCode(active, active.inFlight.id, signal, (workerPid, report) => {
        // The worker is idle until this callback returns. Permissions may have changed during I/O.
        if (command) authorizedCommand(store.get(id), command)
        store.change(id, goal => { Object.assign(goal.inFlight, { workerPid, report }) })
      }, purpose, command)
      if (!signal.aborted) {
        const after = await snapshot(active)
        if (before && before.hash !== after.hash) {
          run.error = '验收期间工作树发生变化，请核对改动后重新验收。'
          run.errorCode = 'WORKSPACE_CHANGED'
        } else check.workspaceHash = after.hash
        if (finalCheck && check.passed && check.workspaceHash && active.quality?.failedTest) {
          run.repairChanges = { ...removedRepairChanges(active.quality.failedTest, after.files),
            ...removedRepairLines(active.quality.repairLines, after) }
        }
      }
    }
  } catch (error) {
    if (!signal.aborted && current()) {
      if (error instanceof CommandError) return complete({ ...run, error: error.message })
      store.change(id, goal => {
        goal.state = 'blocked'
        goal.errors.push({ at: new Date().toISOString(), code: 'CODE_INTERRUPTED', message: error.message,
          sessionId: goal.session.id, attemptId: goal.inFlight.id,
          ...((goal.plan || goal.quality) && { session: goal.session, task: taskForTurn(goal) }) })
      })
    }
    return
  }
  // Commands can generate or rewrite source. Search the same revision the next turn will read.
  if (actions.search && !signal.aborted) {
    try { run.search = await searchCode(active.workspace, actions.search, signal) }
    catch (error) { run.error = error.message }
    if (!current()) return
  }
  if (signal.aborted) {
    if (check) store.change(id, goal => {
      if (check.purpose === 'tool') goal.lastCommand = check
      else goal.lastRealTest = check
    })
    return
  }
  run.readChanged = !isDeepStrictEqual(active.readFiles, run.reads) || !isDeepStrictEqual(active.search, run.search) ||
    !isDeepStrictEqual(active.readChecks || [], run.readChecks) || !isDeepStrictEqual(active.listChecks, run.listChecks)
  const completed = complete({ ...run, check })
  if (completed.state === 'running') return run.search
}

async function drive(id, signal) {
  let freshSearch
  while (!signal.aborted) {
    const goal = store.get(id)
    if (goal.state !== 'running' && goal.state !== 'retry') return
    if (goal.executor === 'demo') {
      await sleep(goal.stepMs, undefined, { signal })
      signal.throwIfAborted()
      store.advance(id)
    } else if (goal.retryAt > Date.now()) {
      await sleep(Math.min(goal.retryAt - Date.now(), 2147483647), undefined, { signal })
    } else {
      freshSearch = await modelTurn(id, signal, freshSearch)
    }
  }
}

function schedule() {
  const active = store.goals.find(goal => goal.state === 'running' || goal.state === 'retry')
  if (stopping || active?.id === worker?.id) return
  if (worker) {
    worker.controller.abort()
    return
  }
  if (!active) return
  const task = { id: active.id, controller: new AbortController() }
  worker = task
  task.finished = drive(task.id, task.controller.signal).catch(error => {
    if (task.controller.signal.aborted) return
    console.error(error)
    process.exitCode = 1
    stop()
  }).finally(() => {
    if (worker !== task) return
    worker = undefined
    if (!stopping) schedule()
  })
}

function info() {
  let model
  try { model = modelConfig().name } catch { /* Invalid model settings must not block local tasks. */ }
  return { pid: process.pid, home, state: stopping ? 'stopping' : 'running', model }
}

// A finish request can outlive its client, but never its daemon.
function withLiveCheck(goal) {
  return review.verifying.has(goal.id) ? { ...goal, verifying: true } : goal
}

// The desktop can open any report by ID. Avoid copying replay prompts, file contents and logs on every poll.
function desktopGoal(goal) {
  const hasMoreRecords = ({ execution }) => execution &&
    (execution.editedFiles.length < execution.totalFiles || execution.checks.length < execution.totalChecks)
  const report = check => {
    if (!check) return check
    const { id, purpose, finishedAt, reason, passed, exitCode, argv } = check
    const diagnostic = !passed && check.diagnostics?.[0]
    const source = checkExecution(goal, id)
    const execution = source && { ...source,
      task: source.task && { id: source.task.id, title: source.task.title, revision: source.task.revision } }
    return { id, purpose, finishedAt, reason, passed, exitCode, ...(purpose === 'tool' && { argv }),
      ...(execution && { execution }),
      ...(diagnostic && { diagnostic: { path: diagnostic.path, line: diagnostic.line, column: diagnostic.column, code: diagnostic.code } }) }
  }
  const checkpoints = goal.checkpoints.map(step => {
    if (step.kind !== 'model') return step
    const { session, guard, handoff, lastProgress, next, code, lastRealTest, lastCommand, plan } = step.input
    const readFiles = code?.contents?.filter(file => file.text !== null && file.path !== 'AGENTS.md')
      .map(file => {
        if (!file.startLine) return file.path
        if (file.startLine > file.endLine) return `${file.path}（共 ${file.totalLines} 行，所选范围为空）`
        const range = `${file.path}:${file.startLine}–${file.endLine}`
        return file.truncated ? `${range}（部分，共 ${file.totalLines} 行）` : range
      })
    const input = { session, guard, lastRealTest: report(lastRealTest), lastCommand: report(lastCommand), plan: plan && { task: plan.task } }
    if (code?.checks?.length) input.code = { checks: code.checks.map(check => ({ ...report(check),
      ...(check.argv && { argv: check.argv }), ...(check.outputTruncated && { outputTruncated: true }),
      ...(check.error && { error: check.error }) })) }
    if (code?.checkHistory) {
      input.code ||= {}
      input.code.checkHistory = { ...code.checkHistory, checks: code.checkHistory.checks?.map(check => ({ ...report(check),
        startedAt: check.startedAt, ...(check.argv && { argv: check.argv }), ...(check.error && { error: check.error }) })) }
    }
    input.context = {
      noteCount: step.input.notes.length,
      rules: code?.contents?.filter(file => file.text !== null && (!file.startLine || file.startLine <= file.endLine) &&
        /(^|\/)AGENTS\.md$/i.test(file.path)).map(file => file.path) || [],
      toolCommands: code?.toolCommands || [],
      partial: Boolean(code?.files?.length < code?.totalFiles || code?.search?.truncated ||
        code?.checks?.some(check => check.outputTruncated) || code?.checkHistory?.truncated ||
        step.input.quality?.changes?.truncated || step.input.quality?.changes?.referencesTruncated ||
        step.input.quality?.failedTest?.linesTruncated ||
        plan?.tasks?.some(task => task.summary != null || task.evidenceTruncated || hasMoreRecords(task)) ||
        plan?.previous?.some(task => task.summaryTruncated || hasMoreRecords(task)))
    }
    const readIssues = code?.contents?.filter(file => file.error || file.truncated)
      .map(({ path, error, nextStartLine, requestedEndLine }) => ({ path, error, nextStartLine, requestedEndLine }))
    if (readIssues?.length) input.context.readIssues = readIssues
    if (step.input.quality) {
      const { stage, changes, failedTest } = step.input.quality
      input.quality = { stage }
      input.notesCount = step.input.notes.length
      if (step.review && changes) {
        if (failedTest) input.quality.failedTest = { id: failedTest.id, exitCode: failedTest.exitCode,
          missingFiles: failedTest.missingFiles, restoredFiles: failedTest.restoredFiles,
          removedLines: failedTest.removedLines, linesTruncated: failedTest.linesTruncated }
        const { totalFiles, truncated, references, referencesTruncated } = changes
        input.quality.changes = { totalFiles, truncated, references, referencesTruncated }
      }
    }
    if (handoff) input.handoff = { ...handoff, summary: lastProgress?.summary, next,
      lastTestMatches: code?.lastTestMatches, lastCommandMatches: code?.lastCommandMatches }
    return { ...step, readFiles, input }
  })
  const { search, finishExecutions, ...view } = goal
  if (goal.inFlight?.repairLines) {
    const { repairLines, ...pending } = goal.inFlight
    view.inFlight = pending
  }
  if (goal.quality) view.quality = { stage: goal.quality.stage }
  if (goal.plan) {
    const { previous, tasks, ...plan } = goal.plan
    view.plan = { ...plan, tasks: tasks.map(task => ({ ...task, execution: taskExecution(goal, task) })),
      pastExecutions: pastTaskExecutions(goal) }
  }
  return { ...view, checkpoints, lastRealTest: report(goal.lastRealTest), lastCommand: report(goal.lastCommand) }
}

async function dispatch(input) {
  if (stopping) throw new CommandError('后台正在停止。')
  if (input?.command === 'magpie') {
    if (!['submit', 'submit-guarded', 'submit-tools', 'submit-quality', 'resume', 'message'].includes(input.operation)) throw new CommandError('不支持的 Magpie 操作。')
    const target = input.operation.startsWith('submit') ? null : store.get(input.id)
    if (target?.executor !== 'demo') {
      // Check the launch path separately so persisted goals keep their original model fields.
      const { magpieCli, ...model } = input.model || {}
      if (model.transport !== 'magpie' || !isDeepStrictEqual(model, modelConfig()) ||
          magpieCli !== undefined && (typeof magpieCli !== 'string' || magpieCli.toLowerCase() !== magpiePath().toLowerCase())) {
        throw new CommandError('后台与所选 Magpie 配置不同，请在设置中停止后台，再按已保存的配置启动。')
      }
      if (target && !isDeepStrictEqual(model, target.model)) throw new CommandError('请先选回这条对话原来使用的模型。')
    }
    input = { ...input, command: input.operation }
  }
  if (['submit-guarded', 'submit-tools', 'submit-quality'].includes(input?.command)) input = { ...input, command: 'submit' }
  switch (input?.command) {
    case 'diagnostics':
      return { checks: await environmentChecks() }
    case 'status': {
      if (input.id === undefined) return info()
      const goal = withLiveCheck(store.get(input.id))
      return input.view === 'desktop' ? desktopGoal(goal) : goal
    }
    case 'list':
      return store.list().map(withLiveCheck)
    case 'checks':
      return listChecks(store.get(input.id))
    case 'check':
      return readCheck(store.get(input.id), input.checkId)
    case 'note': {
      if (review.busy.has(store.get(input.id).project)) throw new CommandError('项目正在审查，请稍后再补充要求。')
      const goal = store.note(input.id, input.text)
      if (worker?.id === goal.id && !goal.inFlight) worker.request?.abort()
      return goal
    }
    case 'commands':
      return store.updateCommands(input)
    case 'guards':
    case 'edit-task': {
      if (review.busy.has(store.get(input.id).project)) throw new CommandError('项目正在审查，请稍后再试。')
      const goal = input.command === 'guards' ? store.updateGuards(input) : store.editTask(input)
      if (worker?.id === goal.id && !goal.inFlight) worker.request?.abort()
      return goal
    }
    case 'stop':
      stop()
      return info()
    case 'diff':
    case 'apply':
    case 'undo':
    case 'reconcile':
    case 'finish':
    case 'archive-preview':
    case 'archive':
    case 'restore':
    case 'archive-reconcile':
      return review.run(input)
    case 'submit':
    case 'message':
    case 'pause':
    case 'resume': {
      if (input.command !== 'submit' && review.busy.has(store.get(input.id).project)) throw new CommandError('项目正在审查，请稍后再试。')
      if (['resume', 'message'].includes(input.command) && worker?.id === input.id && worker.controller.signal.aborted) {
        throw new CommandError('上次执行仍在退出，请稍后再继续。')
      }
      let goal
      if (input.command === 'submit') goal = await store.submit(input)
      else if (input.command === 'message') goal = store.message(input.id, input.text)
      else goal = store.control(input.id, input.command, input.checked)
      if (worker?.id === goal.id && !goal.inFlight) worker.request?.abort()
      schedule()
      return goal
    }
    default:
      throw new CommandError('未知后台命令。')
  }
}

const server = createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Connection', 'close')
  try {
    if (req.method !== 'POST' || req.url !== '/') throw new CommandError('未知后台请求。')
    let body = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      body += chunk
      if (body.length > 128 * 1024) throw new CommandError('请求过大。')
    }
    const request = dispatch(JSON.parse(body))
    pendingRequests.add(request)
    let result
    try { result = await request }
    finally { pendingRequests.delete(request) }
    res.end(JSON.stringify(result))
  } catch (error) {
    res.statusCode = error instanceof CommandError || error instanceof SyntaxError ? 400 : 500
    if (res.statusCode === 500) console.error(error)
    res.end(JSON.stringify({ error: error.message }))
  }
})

// This channel belongs only to the launcher. All subsequent clients use the pipe.
function notifyLauncher(message) {
  if (process.connected) {
    process.send(message, () => { if (process.connected) process.disconnect() })
  }
}

function startupFailed(error) {
  if (error.code !== 'EADDRINUSE') console.error(error)
  notifyLauncher({ error: error.message, code: error.code })
  process.exitCode = 1
  stop()
}

server.once('error', startupFailed)
server.listen(pipeName(), () => {
  // Acquire the single-writer pipe before loading or scheduling any saved work.
  try {
    store = new GoalStore(home)
    review = new CodeReview(store, id => worker?.id === id, shutdown.signal)
    store.recover()
    schedule()
    notifyLauncher({ ready: info() })
  } catch (error) {
    startupFailed(new Error(`读取 ${home} 下的 goals.json 失败：${error.message}`))
  }
})
process.on('SIGINT', stop)
process.on('SIGTERM', stop)

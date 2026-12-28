import { createServer } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import { chatCompletion, connectionFor, modelConfig } from './chat-completions.mjs'
import { magpieCompletion } from './magpie.mjs'
import { CommandError, GoalStore } from './goals.mjs'
import { home, pipeName } from './ipc.mjs'
import { beginTurn, completeTurn, failTurn } from './model-run.mjs'
import { estimateTokens } from './context.mjs'
import { activeTask, readPlan } from './plan.mjs'
import { readProgress } from './model-policy.mjs'
import { inspectWorkspace } from './workspace-evidence.mjs'
import { ensureWorktree, snapshot } from './code-workspace.mjs'
import { codeActions, codeContext, searchCode, validateEdits, writeEdits } from './code-files.mjs'
import { verifyCode } from './acceptance.mjs'
import { CodeReview } from './code-review.mjs'
import { environmentChecks } from './diagnostics.mjs'
import { listChecks, readCheck } from './check-history.mjs'
import { isDeepStrictEqual } from 'node:util'

let store
let worker
let review
let stopping = false
const shutdown = new AbortController()

function stop() {
  stopping = true
  shutdown.abort()
  worker?.controller.abort()
  if (server.listening) server.close()
}

async function modelTurn(id, signal) {
  const saved = store.get(id)
  let connection, workspace, code
  try {
    connection = connectionFor(saved)
    if (saved.executor === 'code') {
      // snapshot also verifies the worktree and covers new files that git diff alone omits.
      let lastTestMatches
      if (saved.lastRealTest?.workspaceHash) lastTestMatches = (await snapshot(saved)).hash === saved.lastRealTest.workspaceHash
      else await ensureWorktree(saved)
      code = await codeContext(saved)
      if (saved.search) code.search = saved.search
      if (lastTestMatches != null) code.lastTestMatches = lastTestMatches
    }
    workspace = await inspectWorkspace(saved.workspace, signal)
  } catch (error) {
    signal.throwIfAborted()
    store.change(id, goal => failTurn(goal, error))
    return
  }
  signal.throwIfAborted()
  if (saved.session.id !== store.get(id).session.id) return
  let turn
  const active = store.change(id, goal => {
    try { turn = beginTurn(goal, workspace, code) }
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
  let progress, actions, usage, tasks, native
  try {
    const request = connection.transport === 'magpie' ? magpieCompletion : chatCompletion
    const requestSignal = AbortSignal.any([signal, controller.signal])
    const last = active.checkpoints.at(-1)
    const previous = last?.sessionId === active.session.id ? last.native : null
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
    const raw = await request(connection, messages, requestSignal, (count, receipt) => {
      measured = count
      native = receipt
    }, { previous, onDispatch, coding: active.executor === 'code' })
    if (!current()) return
    const estimate = active.inFlight.inputTokens + estimateTokens([{ content: raw }])
    usage = { tokens: measured ?? estimate, estimated: !measured, overhead: Math.max(0, (measured || 0) - estimate) }
    progress = readProgress(raw)
    try {
      if (active.plan) tasks = readPlan(raw, active.plan.stage, progress.status)
      if (active.executor === 'code') actions = codeActions(raw)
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
  let check, changed, search
  try {
    changed = await validateEdits(active, actions.edits)
    if (actions.search) search = await searchCode(active.workspace, actions.search, signal)
    // Resolve every requested path before performing any writes.
    if (actions.reads.length) await codeContext({ ...active, readFiles: actions.reads })
  } catch (error) {
    signal.throwIfAborted()
    if (current()) complete({ reads: [], error: error.message })
    return
  }
  signal.throwIfAborted()
  if (!current()) return
  try {
    if (actions.edits.length) {
      store.change(id, goal => { goal.inFlight.phase = 'editing'; goal.inFlight.edits = actions.edits.map(edit => edit.path) })
      await writeEdits(active, actions.edits, active.inFlight.id)
      signal.throwIfAborted()
    }
    const finalCheck = progress.status === 'done' && (!active.plan || active.plan.stage === 'summarizing')
    if (finalCheck || actions.runTest && (!active.plan || active.plan.stage === 'executing')) {
      store.change(id, goal => { goal.inFlight.phase = 'check' })
      check = await verifyCode(active, active.inFlight.id, signal, (workerPid, report) => {
        store.change(id, goal => { Object.assign(goal.inFlight, { workerPid, report }) })
      })
      if (!signal.aborted) check.workspaceHash = (await snapshot(active)).hash
    }
  } catch (error) {
    if (!signal.aborted) {
      store.change(id, goal => {
        goal.state = 'blocked'
        goal.errors.push({ at: new Date().toISOString(), code: 'CODE_INTERRUPTED', message: error.message,
          sessionId: goal.session.id, attemptId: goal.inFlight.id,
          ...(goal.plan && { session: goal.session, task: activeTask(goal.plan) }) })
      })
    }
    return
  }
  if (signal.aborted) {
    if (check) store.change(id, goal => { goal.lastRealTest = check })
    return
  }
  const readChanged = !isDeepStrictEqual(active.readFiles, actions.reads) || !isDeepStrictEqual(active.search, search)
  complete({ reads: actions.reads, readChanged, changed, check, search })
}

async function drive(id, signal) {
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
      await modelTurn(id, signal)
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
  drive(task.id, task.controller.signal).catch(error => {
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
  const report = check => {
    if (!check) return check
    const { id, purpose, finishedAt, reason, passed, exitCode } = check
    return { id, purpose, finishedAt, reason, passed, exitCode }
  }
  const checkpoints = goal.checkpoints.map(step => {
    if (step.kind !== 'model') return step
    const { session, guard, handoff, lastProgress, next, code, lastRealTest, plan } = step.input
    const readFiles = code?.contents?.filter(file => file.text !== null && file.path !== 'AGENTS.md').map(file => file.path)
    const input = { session, guard, lastRealTest: report(lastRealTest), plan: plan && { task: plan.task } }
    if (handoff) input.handoff = { ...handoff, summary: lastProgress?.summary, next, lastTestMatches: code?.lastTestMatches }
    return { ...step, readFiles, input }
  })
  const { search, ...view } = goal
  return { ...view, checkpoints, lastRealTest: report(goal.lastRealTest) }
}

async function dispatch(input) {
  if (stopping) throw new CommandError('后台正在停止。')
  if (input?.command === 'magpie') {
    if (!['submit', 'submit-guarded', 'resume', 'message'].includes(input.operation)) throw new CommandError('不支持的 Magpie 操作。')
    const target = input.operation.startsWith('submit') ? null : store.get(input.id)
    if (target?.executor !== 'demo') {
      if (input.model?.transport !== 'magpie' || !isDeepStrictEqual(input.model, modelConfig())) {
        throw new CommandError('后台与所选 Magpie 配置不同，请在设置中停止后台，再按已保存的配置启动。')
      }
      if (target && !isDeepStrictEqual(input.model, target.model)) throw new CommandError('请先选回这条对话原来使用的模型。')
    }
    input = { ...input, command: input.operation }
  }
  if (input?.command === 'submit-guarded') input = { ...input, command: 'submit' }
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
    const result = await dispatch(JSON.parse(body))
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

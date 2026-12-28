import { createServer } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import { chatCompletion, connectionFor, modelConfig } from './chat-completions.mjs'
import { magpieCompletion } from './magpie.mjs'
import { CommandError, GoalStore } from './goals.mjs'
import { home, pipeName } from './ipc.mjs'
import { beginTurn, completeTurn, failTurn, turnMessages } from './model-run.mjs'
import { readProgress } from './model-policy.mjs'
import { inspectWorkspace } from './workspace-evidence.mjs'
import { ensureWorktree, snapshot } from './code-workspace.mjs'
import { codeActions, codeContext, validateEdits, writeEdits } from './code-files.mjs'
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
      await ensureWorktree(saved)
      code = await codeContext(saved)
    }
    workspace = await inspectWorkspace(saved.workspace, signal)
  } catch (error) {
    signal.throwIfAborted()
    store.change(id, goal => failTurn(goal, error))
    return
  }
  signal.throwIfAborted()
  const active = store.change(id, beginTurn)
  const { messages, handoff } = turnMessages(active, workspace, code)
  let progress, actions
  try {
    const request = connection.transport === 'magpie' ? magpieCompletion : chatCompletion
    const raw = await request(connection, messages, signal)
    progress = readProgress(raw)
    if (active.executor === 'code') {
      try { actions = codeActions(raw) } catch (error) { throw Object.assign(error, { code: 'INVALID_PROGRESS', answered: true }) }
    }
  } catch (error) {
    signal.throwIfAborted()
    store.change(id, goal => failTurn(goal, error))
    return
  }
  signal.throwIfAborted()
  if (active.executor !== 'code') {
    store.change(id, goal => completeTurn(goal, progress, handoff))
    return
  }
  let check, changed
  try {
    changed = await validateEdits(active, actions.edits)
    // Resolve every requested path before performing any writes.
    await codeContext({ ...active, readFiles: actions.reads })
  } catch (error) {
    signal.throwIfAborted()
    store.change(id, goal => completeTurn(goal, progress, handoff, { reads: [], error: error.message }))
    return
  }
  signal.throwIfAborted()
  store.change(id, goal => { goal.inFlight.phase = 'editing'; goal.inFlight.edits = actions.edits.map(edit => edit.path) })
  try {
    signal.throwIfAborted()
    await writeEdits(active, actions.edits, active.inFlight.id)
    signal.throwIfAborted()
    if (progress.status === 'done') {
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
          sessionId: goal.session.id, attemptId: goal.inFlight.id })
      })
    }
    return
  }
  if (signal.aborted) {
    if (check) store.change(id, goal => { goal.lastRealTest = check })
    return
  }
  store.change(id, goal => completeTurn(goal, progress, handoff, {
    reads: actions.reads, readChanged: !isDeepStrictEqual(goal.readFiles, actions.reads), changed, check
  }))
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

async function dispatch(input) {
  if (stopping) throw new CommandError('后台正在停止。')
  if (input?.command === 'magpie') {
    if (!['submit', 'resume', 'message'].includes(input.operation)) throw new CommandError('不支持的 Magpie 操作。')
    const target = input.operation === 'submit' ? null : store.get(input.id)
    if (target?.executor !== 'demo') {
      if (input.model?.transport !== 'magpie' || !isDeepStrictEqual(input.model, modelConfig())) {
        throw new CommandError('后台与所选 Magpie 配置不同，请在设置中停止后台，再按已保存的配置启动。')
      }
      if (target && !isDeepStrictEqual(input.model, target.model)) throw new CommandError('请先选回这条对话原来使用的模型。')
    }
    input = { ...input, command: input.operation }
  }
  switch (input?.command) {
    case 'diagnostics':
      return { checks: await environmentChecks() }
    case 'status':
      return input.id === undefined ? info() : withLiveCheck(store.get(input.id))
    case 'list':
      return store.list().map(withLiveCheck)
    case 'checks':
      return listChecks(store.get(input.id))
    case 'check':
      return readCheck(store.get(input.id), input.checkId)
    case 'note':
      if (review.busy.has(store.get(input.id).project)) throw new CommandError('项目正在审查，请稍后再补充要求。')
      return store.note(input.id, input.text)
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

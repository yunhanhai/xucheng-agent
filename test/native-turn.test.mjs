import assert from 'node:assert/strict'
import { execFileSync, fork } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import module from 'node:module'
import { delimiter, dirname, isAbsolute, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { json } from 'node:stream/consumers'
import test from 'node:test'
import { callbackify } from 'node:util'
import { estimateTokens } from '../src/context.mjs'
import { fixture, until, waitForExit } from './support.mjs'

const npmBin = process.env.APPDATA && join(process.env.APPDATA, 'npm', 'node_modules', '@openai', 'codex',
  'node_modules', '@openai', 'codex-win32-x64', 'vendor', 'x86_64-pc-windows-msvc', 'bin')
const codexBin = [npmBin, ...(process.env.PATH || '').split(delimiter)]
  .find(dir => dir && isAbsolute(dir) && existsSync(join(dir, 'codex.exe')))

// The isolated daemon preloads a gateway stub and uses the official app-server for each turn.
if (import.meta.url.endsWith('?gateway')) {
  const adapter = new URL('../src/magpie.mjs', import.meta.url).href
  module.registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL === adapter && specifier === 'node:child_process') {
        return { url: import.meta.url, shortCircuit: true }
      }
      return next(specifier, context)
    }
  })
} else {
  test('Codex 同段复用原生线程，换段使用新线程，缺失或错位时只重建已确认的历史', nativeThreads)
  const skip = !module.registerHooks ? '需要支持 registerHooks 的 Node.js' : !codexBin && '需要安装 Windows Codex CLI'
  test('Codex 原生续接区分相同有效用量与缺失旧量，零用量估算保留开销并持续计轮', { skip }, nativeUsage)
  test('原生大编辑重启后，下一轮追加输入将超限时先换段', { skip }, t => nativeEdit(t, 'started'))
  test('原生大编辑重启后，同段续接缺少用量时累加本轮输入和答复', { skip }, t => nativeEdit(t, 'resumed'))
  test('原生大编辑重启后，重建线程缺少用量时按实际重放估算', { skip }, t => nativeEdit(t, 'rebuilt'))
  test('Magpie 指定便携客户端后按同一实例派发和回收，重启时拒收其他实例', { skip }, portableGateway)
  test('原生空答复、仅进度消息或断流仅计请求，非空格式错误计一轮并自动换段', { skip }, countReplies)
  test('已收到原生终答，网关清理中暂停重启，核对保留回执并在新段编码验收', { skip }, pauseAfterReply)
  test('网关清理中补充要求和修订子任务，保留原生回执与原任务，丢弃过期操作', { skip }, supersedeReply)
  test('同段规划中补充要求，旧原生回执保留替换时的轮数和请求数', { skip }, supersedePlanning)
  test('停止后台期间持有管道直到网关清理结束，重启后核对原生回执并继续', { skip }, stopDuringCleanup)
}

function stream(res, id, { text, phase = 'final_answer', disconnect,
  usage = { input_tokens: 600, output_tokens: 100, total_tokens: 700 } }) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  function event(type, data) {
    res.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...data }) + '\n\n')
  }
  event('response.created', { response: { id, status: 'in_progress' } })
  const output = []
  if (text != null) {
    const item = { type: 'message', id: 'msg-' + id, role: 'assistant', phase,
      content: [{ type: 'output_text', text, annotations: [] }], status: 'completed' }
    event('response.output_item.added', { output_index: 0, item: { ...item, status: 'in_progress', content: [] } })
    event('response.output_text.delta', { output_index: 0, content_index: 0, item_id: item.id, delta: text })
    event('response.output_item.done', { output_index: 0, item })
    output.push(item)
  }
  if (!disconnect) event('response.completed', { response: { id, status: 'completed', output, ...(usage && { usage }) } })
  res.end()
}

// Exercise the installed app-server against a local Responses stream, without a Magpie account.
async function nativeThreads(t) {
  const root = join(import.meta.dirname, '..', 'scratch')
  mkdirSync(root, { recursive: true })
  const home = mkdtempSync(join(root, 'native-turn-'))
  const old = process.env.XUCHENG_AGENT_HOME
  process.env.XUCHENG_AGENT_HOME = home
  const { codexTurn } = await import('../src/magpie.mjs')
  if (old == null) delete process.env.XUCHENG_AGENT_HOME
  else process.env.XUCHENG_AGENT_HOME = old
  const calls = []
  const server = createServer(async (req, res) => {
    if (req.url !== '/v1/responses') return res.writeHead(404).end()
    const { input } = await json(req)
    calls.push(input.filter(item => item.role === 'user' && JSON.stringify(item.content).includes('核对订单')))
    const id = 'order-' + calls.length
    const text = JSON.stringify({ status: 'working', summary: '已核对订单 ' + id, next: '核对剩余明细' })
    stream(res, id, { text })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
    rmSync(home, { recursive: true, maxRetries: 5 })
  })
  const connection = { baseUrl: 'http://127.0.0.1:' + server.address().port + '/v1', name: 'fixture/code' }
  const history = [{ role: 'system', content: '核对明细，按 JSON 输出状态。' }]
  const runs = []
  let sent = 0
  const save = (count, receipt) => {
    assert.equal(count, 700)
    runs.push(receipt)
  }
  async function run(n, previous) {
    history.push({ role: 'user', content: '核对订单第 ' + n + ' 笔的结算金额。' })
    let confirmed
    const onUsage = n === 1 ? save : (count, receipt, text) => {
      confirmed = text
      save(count, receipt)
    }
    const answer = await codexTurn(connection, 'loopback-only', history, AbortSignal.timeout(20000), onUsage,
      { previous, onDispatch: () => { sent++ }, coding: true })
    if (n > 1) assert.equal(confirmed, answer)
    assert.equal(JSON.parse(answer).summary, '已核对订单 order-' + n)
    history.push({ role: 'assistant', content: answer })
  }
  try { await run(1) } catch (error) {
    if (/找不到 codex\.exe/.test(error.message)) return t.skip('需要安装 Windows Codex CLI')
    throw error
  }
  await run(2, runs[0])
  history.splice(1)
  await run(3)
  await run(4, runs[2])
  await run(5, runs[2]) // Native thread contains a newer answer than the supplied receipt.
  await run(6, { ...runs[4], threadId: randomUUID() })
  await run(7, runs[5])
  assert.equal(sent, 7)
  assert.deepEqual(calls.map(items => items.length), [1, 2, 1, 2, 1, 1, 2])
  assert.deepEqual(runs.map(run => run.mode), ['started', 'resumed', 'started', 'resumed', 'rebuilt', 'rebuilt', 'resumed'])
  assert.equal(runs[0].threadId, runs[1].threadId)
  assert.equal(runs[2].threadId, runs[3].threadId)
  assert.equal(runs[5].threadId, runs[6].threadId)
  assert.equal(new Set(runs.map(run => run.threadId)).size, 4)
  assert.equal(new Set(runs.map(run => run.turnId)).size, 7)
  assert.doesNotMatch(JSON.stringify(calls[2]), /第 2 笔/)
  assert.match(JSON.stringify(calls[4]), /第 4 笔/)
  assert.match(JSON.stringify(calls[5]), /第 5 笔/)
}

async function nativeUsage(t) {
  const usage = total_tokens => ({ input_tokens: Math.max(0, total_tokens - 100),
    output_tokens: total_tokens ? 100 : 0, total_tokens })
  const replies = [10000, 10000, null, 0, 1200].map((count, index) => ({
    text: JSON.stringify(index === 4 ? delivered : {
      status: 'working', summary: '已核对计量 ' + (index + 1), next: '继续核对下一项'
    }),
    usage: count === null ? null : usage(count)
  }))
  const f = await nativeFixture(t, replies)
  const created = await f.run('submit', '核对原生用量', '--criteria', '返回合计', '--executor', 'model',
    '--rounds', '100', '--context-tokens', '16000', '--retries', '0')
  const goal = await f.waitForSteps(created.id, 5)
  assert.equal(goal.state, 'completed')
  assert.deepEqual([goal.session.number, goal.session.requests, goal.session.turns], [1, 5, 5])
  assert.deepEqual(goal.errors, [])
  assert.equal(new Set(f.requests).size, 1)
  const steps = goal.checkpoints
  assert.deepEqual(steps.map(step => step.native.mode), ['started', 'resumed', 'resumed', 'resumed', 'resumed'])
  assert.equal(new Set(steps.map(step => step.native.turnId)).size, 5)
  assert.deepEqual(steps.map(step => step.usage.estimated), [false, false, true, true, false])
  assert.equal(steps[0].usage.tokens, 10000)
  assert.equal(steps[1].usage.tokens, 10000)
  const overhead = steps[1].usage.overhead
  assert.ok(overhead > 0)
  assert.equal(steps[2].usage.overhead, overhead)
  assert.equal(steps[3].usage.overhead, overhead)
  assert.ok(steps[2].usage.tokens > steps[1].usage.tokens)
  assert.ok(steps[3].usage.tokens > steps[2].usage.tokens)
  assert.equal(steps[4].usage.tokens, 1200)
  assert.ok(steps[4].usage.overhead >= 0)
}

// Only the Magpie adapter's execFile import is stubbed. Keep its normal dispatch and cleanup paths.
export { spawn } from 'node:child_process'
export const execFile = callbackify(async (file, args) => {
  const base = process.env.XUCHENG_MODEL_BASE_URL
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+\/v1$/)
  assert.equal(file, process.env.XUCHENG_MAGPIE_CLI || join(process.env.XUCHENG_AGENT_HOME, 'Programs', 'magpie', 'magpie.com'))
  if (args[0] === 'status') return { stdout: JSON.stringify({ running: true, url: new URL(base).origin,
    pid: process.pid, addr: new URL(base).host, file: join(dirname(file), 'data', 'gateway.json') }) }
  assert.equal(args[0], 'gateway-key')
  if (args[1] === 'issue') {
    return { stdout: JSON.stringify({ id: randomUUID(), key: randomUUID(), models: ['fixture/code'] }) }
  }
  assert.equal(args[1], 'remove')
  await fetch(base + '/cleanup', { signal: AbortSignal.timeout(30000) })
  return { stdout: '' }
})

async function nativeFixture(t, replies, cli = '') {
  let cleanup, protocolError
  const requests = []
  const server = createServer(async (req, res) => {
    if (req.url === '/v1/cleanup') {
      res.setHeader('Connection', 'close')
      if (replies[requests.length - 1]?.hold) cleanup = res
      else res.end()
      return
    }
    if (req.url !== '/v1/responses') return res.writeHead(404).end()
    try {
      const { model } = await json(req)
      assert.equal(model, 'fixture/code')
      const reply = replies[requests.length]
      assert.ok(reply, '出现多余的模型请求')
      requests.push(req.headers.session_id || req.headers['session-id'])
      stream(res, 'local-' + requests.length, reply)
    } catch (error) {
      protocolError = error
      res.writeHead(400).end('{}')
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
    if (protocolError) throw protocolError
  })
  const model = { XUCHENG_MODEL_TRANSPORT: 'magpie', XUCHENG_MODEL: 'fixture/code', XUCHENG_MAGPIE_CLI: cli,
    XUCHENG_MODEL_BASE_URL: 'http://127.0.0.1:' + server.address().port + '/v1' }
  const f = fixture(t, model)
  const stub = join(f.home, 'Programs', 'magpie')
  mkdirSync(stub, { recursive: true })
  writeFileSync(join(stub, 'magpie.com'), '')
  async function start({ expectBusy = false } = {}) {
    const child = fork(new URL('../src/daemon.mjs', import.meta.url), {
      cwd: f.home, windowsHide: true, execArgv: ['--import', import.meta.url + '?gateway'],
      env: { ...process.env, ...model, XUCHENG_AGENT_HOME: f.home, XUCHENG_MODEL_API_KEY: '', DEEPSEEK_API_KEY: '',
        USERPROFILE: f.home, APPDATA: f.home, LOCALAPPDATA: f.home, PATH: codexBin + delimiter + process.env.PATH }
    })
    try {
      const [message] = await once(child, 'message', { signal: AbortSignal.timeout(20000) })
      if (expectBusy) {
        assert.equal(message.code, 'EADDRINUSE')
        await waitForExit(child.pid)
        return
      }
      assert.equal(message.ready?.pid, child.pid)
      assert.equal(message.ready.home, f.home)
    } catch (error) {
      child.kill()
      throw error
    }
  }
  async function duringCleanup(id, action) {
    const pending = await until('结束原生轮次，等待网关清理', () => cleanup)
    cleanup = null
    try {
      const goal = f.onDisk(id)
      assert.equal(goal.inFlight.answered, true)
      assert.equal(goal.inFlight.native.threadId, requests.at(-1))
      assert.ok(goal.inFlight.native.turnId)
      assert.equal(goal.session.requests, 1)
      assert.equal(goal.session.turns, 1)
      assert.equal(goal.session.tokens, 700)
      return await action(goal)
    } finally { pending.end() }
  }
  await start()
  return { ...f, model, start, requests, duringCleanup }
}

const delivered = { status: 'done', summary: '已核对合计', answer: '三件共 597 分' }

async function portableGateway(t) {
  const portable = fixture(t)
  const directory = join(portable.home, '便携 Magpie')
  const cli = join(directory, 'magpie.com')
  const record = join(directory, 'data', 'gateway.json')
  mkdirSync(join(directory, 'data'), { recursive: true })
  writeFileSync(cli, '')
  const f = await nativeFixture(t, [{ text: JSON.stringify(delivered), hold: true }], cli)
  const { pid } = await f.run('status')
  const addr = new URL(f.model.XUCHENG_MODEL_BASE_URL).host
  writeFileSync(record, JSON.stringify({ pid, addr }))
  const goal = await f.run('submit', '计算总额', '--executor', 'model', '--criteria', '合计正确')
  await f.duringCleanup(goal.id, saved => assert.equal(saved.inFlight.answered, true))
  await f.waitForSteps(goal.id, 1)
  assert.equal(f.requests.length, 1)
  assert.ok(!readFileSync(f.file, 'utf8').includes('便携 Magpie'))
  await f.stop()
  await f.start()
  // The portable gateway exited. Its CLI can report the installed gateway as running instead.
  const before = readFileSync(f.file)
  const env = { ...process.env, ...f.model, XUCHENG_AGENT_HOME: f.home,
    XUCHENG_MAGPIE_CLI: join(f.home, 'Programs', 'magpie', 'magpie.com') }
  assert.throws(() => execFileSync(process.execPath, [join(import.meta.dirname, '../src/cli.mjs'), 'message', goal.id, '继续'],
    { env, stdio: 'pipe', windowsHide: true, timeout: 10000 }), /Magpie 配置不同/)
  assert.deepEqual(readFileSync(f.file), before)
  const other = await f.run('submit', '核对订单', '--executor', 'model', '--criteria', '合计正确', '--retries', '0')
  await until('拒绝使用其他网关', () => f.onDisk(other.id).state === 'blocked')
  const blocked = f.onDisk(other.id)
  assert.match(blocked.errors.at(-1).message, /便携版 Magpie/)
  assert.equal(blocked.session.requests, 0)
  assert.equal(blocked.session.turns, 0)
  assert.equal(f.requests.length, 1)
}

async function countReplies(t) {
  const done = { text: JSON.stringify(delivered) }
  const cases = [
    { name: '无输出项', reply: {} },
    { name: '空终答', reply: { text: '' } },
    { name: '空白终答', reply: { text: ' \n ' } },
    { name: '仅进度消息', reply: { ...done, phase: 'commentary' } },
    { name: '收到完整消息后断流', reply: { ...done, disconnect: true }, code: 'TRANSPORT' },
    { name: '非空错误格式', reply: { text: '非 JSON 的终答' }, turns: 1 }
  ]
  const f = await nativeFixture(t, cases.flatMap(item => [item.reply, done]))
  for (const { name, code = 'INVALID_PROGRESS', turns = 0 } of cases) {
    const goal = await f.run('submit', name, '--criteria', '合计正确', '--executor', 'model', '--rounds', '1', '--retries', '1')
    const result = await f.waitForSteps(goal.id, 1)
    assert.equal(result.state, 'completed', name)
    assert.equal(result.errors.length, 1, name)
    const [error] = result.errors
    assert.equal(error.code, code, name)
    assert.equal(error.session.requests, 1, name)
    assert.equal(error.session.turns, turns, name)
    const [step] = result.checkpoints
    assert.equal(step.input.guard.round, 1, name)
    if (turns) {
      assert.ok(error.native.turnId)
      assert.equal(error.native.threadId, error.threadId)
      assert.equal(step.input.session.number, 2)
      assert.equal(step.input.handoff.id, goal.session.id)
      assert.equal(step.input.handoff.turns, 1)
      assert.equal(result.session.requests, 1)
    } else {
      assert.equal(error.native, undefined, name)
      assert.equal(result.session.id, goal.session.id, name)
      assert.equal(step.input.handoff, undefined, name)
      assert.equal(result.session.requests, 2, name)
    }
    assert.equal(result.session.turns, 1, name)
    assert.equal(step.result.answer, delivered.answer)
  }
  assert.equal(f.requests.length, 2 * cases.length)
}

const stale = { hold: true, text: JSON.stringify({ ...delivered,
  edits: [{ path: 'stale.mjs', beforeSha256: null, text: '过期操作' }] }) }
const source = 'export const total = count => 199 * count\n'
const fixed = { text: JSON.stringify({ ...delivered, edits: [{ path: 'total.mjs', beforeSha256: null, text: source }] }) }

function submitCode(f, ...options) {
  const repo = join(f.home, 'source')
  mkdirSync(repo)
  writeFileSync(join(repo, 'verify.mjs'), [
    "import assert from 'node:assert/strict'", "import { total } from './total.mjs'",
    "assert.equal(total(3), 597)", "console.log('verified', total(3))", ''
  ].join('\n'))
  const git = (...args) => execFileSync('git', args, { cwd: repo, windowsHide: true })
  git('init', '-q')
  git('config', 'core.autocrlf', 'false')
  git('add', 'verify.mjs')
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'base')
  return f.run('submit', '计算合计', '--executor', 'code', '--project', repo, '--criteria', '单价 199 分',
    '--test', '["node","verify.mjs"]', '--retries', '0', ...options)
}

async function nativeEdit(t, mode) {
  const text = source + '// test case\n'.repeat(1500)
  const first = JSON.stringify({ ...delivered, edits: [{ path: 'total.mjs', beforeSha256: null, text }] })
  const answer = JSON.stringify(delivered)
  const f = await nativeFixture(t, [
    { text: first, usage: { input_tokens: 8900, output_tokens: 7000, total_tokens: 15900 } },
    { text: answer, usage: null }
  ])
  const goal = await submitCode(f, '--context-tokens', mode === 'started' ? '16000' : '24000')
  const initial = await f.waitForSteps(goal.id, 1)
  assert.equal(initial.state, 'review')
  await f.stop()
  if (mode === 'rebuilt') {
    const saved = JSON.parse(readFileSync(f.file, 'utf8'))
    saved.goals[0].checkpoints[0].native.threadId = randomUUID()
    writeFileSync(f.file, JSON.stringify(saved))
  }
  await f.start()
  await f.run('resume', goal.id)
  const result = await f.waitForSteps(goal.id, 2)
  const [edit, next] = result.checkpoints
  assert.equal(result.state, 'review')
  assert.equal(edit.usage.tokens, 15900)
  assert.equal(next.native.mode, mode)
  assert.equal(next.usage.estimated, true)
  assert.equal(next.input.guard.round, mode === 'started' ? 1 : 2)
  assert.equal(f.requests.length, 2)
  assert.equal(readFileSync(join(goal.workspace, 'total.mjs'), 'utf8'), text)
  if (mode === 'started') {
    assert.match(next.input.session.reason, /上下文/)
    assert.deepEqual(next.input.handoff.editedFiles, ['total.mjs'])
    assert.equal(next.usage.overhead, 0)
  } else if (mode === 'resumed') {
    const added = estimateTokens([{ content: JSON.stringify(next.input) }, { content: answer }])
    assert.equal(next.usage.tokens, edit.usage.tokens + added)
  } else {
    assert.ok(next.usage.tokens < edit.usage.tokens)
  }
}

async function pauseAfterReply(t) {
  const f = await nativeFixture(t, [stale, fixed])
  const goal = await submitCode(f, '--rounds', '1')
  const paused = await f.duringCleanup(goal.id, () => f.run('pause', goal.id))
  await f.stop()
  await f.start()
  const saved = await f.run('status', goal.id)
  assert.equal(saved.state, 'paused')
  assert.deepEqual(saved.inFlight, paused.inFlight)
  assert.equal(saved.session.turns, 1)
  assert.equal(saved.checkpoints.length, 0)
  assert.equal(saved.lastRealTest, null)
  await assert.rejects(f.run('resume', goal.id), { code: 1, stderr: /核对/ })
  await f.run('resume', goal.id, '--checked', '已核对工作树，继续计算合计')
  const result = await f.waitForSteps(goal.id, 1)
  const [step] = result.checkpoints
  assert.equal(result.state, 'review')
  assert.equal(result.errors.length, 1)
  assert.equal(result.errors[0].action, 'reconciled')
  assert.deepEqual(result.errors[0].native, saved.inFlight.native)
  assert.equal(step.input.session.number, 2)
  assert.equal(step.input.handoff.id, saved.session.id)
  assert.equal(step.input.handoff.turns, 1)
  assert.equal(step.input.handoff.requests, 1)
  assert.equal(step.native.mode, 'started')
  assert.notEqual(step.native.threadId, saved.inFlight.native.threadId)
  assert.equal(result.session.turns, 1)
  assert.equal(f.requests.length, 2)
  assert.equal(existsSync(join(goal.workspace, 'stale.mjs')), false)
  assert.equal(readFileSync(join(goal.workspace, 'total.mjs'), 'utf8'), source)
  assert.equal(result.lastRealTest.exitCode, 0)
  assert.match(result.lastRealTest.output, /verified 597/)
  assert.equal((await f.run('finish', goal.id)).state, 'completed')
}

async function supersedeReply(t) {
  const plan = { text: JSON.stringify({ ...delivered, tasks: [{ title: '导出合计', description: '计算合计' }] }) }
  const f = await nativeFixture(t, [plan, stale, plan, stale, fixed, { text: JSON.stringify(delivered) }])
  const goal = await submitCode(f, '--plan')
  const note = '按件数计算'
  const description = '导出 total 函数，单价 199 分'
  const beforeNote = await f.duringCleanup(goal.id, async current => {
    await f.run('note', goal.id, note)
    return current.inFlight
  })
  const beforeEdit = await f.duringCleanup(goal.id, async current => {
    await f.run('edit-task', goal.id, current.inFlight.task.id, '--description', description)
    return current.inFlight
  })
  const result = await f.waitForSteps(goal.id, 4)
  assert.equal(result.state, 'review')
  assert.equal(result.errors.length, 2)
  for (const [index, prior] of [beforeNote, beforeEdit].entries()) {
    const event = result.errors[index]
    assert.equal(event.action, 'superseded')
    assert.equal(event.attemptId, prior.id)
    assert.deepEqual(event.task, prior.task)
    assert.deepEqual(event.native, prior.native)
    assert.equal(event.session.turns, 1)
    assert.equal(result.checkpoints[index + 1].input.handoff.turns, 1)
  }
  const [, revisedPlan, implementation] = result.checkpoints
  assert.equal(revisedPlan.input.plan.cycle, 2)
  assert.equal(revisedPlan.input.notes[0].text, note)
  assert.equal(implementation.input.plan.task.revision, 1)
  assert.equal(implementation.input.plan.task.description, description)
  assert.equal(new Set(f.requests).size, 6)
  assert.equal(existsSync(join(goal.workspace, 'stale.mjs')), false)
  assert.match(result.lastRealTest.output, /verified 597/)
}

async function supersedePlanning(t) {
  const plan = description => JSON.stringify({ ...delivered, tasks: [{ title: '导出合计', description }] })
  const note = '导出 total 函数，按件数计算合计'
  const f = await nativeFixture(t, [{ text: plan('过期安排'), hold: true }, { text: plan(note) }, fixed,
    { text: JSON.stringify(delivered) }])
  const goal = await submitCode(f, '--plan', '--rounds', '2')
  const prior = await f.duringCleanup(goal.id, async current => {
    assert.equal(current.plan.stage, 'planning')
    const changed = await f.run('note', goal.id, note)
    assert.deepEqual(changed.errors[0].session, current.session)
    return current.inFlight
  })
  const result = await f.waitForSteps(goal.id, 3)
  assert.equal(result.state, 'review')
  assert.equal(f.requests.length, 4)
  const [planning, implementation] = result.checkpoints
  assert.equal(planning.input.session.id, goal.session.id)
  assert.equal(planning.input.guard.round, 2)
  assert.equal(planning.input.notes[0].text, note)
  assert.equal(implementation.input.plan.task.description, note)
  const { handoff } = implementation.input
  assert.equal(handoff.id, goal.session.id)
  assert.deepEqual([handoff.requests, handoff.turns], [2, 2])
  assert.equal(result.errors.length, 1)
  const [event] = result.errors
  assert.equal(event.action, 'superseded')
  assert.equal(event.attemptId, prior.id)
  assert.deepEqual(event.native, prior.native)
  assert.deepEqual([event.session.requests, event.session.turns], [1, 1])
}

async function stopDuringCleanup(t) {
  const f = await nativeFixture(t, [stale, fixed])
  const goal = await submitCode(f, '--rounds', '1')
  let stopping, prior
  try {
    prior = await f.duringCleanup(goal.id, async current => {
      stopping = await f.run('stop')
      assert.equal(stopping.state, 'stopping')
      await f.start({ expectBusy: true })
      assert.deepEqual(f.onDisk(goal.id), current)
      return current
    })
  } finally {
    if (stopping) await waitForExit(stopping.pid)
  }
  await f.start()
  const saved = await f.run('status', goal.id)
  assert.equal(saved.state, 'blocked')
  assert.deepEqual(saved.inFlight, prior.inFlight)
  assert.deepEqual(saved.session, prior.session)
  assert.equal(saved.checkpoints.length, 0)
  assert.equal(saved.errors[0].code, 'UNKNOWN_OUTCOME')
  assert.deepEqual(saved.errors[0].native, prior.inFlight.native)
  assert.deepEqual(saved.errors[0].session, prior.session)
  await f.run('resume', goal.id, '--checked', '原请求已结束，继续计算合计')
  const result = await f.waitForSteps(goal.id, 1)
  assert.equal(result.state, 'review')
  assert.equal(result.errors.at(-1).action, 'reconciled')
  assert.deepEqual(result.errors.at(-1).native, prior.inFlight.native)
  assert.deepEqual(result.errors.at(-1).session, prior.session)
  assert.equal(result.checkpoints[0].input.handoff.turns, 1)
  assert.equal(f.requests.length, 2)
  assert.equal(existsSync(join(goal.workspace, 'stale.mjs')), false)
  assert.match(result.lastRealTest.output, /verified 597/)
}

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { connectionFor, modelConfig } from '../src/chat-completions.mjs'
import { codexError, directModel } from '../src/magpie.mjs'
import { disposition, readProgress, retryAfterAt } from '../src/model-policy.mjs'
import { acknowledgeUnknown, beginTurn, completeTurn, modelFields } from '../src/model-run.mjs'
import { GoalStore } from '../src/goals.mjs'
import { fixture, until, waitForExit } from './support.mjs'

import { criteria, progress, reply, problem, service, sampleKey } from './model-support.mjs'

function plannedTurnFixture() {
  const task = { id: 'source-task', title: '准备旧产物', description: '生成 old.txt 并核对旧接口', revision: 0, state: 'running' }
  const goal = {
    id: 'planned-snapshot', executor: 'code', title: '准备并核对产物', criteria: '保留实际执行记录',
    workspace: 'fixture-worktree', testCmd: ['node', 'check.mjs'], toolCommands: [], state: 'queued',
    rounds: 100, contextTokens: 244000, retries: 0, failures: 0, retryAt: 0,
    notes: [], errors: [], checkpoints: [], lastCheck: null, lastRealTest: null, readFiles: [], inFlight: null,
    plan: { stage: 'executing', cycle: 3, tasks: [task] },
    session: { id: 'source-session', number: 1, turns: 0, requests: 0, reason: '开始子任务',
      stage: 'executing', cycle: 3, taskId: task.id }
  }
  return { goal, task, code: { files: [], totalFiles: 0, contents: [] } }
}

for (const replay of [false, true]) {
  test('模型发送清除验收与工具缓存的伪造来源，' + (replay ? '同段重放与新段保持正常上下文' : '首轮保留原报告结果'), () => {
    const workspace = join(process.cwd(), 'scratch', 'cached-report-goal')
    const goal = { ...modelFields({ baseUrl: 'http://127.0.0.1:1/v1', name: 'test-model' }, workspace, 2, 0, null, 244000, false),
      id: 'cached-report-goal', executor: 'code', title: '核对已有命令报告', criteria: '保留实际结果和报告正文',
      testCmd: ['node', 'check.mjs'], toolCommands: [], readFiles: [], checkpoints: [] }
    const fakeExecution = { sessionId: 'forged-session', cycle: 99, afterStep: 999,
      task: { id: 'forged-task', title: '伪造任务', description: '伪造来源要求', revision: 99 } }
    const finish = { id: '10000000-0000-4000-8000-000000000001', purpose: 'finish', argv: goal.testCmd, cwd: workspace,
      startedAt: '2026-12-31T00:00:00.000Z', finishedAt: '2026-12-31T00:00:01.000Z', workerPid: 1234, pid: 1235,
      passed: false, exitCode: 7, reason: null, output: 'original finish failed with exit 7' }
    const tool = { ...finish, id: '10000000-0000-4000-8000-000000000002', purpose: 'tool', argv: ['node', 'build.mjs'],
      passed: true, exitCode: 0, output: 'original build passed' }
    goal.lastRealTest = { ...finish, execution: structuredClone(fakeExecution) }
    goal.lastCommand = { ...tool, execution: structuredClone(fakeExecution) }
    const cacheBefore = structuredClone({ lastRealTest: goal.lastRealTest, lastCommand: goal.lastCommand })
    const code = { files: [], totalFiles: 0, contents: [] }
    const first = beginTurn(goal, {}, code)
    assert.deepEqual(first.handoff.lastRealTest, finish)
    assert.deepEqual(first.handoff.lastCommand, tool)
    assert.equal(Object.hasOwn(first.handoff.lastRealTest, 'execution'), false)
    assert.equal(Object.hasOwn(first.handoff.lastCommand, 'execution'), false)
    assert.notEqual(first.handoff.lastRealTest, goal.lastRealTest)
    assert.notEqual(first.handoff.lastCommand, goal.lastCommand)
    assert.deepEqual(first.messages.map(message => message.role), ['system', 'user'])
    if (replay) {
      const firstResult = readProgress(JSON.stringify(progress('working', '核对已有失败报告')))
      const usage = { tokens: 100, estimated: true, overhead: 0 }
      completeTurn(goal, firstResult, first.handoff, { reads: [] }, { usage })
      const storedInput = structuredClone(goal.checkpoints[0].input)
      const second = beginTurn(goal, {}, code)
      assert.deepEqual(second.messages.map(message => message.role), ['system', 'user', 'assistant', 'user'])
      assert.deepEqual(JSON.parse(second.messages[1].content), storedInput)
      assert.deepEqual(JSON.parse(second.messages[2].content), firstResult)
      assert.deepEqual(second.handoff.lastRealTest, finish)
      assert.deepEqual(second.handoff.lastCommand, tool)
      const secondResult = readProgress(JSON.stringify(progress('working', '继续核对已授权工具结果')))
      completeTurn(goal, secondResult, second.handoff, { reads: [] }, { usage })
      assert.equal(goal.checkpoints.length, 2)
      const previousSession = goal.session.id
      const third = beginTurn(goal, {}, code)
      assert.deepEqual(third.messages.map(message => message.role), ['system', 'user'])
      assert.equal(third.handoff.handoff.id, previousSession)
      assert.equal(third.handoff.guard.round, 1)
      assert.deepEqual(third.handoff.lastRealTest, finish)
      assert.deepEqual(third.handoff.lastCommand, tool)
      assert.deepEqual(goal.checkpoints[0].input, storedInput)
    }
    assert.deepEqual({ lastRealTest: goal.lastRealTest, lastCommand: goal.lastCommand }, cacheBefore)
  })
}

test('模型发送清除验收与工具缓存的伪造来源，旧存档同段输入保留可信材料与原件', () => {
  const { goal, code } = plannedTurnFixture()
  const fakeExecution = { sessionId: 'forged-history', cycle: 99, afterStep: 999 }
  const finish = { id: '10000000-0000-4000-8000-000000000011', purpose: 'finish', argv: goal.testCmd, cwd: goal.workspace,
    startedAt: '2026-12-31T00:00:00.000Z', finishedAt: '2026-12-31T00:00:01.000Z', workerPid: 1234, pid: 1235,
    passed: false, exitCode: 7, reason: null, output: 'original finish failure' }
  const tool = { ...finish, id: '10000000-0000-4000-8000-000000000012', purpose: 'tool',
    argv: ['node', 'build.mjs'], passed: true, exitCode: 0, output: 'original build output' }
  const trustedExecution = { sessionId: 'actual-source', afterStep: 2, cycle: 1 }
  const result = readProgress(JSON.stringify(progress('working', '核对旧完成记录与源码')))
  const priorInput = { goalId: goal.id, title: goal.title, criteria: goal.criteria, notes: [],
    session: structuredClone(goal.session), guard: { round: 1, rounds: goal.rounds }, workspace: { path: goal.workspace },
    lastRealTest: { ...finish, execution: structuredClone(fakeExecution) },
    lastCommand: { ...tool, execution: structuredClone(fakeExecution) },
    code: { ...code, checks: [{ ...finish, execution: structuredClone(trustedExecution) }],
      checkHistory: { totalChecks: 1, checks: [{ id: finish.id, purpose: 'finish', passed: false, exitCode: 7, reason: null,
        execution: structuredClone(trustedExecution) }] }, contents: [{ path: 'calc.mjs', text: 'export const answer = 42\n' }] },
    plan: { stage: 'executing', cycle: goal.plan.cycle, task: structuredClone(goal.plan.tasks[0]) },
    recentErrors: [{ code: 'WORKSPACE_CHANGED', attemptId: finish.id }] }
  goal.checkpoints.push({ number: 1, kind: 'model', sessionId: goal.session.id, input: priorInput, result })
  goal.session.turns = 1
  goal.session.requests = 1
  const savedCheckpoint = structuredClone(goal.checkpoints[0])
  const expectedInput = { ...savedCheckpoint.input, lastRealTest: finish, lastCommand: tool }
  const turn = beginTurn(goal, { path: goal.workspace }, code)
  assert.deepEqual(turn.messages.map(message => message.role), ['system', 'user', 'assistant', 'user'])
  const replayed = JSON.parse(turn.messages[1].content)
  assert.deepEqual(replayed, expectedInput)
  assert.deepEqual(replayed.code.checks[0].execution, trustedExecution)
  assert.deepEqual(replayed.code.checkHistory.checks[0].execution, trustedExecution)
  assert.deepEqual(JSON.parse(turn.messages[2].content), result)
  assert.equal(Object.hasOwn(replayed.lastRealTest, 'execution'), false)
  assert.equal(Object.hasOwn(replayed.lastCommand, 'execution'), false)
  assert.deepEqual(goal.checkpoints[0], savedCheckpoint)
})

test('中断核对后按刚完成的验收或工具报告续做，保留旧检查点的原始下一步', () => {
  const stale = '运行命令复现问题'
  for (const [purpose, passed, reason, expected] of [
    ['model', false, null, /验收失败.*修正/], ['tool', false, null, /工具命令失败.*修正/],
    ['model', true, null, /验收.*通过/], ['tool', true, null, /工具命令.*通过/],
    ['tool', false, 'cancelled', /退出原因/]
  ]) {
    const { goal, code } = plannedTurnFixture()
    const { handoff } = beginTurn(goal, {}, code)
    const result = { ...progress('working', '准备完毕'), next: stale }
    completeTurn(goal, result, handoff, { reads: [] }, {})
    beginTurn(goal, {}, code)
    const argv = purpose === 'tool' ? ['node', 'build.mjs'] : goal.testCmd
    Object.assign(goal.inFlight, { phase: 'check', purpose, argv })
    const report = { id: goal.inFlight.id, purpose, argv, passed, reason, exitCode: passed ? 0 : 1, output: 'checked' }
    if (purpose === 'tool') goal.lastCommand = report
    else goal.lastRealTest = report
    acknowledgeUnknown(goal, '已核对报告')
    goal.rounds = 2
    const resumed = beginTurn(goal, {}, code).handoff
    assert.equal(resumed.lastProgress.next, stale)
    assert.match(resumed.next, expected)
    completeTurn(goal, progress('working', '已核对输出'), resumed, { reads: [] }, {})
    assert.equal(beginTurn(goal, {}, code).handoff.next, '继续核对')
  }
})

test('新修订、缺失报告和无关核对记录不能把旧验收用作当前下一步', () => {
  const { goal, task, code } = plannedTurnFixture()
  beginTurn(goal, {}, code)
  goal.inFlight.phase = 'check'
  goal.lastRealTest = { id: goal.inFlight.id, purpose: 'model', passed: false, reason: null, exitCode: 1, output: 'old' }
  acknowledgeUnknown(goal, '旧任务验收失败')
  assert.match(beginTurn(structuredClone(goal), {}, code).handoff.next, /验收失败/)
  const legacy = structuredClone(goal)
  delete legacy.errors[0].cycle
  delete legacy.errors[0].task.revision
  assert.match(beginTurn(legacy, {}, code).handoff.next, /验收失败/)
  for (const change of [
    other => { other.errors[0].attemptId = 'other' },
    other => { delete other.lastRealTest },
    other => { other.lastRealTest.id = 'different' },
    other => { other.errors[0].session.qualityStage = 'repairing' },
    other => { other.errors[0].cycle-- },
    other => { other.errors.push({ action: 'reconciled', message: '本次结果未知' }) }
  ]) {
    const other = structuredClone(goal)
    change(other)
    assert.match(beginTurn(other, {}, code).handoff.next, /当前分工/)
  }
  task.revision++
  assert.match(beginTurn(goal, {}, code).handoff.next, /当前分工/)
})

test('冻结任务快照在派发后保留完整旧要求和周期，修改当前任务不会改写恢复记录', () => {
  const { goal, task, code } = plannedTurnFixture()
  const frozen = structuredClone(task)
  beginTurn(goal, {}, code)
  assert.deepEqual(goal.inFlight.task, frozen)
  assert.notEqual(goal.inFlight.task, task)
  assert.equal(goal.inFlight.cycle, 3)
  task.title = '准备新产物'
  task.description = '生成 new.txt 并核对新接口'
  task.revision = 1
  goal.plan.cycle = 4
  assert.deepEqual(goal.inFlight.task, frozen)
  assert.equal(goal.inFlight.cycle, 3)
  acknowledgeUnknown(goal, '已核对旧请求，按新任务要求继续')
  const reconciled = goal.errors.at(-1)
  assert.equal(reconciled.action, 'reconciled')
  assert.deepEqual(reconciled.task, frozen)
  assert.notEqual(reconciled.task, task)
  assert.equal(reconciled.cycle, 3)
  assert.equal(goal.inFlight, null)
})

test('冻结任务快照用 null 标记主会话，后续子任务无法冒用原请求归属', () => {
  const { goal, task, code } = plannedTurnFixture()
  goal.plan.stage = 'planning'
  goal.plan.tasks = []
  goal.session.stage = 'planning'
  delete goal.session.taskId
  beginTurn(goal, {}, code)
  assert.ok(Object.hasOwn(goal.inFlight, 'task'))
  assert.equal(goal.inFlight.task, null)
  assert.equal(goal.inFlight.cycle, 3)
  goal.plan.stage = 'executing'
  goal.plan.tasks = [task]
  goal.session.taskId = task.id
  acknowledgeUnknown(goal, '已核对主会话请求，继续执行当前分工')
  assert.equal(goal.errors.at(-1).task?.id, undefined)
  assert.equal(goal.errors.at(-1).cycle, 3)
})

test('任务快照兼容同会话旧输入和可证明的首轮修订，无法还原的旧请求保持未知', async () => {
  const { taskForTurn } = await import('../src/model-run.mjs')
  assert.equal(typeof taskForTurn, 'function')
  const { goal, task, code } = plannedTurnFixture()
  beginTurn(goal, {}, code)
  const frozen = structuredClone(task)
  const returned = taskForTurn(goal)
  assert.deepEqual(returned, frozen)
  assert.notEqual(returned, goal.inFlight.task)
  returned.description = '调用方改写副本'
  assert.deepEqual(goal.inFlight.task, frozen)
  task.revision = 2
  task.description = '当前要求已更新两次'
  delete goal.inFlight.task
  const prior = { ...frozen, revision: 1, description: '同会话上轮派发的旧要求' }
  goal.checkpoints = [
    { sessionId: goal.session.id, input: { plan: { stage: 'executing', cycle: 3, task: prior } } },
    { sessionId: 'other-session', input: { plan: { stage: 'executing', cycle: 4, task } } }
  ]
  const legacy = taskForTurn(goal)
  assert.deepEqual(legacy, prior)
  assert.notEqual(legacy, prior)
  legacy.description = '修改返回的旧快照'
  assert.equal(prior.description, '同会话上轮派发的旧要求')
  goal.checkpoints = []
  assert.equal(taskForTurn(goal), undefined)
  task.revision = 0
  assert.deepEqual(taskForTurn(goal), task)
  assert.notEqual(taskForTurn(goal), task)
  delete task.revision
  assert.deepEqual(taskForTurn(goal), task)
  task.revision = 0
  goal.inFlight.sessionId = 'older-session'
  assert.equal(taskForTurn(goal), undefined)
  goal.inFlight.sessionId = goal.session.id
  goal.session.taskId = 'different-task'
  assert.equal(taskForTurn(goal), undefined)
  goal.session.taskId = task.id
  goal.inFlight.task = null
  assert.equal(taskForTurn(goal), null)
  goal.inFlight.task = undefined
  assert.equal(taskForTurn(goal), undefined)
  goal.inFlight = null
  const preview = taskForTurn(goal)
  assert.deepEqual(preview, task)
  assert.notEqual(preview, task)
  preview.title = '调用方的预检副本'
  assert.equal(task.title, '准备旧产物')
})

test('任务快照与恢复报告归属使用格式10，空主会话和模型目录归属也可重读', t => {
  const f = fixture(t)
  const { goal: base, task } = plannedTurnFixture()
  base.executor = 'model'
  base.state = 'paused'
  const id = 'd0000000-0000-4000-8000-000000000001'
  const check = { id, purpose: 'tool', argv: ['node', 'check.mjs'], passed: false, exitCode: 2, reason: null,
    workerPid: 1234, startedAt: '2026-12-30T00:00:00.000Z', finishedAt: '2026-12-30T00:00:01.000Z' }
  const execution = { afterStep: 0, sessionId: base.session.id, cycle: 3, task, reconciled: true }
  const features = [
    { inFlight: { id, sessionId: base.session.id, task, cycle: 3 } },
    { inFlight: { id, sessionId: base.session.id, task: null, cycle: 3 } },
    { errors: [{ action: 'reconciled', attemptId: id, afterStep: 0, sessionId: base.session.id, cycle: 3, task, check }] },
    { checkpoints: [{ number: 1, kind: 'model', sessionId: base.session.id,
      input: { notes: [], code: { checks: [{ id, execution }] } }, result: progress('working', '核对正文归属') }] },
    { checkpoints: [{ number: 1, kind: 'model', sessionId: base.session.id,
      input: { notes: [], code: { checkHistory: { totalChecks: 1, checks: [{ id, error: '报告已损坏', execution }] } } },
      result: progress('working', '核对目录归属') }] }
  ]
  for (const fields of features) {
    const goal = { ...structuredClone(base), ...structuredClone(fields) }
    writeFileSync(f.file, JSON.stringify({ schema: 9, goals: [base] }))
    const store = new GoalStore(f.home)
    store.commit(goals => { goals.splice(0, goals.length, goal) })
    const saved = JSON.parse(readFileSync(f.file, 'utf8'))
    assert.equal(saved.schema, 10)
    assert.deepEqual(saved.goals, [JSON.parse(JSON.stringify(goal))])
    assert.deepEqual(new GoalStore(f.home).get(goal.id), saved.goals[0])
  }
})

test('任务快照扩展仍读取格式1至9的旧目标，加载保留既有记录和缺省字段', t => {
  const f = fixture(t)
  const legacy = { id: 'legacy-snapshot', executor: 'demo', title: '旧目标', criteria: '保留原始记录',
    state: 'paused', stepMs: 1000, createdAt: '2026-12-10T00:00:00.000Z',
    checkpoints: [{ number: 1, kind: 'capture', at: '2026-12-10T00:00:01.000Z', pid: 123,
      result: { title: '旧目标', criteria: '保留原始记录' } }] }
  for (let schema = 1; schema <= 9; schema++) {
    writeFileSync(f.file, JSON.stringify({ schema, goals: [legacy] }))
    const bytes = readFileSync(f.file)
    assert.deepEqual(new GoalStore(f.home).get(legacy.id), legacy)
    assert.deepEqual(readFileSync(f.file), bytes)
  }
})

test('Magpie 限定本机单一模型，连接匹配已保存的模型与方式，兼容旧 Chat 存档', () => {
  const baseUrl = 'http://127.0.0.1:12345/v1', name = 'fixture/test-model'
  const env = { XUCHENG_MODEL_TRANSPORT: 'magpie', XUCHENG_MODEL_BASE_URL: baseUrl + '/', XUCHENG_MODEL: name }
  const model = modelConfig(env)
  assert.deepEqual(model, { baseUrl, name, transport: 'magpie' })
  assert.equal(directModel(name), true)
  assert.deepEqual(connectionFor({ model }, env), model)
  for (const invalid of ['group/example', 'fixture/*', 'fixture/a?', 'fixture/[ab]', 'fixture/a,other/b', 'test-model']) {
    assert.equal(directModel(invalid), false)
    assert.throws(() => modelConfig({ ...env, XUCHENG_MODEL: invalid }), /单个/)
  }
  assert.throws(() => modelConfig({ ...env, XUCHENG_MODEL_BASE_URL: 'https://example.invalid/v1' }), /本机/)
  assert.throws(() => connectionFor({ model }, { ...env, XUCHENG_MODEL: 'fixture/other' }), /模型/)
  const legacy = { baseUrl, name }
  const chat = { XUCHENG_MODEL_BASE_URL: baseUrl, XUCHENG_MODEL: name, XUCHENG_MODEL_API_KEY: sampleKey }
  assert.deepEqual(modelConfig(chat), legacy)
  assert.deepEqual(connectionFor({ model: legacy }, chat), { ...legacy, key: sampleKey })
  assert.throws(() => connectionFor({ model: legacy }, env), /连接方式/)
  assert.throws(() => connectionFor({ model }, chat), /连接方式/)
})

test('Magpie 识别断流、限流、换会话和鉴权或配额错误', () => {
  const disconnected = codexError({ message: 'stream disconnected before completion: unexpected EOF (502: you can retry your request)' }, sampleKey)
  assert.equal(disconnected.status, 502)
  assert.equal(disposition(disconnected), 'retry')
  const start = Date.now()
  const limited = codexError({
    message: 'Too many requests. Retry-After: 4',
    codexErrorInfo: { responseStreamConnectionFailed: { httpStatusCode: 429 } }
  }, sampleKey)
  assert.equal(disposition(limited), 'retry')
  assert.ok(limited.notBefore >= start + 4000)
  assert.equal(codexError({ message: 'HTTP 429\nRetry-After: Wed, 21 Oct 2037 07:28:00 GMT' }, sampleKey).notBefore, Date.UTC(2037, 9, 21, 7, 28))
  assert.equal(disposition(codexError({ codexErrorInfo: 'contextWindowExceeded' }, sampleKey)), 'rotate')
  const unauthorized = codexError({ message: 'stream disconnected (401): ' + sampleKey }, sampleKey)
  assert.equal(disposition(unauthorized), 'stop')
  assert.ok(!unauthorized.message.includes(sampleKey))
  assert.equal(disposition(codexError({ message: 'HTTP 429 insufficient_quota' }, sampleKey)), 'stop')
})

test('Magpie 客户端遇到同名 Chat 后台时保留原对话，拒绝发送和继续', async t => {
  const settings = { XUCHENG_MODEL: 'fixture/test-model', XUCHENG_MODEL_BASE_URL: 'http://127.0.0.1:12345/v1',
    DEEPSEEK_API_KEY: '', XUCHENG_MODEL_API_KEY: '' }
  const f = fixture(t, settings)
  await f.run('start')
  const env = { ...process.env, ...settings, XUCHENG_AGENT_HOME: f.home, XUCHENG_MODEL_TRANSPORT: 'magpie' }
  const run = (...args) => execFileSync(process.execPath, [join(import.meta.dirname, '../src/cli.mjs'), ...args],
    { env, stdio: 'pipe', windowsHide: true, timeout: 10000 })
  assert.throws(() => run('submit', '新问题', '--executor', 'model', '--criteria', criteria), /Magpie 配置不同/)
  assert.deepEqual(await f.run('list'), [])
  const goal = await f.run('submit', '另一个后台的目标', '--executor', 'model', '--criteria', criteria)
  await until('等待配置密钥', () => f.onDisk(goal.id).state === 'blocked')
  const before = readFileSync(f.file)
  assert.throws(() => run('message', goal.id, '继续提问'), /Magpie 配置不同/)
  assert.throws(() => run('resume', goal.id), /Magpie 配置不同/)
  assert.deepEqual(readFileSync(f.file), before)
})

test('原会话遵守 Retry-After，暂停跨后台重启且恢复不偷跑', async t => {
  const f = await service(t, (res, call, n) => {
    if (n === 1) reply(res, progress('working', '完成第一轮'))
    else if (n === 2) problem(res, 429, 'rate_limit', '当前限流', '3')
    else reply(res, progress('done', '交付摘要', '恢复后完成'))
  })
  const goal = await f.submit('限流后接续', '--retries', '1')
  const retry = await f.state(goal.id, 'retry')
  assert.equal(retry.failures, 1)
  assert.equal(retry.checkpoints.length, 1)
  assert.equal(retry.session.turns, 1)
  assert.equal(retry.session.requests, 2)
  assert.ok(retry.retryAt >= f.requests[1].at + 3000)
  const held = await f.run('pause', goal.id)
  await f.stop()
  const restarted = await f.run('start')
  assert.deepEqual(await f.run('status', goal.id), held)
  const resumed = await f.run('resume', goal.id)
  assert.equal(resumed.retryAt, retry.retryAt)
  await f.state(goal.id, 'completed')
  const done = await f.run('status', goal.id)
  assert.equal(f.requests.length, 3)
  assert.equal(f.requests[2].messages.length, 4)
  assert.equal(new Set(f.requests.map(x => x.input.session.id)).size, 1)
  assert.equal(done.session.requests, 3)
  assert.equal(done.session.turns, 2)
  assert.ok(f.requests[2].at >= retry.retryAt)
  assert.deepEqual(done.checkpoints.map(step => step.pid), [f.pid, restarted.pid])
  assert.equal(done.checkpoints[1].result.answer, '恢复后完成')
  t.diagnostic('429 实际间隔 ' + (f.requests[2].at - f.requests[1].at) + ' ms；原会话 ' + retry.session.id + '；后台 PID ' + f.pid + ' → ' + restarted.pid)
})

test('两轮边界前准备交接，已经交付就停止，重启后追问从下个会话继续', async t => {
  const f = await service(t, (res, { input }, n) => {
    if (n === 1) return reply(res, progress('working', '核对单价与份数'))
    if (n === 2) return reply(res, progress('done', '原价 90 元', '3 份，每份 30 元，合计 90 元。'))
    if (n === 3) return reply(res, progress('working', '按最新要求计算九折实付'))
    assert.equal(n, 4, input.session.id)
    reply(res, progress('done', '九折后 81 元', '实付 81 元。'))
  })
  const g = await f.submit('计算订单金额', '--rounds', '2')
  const first = await f.state(g.id, 'completed')
  assert.equal(first.session.number, 1)
  assert.equal(first.session.turns, 2)
  assert.equal(f.requests.length, 2)
  await f.stop()
  await f.run('start')
  await f.run('message', g.id, '现在打九折')
  const final = await f.state(g.id, 'completed')
  const inputs = f.requests.map(call => call.input)
  assert.deepEqual(inputs.map(item => item.session.number), [1, 1, 2, 2])
  assert.deepEqual(inputs.map(item => item.guard.round), [1, 2, 1, 2])
  assert.deepEqual(inputs.map(item => item.guard.prepare), [false, true, false, true])
  assert.deepEqual(f.requests.map(call => call.messages.length), [2, 4, 2, 4])
  assert.deepEqual(inputs.map(item => item.handoff?.number), [undefined, undefined, 1, undefined])
  assert.equal(inputs[2].handoff.id, first.session.id)
  assert.equal(inputs[2].handoff.turns, 2)
  assert.equal(inputs[2].handoff.requests, 2)
  assert.equal(inputs[2].lastProgress.answer, first.checkpoints[1].result.answer)
  assert.equal(inputs[2].notes[0].text, '现在打九折')
  assert.equal(final.session.requests, 2)
  assert.equal(final.session.turns, 2)
  assert.equal(final.checkpoints.length, 4)
})

test('限流等待和暂停时追问都沿用原截止时间与剩余重试次数', async t => {
  const f = await service(t, (res, call, n) => {
    if (n > 2) return reply(res, progress('done', '多余请求', '超过预算'))
    problem(res, 429, 'rate_limit', '请求过于频繁', n === 1 ? '4' : '1')
  })
  const goal = await f.submit('暂停后追问', '--retries', '1')
  const waiting = await f.state(goal.id, 'retry')
  await f.run('message', goal.id, '先列出步骤')
  await f.run('pause', goal.id)
  const resumed = await f.run('message', goal.id, '再给一个例子')
  assert.equal(resumed.retryAt, waiting.retryAt)
  assert.equal(resumed.failures, waiting.failures)
  const blocked = await f.state(goal.id, 'blocked')
  assert.equal(f.requests.length, 2)
  assert.ok(f.requests[1].at >= waiting.retryAt)
  assert.equal(f.requests[1].input.session.id, waiting.session.id)
  assert.deepEqual(f.requests[1].input.notes.map(note => note.text), ['先列出步骤', '再给一个例子'])
  assert.equal(blocked.failures, 2)
})

test('Chat 空白和缺少正文只计请求，非空错误格式仍计轮并交接', async t => {
  const cases = [
    { title: '空终答', content: '' },
    { title: '空白终答', content: ' \n ' },
    { title: '缺少正文' },
    { title: '非空错误格式', content: '非 JSON 的终答', turns: 1 }
  ]
  const f = await service(t, (res, { input }, n) => {
    if (n % 2 === 0) return reply(res, progress('done', '收到有效答复', '可交付文本'))
    const item = cases.find(value => value.title === input.title)
    assert.ok(item)
    res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: item.content } }],
      usage: { total_tokens: 700 } }))
  })
  for (const { title, turns = 0 } of cases) {
    const created = await f.submit(title, '--rounds', '1', '--retries', '1')
    const goal = await f.state(created.id, 'completed')
    assert.equal(goal.checkpoints.length, 1, title)
    assert.equal(goal.errors.length, 1, title)
    const [error] = goal.errors
    assert.equal(error.code, 'INVALID_PROGRESS', title)
    assert.equal(error.session.requests, 1, title)
    assert.equal(error.session.turns, turns, title)
    const [step] = goal.checkpoints
    assert.equal(step.input.guard.round, 1, title)
    assert.equal(goal.session.turns, 1, title)
    if (turns) {
      assert.equal(step.input.session.number, 2, title)
      assert.equal(step.input.handoff.id, created.session.id, title)
      assert.equal(step.input.handoff.turns, 1, title)
      assert.equal(goal.session.requests, 1, title)
    } else {
      assert.equal(goal.session.id, created.session.id, title)
      assert.equal(step.input.handoff, undefined, title)
      assert.equal(goal.session.requests, 2, title)
    }
  }
  assert.equal(f.requests.length, 8)
})

test('按轮数与服务要求分别换会话，读取真实 Git 差异、用户补充与既有进度', async t => {
  let repo, requireNewSession
  const f = await service(t, (res, call, n) => {
    if (n === 1) {
      writeFileSync(join(repo, 'plan.md'), '第二轮要读取的现场\n')
      reply(res, progress('working', '已整理第一段'))
    } else if (n === 2) {
      requireNewSession = () => problem(res, 400, 'context_length_exceeded', 'Start a new conversation')
    } else reply(res, progress('done', '按补充完成', '可交付的清单'))
  })
  repo = join(f.home, 'project')
  mkdirSync(repo)
  const git = (...args) => execFileSync('git', args, { cwd: repo, windowsHide: true })
  git('init', '--quiet')
  git('config', '--local', 'core.autocrlf', 'false')
  writeFileSync(join(repo, 'plan.md'), '既有计划\n')
  git('add', 'plan.md')
  const stagedBytes = git('show', ':plan.md')
  const goal = await f.submit('组织清单', '--rounds', '1', '--workspace', repo, '--expect-text', '清单')
  await until('新会话的第一条请求已到达模拟服务', () => requireNewSession)
  writeFileSync(join(repo, '已有记录.txt'), '原有成果，保持原样\n')
  await f.run('note', goal.id, '请沿用已有记录')
  requireNewSession()
  const done = await f.state(goal.id, 'completed')
  assert.equal(f.requests.length, 3)
  const [a, b, c] = f.requests.map(x => x.input)
  assert.equal(new Set([a.session.id, b.session.id, c.session.id]).size, 3)
  assert.deepEqual([a.session.number, b.session.number, c.session.number], [1, 2, 3])
  assert.ok(f.requests.every(x => x.messages.length === 2 && x.input.goalId === goal.id))
  assert.equal(c.title, goal.title)
  assert.equal(c.criteria, criteria)
  assert.equal(c.notes.at(-1).text, '请沿用已有记录')
  assert.equal(c.lastProgress.summary, '已整理第一段')
  assert.equal(c.recentProgress[0].summary, '已整理第一段')
  assert.equal(c.next, '继续核对')
  assert.equal(c.recentErrors.at(-1).code, 'context_length_exceeded')
  assert.equal(c.lastRealTest, null)
  assert.equal(c.workspace.path, repo)
  assert.ok(c.workspace.files.some(x => x.path === '已有记录.txt' && x.status === '??'))
  assert.notEqual(b.workspace.unstagedSha256, a.workspace.unstagedSha256)
  assert.equal(c.workspace.stagedSha256, a.workspace.stagedSha256)
  const patch = git('diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--binary', '--')
  assert.equal(c.workspace.unstagedSha256, createHash('sha256').update(patch).digest('hex'))
  assert.deepEqual(git('show', ':plan.md'), stagedBytes)
  assert.equal(readFileSync(join(repo, '已有记录.txt'), 'utf8'), '原有成果，保持原样\n')
  assert.equal(done.lastCheck.passed, true)
  assert.deepEqual(done.checkpoints.map(x => x.sessionId), [a.session.id, c.session.id])
  t.diagnostic('goal=' + goal.id + ' sessions=' + [a, b, c].map(x => x.session.number) + '；交接核对到 ' + c.workspace.changedCount + ' 个变更路径')
})

test('零次、有限和持续重试，鉴权与账户配额，文本成果验收', async t => {
  const counts = new Map()
  const f = await service(t, (res, { input }) => {
    const n = (counts.get(input.title) || 0) + 1
    counts.set(input.title, n)
    switch (input.title) {
      case '零次': case '有限':
        return problem(res, 503, 'unavailable', 'temporarily unavailable')
      case '鉴权':
        return problem(res, 401, 'auth', 'token ' + sampleKey)
      case '账户配额':
        return problem(res, 429, 'insufficient_quota', 'account quota exhausted')
      case '持续':
        if (n <= 2) return problem(res, 503, 'unavailable', 'busy')
        break
      case '等待中暂停':
        if (n === 1) return problem(res, 429, 'rate_limit', 'busy', '2')
        break
      case '文本验收':
        if (n === 1) return reply(res, progress('done', '自报完成', '缺少指定字样'))
        assert.equal(input.lastTextCheck.passed, false)
        break
      case '错误格式':
        if (n === 1) return reply(res, { invalid: true })
        assert.equal(input.session.number, 2)
        break
    }
    reply(res, progress('done', '交付', '验收样本通过'))
  })
  const pending = await f.submit('等待中暂停', '--retries', 'forever')
  const waiting = await f.state(pending.id, 'retry')
  const paused = await f.run('pause', pending.id)
  for (const [title, budget, expected] of [['零次', '0', 1], ['有限', '1', 2], ['鉴权', 'forever', 1], ['账户配额', 'forever', 1]]) {
    const goal = await f.submit(title, '--retries', budget)
    const blocked = await f.state(goal.id, 'blocked')
    assert.equal(blocked.session.turns, 0)
    assert.equal(counts.get(title), expected)
    assert.equal(blocked.errors.length, expected)
  }
  assert.ok(!readFileSync(f.file, 'utf8').includes(sampleKey))
  assert.ok(!readFileSync(join(f.home, 'daemon.log'), 'utf8').includes(sampleKey))
  const continuous = await f.submit('持续', '--retries', 'forever')
  assert.equal((await f.state(continuous.id, 'completed')).retries, null)
  assert.equal(counts.get('持续'), 3)
  assert.ok(Date.now() > waiting.retryAt)
  assert.equal(counts.get('等待中暂停'), 1)
  assert.deepEqual(await f.run('status', pending.id), paused)
  await f.run('resume', pending.id)
  assert.equal((await f.state(pending.id, 'completed')).session.id, waiting.session.id)
  assert.equal(counts.get('等待中暂停'), 2)
  const literal = await f.submit('文本验收', '--expect-text', '样本通过')
  const verified = await f.state(literal.id, 'completed')
  assert.equal(counts.get('文本验收'), 2)
  assert.equal(verified.checkpoints.length, 2)
  assert.equal(verified.lastCheck.passed, true)
  assert.equal(verified.errors[0].code, 'INVALID_PROGRESS')
  const invalid = await f.submit('错误格式', '--rounds', '1')
  assert.equal((await f.state(invalid.id, 'completed')).session.number, 2)
})

test('模型请求发出后强杀，重启核对未知结果，迟到的响应不能覆盖暂停', async t => {
  let heldResponse
  const f = await service(t, (res, call, n) => {
    if (n < 3) heldResponse = res
    else reply(res, progress('done', '接续完成', '已核对两次中断'))
  })
  const goal = await f.submit('核对请求')
  await until('首次请求已发出', () => f.requests.length === 1)
  const attempt = f.onDisk(goal.id).inFlight.id
  process.kill(f.pid, 'SIGKILL')
  await waitForExit(f.pid)
  await f.run('start')
  const blocked = await f.run('status', goal.id)
  assert.equal(blocked.state, 'blocked')
  assert.equal(blocked.inFlight.id, attempt)
  assert.equal(blocked.errors.at(-1).code, 'UNKNOWN_OUTCOME')
  await assert.rejects(f.run('resume', goal.id), { code: 1, stderr: /核对/ })
  assert.equal(f.requests.length, 1)
  await f.run('resume', goal.id, '--checked', '已查收，无可交付结果，可以重试')
  await until('第二次请求已发出', () => f.requests.length === 2)
  const paused = await f.run('pause', goal.id)
  reply(heldResponse, progress('done', '迟到的结果', '不得入库'))
  await sleep(100)
  assert.deepEqual(await f.run('status', goal.id), paused)
  await f.run('resume', goal.id, '--checked', '已核对取消的请求，可以继续')
  const done = await f.state(goal.id, 'completed')
  assert.equal(f.requests.length, 3)
  assert.equal(done.checkpoints.length, 1)
  assert.equal(done.errors.filter(e => e.action === 'reconciled').length, 2)
  assert.equal(f.requests[2].input.recentErrors.at(-1).message, '已核对取消的请求，可以继续')
  assert.equal(new Set(f.requests.map(x => x.input.session.id)).size, 3)
})

test('请求期间收到用户补充必须再核对，人工继续也遵守会话轮数上限', async t => {
  let release
  const f = await service(t, (res, call, n) => {
    if (n === 1) release = () => reply(res, progress('done', '旧版成果', '未收到补充'))
    else if (n === 2) reply(res, progress('blocked', '需用户确认格式'))
    else reply(res, progress('done', '用户已确认', '交付新成果'))
  })
  const goal = await f.submit('补充与接续', '--rounds', '1')
  await until('第一轮等待返回', () => release)
  await f.run('note', goal.id, '追加一条验收要求')
  release()
  const waiting = await f.state(goal.id, 'blocked')
  assert.equal(waiting.checkpoints.length, 2)
  assert.equal(f.requests[1].input.notes[0].text, '追加一条验收要求')
  await f.run('note', goal.id, '格式已核对')
  await f.run('resume', goal.id)
  const result = await f.state(goal.id, 'completed')
  assert.deepEqual(f.requests.map(x => x.input.session.number), [1, 2, 3])
  assert.equal(f.requests[2].input.notes.at(-1).text, '格式已核对')
  assert.equal(result.checkpoints.at(-1).result.answer, '交付新成果')
})

test('对话追问原子唤醒，重启保留旧回复，进行中消息不会丢失或并发重放', async t => {
  let release
  const f = await service(t, (res, call, n) => {
    if (n === 2) release = () => reply(res, progress('done', '第二轮', '补充前的回答'))
    else reply(res, progress('done', '已回答', n === 1 ? '第一条回答' : '已结合两条追问'))
  })
  const goal = await f.submit('原始问题')
  const first = await f.state(goal.id, 'completed')
  await f.stop(); await f.run('start')
  await assert.rejects(f.run('message', goal.id, '  '), { code: 1, stderr: /消息/ })
  assert.deepEqual(await f.run('status', goal.id), first)
  await f.run('message', goal.id, '请进一步解释')
  await until('第二轮请求', () => release)
  assert.equal(f.requests[1].input.lastProgress.answer, '第一条回答')
  assert.equal(f.requests[1].input.notes[0].text, '请进一步解释')
  await f.run('message', goal.id, '再给一个例子')
  assert.equal(f.requests.length, 2)
  release()
  const done = await f.state(goal.id, 'completed')
  assert.equal(f.requests.length, 3)
  assert.deepEqual(done.notes.map(n => n.text), ['请进一步解释', '再给一个例子'])
  assert.deepEqual(f.requests[2].input.notes, done.notes)
  assert.deepEqual(done.checkpoints.map(s => s.result.answer), ['第一条回答', '补充前的回答', '已结合两条追问'])
  const demo = await f.run('submit', '演示', '--criteria', '检查', '--step-ms', '10')
  await assert.rejects(f.run('message', demo.id, '不能追问'), { code: 1, stderr: /演示/ })
})

test('模型重复报告相同进展时耗用重试预算，只保留一条有效检查点', async t => {
  const f = await service(t, (res, call, n) => {
    if (n > 3) return reply(res, progress('blocked', '测试端点已收到多余请求'))
    reply(res, progress('working', '相同的累计进展'))
  })
  const goal = await f.submit('识别停滞', '--retries', '1')
  const blocked = await f.state(goal.id, 'blocked')
  assert.equal(f.requests.length, 3)
  assert.equal(blocked.checkpoints.length, 1)
  assert.deepEqual(blocked.errors.map(e => e.code), ['NO_PROGRESS', 'NO_PROGRESS'])
  assert.equal(blocked.session.turns, 3)
})

test('停滞检查比较完整读取材料并兼容旧输入，无变化仍耗用已计轮次和重试预算', () => {
  const excerpt = { path: 'draft.mjs', text: 'export const amount = 2\n', startLine: 1, endLine: 1, totalLines: 2 }
  const same = { contents: [{ ...excerpt, sha256: 'a'.repeat(64) }] }
  const cases = [
    { title: '读取错误变化', before: { contents: [{ path: 'draft.mjs', text: null, sha256: null, error: '文件含二进制内容' }] },
      after: { contents: [{ path: 'draft.mjs', text: null, sha256: null, error: '文件超过读取上限' }] } },
    { title: '片段相同但整文件摘要变化', before: same, after: { contents: [{ ...excerpt, sha256: 'b'.repeat(64) }] } },
    { title: '旧输入首次收到读取材料', before: null, after: same },
    { title: '相同读取材料', before: same, after: same, stalled: true },
    { title: '两轮旧输入均无code', before: null, after: null, stalled: true }
  ]
  for (const { title, before, after, stalled } of cases) {
    const { goal } = plannedTurnFixture()
    const result = progress('working', '继续读取同一路径')
    const run = { reads: ['draft.mjs'] }
    const usage = { tokens: 100, estimated: true, overhead: 0 }
    const first = beginTurn(goal, {}, before).handoff
    if (before === null) delete first.code
    completeTurn(goal, result, first, run, { usage })
    const second = beginTurn(goal, {}, after).handoff
    if (after === null) delete second.code
    completeTurn(goal, result, second, run, { usage })
    assert.equal(goal.session.turns, 2, title)
    assert.equal(goal.checkpoints.length, stalled ? 1 : 2, title)
    assert.equal(goal.state, stalled ? 'blocked' : 'running', title)
    assert.equal(goal.failures, stalled ? 1 : 0, title)
    assert.equal(goal.errors.at(-1)?.code, stalled ? 'NO_PROGRESS' : undefined, title)
  }
})

test('缩减源码后重复整读，错误提示挤掉的行不重置停滞预算，换范围补读可以继续', () => {
  const { goal } = plannedTurnFixture()
  Object.assign(goal, { rounds: 1, contextTokens: 4500, retries: 1 })
  const path = 'price.mjs'
  const file = { path, sha256: 'a'.repeat(64), text: 'cost()\n'.repeat(5000) }
  const result = progress('working', '核对报价')
  const usage = { tokens: 4500, estimated: true, overhead: 0 }
  const run = (target, source, request) => {
    const input = beginTurn(target, {}, { contents: [source] }).handoff
    completeTurn(target, result, input, { reads: [request] }, { usage })
    return input.code.contents[0]
  }
  const first = run(goal, file, path)
  assert.equal(first.truncated, true)
  const moved = structuredClone(goal)
  const next = { path, startLine: first.nextStartLine, endLine: first.nextStartLine + 10 }
  run(moved, { ...file, ...next, totalLines: 5000, text: 'cost()\n'.repeat(11) }, next)
  assert.equal(moved.state, 'running')
  assert.equal(moved.checkpoints.length, 2)
  run(goal, file, path)
  assert.equal(goal.state, 'retry')
  const smaller = run(goal, file, path)
  assert.ok(smaller.endLine < first.endLine)
  assert.equal(goal.state, 'blocked')
  assert.equal(goal.checkpoints.length, 1)
  assert.deepEqual(goal.errors.map(error => error.code), ['NO_PROGRESS', 'NO_PROGRESS'])
})

test('编程命令在读取、换段和存档后重复失败时累计次数，新的实际结果允许再次诊断', () => {
  for (const purpose of ['tool', 'model']) {
    const { goal, code } = plannedTurnFixture()
    Object.assign(goal, { rounds: 1, retries: 1 })
    const first = { id: 'first', purpose, argv: ['node', 'build.mjs'], passed: false, exitCode: 2, reason: null,
      workspaceHash: 'initial', output: '✖ total (1.34ms)\nℹ duration_ms 9.28' }
    const run = (target, check) => {
      const input = beginTurn(target, {}, code).handoff
      const result = progress('working', check ? '运行检查' : '读取诊断行')
      completeTurn(target, result, input, { reads: check ? [] : ['total.mjs'], readChanged: true, check }, {})
    }
    run(goal, first)
    run(goal)
    const saved = JSON.stringify(goal)
    for (const change of [{ output: '另一个错误' }, { workspaceHash: 'fixed' }, { exitCode: 3 },
      { diagnostics: [{ line: 2 }] }, { argv: ['node', 'check.mjs'] }]) {
      const restored = JSON.parse(saved)
      run(restored, { ...first, ...change, id: 'second' })
      assert.equal(restored.state, 'retry')
      assert.equal(restored.failures, 1)
    }
    const restored = JSON.parse(saved)
    run(restored, { ...first, id: 'second', output: first.output.replace('1.34', '2.4').replace('9.28', '11.4') })
    assert.equal(restored.state, 'blocked')
    assert.equal(restored.failures, 2)
    assert.equal(restored.session.number, 3)
    assert.deepEqual(restored.checkpoints.map(step => step.check?.id), ['first', undefined, 'second'])
  }
})

test('重复命令的报告移入或移出目录页仍判停滞，翻页、报告错误和新增诊断可以推进', () => {
  const first = { id: 'first', purpose: 'model', passed: true, exitCode: 0, reason: null }
  const older = { ...first, id: 'older' }
  const newest = { ...first, id: 'newest' }
  const page = { totalChecks: 4, checks: [first, older], truncated: true, nextBefore: older.id }
  const shifted = { totalChecks: 5, checks: [newest, first], truncated: true, nextBefore: first.id }
  const spec = '✔ verifies totals (1.34ms)\n  ﹣ skip (1.34ms) # optional\n  ✔ todo (1.34ms) # TODO\nℹ tests 3\nℹ duration_ms 9.28'
  const tap = 'ok 1 - verifies totals\n  ---\n  duration_ms: 1.34\n  ...\n# tests 1\n# duration_ms 9.28'
  const timings = output => output.replaceAll('1.34', '2.4').replace('9.28', '11.4')
  for (const { name, current, stalled, diagnostics, output = '通过', updated = output } of [
    { name: '新报告挤出末项', current: shifted, stalled: true },
    { name: '新报告位于页外', current: { ...page, totalChecks: 5 }, stalled: true },
    { name: '翻页', current: { ...shifted, before: 'cursor' } },
    { name: '外部新增报告', current: { ...shifted, totalChecks: 6 } },
    { name: '新报告损坏', current: { ...shifted, checks: [{ id: newest.id, error: '已损坏' }, first] } },
    { name: '旧报告损坏', current: { ...shifted, checks: [newest, { id: first.id, error: '已损坏' }] } },
    { name: '相同输出但新诊断', current: shifted, diagnostics: [{ path: 'app.ts', line: 1, message: '类型变化' }] },
    { name: '仅 Node 测试耗时变化', current: shifted, output: spec, updated: timings(spec), stalled: true },
    { name: '仅 TAP 耗时变化', current: shifted, output: tap, updated: timings(tap), stalled: true },
    { name: '测试名称变化', current: shifted, output: spec, updated: timings(spec).replace('totals', 'taxes') },
    { name: '跳过原因变化', current: shifted, output: spec, updated: timings(spec).replace('optional', 'platform') },
    { name: '测试数量变化', current: shifted, output: tap, updated: timings(tap).replace('tests 1', 'tests 2') },
    { name: '业务耗时变化', current: shifted, output: 'request (1.34ms)', updated: 'request (2.4ms)' }
  ]) {
    const { goal, code } = plannedTurnFixture()
    const result = progress('working', '核对构建')
    const report = { ...newest, argv: goal.testCmd, output }
    const run = (checkHistory, check) => {
      const input = beginTurn(goal, {}, { ...code, checkHistory }).handoff
      completeTurn(goal, result, input, { reads: [], listChecks: {}, check }, {})
    }
    run(page, report)
    run(current, { ...report, id: 'second', diagnostics, output: updated })
    assert.equal(goal.errors.at(-1)?.code, stalled ? 'NO_PROGRESS' : undefined, name)
    assert.equal(goal.lastRealTest.id, 'second', name)
    assert.equal(goal.lastRealTest.output, updated, name)
  }
})

test('兼容旧版演示目标，无密钥与错误预算保留可恢复状态', async t => {
  const f = fixture(t, { XUCHENG_MODEL_API_KEY: '', DEEPSEEK_API_KEY: '', XUCHENG_MODEL_BASE_URL: 'http://127.0.0.1:1' })
  const old = {
    id: 'legacy-m1', title: '既有目标', criteria: '保留原检查点', executor: 'demo', createdAt: '2026-12-10T00:00:00Z',
    stepMs: 1000, state: 'paused', checkpoints: [{ number: 1, at: '2026-12-10T00:00:01Z', pid: 123, kind: 'capture', result: { title: '既有目标', criteria: '保留原检查点' } }]
  }
  writeFileSync(f.file, JSON.stringify({ schema: 1, goals: [old] }))
  await f.run('start')
  await assert.rejects(f.run('submit', '无效', '--criteria', criteria, '--executor', 'model', '--retries', 'abc'), { code: 1 })
  await assert.rejects(f.run('submit', '无效', '--criteria', criteria, '--rounds', '3'), { code: 1 })
  const goal = await f.run('submit', '无密钥', '--criteria', criteria, '--executor', 'model')
  await until('无密钥阻止请求', () => f.onDisk(goal.id).state === 'blocked')
  const blocked = await f.run('status', goal.id)
  assert.match(blocked.errors.at(-1).message, /密钥/)
  assert.equal(blocked.rounds, 100)
  assert.equal(blocked.inFlight, null)
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 2)
  assert.deepEqual(await f.run('status', old.id), old)
  await f.stop()
  await f.run('start')
  assert.deepEqual(await f.run('status', old.id), old)
})

test('Retry-After 支持 HTTP 日期；停止类与明确会话错误优先于限流', () => {
  const now = Date.UTC(2026, 11, 12, 8)
  assert.equal(retryAfterAt(new Date(now + 7000).toUTCString(), now), now + 7000)
  assert.equal(retryAfterAt('0.25', now), now + 250)
  assert.equal(retryAfterAt('invalid', now), 0)
  assert.equal(disposition({ status: 429, message: 'Please start a new conversation' }), 'rotate')
  assert.equal(disposition({ status: 429, type: 'insufficient_quota', message: 'new session' }), 'stop')
  assert.equal(disposition({ status: 501 }), 'stop')
  assert.equal(disposition({ code: 'TRANSPORT' }), 'retry')
})

test('本地路径中的配额与会话字样不改变重试或停止决定', () => {
  for (const path of ['billing.mjs', '每日限额/金额.ts', 'context_length_exceeded.mjs', '会话轮数上限.md']) {
    const message = '文件内容已变化，请重新读取：' + path
    for (const code of ['INVALID_PROGRESS', 'NO_PROGRESS']) {
      assert.equal(disposition({ code, message }), 'retry', path)
    }
    for (const code of ['WORKSPACE', 'WORKSPACE_CHANGED', 'ENOENT', undefined]) {
      assert.equal(disposition({ code, message }), 'stop', path)
    }
  }
})

test('服务端错误使用状态、错误码和原生提示判断，不能混用本地进度错误', () => {
  for (const code of ['INVALID_PROGRESS', 'NO_PROGRESS']) {
    for (const status of [401, 402, 403]) {
      assert.equal(disposition({ status, code, message: 'Start a new conversation' }), 'stop')
    }
    assert.equal(disposition({ status: 400, code, message: 'Invalid request' }), 'stop')
    assert.equal(disposition({ status: 429, code, message: 'Too many requests' }), 'retry')
    assert.equal(disposition({ status: 429, code, message: 'Billing limit reached' }), 'stop')
    assert.equal(disposition({ status: 429, code, message: 'Please start a new conversation' }), 'rotate')
  }
  assert.equal(disposition({ code: 'context_length_exceeded' }), 'rotate')
  assert.equal(disposition({ code: 'QUOTA_EXCEEDED' }), 'stop')
  assert.equal(disposition(codexError({ message: 'Please start a new conversation' }, sampleKey)), 'rotate')
  assert.equal(disposition(codexError({ message: 'Stream disconnected: insufficient_quota' }, sampleKey)), 'stop')
})

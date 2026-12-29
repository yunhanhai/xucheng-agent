import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { progress, reply, service } from './model-support.mjs'
import { GoalStore } from '../src/goals.mjs'
import { codeContext } from '../src/code-files.mjs'

async function historyFixture(t) {
  const f = await service(t, res => reply(res, progress('done', '准备完成', '运行真实验收')))
  const repo = join(f.home, 'source')
  mkdirSync(repo)
  const git = (...args) => execFileSync('git', args, { cwd: repo, windowsHide: true })
  git('init', '-q'); git('config', 'core.autocrlf', 'false')
  writeFileSync(join(repo, 'check.mjs'), "console.log('real history check')\n")
  git('add', '.'); git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base')
  const submit = title => f.run('submit', title, '--executor', 'code', '--project', repo, '--criteria', '命令通过', '--test', '["node","check.mjs"]')
  return { f, repo, submit }
}

test('验收历史兼容旧报告，隔离损坏报告，拒绝越界与跨目标读取', async t => {
  const { f, repo, submit } = await historyFixture(t)
  const goal = await submit('验收历史')
  await f.state(goal.id, 'review')
  const history = (await f.run('checks', goal.id)).checks
  assert.equal(history.length, 1)
  const path = join(goal.runtime, 'checks', history[0].id + '.json')
  const legacy = JSON.parse(readFileSync(path, 'utf8'))
  delete legacy.id; delete legacy.purpose
  writeFileSync(path, JSON.stringify(legacy))
  assert.equal((await f.run('check', goal.id, history[0].id)).purpose, 'legacy')
  const brokenId = randomUUID(), wrongGoalId = randomUUID()
  writeFileSync(join(goal.runtime, 'checks', brokenId + '.json'), '{ incomplete')
  writeFileSync(join(goal.runtime, 'checks', wrongGoalId + '.json'), JSON.stringify({ ...legacy, cwd: repo }))
  const mixed = (await f.run('checks', goal.id)).checks
  assert.equal(mixed.length, 3)
  assert.equal(mixed[0].purpose, 'legacy')
  assert.equal(mixed.filter(check => check.error).length, 2)
  await assert.rejects(f.run('check', goal.id, brokenId), { code: 1, stderr: /损坏/ })
  await assert.rejects(f.run('check', goal.id, wrongGoalId), { code: 1, stderr: /不匹配/ })
  await assert.rejects(f.run('check', goal.id, '../goals'), { code: 1, stderr: /ID 无效/ })
  await assert.rejects(f.run('check', goal.id, randomUUID()), { code: 1, stderr: /不存在/ })
  const other = await submit('另一个目标')
  await f.state(other.id, 'review')
  await assert.rejects(f.run('check', other.id, history[0].id), { code: 1, stderr: /不存在/ })
  const demo = await f.run('submit', '演示目标', '--criteria', '没有真实验收', '--step-ms', '1')
  await assert.rejects(f.run('checks', demo.id), { code: 1, stderr: /代码目标/ })
  await f.stop(); await f.run('start')
  assert.deepEqual((await f.run('checks', goal.id)).checks, mixed)
  assert.equal((await f.run('check', goal.id, history[0].id)).output, legacy.output)
})

test('早期验收报告拒收伪改结果，模型读取剔除磁盘伪造的工作树摘要', async t => {
  const { f: client, submit } = await historyFixture(t)
  const goal = await submit('读取早期验收报告')
  const first = await client.state(goal.id, 'review')
  const reportId = first.lastRealTest.id
  const reportPath = join(goal.runtime, 'checks', reportId + '.json')
  const reportBytes = readFileSync(reportPath)
  const report = JSON.parse(reportBytes)
  await client.run('message', goal.id, '再次检查原程序，再核对此前报告。')
  const latest = await client.state(goal.id, 'review')
  assert.notEqual(latest.lastRealTest.id, reportId)

  try {
    writeFileSync(reportPath, JSON.stringify({ ...report, passed: false, exitCode: 9 }))
    await assert.rejects(client.run('check', goal.id, reportId), { code: 1, stderr: /不匹配/ })
    writeFileSync(reportPath, reportBytes)
    assert.equal((await client.run('check', goal.id, reportId)).output, report.output)

    const forgedHash = 'a'.repeat(64)
    writeFileSync(reportPath, JSON.stringify({ ...report, workspaceHash: forgedHash }))
    assert.equal((await client.run('check', goal.id, reportId)).workspaceHash, forgedHash)
    const context = await codeContext({ ...latest, readChecks: [reportId] })
    assert.ok(Array.isArray(context.checks))
    assert.equal(context.checks.length, 1)
    assert.equal(context.checks[0].id, reportId)
    assert.equal(context.checks[0].output, report.output)
    assert.equal(context.checks[0].passed, true)
    assert.equal(context.checks[0].workspaceHash, undefined)
    assert.deepEqual(client.onDisk(goal.id).lastRealTest, latest.lastRealTest)
  } finally {
    writeFileSync(reportPath, reportBytes)
  }
})

test('中断复验拒收与现场不符的报告，旧版报告修复后仍须人工核对', async t => {
  const { f, submit } = await historyFixture(t)
  const goal = await submit('恢复中断的复验')
  const original = await f.state(goal.id, 'review')
  await f.stop()
  const id = randomUUID(), report = join(goal.runtime, 'checks', id + '.json')
  const check = { ...JSON.parse(readFileSync(join(goal.runtime, 'checks', original.lastRealTest.id + '.json'), 'utf8')),
    id, purpose: 'finish', output: 'recovered check' }
  const store = new GoalStore(f.home)
  store.change(goal.id, current => {
    current.inFlight = { id, phase: 'check', at: check.startedAt, report, workerPid: check.workerPid }
  })
  const pending = readFileSync(f.file)
  const missing = new GoalStore(f.home)
  missing.recover()
  assert.match(missing.get(goal.id).inFlight.reportError, /不存在/)
  assert.deepEqual(missing.get(goal.id).lastRealTest, original.lastRealTest)
  assert.equal(existsSync(report), false)
  for (const [description, fields] of [
    ['退出码', { exitCode: 7 }], ['取消原因', { reason: 'cancelled' }], ['执行 ID', { id: randomUUID() }],
    ['工作进程', { workerPid: check.workerPid + 1 }], ['工作目录', { cwd: goal.project }],
    ['命令', { argv: ['node', 'other.mjs'] }], ['来源', { purpose: 'model' }], ['输出', { output: null }],
    ['过大', { output: 'x'.repeat(512 * 1024) }]
  ]) {
    writeFileSync(f.file, pending)
    writeFileSync(report, JSON.stringify({ ...check, ...fields }))
    const recovered = new GoalStore(f.home)
    recovered.recover()
    const held = recovered.get(goal.id)
    assert.deepEqual(held.lastRealTest, original.lastRealTest, description)
    assert.equal(held.state, 'blocked', description)
    assert.match(held.inFlight.reportError, /不匹配|过大/, description)
  }
  writeFileSync(f.file, pending)
  writeFileSync(report, JSON.stringify({ ...check, exitCode: 12 }))
  await f.run('start')
  await assert.rejects(f.run('check', goal.id, id), { code: 1, stderr: /不匹配/ })
  assert.match((await f.run('checks', goal.id)).checks.find(item => item.id === id).error, /不匹配/)
  await f.stop()

  delete check.id; delete check.purpose
  writeFileSync(report, JSON.stringify(check))
  await f.run('start')
  const repaired = await f.run('status', goal.id)
  assert.equal(repaired.lastRealTest.id, id)
  assert.equal(repaired.lastRealTest.purpose, 'legacy')
  assert.equal(repaired.inFlight.reportError, undefined)
  assert.equal(repaired.state, 'blocked')
  assert.equal(repaired.errors.filter(error => error.code === 'UNKNOWN_OUTCOME').length, 1)
  await assert.rejects(f.run('resume', goal.id), { code: 1, stderr: /核对/ })
  assert.equal(f.requests.length, 1)
  assert.ok(existsSync(report))
})

test('暂停期间缺失的报告在核对时补读，不重启也能将实际结果带入下一轮', async t => {
  const { f, submit } = await historyFixture(t)
  const goal = await submit('核对时重新读取报告')
  const original = await f.state(goal.id, 'review')
  await f.stop()
  const id = randomUUID(), report = join(goal.runtime, 'checks', id + '.json')
  const check = JSON.parse(readFileSync(join(goal.runtime, 'checks', original.lastRealTest.id + '.json'), 'utf8'))
  const store = new GoalStore(f.home)
  store.change(goal.id, current => {
    current.state = 'paused'
    current.inFlight = { id, sessionId: current.session.id, phase: 'check', at: check.startedAt, report, workerPid: check.workerPid }
  })
  await f.run('start')
  const paused = await f.run('status', goal.id)
  assert.equal(paused.state, 'paused')
  assert.match(paused.inFlight.reportError, /不存在/)
  assert.equal(f.requests.length, 1)
  const late = { ...check, id, passed: false, reason: 'cancelled', exitCode: null, output: 'late cancelled report' }
  writeFileSync(report, JSON.stringify(late))
  await assert.rejects(f.run('resume', goal.id, '--checked', '   '), { code: 1, stderr: /核对记录/ })
  assert.deepEqual(await f.run('status', goal.id), paused)
  await f.run('resume', goal.id, '--checked', '已核对迟到的报告和原命令状态')
  await f.state(goal.id, 'review')
  assert.equal(f.requests.length, 2)
  assert.deepEqual(f.requests[1].input.lastRealTest, late)
  assert.deepEqual(f.requests[1].input.recentErrors.map(item => item.action), ['reconciled'])
})

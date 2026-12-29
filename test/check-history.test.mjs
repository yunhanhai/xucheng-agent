import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import fsPromises from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { basename, dirname, join } from 'node:path'
import test from 'node:test'
import { progress, reply, service } from './model-support.mjs'
import { GoalStore } from '../src/goals.mjs'
import { codeActions, codeContext } from '../src/code-files.mjs'
import { listChecks } from '../src/check-history.mjs'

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

async function directoryFixture(t, count) {
  const { f, submit } = await historyFixture(t)
  const submitted = await submit('列举历史报告目录')
  const goal = await f.state(submitted.id, 'review')
  await f.stop()
  const path = id => join(goal.runtime, 'checks', id + '.json')
  const first = JSON.parse(readFileSync(path(goal.lastRealTest.id), 'utf8'))
  const reports = new Map([[first.id, first]])
  for (let index = 1; reports.size < count; index++) {
    const id = 'd0000000-0000-4000-8000-' + index.toString(16).padStart(12, '0')
    if (reports.has(id)) continue
    const passed = index % 3 !== 0
    const check = { ...first, id, purpose: 'model', passed, exitCode: passed ? 0 : 2, reason: null,
      startedAt: new Date(Date.UTC(2026, 11, 30, 0, 0, index)).toISOString(),
      finishedAt: new Date(Date.UTC(2026, 11, 30, 0, 0, index + 1)).toISOString(),
      output: 'saved history report ' + index }
    writeFileSync(path(id), JSON.stringify(check))
    reports.set(id, check)
  }
  const ids = [...reports.keys()].sort((a, b) => b.localeCompare(a))
  return { f, goal, ids, reports, path }
}

function checkSummary(check) {
  const { id, startedAt, finishedAt, passed, exitCode, reason, purpose, argv } = check
  return { id, startedAt, finishedAt, passed, exitCode, reason, purpose, ...(purpose === 'tool' && { argv }) }
}

test('报告目录查询校验 working 状态、规范化游标并省略关闭请求', () => {
  const before = 'D0000000-0000-4000-8000-000000000001'
  for (const value of [true, {}]) {
    assert.deepEqual(codeActions(JSON.stringify({ status: 'working', listChecks: value })).listChecks, {})
  }
  const query = { before }
  assert.deepEqual(codeActions(JSON.stringify({ status: 'working', listChecks: query })).listChecks,
    { before: before.toLowerCase() })
  assert.deepEqual(query, { before })
  for (const value of [false, null, undefined]) {
    assert.equal(Object.hasOwn(codeActions(JSON.stringify({ status: 'working', listChecks: value })), 'listChecks'), false)
  }
  for (const status of ['done', 'blocked', undefined]) {
    for (const value of [true, {}, { before }]) {
      assert.throws(() => codeActions(JSON.stringify({ status, listChecks: value })), /目录|listChecks/)
    }
  }
  for (const value of [[], [{}], 0, 1, 'true', before, { offset: 20 }, { before, extra: true },
    { before: '' }, { before: 'not-a-uuid' }, { before: '../checks' }, { before: null }, { before: false }, { before: 12 }]) {
    assert.throws(() => codeActions(JSON.stringify({ status: 'working', listChecks: value })), /目录|listChecks/)
  }
})

test('报告目录按小写 UUID 倒序返回单页、21份与多页，保留 CLI 全量排序和磁盘记录', async t => {
  for (const count of [1, 21, 42]) {
    await t.test(count + ' 份报告', async t => {
      const { f, goal, ids, reports, path } = await directoryFixture(t, count)
      const saved = new Map([f.file, ...ids.map(path)].map(file => [file, readFileSync(file)]))
      const unchanged = structuredClone(goal)
      const received = []
      let before
      for (let offset = 0; offset < count; offset += 20) {
        const query = before ? { before: before.toUpperCase() } : {}
        const { checkHistory } = await codeContext({ ...goal, listChecks: query })
        const expected = ids.slice(offset, offset + 20)
        assert.deepEqual(checkHistory.checks, expected.map(id => checkSummary(reports.get(id))))
        assert.equal(checkHistory.totalChecks, count)
        assert.equal(checkHistory.before, before)
        assert.equal(checkHistory.nextBefore, offset + expected.length < count ? expected.at(-1) : undefined)
        received.push(...checkHistory.checks.map(check => check.id))
        before = checkHistory.nextBefore
      }
      assert.deepEqual(received, ids)
      const expectedCLI = [...reports.values()].map(checkSummary).sort((a, b) =>
        Date.parse(b.startedAt) - Date.parse(a.startedAt) || a.id.localeCompare(b.id))
      assert.deepEqual(await listChecks(goal), { checks: expectedCLI })
      assert.deepEqual(goal, unchanged)
      assert.deepEqual(f.onDisk(goal.id).lastRealTest, unchanged.lastRealTest)
      assert.deepEqual(f.onDisk(goal.id).lastCommand, unchanged.lastCommand)
      for (const [file, bytes] of saved) assert.deepEqual(readFileSync(file), bytes)
    })
  }
})

test('报告目录仅解析当前页，坏报告和超大报告仍占据本页位置', async t => {
  const { f, goal, ids, reports, path } = await directoryFixture(t, 42)
  const brokenId = ids[21], oversizedId = ids[22]
  writeFileSync(path(brokenId), '{ incomplete')
  writeFileSync(path(oversizedId), JSON.stringify({ ...reports.get(oversizedId), output: 'x'.repeat(513 * 1024) }))
  const saved = new Map([f.file, ...ids.map(path)].map(file => [file, readFileSync(file)]))
  const reads = [], directory = join(goal.runtime, 'checks')
  const nativeRead = fsPromises.readFile
  const mockedRead = t.mock.method(fsPromises, 'readFile', function(file, ...args) {
    if (typeof file === 'string' && dirname(file) === directory) reads.push(basename(file, '.json'))
    return nativeRead.call(this, file, ...args)
  })
  syncBuiltinESMExports()
  try {
    const first = (await codeContext({ ...goal, listChecks: {} })).checkHistory
    assert.deepEqual(first.checks.map(check => check.id), ids.slice(0, 20))
    assert.deepEqual(reads.toSorted(), ids.slice(0, 20).toSorted())
    assert.equal(first.totalChecks, 42)
    reads.length = 0
    const second = (await codeContext({ ...goal, listChecks: { before: first.nextBefore } })).checkHistory
    assert.deepEqual(second.checks.map(check => check.id), ids.slice(20, 40))
    assert.match(second.checks[1].error, /损坏/)
    assert.match(second.checks[2].error, /过大/)
    assert.equal(second.totalChecks, 42)
    assert.equal(second.nextBefore, ids[39])
    assert.deepEqual(reads.toSorted(), ids.slice(20, 40).filter(id => id !== oversizedId).toSorted())
    assert.deepEqual(f.onDisk(goal.id).lastRealTest, goal.lastRealTest)
    assert.deepEqual(f.onDisk(goal.id).lastCommand, goal.lastCommand)
    for (const [file, bytes] of saved) assert.deepEqual(readFileSync(file), bytes)
  } finally {
    mockedRead.mock.restore()
    syncBuiltinESMExports()
  }
})

test('报告目录游标报告损坏、修复和时间变化后仍按原 UUID 位置续页', async t => {
  const { f, goal, ids, reports, path } = await directoryFixture(t, 42)
  const savedGoal = readFileSync(f.file)
  const first = (await codeContext({ ...goal, listChecks: {} })).checkHistory
  const before = first.nextBefore
  assert.equal(before, ids[19])
  writeFileSync(path(before), '{ broken cursor report')
  const brokenPage = (await codeContext({ ...goal, listChecks: {} })).checkHistory
  assert.deepEqual(brokenPage.checks.map(check => check.id), ids.slice(0, 20))
  assert.match(brokenPage.checks.at(-1).error, /损坏/)
  assert.equal(brokenPage.nextBefore, before)
  const continued = (await codeContext({ ...goal, listChecks: { before } })).checkHistory
  assert.deepEqual(continued.checks.map(check => check.id), ids.slice(20, 40))
  const repaired = { ...reports.get(before), startedAt: '2099-01-01T00:00:00.000Z', finishedAt: '2099-01-01T00:00:01.000Z' }
  const repairedBytes = Buffer.from(JSON.stringify(repaired))
  writeFileSync(path(before), repairedBytes)
  const repairedPage = (await codeContext({ ...goal, listChecks: {} })).checkHistory
  assert.deepEqual(repairedPage.checks.map(check => check.id), ids.slice(0, 20))
  assert.deepEqual(repairedPage.checks.at(-1), checkSummary(repaired))
  assert.equal(repairedPage.nextBefore, before)
  const resumed = (await codeContext({ ...goal, listChecks: { before } })).checkHistory
  assert.deepEqual(resumed, continued)
  assert.deepEqual(readFileSync(path(before)), repairedBytes)
  assert.deepEqual(readFileSync(f.file), savedGoal)
  assert.deepEqual(f.onDisk(goal.id).lastRealTest, goal.lastRealTest)
})

test('报告目录新增 UUID 插入已读部分后可重列，继续游标仍读完原有记录', async t => {
  const { f, goal, ids, reports, path } = await directoryFixture(t, 42)
  const first = (await codeContext({ ...goal, listChecks: {} })).checkHistory
  const newId = 'e0000000-0000-4000-8000-000000000001'
  assert.ok(newId > first.nextBefore && !reports.has(newId))
  const added = { ...reports.get(ids[0]), id: newId, output: 'newly inserted history report' }
  writeFileSync(path(newId), JSON.stringify(added))
  const saved = new Map([f.file, ...ids.map(path), path(newId)].map(file => [file, readFileSync(file)]))
  const second = (await codeContext({ ...goal, listChecks: { before: first.nextBefore } })).checkHistory
  const third = (await codeContext({ ...goal, listChecks: { before: second.nextBefore } })).checkHistory
  assert.deepEqual(second.checks.map(check => check.id), ids.slice(20, 40))
  assert.deepEqual(third.checks.map(check => check.id), ids.slice(40))
  assert.deepEqual([...first.checks, ...second.checks, ...third.checks].map(check => check.id), ids)
  assert.equal(second.totalChecks, 43)
  assert.equal(third.totalChecks, 43)
  assert.equal(third.nextBefore, undefined)
  const restarted = (await codeContext({ ...goal, listChecks: {} })).checkHistory
  const newestIds = [...ids, newId].sort((a, b) => b.localeCompare(a))
  assert.deepEqual(restarted.checks.map(check => check.id), newestIds.slice(0, 20))
  assert.ok(restarted.checks.some(check => check.id === newId))
  assert.equal(restarted.totalChecks, 43)
  assert.deepEqual(f.onDisk(goal.id).lastRealTest, goal.lastRealTest)
  for (const [file, bytes] of saved) assert.deepEqual(readFileSync(file), bytes)
})

test('报告目录未知与已删除游标提示重列，空目录和整体读取失败可区分', async t => {
  const { f, goal, path } = await directoryFixture(t, 21)
  const savedGoal = readFileSync(f.file)
  const unknown = randomUUID()
  const invalid = (await codeContext({ ...goal, listChecks: { before: unknown } })).checkHistory
  assert.equal(typeof invalid.error, 'string')
  assert.match(invalid.error, /重新|重列|listChecks/)
  assert.equal(invalid.nextBefore, undefined)
  const first = (await codeContext({ ...goal, listChecks: {} })).checkHistory
  unlinkSync(path(first.nextBefore))
  const deleted = (await codeContext({ ...goal, listChecks: { before: first.nextBefore } })).checkHistory
  assert.equal(typeof deleted.error, 'string')
  assert.match(deleted.error, /重新|重列|listChecks/)
  assert.equal(deleted.nextBefore, undefined)
  const restarted = (await codeContext({ ...goal, listChecks: {} })).checkHistory
  assert.equal(restarted.totalChecks, 20)
  assert.equal(restarted.checks.length, 20)
  assert.equal(restarted.nextBefore, undefined)
  const emptyRuntime = join(f.home, 'empty-runtime')
  mkdirSync(join(emptyRuntime, 'checks'), { recursive: true })
  const empty = (await codeContext({ ...goal, runtime: emptyRuntime, listChecks: {} })).checkHistory
  assert.deepEqual(empty, { checks: [], totalChecks: 0 })
  const emptyCursor = (await codeContext({ ...goal, runtime: emptyRuntime, listChecks: { before: unknown } })).checkHistory
  assert.equal(typeof emptyCursor.error, 'string')
  assert.match(emptyCursor.error, /重新|重列|listChecks/)
  const invalidRuntime = join(f.home, 'runtime-file')
  writeFileSync(invalidRuntime, 'not a directory')
  const failed = (await codeContext({ ...goal, runtime: invalidRuntime, listChecks: {} })).checkHistory
  assert.equal(typeof failed.error, 'string')
  assert.ok(failed.error.length)
  assert.equal(failed.nextBefore, undefined)
  const blockedParent = (await codeContext({ ...goal, runtime: join(invalidRuntime, 'code-runtime', randomUUID()), listChecks: {} })).checkHistory
  assert.equal(typeof blockedParent.error, 'string')
  assert.ok(blockedParent.error.length)
  const missingRuntime = join(f.home, 'not-created', 'code-runtime', randomUUID())
  const notCreated = (await codeContext({ ...goal, runtime: missingRuntime, listChecks: {} })).checkHistory
  assert.deepEqual(notCreated, { checks: [], totalChecks: 0 })
  assert.deepEqual(readFileSync(f.file), savedGoal)
  assert.deepEqual(f.onDisk(goal.id).lastRealTest, goal.lastRealTest)
})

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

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
import { listChecks, readCheck } from '../src/check-history.mjs'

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

function checkRecord(check) {
  const { id, passed, exitCode, reason, purpose, argv, workerPid, startedAt, finishedAt } = check
  return { id, passed, exitCode, reason, purpose, argv, workerPid, startedAt, finishedAt }
}

async function pendingReportFixture(t) {
  const { f, submit } = await historyFixture(t)
  const submitted = await submit('保存恢复报告的任务归属')
  const initial = await f.state(submitted.id, 'review')
  await f.stop()
  const task = { id: randomUUID(), title: '准备旧产物', description: '生成 old.txt 并核对旧接口', revision: 0, state: 'running' }
  const id = randomUUID(), path = join(initial.runtime, 'checks', id + '.json')
  const check = { ...JSON.parse(readFileSync(join(initial.runtime, 'checks', initial.lastRealTest.id + '.json'), 'utf8')),
    id, purpose: 'tool', argv: initial.testCmd, passed: false, exitCode: 2, reason: null, output: 'old artifact command failed' }
  writeFileSync(path, JSON.stringify(check))
  const store = new GoalStore(f.home)
  store.change(initial.id, goal => {
    goal.state = 'paused'
    goal.plan = { stage: 'executing', cycle: 1, tasks: [{ ...task, revision: 1, description: '生成 new.txt 并核对新接口' }] }
    Object.assign(goal.session, { stage: 'executing', cycle: 1, taskId: task.id })
    goal.inFlight = { id, phase: 'check', sessionId: goal.session.id, at: check.startedAt,
      purpose: 'tool', argv: check.argv, workerPid: check.workerPid, report: path, task: structuredClone(task), cycle: 1, answered: true }
  })
  return { f, store, initial, task, check, path }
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
        assert.deepEqual(checkHistory.checks.map(checkSummary), expected.map(id => checkSummary(reports.get(id))))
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
  assert.deepEqual(checkSummary(repairedPage.checks.at(-1)), checkSummary(repaired))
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

test('恢复报告结果绑定在后续命令更新后保留，磁盘自洽篡改不能覆盖已核对结果', async t => {
  const { f, store, initial, task, check, path } = await pendingReportFixture(t)
  store.control(initial.id, 'resume', '已核对旧工具的失败报告与进程状态')
  const recovered = store.get(initial.id)
  const record = recovered.errors.find(error => error.action === 'reconciled' && error.attemptId === check.id)
  assert.deepEqual(record.check, checkRecord(check))
  assert.equal(record.afterStep, initial.checkpoints.length)
  assert.equal(record.cycle, 1)
  assert.deepEqual(record.task, task)
  const original = await readCheck(recovered, check.id)
  assert.equal(original.passed, false)
  assert.ok(!Object.hasOwn(original, 'execution'))
  const newer = { ...check, id: randomUUID(), passed: true, exitCode: 0, reason: null,
    output: 'new artifact command passed', startedAt: '2026-12-30T00:00:02.000Z', finishedAt: '2026-12-30T00:00:03.000Z' }
  const newerPath = join(initial.runtime, 'checks', newer.id + '.json')
  writeFileSync(newerPath, JSON.stringify(newer))
  store.change(initial.id, goal => {
    goal.lastCommand = newer
    goal.checkpoints.push({ number: goal.checkpoints.length + 1, kind: 'model', sessionId: goal.session.id,
      input: { notes: [], plan: { stage: 'executing', cycle: 1, task: structuredClone(goal.plan.tasks[0]) } },
      result: progress('working', '新的工具命令通过'), check: checkRecord(newer) })
  })
  const current = store.get(initial.id)
  assert.notEqual(current.lastCommand.id, check.id)
  writeFileSync(path, JSON.stringify({ ...check, passed: true, exitCode: 0, reason: null }))
  const savedGoal = readFileSync(f.file), savedReport = readFileSync(path)
  await assert.rejects(readCheck(current, check.id), /不匹配/)
  const cli = await listChecks(current)
  assert.deepEqual(Object.keys(cli), ['checks'])
  assert.ok(cli.checks.every(item => !Object.hasOwn(item, 'execution')))
  assert.match(cli.checks.find(item => item.id === check.id).error, /不匹配/)
  const context = await codeContext({ ...current, readChecks: [check.id], listChecks: {} })
  const entry = context.checkHistory.checks.find(item => item.id === check.id)
  const fullTask = { id: task.id, title: task.title, revision: 0, description: task.description }
  assert.match(entry.error, /不匹配/)
  assert.deepEqual(entry.execution, { afterStep: initial.checkpoints.length, sessionId: initial.session.id, cycle: 1,
    task: { id: task.id, title: task.title, revision: 0 }, reconciled: true })
  assert.match(context.checks[0].error, /不匹配/)
  assert.deepEqual(context.checks[0].execution, { afterStep: initial.checkpoints.length, sessionId: initial.session.id,
    cycle: 1, task: fullTask, reconciled: true })
  assert.deepEqual(current.lastCommand, newer)
  assert.deepEqual(readFileSync(f.file), savedGoal)
  assert.deepEqual(readFileSync(path), savedReport)
})

test('报告归属从已提交与已核对记录派生，目录精简要求，坏报告保留原任务与周期', async t => {
  const { f, goal, ids, reports, path } = await directoryFixture(t, 4)
  const [recoveredId, committedId, unknownId] = ids.filter(id => id !== goal.lastRealTest.id)
  const task = { id: randomUUID(), title: '核对旧接口', description: '保持 oldTotal 的参数与返回值', revision: 0, state: 'running' }
  const fullTask = { id: task.id, title: task.title, revision: 0, description: task.description }
  const thinTask = { id: task.id, title: task.title, revision: 0 }
  const source = structuredClone(goal)
  source.plan = { stage: 'executing', cycle: 2,
    tasks: [{ id: randomUUID(), title: '新周期任务', description: '实现 newTotal', revision: 0, state: 'running' }] }
  source.checkpoints.push({ number: 2, kind: 'model', sessionId: 'old-task-session',
    input: { notes: [], plan: { stage: 'executing', cycle: 1, task: structuredClone(task) } },
    result: progress('working', '旧接口已验收'), check: checkRecord(reports.get(committedId)) })
  source.errors.push({ action: 'reconciled', attemptId: recoveredId, afterStep: 2, sessionId: 'old-task-session',
    cycle: 1, task: structuredClone(task), check: checkRecord(reports.get(recoveredId)), message: '已核对旧命令' })
  const forgedExecution = { step: 999, sessionId: 'forged-session', cycle: 99,
    task: { id: source.plan.tasks[0].id, title: '伪造任务', revision: 9, description: '伪造要求' } }
  writeFileSync(path(unknownId), JSON.stringify({ ...reports.get(unknownId), execution: forgedExecution }))
  const unchanged = structuredClone(source), savedGoal = readFileSync(f.file)
  const context = await codeContext({ ...source, readChecks: [committedId, recoveredId, unknownId], listChecks: {} })
  const committed = context.checkHistory.checks.find(item => item.id === committedId)
  const recovered = context.checkHistory.checks.find(item => item.id === recoveredId)
  assert.deepEqual(committed.execution, { step: 2, sessionId: 'old-task-session', cycle: 1, task: thinTask })
  assert.deepEqual(recovered.execution, { afterStep: 2, sessionId: 'old-task-session', cycle: 1, task: thinTask, reconciled: true })
  assert.deepEqual(context.checks[0].execution, { step: 2, sessionId: 'old-task-session', cycle: 1, task: fullTask })
  assert.deepEqual(context.checks[1].execution, { afterStep: 2, sessionId: 'old-task-session', cycle: 1,
    task: fullTask, reconciled: true })
  assert.equal(context.checks[2].execution, undefined)
  assert.equal(context.checkHistory.checks.find(item => item.id === unknownId).execution, undefined)
  const priorMain = context.checkHistory.checks.find(item => item.id === goal.lastRealTest.id)
  assert.equal(priorMain.execution?.task, undefined)
  assert.equal(priorMain.execution?.cycle, undefined)
  const raw = await readCheck(source, committedId)
  assert.ok(!Object.hasOwn(raw, 'execution'))
  const cli = await listChecks(source)
  assert.deepEqual(Object.keys(cli), ['checks'])
  assert.ok(cli.checks.every(item => !Object.hasOwn(item, 'execution')))
  writeFileSync(path(recoveredId), '{ broken recovered report')
  const brokenBytes = readFileSync(path(recoveredId))
  const broken = await codeContext({ ...source, readChecks: [recoveredId], listChecks: {} })
  const brokenEntry = broken.checkHistory.checks.find(item => item.id === recoveredId)
  assert.match(brokenEntry.error, /损坏/)
  assert.deepEqual(brokenEntry.execution, recovered.execution)
  assert.match(broken.checks[0].error, /损坏/)
  assert.deepEqual(broken.checks[0].execution, context.checks[1].execution)
  assert.deepEqual(source, unchanged)
  assert.deepEqual(readFileSync(f.file), savedGoal)
  assert.deepEqual(readFileSync(path(recoveredId)), brokenBytes)
})

test('恢复报告读取失败经核对后保留错误，损坏或缺失报告不冒用最近验收结果', async t => {
  const { f, store, initial, task, check, path } = await pendingReportFixture(t)
  store.change(initial.id, goal => {
    goal.inFlight.purpose = 'model'
    goal.inFlight.argv = goal.testCmd
  })
  const pending = readFileSync(f.file)
  const modelCheck = { ...check, purpose: 'model', argv: initial.testCmd }
  for (const [name, bytes, errorPattern] of [
    ['损坏', '{ incomplete', /损坏/],
    ['结果不匹配', JSON.stringify({ ...modelCheck, passed: false, exitCode: 0, reason: null }), /不匹配/],
    ['缺失', null, /不存在/]
  ]) {
    writeFileSync(f.file, pending)
    if (bytes === null) unlinkSync(path)
    else writeFileSync(path, bytes)
    const current = new GoalStore(f.home)
    current.recover()
    const held = current.get(initial.id)
    assert.match(held.inFlight.reportError, errorPattern, name)
    assert.deepEqual(held.lastRealTest, initial.lastRealTest, name)
    assert.notEqual(held.lastRealTest.id, check.id, name)
    current.control(initial.id, 'resume', '已核对报告读取失败与实际现场 ' + name)
    const resumed = current.get(initial.id)
    const record = resumed.errors.find(error => error.action === 'reconciled' && error.attemptId === check.id)
    assert.ok(record, name)
    assert.equal(record.check, undefined, name)
    assert.deepEqual(record.task, task, name)
    assert.equal(record.cycle, 1, name)
    assert.ok(resumed.errors.some(error => error.code === 'CHECK_REPORT_UNAVAILABLE' && error.attemptId === check.id), name)
    assert.deepEqual(resumed.lastRealTest, initial.lastRealTest, name)
    assert.equal(resumed.inFlight, null, name)
  }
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

for (const body of [true, false]) {
  for (const passed of [true, false]) {
    const material = body ? '正文' : '目录'
    test('历史报告仅由' + material + '保存' + (passed ? '通过' : '失败') + '结果，跳过无效条目后绑定原结果', async t => {
      const { f, goal, ids, reports, path } = await directoryFixture(t, 2)
      const id = ids.find(id => id !== goal.lastRealTest.id)
      const original = { ...reports.get(id), purpose: 'finish', passed, exitCode: passed ? 0 : 7, reason: null,
        output: 'stored finish ' + (passed ? 'passed' : 'failed') }
      const originalBytes = Buffer.from(JSON.stringify(original))
      writeFileSync(path(id), originalBytes)
      const invalid = [{ id, purpose: 'finish', passed: false, exitCode: 8, reason: null, error: '前次读取失败' },
        { id, purpose: 'finish', exitCode: 8, reason: null }]
      const saved = body ? original : checkSummary(original)
      const code = checks => body ? { checks } : { checkHistory: { totalChecks: 1, checks } }
      const store = new GoalStore(f.home)
      store.change(goal.id, current => {
        current.checkpoints.push({ number: 2, kind: 'model', sessionId: current.session.id,
          input: { notes: [], code: code(invalid) }, result: progress('working', '保存前次读取错误') })
        current.checkpoints.push({ number: 3, kind: 'model', sessionId: current.session.id,
          input: { notes: [], code: code([...invalid, saved]) }, result: progress('working', '保存有效历史结果') })
      })
      const current = store.get(goal.id)
      const before = structuredClone(current)
      const archiveBytes = readFileSync(f.file)
      assert.notEqual(current.lastRealTest.id, id)
      assert.ok(current.checkpoints.every(step => step.check?.id !== id && step.input?.lastRealTest?.id !== id))
      assert.ok(current.errors.every(error => error.attemptId !== id))
      await f.run('start')
      try {
        assert.deepEqual(await readCheck(current, id), original)
        assert.deepEqual(await f.run('check', goal.id, id), original)
        const mutations = [
          { passed: !passed, exitCode: passed ? 7 : 0, reason: null },
          { passed: false, exitCode: original.exitCode, reason: 'cancelled' }
        ]
        for (const mutation of mutations) {
          writeFileSync(path(id), JSON.stringify({ ...original, ...mutation }))
          await assert.rejects(readCheck(current, id), /不匹配/)
          await assert.rejects(f.run('check', goal.id, id), { code: 1, stderr: /不匹配/ })
          const listing = await listChecks(current)
          assert.match(listing.checks.find(check => check.id === id).error, /不匹配/)
          const context = await codeContext({ ...current, readChecks: [id], listChecks: {} })
          assert.match(context.checks.find(check => check.id === id).error, /不匹配/)
          assert.match(context.checkHistory.checks.find(check => check.id === id).error, /不匹配/)
          assert.deepEqual(current, before)
          assert.deepEqual(readFileSync(f.file), archiveBytes)
        }
      } finally {
        writeFileSync(path(id), originalBytes)
      }
      assert.deepEqual(await readCheck(current, id), original)
      assert.deepEqual(await f.run('check', goal.id, id), original)
      const restored = await codeContext({ ...current, readChecks: [id], listChecks: {} })
      assert.equal(restored.checks[0].passed, passed)
      assert.equal(restored.checkHistory.checks.find(check => check.id === id).passed, passed)
      assert.deepEqual(readFileSync(path(id)), originalBytes)
      assert.deepEqual(readFileSync(f.file), archiveBytes)
    })
  }
}

test('历史报告正文与目录回退保持在途、工具、最近、核对和已提交结果的优先级', async t => {
  const { f, goal, ids, reports, path } = await directoryFixture(t, 2)
  const id = ids.find(id => id !== goal.lastRealTest.id)
  const source = { ...reports.get(id), passed: true, exitCode: 0, reason: null, purpose: 'model' }
  const originalBytes = readFileSync(path(id))
  const scenarios = [
    { name: '在途命令', setup(current, report, alternate) {
      current.inFlight = { id, phase: 'check', sessionId: current.session.id, workerPid: report.workerPid }
      return { workerPid: report.workerPid + 1 }
    } },
    { name: '已提交工具', tool: true, setup(current, report, alternate) {
      current.lastRealTest = { ...alternate, purpose: 'finish' }
      current.checkpoints[1].check = checkRecord(report)
    } },
    { name: '最近验收', finish: true, setup(current, report, alternate) {
      current.lastRealTest = report
      current.checkpoints[1].input.lastRealTest = alternate
      current.errors.push({ action: 'reconciled', attemptId: id, check: alternate })
      current.checkpoints[1].check = checkRecord(alternate)
    } },
    { name: '已发送最近验收', finish: true, setup(current, report, alternate) {
      current.checkpoints[1].input.lastRealTest = report
      current.errors.push({ action: 'reconciled', attemptId: id, check: alternate })
      current.checkpoints[1].check = checkRecord(alternate)
    } },
    { name: '已核对结果', finish: true, setup(current, report, alternate) {
      current.errors.push({ action: 'reconciled', attemptId: id, check: checkRecord(report) })
      current.checkpoints[1].check = checkRecord(alternate)
    } },
    { name: '工具中断记录', tool: true, setup(current, report, alternate) {
      current.errors.push({ attemptId: id, ...checkRecord(report) })
    } },
    { name: '已提交验收', setup(current, report, alternate) {
      current.checkpoints[1].check = { id, passed: report.passed, exitCode: report.exitCode, reason: report.reason }
    } }
  ]
  try {
    for (const scenario of scenarios) {
      const original = { ...source, purpose: scenario.tool ? 'tool' : scenario.finish ? 'finish' : 'model',
        ...(scenario.tool && { argv: ['node', 'old-tool.mjs'] }) }
      const alternate = { ...original, passed: false, exitCode: 7, reason: null }
      const current = structuredClone(goal)
      current.checkpoints.push({ number: 2, kind: 'model', sessionId: 'history-reader',
        input: { notes: [], code: { checks: [alternate], checkHistory: { totalChecks: 1, checks: [checkSummary(alternate)] } } },
        result: progress('working', '保存较低优先级历史读取结果') })
      const mutation = scenario.setup(current, original, alternate) || { passed: false, exitCode: 7, reason: null }
      const before = structuredClone(current)
      writeFileSync(path(id), JSON.stringify(original))
      assert.deepEqual(await readCheck(current, id), original, scenario.name)
      const listing = await listChecks(current)
      assert.equal(listing.checks.find(check => check.id === id).passed, true, scenario.name)
      const context = await codeContext({ ...current, readChecks: [id], listChecks: {} })
      assert.equal(context.checks.find(check => check.id === id).passed, true, scenario.name)
      assert.equal(context.checkHistory.checks.find(check => check.id === id).passed, true, scenario.name)
      writeFileSync(path(id), JSON.stringify({ ...original, ...mutation }))
      await assert.rejects(readCheck(current, id), /不匹配/, scenario.name)
      assert.deepEqual(current, before, scenario.name)
    }
  } finally {
    writeFileSync(path(id), originalBytes)
  }
  assert.deepEqual(readFileSync(path(id)), originalBytes)
})

for (const condition of ['valid', 'missing', 'damaged']) {
  const label = { valid: '有效完成报告允许核对继续', missing: '缺失报告保留进程检查', damaged: '损坏报告保留进程检查' }[condition]
  test('完成前复验的存活 PID 复用，' + label, async t => {
    const { f, submit } = await historyFixture(t)
    const goal = await submit('核对完成报告与存活 PID')
    await f.state(goal.id, 'review')
    const completed = await f.run('finish', goal.id)
    await f.stop()
    const reportPath = join(goal.runtime, 'checks', completed.lastRealTest.id + '.json')
    const originalBytes = readFileSync(reportPath)
    const report = { ...JSON.parse(originalBytes), workerPid: process.pid }
    const store = new GoalStore(f.home)
    // The test process stands in for an unrelated process that reused the saved worker PID.
    store.change(goal.id, current => {
      current.state = 'blocked'
      current.inFlight = { id: report.id, phase: 'check', at: report.startedAt, report: reportPath, workerPid: process.pid }
    })
    const saved = structuredClone(store.get(goal.id))
    const savedBytes = readFileSync(f.file)
    try {
      if (condition === 'missing') unlinkSync(reportPath)
      else writeFileSync(reportPath, condition === 'damaged' ? '{' : JSON.stringify(report))
      if (condition !== 'valid') {
        assert.throws(() => store.control(goal.id, 'resume', '核对存活进程与本次报告'), /工作进程仍在退出/)
        assert.deepEqual(store.get(goal.id), saved)
        assert.deepEqual(readFileSync(f.file), savedBytes)
        return
      }
      const resumed = store.control(goal.id, 'resume', '本次报告已完成，当前 PID 属于其他进程')
      assert.equal(resumed.inFlight, null)
      assert.equal(resumed.state, 'running')
      assert.equal(resumed.lastRealTest.id, report.id)
      assert.equal(resumed.lastRealTest.purpose, 'finish')
      assert.equal(resumed.lastRealTest.workerPid, process.pid)
      assert.equal(resumed.lastRealTest.workspaceHash, undefined)
      const record = resumed.errors.find(error => error.action === 'reconciled' && error.attemptId === report.id)
      assert.equal(record.check.purpose, 'finish')
      assert.equal(record.check.workerPid, process.pid)
      assert.equal(record.check.passed, true)
      assert.equal(record.afterStep, completed.checkpoints.length)
      assert.deepEqual(resumed.checkpoints, completed.checkpoints)
      assert.equal(f.requests.length, 1)
      assert.equal(process.kill(process.pid, 0), true)
    } finally {
      writeFileSync(reportPath, originalBytes)
    }
  })
}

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

test('重新规划清理已核对的读取与待检索，恢复事件保留原任务和请求', async t => {
  const { f, store, initial, task, check } = await pendingReportFixture(t)
  const requests = { readFiles: ['old.txt'], readChecks: [check.id], listChecks: {}, search: 'old artifact' }
  store.change(initial.id, goal => {
    goal.inFlight.readRequests = requests
    goal.plan.needsReplan = true
  })
  const resumed = store.control(initial.id, 'resume', '旧工具已退出，已核对原要求，按整体补充重新规划')
  assert.equal(resumed.plan.stage, 'planning')
  assert.equal(resumed.plan.cycle, 2)
  assert.deepEqual(resumed.readFiles, [])
  for (const field of ['readChecks', 'listChecks', 'pendingSearch', 'search']) assert.equal(resumed[field], undefined)
  const reconciled = resumed.errors.find(error => error.action === 'reconciled')
  assert.deepEqual(reconciled.readRequests, requests)
  assert.deepEqual(reconciled.task, task)
  assert.equal(reconciled.cycle, 1)
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 10)
})

test('旧中断记录没有读取快照时沿用已有请求，核对不添加待检索字段', async t => {
  const { store, initial } = await pendingReportFixture(t)
  const search = { query: 'check', offset: 0, mode: 'files', matches: [{ path: 'check.mjs' }], skipped: 0, truncated: false }
  store.change(initial.id, goal => {
    goal.readFiles = ['check.mjs']
    goal.readChecks = [initial.lastRealTest.id]
    goal.listChecks = {}
    goal.search = search
  })
  const resumed = store.control(initial.id, 'resume', '按旧版请求继续核对已有材料')
  assert.deepEqual(resumed.readFiles, ['check.mjs'])
  assert.deepEqual(resumed.readChecks, [initial.lastRealTest.id])
  assert.deepEqual(resumed.listChecks, {})
  assert.deepEqual(resumed.search, search)
  assert.equal(resumed.pendingSearch, undefined)
  assert.ok(resumed.errors.every(error => !error.readRequests))
})

test('读取快照、待检索和已核对请求使用格式10，普通代码记录沿用原格式', async t => {
  const { f, submit } = await historyFixture(t)
  const submitted = await submit('核对读取请求格式')
  const initial = await f.state(submitted.id, 'review')
  await f.stop()
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 3)
  const store = new GoalStore(f.home)
  store.change(initial.id, goal => { goal.pendingSearch = 'check' })
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 10)
  assert.equal(new GoalStore(f.home).get(initial.id).pendingSearch, 'check')
  const requests = { readFiles: ['check.mjs'], readChecks: [] }
  store.change(initial.id, goal => {
    delete goal.pendingSearch
    goal.state = 'paused'
    goal.inFlight = { id: randomUUID(), sessionId: goal.session.id, answered: true, readRequests: requests }
  })
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 10)
  const resumed = store.control(initial.id, 'resume', '已核对中断前的读取请求，继续读取文件')
  const reconciled = resumed.errors.find(error => error.action === 'reconciled')
  assert.deepEqual(reconciled.readRequests, requests)
  assert.deepEqual(reconciled.session, initial.session)
  assert.equal(reconciled.task, undefined)
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 10)
})

test('暂停的待检索请求跨后台重启保留，手工继续后读取当前工作树并清理', async t => {
  const { f, submit } = await historyFixture(t)
  const submitted = await submit('跨重启保留待检索')
  const initial = await f.state(submitted.id, 'review')
  await f.stop()
  const search = { query: 'real history', path: 'check.mjs' }
  const store = new GoalStore(f.home)
  store.change(initial.id, goal => {
    goal.state = 'paused'
    goal.pendingSearch = search
  })
  await f.run('start')
  const paused = await f.run('status', initial.id)
  assert.equal(paused.state, 'paused')
  assert.deepEqual(paused.pendingSearch, search)
  assert.equal(f.requests.length, 1)
  await f.stop()
  await f.run('start')
  assert.deepEqual((await f.run('status', initial.id)).pendingSearch, search)
  await f.run('resume', initial.id)
  const result = await f.state(initial.id, 'review')
  assert.equal(f.requests.length, 2)
  assert.equal(f.requests[1].input.code.search.query, search.query)
  assert.deepEqual(f.requests[1].input.code.search.matches, [{ path: 'check.mjs', line: 1, text: "console.log('real history check')" }])
  assert.equal(result.pendingSearch, undefined)
  assert.equal(result.lastRealTest.passed, true)
})

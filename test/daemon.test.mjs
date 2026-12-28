import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs'
import test from 'node:test'
import { fixture, waitForExit } from './support.mjs'
import { saveJson } from '../src/persistence.mjs'

function checkResult(goal, submitted, expectedPids) {
  assert.equal(goal.id, submitted.id)
  assert.equal(goal.state, 'completed')
  assert.deepEqual(goal.checkpoints.map(step => step.number), [1, 2])
  assert.deepEqual(goal.checkpoints.map(step => step.pid), expectedPids)
  const [capture, digest] = goal.checkpoints
  const input = { title: submitted.title, criteria: submitted.criteria }
  assert.equal(capture.kind, 'capture')
  assert.deepEqual(capture.result, input)
  assert.equal(digest.kind, 'sha256')
  assert.equal(digest.result, createHash('sha256').update(JSON.stringify(input)).digest('hex'))
}

test('提交客户端退出后后台完成两步，新客户端读到同一目标和结果', async t => {
  const f = fixture(t)
  const { pid } = await f.run('start')
  const goal = await f.run('submit', '离线期间执行', '--criteria', '能核对输入摘要', '--step-ms', '1000')
  const clientExited = Date.now()
  assert.deepEqual(goal.checkpoints, [])
  // No CLI runs between submission and the committed result. This observer reads only the file.
  await f.waitForSteps(goal.id, 2)
  const result = await f.run('status', goal.id)
  checkResult(result, goal, [pid, pid])
  assert.ok(result.checkpoints.every(step => Date.parse(step.at) >= clientExited))
  assert.deepEqual(await f.run('list'), [
    { id: goal.id, title: goal.title, state: 'completed', completedSteps: 2, needsAttention: false }
  ])
  t.diagnostic(`goal=${goal.id} daemon=${pid} submit CLI exited=${new Date(clientExited).toISOString()} steps=${result.checkpoints.map(s => s.at).join(', ')}`)
  await f.stop()
  await f.run('start')
  assert.deepEqual(await f.run('status', goal.id), result)
})

test('强制终止后台后接着写第二步，已暂停目标保留检查点直至手动继续', async t => {
  const f = fixture(t)
  const original = await f.run('start')
  const paused = await f.run('submit', '保留暂停', '--criteria', '继续前进度固定', '--step-ms', '1200')
  await f.waitForSteps(paused.id, 1)
  const pausedAt = await f.run('pause', paused.id)
  assert.equal(pausedAt.state, 'paused')
  assert.equal(pausedAt.checkpoints.length, 1)

  const active = await f.run('submit', '断点接续', '--criteria', '第一步结果和时间戳保留', '--step-ms', '1200')
  const beforeKill = await f.waitForSteps(active.id, 1)
  assert.equal(beforeKill.state, 'running')
  process.kill(original.pid, 'SIGKILL')
  await waitForExit(original.pid)
  await assert.rejects(f.run('status'), { code: 1, stderr: /后台未启动/ })
  assert.deepEqual(f.onDisk(active.id), beforeKill)
  assert.deepEqual(f.onDisk(paused.id), pausedAt)

  const restarted = await f.run('start')
  assert.notEqual(restarted.pid, original.pid)
  await f.waitForSteps(active.id, 2)
  const recovered = await f.run('status', active.id)
  checkResult(recovered, active, [original.pid, restarted.pid])
  assert.deepEqual(recovered.checkpoints[0], beforeKill.checkpoints[0])
  assert.deepEqual(await f.run('status', paused.id), pausedAt)

  const resumed = await f.run('resume', paused.id)
  assert.equal(resumed.state, 'running')
  assert.deepEqual(resumed.checkpoints, pausedAt.checkpoints)
  await f.waitForSteps(paused.id, 2)
  const finished = await f.run('status', paused.id)
  checkResult(finished, paused, [original.pid, restarted.pid])
  assert.deepEqual(finished.checkpoints[0], pausedAt.checkpoints[0])
  t.diagnostic(`SIGKILL pid=${original.pid} restart pid=${restarted.pid} goal=${active.id} checkpoint PIDs=${recovered.checkpoints.map(s => s.pid)}`)
  t.diagnostic(`paused goal=${paused.id} before kill=paused/1 after restart=paused/1 after resume=${finished.state}/${finished.checkpoints.length}`)
})

test('同时启动共享一个后台，排队、暂停和非法命令保留正确状态', async t => {
  const f = fixture(t)
  await assert.rejects(f.run('list'), { code: 1, stderr: /后台未启动/ })
  const starts = await Promise.all([f.run('start'), f.run('start'), f.run('start')])
  assert.equal(new Set(starts.map(info => info.pid)).size, 1)
  assert.deepEqual(await f.run('status'), starts[0])
  await assert.rejects(f.run('submit', '缺少条件'), { code: 1, stderr: /验收条件/ })
  await assert.rejects(f.run('submit', '无效间隔', '--criteria', '检查', '--step-ms', '0'), { code: 1, stderr: /毫秒/ })
  await assert.rejects(f.run('pause', 'missing-id'), { code: 1, stderr: /目标不存在/ })
  assert.deepEqual(await f.run('list'), [])

  const first = await f.run('submit', '先执行', '--criteria', '可以暂停', '--step-ms', '60000')
  const next = await f.run('submit', '等候执行', '--criteria', '轮到后自动完成', '--step-ms', '400')
  assert.equal(first.state, 'running')
  assert.equal(next.state, 'queued')
  assert.equal((await f.run('pause', next.id)).state, 'paused')
  assert.equal((await f.run('resume', next.id)).state, 'queued')
  const held = await f.run('pause', first.id)
  assert.deepEqual(await f.run('pause', first.id), held)
  await f.waitForSteps(next.id, 2)
  checkResult(await f.run('status', next.id), next, [starts[0].pid, starts[0].pid])
  await assert.rejects(f.run('resume', next.id), { code: 1, stderr: /已完成/ })
  assert.deepEqual(await f.run('status', first.id), held)
})

test('写盘失败无法提交目标，损坏的存档阻止启动并保留原文', async t => {
  const f = fixture(t)
  await f.run('start')
  const temporary = f.file + '.tmp'
  mkdirSync(temporary)
  await assert.rejects(f.run('submit', '无法保存', '--criteria', '检查错误'), { code: 1, stderr: /goals\.json\.tmp/ })
  assert.deepEqual(await f.run('list'), [])
  rmdirSync(temporary)
  const goal = await f.run('submit', '可保存', '--criteria', '能重新打开', '--step-ms', '60000')
  const paused = await f.run('pause', goal.id)
  await f.stop()

  const saved = readFileSync(f.file)
  writeFileSync(f.file, '{"schema":')
  await assert.rejects(f.run('start'), { code: 1, stderr: /goals\.json/ })
  assert.equal(readFileSync(f.file, 'utf8'), '{"schema":')
  writeFileSync(f.file, saved)
  await f.run('start')
  assert.deepEqual(await f.run('status', goal.id), paused)
})

test('Windows 读者短暂占用存档时，原子替换等待锁释放后保存成功', async t => {
  const f = fixture(t)
  writeFileSync(f.file, '{"schema":1,"goals":[]}')
  const script = "$f=[System.IO.File]::Open($env:XUCHENG_LOCK_FILE,'Open','Read','ReadWrite'); [Console]::WriteLine('locked'); Start-Sleep -Milliseconds 300; $f.Dispose()"
  const reader = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true, env: { ...process.env, XUCHENG_LOCK_FILE: f.file }, stdio: ['ignore', 'pipe', 'pipe']
  })
  const exited = once(reader, 'exit')
  const [data] = await once(reader.stdout, 'data')
  assert.match(data.toString(), /locked/)
  const start = Date.now()
  saveJson(f.file, { schema: 1, goals: [], savedAfterReader: true })
  assert.ok(Date.now() - start >= 150)
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).savedAfterReader, true)
  await exited
})

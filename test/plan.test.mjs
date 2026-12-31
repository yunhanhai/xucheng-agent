import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { checkExecution, pastTaskExecutions, planBrief, restartPlan, taskExecution } from '../src/plan.mjs'
import { problem, progress, reply, service } from './model-support.mjs'
import { until, waitForExit } from './support.mjs'

const tasks = [
  { title: '整理单价', description: '说明商品单价的单位' },
  { title: '计算合计', description: '根据单价和件数计算合计' }
]

function replyWithUsage(res, value, promptTokens) {
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify({
    choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(value) } }],
    usage: { prompt_tokens: promptTokens, completion_tokens: 50, total_tokens: promptTokens + 50 }
  }))
}

test('主会话分析完成才派发，多段子任务各自接力，全部完成后主会话汇总', async t => {
  const responses = [
    { ...progress('working', '核对订单字段'), tasks: [{ title: '草案', description: '待核对' }] },
    { ...progress('done', '拆成两项', '先确定单价，再计算合计。'), tasks },
    progress('working', '确认金额精度'),
    progress('done', '单价已核对', '每件 25 元'),
    progress('working', '确认商品数量'),
    progress('done', '合计已核对', '3 件合计 75 元'),
    progress('working', '汇总两项结果'),
    progress('done', '汇总完成', '每件 25 元，3 件共 75 元。')
  ]
  const f = await service(t, (res, { input }, n) => {
    if (n === 2) {
      const plan = f.onDisk(input.goalId).plan
      assert.equal(plan.stage, 'planning')
      assert.equal(plan.tasks.length, 0)
    }
    assert.ok(n <= responses.length, '出现多余的模型请求')
    reply(res, responses[n - 1])
  })
  const goal = await f.submit('整理订单', '--plan', '--rounds', '1', '--context-tokens', '244000')
  const done = await f.state(goal.id, 'completed')
  assert.equal(done.plan.stage, 'done')
  assert.deepEqual(done.plan.tasks.map(({ title, description }) => ({ title, description })), tasks)
  assert.deepEqual(done.plan.tasks.map(task => task.state), ['done', 'done'])
  const [first, second] = done.plan.tasks
  assert.ok(first.id && second.id && first.id !== second.id)
  const inputs = f.requests.map(call => call.input)
  assert.deepEqual(inputs.map(input => input.plan.stage), [
    'planning', 'planning', 'executing', 'executing', 'executing', 'executing', 'summarizing', 'summarizing'
  ])
  assert.deepEqual(inputs.slice(2, 6).map(input => input.plan.task.id), [first.id, first.id, second.id, second.id])
  assert.equal(new Set(inputs.map(input => input.session.id)).size, responses.length)
  assert.deepEqual(inputs.map(input => input.session.number), [1, 2, 3, 4, 5, 6, 7, 8])
  for (const { input, messages } of f.requests) {
    assert.equal(input.goalId, goal.id)
    assert.deepEqual(messages.map(message => message.role), ['system', 'user'])
    if (input.plan.stage !== 'planning') {
      assert.deepEqual(input.plan.tasks.map(task => task.description), tasks.map(task => task.description))
      assert.ok(input.plan.tasks.every(task => task.revision === 0))
    }
  }
  for (const i of [1, 3, 5, 7]) assert.equal(inputs[i].lastProgress.summary, responses[i - 1].summary)
  assert.match(JSON.stringify(inputs[6]), /每件 25 元/)
  assert.match(JSON.stringify(inputs[6]), /3 件合计 75 元/)
  assert.equal(done.checkpoints.at(-1).result.answer, responses.at(-1).answer)
})

test('任务执行记录按当前修订与完成时点关联，兼容旧步骤并保留真实命令结果', async () => {
  const { taskExecution } = await import('../src/plan.mjs')
  assert.equal(typeof taskExecution, 'function')
  const testCmd = ['node', 'verify.mjs']
  const tool = ['node', 'build.mjs']
  const task = { id: 'current', revision: 1, completedStep: 5 }
  const checkpoint = (number, assignment, editedFiles, check) => ({
    number, kind: 'model', input: { plan: { stage: 'executing', task: assignment } }, editedFiles, check,
    result: { summary: '模型称已测试', edits: [{ path: 'claimed.mjs' }], runTest: true }
  })
  const goal = { testCmd, checkpoints: [
    checkpoint(1, { id: task.id, revision: 0 }, ['old.mjs'], { id: 'old-check', passed: true, exitCode: 0, reason: null }),
    checkpoint(2, { id: 'other', revision: 1 }, ['unrelated.mjs'], { id: 'other-check', passed: true, exitCode: 0, reason: null }),
    checkpoint(3, task, ['current.mjs'], { id: 'failed', passed: false, exitCode: 2, reason: null }),
    checkpoint(4, task, ['helper.mjs', 'current.mjs'], { id: 'built', passed: true, exitCode: 0, reason: null, purpose: 'tool', argv: tool }),
    checkpoint(5, task),
    checkpoint(6, task, ['later.mjs'], { id: 'later-check', passed: true, exitCode: 0, reason: null })
  ] }
  const before = structuredClone(goal)
  const execution = taskExecution(goal, task)
  assert.deepEqual(execution.editedFiles.toSorted(), ['current.mjs', 'helper.mjs'])
  assert.equal(execution.totalFiles, 2)
  assert.equal(execution.totalChecks, 2)
  assert.deepEqual(execution.checks, [
    { id: 'failed', step: 3, passed: false, exitCode: 2, reason: null, purpose: 'model', argv: testCmd },
    { id: 'built', step: 4, passed: true, exitCode: 0, reason: null, purpose: 'tool', argv: tool }
  ])
  assert.deepEqual(goal, before)
  const legacy = { testCmd, checkpoints: [
    checkpoint(1, { id: 'legacy' }, ['legacy.mjs'], { id: 'legacy-check', passed: false, exitCode: 4, reason: null }),
    checkpoint(2, { id: 'legacy', revision: 1 }, ['newer.mjs'])
  ] }
  const old = taskExecution(legacy, { id: 'legacy' })
  assert.deepEqual(old.editedFiles, ['legacy.mjs'])
  assert.equal(old.checks[0].id, 'legacy-check')
  assert.deepEqual(old.checks[0].argv, testCmd)
  assert.deepEqual(taskExecution(legacy, { id: 'missing' }), { editedFiles: [], totalFiles: 0, checks: [], totalChecks: 0 })
})

test('已核对报告按修订与完成边界合并，报告去重时优先保留已提交步骤', async () => {
  const { taskExecution } = await import('../src/plan.mjs')
  const testCmd = ['node', 'verify.mjs']
  const tool = ['node', 'build.mjs']
  const assignment = { id: 'current', title: '实现当前任务', description: '按当前修订准备模块', revision: 1, state: 'running' }
  const task = { ...assignment, state: 'done', completedStep: 5 }
  const recovered = { id: '10000000-0000-4000-8000-000000000001', purpose: 'tool', argv: tool,
    passed: false, exitCode: null, reason: 'cancelled' }
  const committed = { id: '10000000-0000-4000-8000-000000000002', purpose: 'tool', argv: tool,
    passed: true, exitCode: 0, reason: null }
  const checkpoint = (number, task, editedFiles = [], check) => ({
    number, kind: 'model', input: { plan: { stage: 'executing', cycle: 2, task } }, editedFiles, check,
    result: progress('working', '已记录第 ' + number + ' 步')
  })
  const reconciled = (check, task = assignment, afterStep = 2, editedFiles = []) => ({
    action: 'reconciled', sessionId: 'recovered-session', cycle: 2, task, afterStep, attemptId: check.id, check, editedFiles
  })
  const goal = {
    testCmd, plan: { stage: 'summarizing', cycle: 2, tasks: [task] },
    checkpoints: [
      checkpoint(1, { ...assignment, revision: 0 }, ['old.mjs']),
      checkpoint(2, assignment, ['current.mjs']),
      checkpoint(3, assignment, ['current.mjs'], committed),
      checkpoint(4, assignment, ['helper.mjs']),
      checkpoint(5, assignment),
      checkpoint(6, assignment, ['later.mjs'], { ...committed, id: '10000000-0000-4000-8000-000000000003' })
    ],
    errors: [
      reconciled(recovered, assignment, 2, ['recovered.mjs']),
      reconciled(recovered, assignment, 2, ['recovered.mjs']),
      reconciled(committed, assignment, 2, ['current.mjs']),
      reconciled({ ...recovered, id: '10000000-0000-4000-8000-000000000004' }, { ...assignment, revision: 0 }, 2, ['old-recovery.mjs']),
      reconciled({ ...recovered, id: '10000000-0000-4000-8000-000000000005' }, { ...assignment, id: 'other' }, 2, ['other.mjs']),
      reconciled({ ...recovered, id: '10000000-0000-4000-8000-000000000006' }, assignment, 5, ['after-completion.mjs']),
      { ...reconciled(recovered, assignment, 2, ['interrupted.mjs']), action: 'interrupted' },
      { action: 'reconciled', task: assignment, afterStep: 2, editedFiles: ['partial-edit.mjs'] }
    ],
    lastCommand: { ...committed, id: '10000000-0000-4000-8000-000000000007' }
  }
  const original = structuredClone(goal)
  const execution = taskExecution(goal, task)
  assert.equal(execution.totalChecks, 2)
  assert.deepEqual(execution.checks.map(check => check.id), [recovered.id, committed.id])
  assert.equal(execution.checks[0].step, null)
  assert.equal(execution.checks[0].afterStep, 2)
  assert.equal(execution.checks[0].reconciled, true)
  assert.equal(execution.checks[0].reason, 'cancelled')
  assert.equal(execution.checks[1].step, 3)
  assert.ok(!Object.hasOwn(execution.checks[1], 'reconciled'))
  assert.deepEqual(execution.editedFiles.toSorted(), ['current.mjs', 'helper.mjs', 'recovered.mjs'])
  assert.equal(execution.totalFiles, 3)
  assert.deepEqual(goal, original)
})

test('已核对报告相同完成位置按原记录顺序排列，保留最近八份和完整总数', async () => {
  const { taskExecution } = await import('../src/plan.mjs')
  const task = { id: 'history', title: '核对历史命令', description: '保留所有已核对命令的顺序', revision: 0, state: 'running' }
  const testCmd = ['node', 'verify.mjs']
  const errors = Array.from({ length: 10 }, (_, index) => {
    const id = '20000000-0000-4000-8000-' + String(10 - index).padStart(12, '0')
    return { action: 'reconciled', task, cycle: 1, afterStep: 1, attemptId: id, editedFiles: ['prepared-' + index + '.mjs'],
      check: { id, passed: false, exitCode: null, reason: 'cancelled', purpose: 'model', argv: testCmd } }
  })
  const goal = { testCmd, plan: { stage: 'executing', cycle: 1, tasks: [task] }, errors,
    checkpoints: [{ number: 1, input: { plan: { stage: 'planning', cycle: 1 } }, result: progress('done', '已安排', '核对历史命令') }] }
  const original = structuredClone(goal)
  const execution = taskExecution(goal, task)
  assert.equal(execution.totalChecks, 10)
  assert.equal(execution.checks.length, 8)
  assert.deepEqual(execution.checks.map(check => check.id), errors.slice(2).map(error => error.check.id))
  assert.ok(execution.checks.every(check => check.step === null && check.reconciled && check.afterStep === 1))
  assert.equal(execution.totalFiles, 10)
  assert.deepEqual(goal, original)
})

test('运行中修改守护和子任务，丢弃旧答复，暂停重启后只继续未完成的任务', async t => {
  let firstRequest, secondRequest
  const f = await service(t, (res, { input }, n) => {
    switch (n) {
      case 1: return replyWithUsage(res, progress('working', '已检查字段'), 244100)
      case 2: return reply(res, { ...progress('done', '分工完成', '核对订单'), tasks })
      case 3: firstRequest = res; return
      case 4: return replyWithUsage(res, progress('working', '按新单位核对'), 2100)
      case 5: return reply(res, progress('done', '单价已换算', '每件 150 分'))
      case 6: secondRequest = res; return
      case 7: return reply(res, progress('done', '已核对两件', '两件 300 分'))
      case 8: return reply(res, progress('done', '汇总完成', '两件合计 300 分'))
      default: assert.fail('出现多余的模型请求：' + input.plan.stage)
    }
  })
  const goal = await f.submit('按要求核对订单', '--plan')
  assert.equal(goal.rounds, 100)
  assert.equal(goal.contextTokens, 244000)
  await until('第一个子任务请求到达', () => firstRequest)
  const active = f.onDisk(goal.id)
  const [first, second] = active.plan.tasks
  assert.equal(first.state, 'running')
  assert.equal(second.state, 'pending')
  assert.notEqual(f.requests[0].input.session.id, f.requests[1].input.session.id)
  assert.equal(f.requests[2].input.plan.task.id, first.id)
  await f.run('guards', goal.id, '--rounds', '2', '--context-tokens', '2000')
  await f.run('edit-task', goal.id, second.id, '--title', '两件合计', '--description', '只计算两件')
  await f.run('edit-task', goal.id, first.id, '--title', '换算单价', '--description', '以分为单位')
  const revised = await f.run('status', goal.id)
  assert.equal(revised.rounds, 2)
  assert.equal(revised.contextTokens, 2000)
  assert.deepEqual(revised.plan.tasks.map(task => task.title), ['换算单价', '两件合计'])
  reply(firstRequest, progress('done', '过时的答复', '仍以元为单位'))
  await until('修改后的第二项已开始', () => secondRequest)
  const [, , , changed, handoff, next] = f.requests.map(call => call.input)
  assert.equal(changed.plan.task.id, first.id)
  assert.equal(changed.plan.task.description, '以分为单位')
  assert.notEqual(handoff.session.id, changed.session.id)
  assert.equal(handoff.plan.task.id, first.id)
  assert.equal(handoff.lastProgress.summary, '按新单位核对')
  assert.equal(next.plan.task.id, second.id)
  assert.equal(next.plan.task.description, '只计算两件')
  assert.deepEqual(f.requests[5].messages.map(message => message.role), ['system', 'user'])
  await assert.rejects(f.run('edit-task', goal.id, first.id, '--title', '覆盖已完成项', '--description', '重算'), { code: 1 })
  const paused = await f.run('pause', goal.id)
  assert.equal(paused.state, 'paused')
  assert.deepEqual(paused.plan.tasks.map(task => task.state), ['done', 'running'])
  assert.equal(paused.plan.tasks[0].title, '换算单价')
  assert.doesNotMatch(JSON.stringify(paused.checkpoints), /过时的答复|仍以元为单位/)
  await f.stop()
  await f.run('start')
  assert.deepEqual(await f.run('status', goal.id), paused)
  await assert.rejects(f.run('resume', goal.id), { code: 1, stderr: /核对/ })
  assert.equal(f.requests.length, 6)
  await f.run('resume', goal.id, '--checked', '第二项没有收到结果，可以继续')
  const done = await f.state(goal.id, 'completed')
  assert.equal(f.requests.length, 8)
  const resumed = f.requests[6].input
  assert.equal(resumed.plan.task.id, second.id)
  assert.equal(resumed.plan.task.title, '两件合计')
  assert.notEqual(resumed.session.id, next.session.id)
  assert.equal(f.requests[7].input.plan.stage, 'summarizing')
  assert.deepEqual(f.requests[7].input.plan.tasks.map(task => task.description), ['以分为单位', '只计算两件'])
  assert.equal(done.plan.stage, 'done')
  assert.deepEqual(done.plan.tasks.map(task => task.state), ['done', 'done'])
})

test('前项的长答复超过交接预算时沿用摘要，原文留在检查点，后项和汇总继续执行', async t => {
  const answer = '逐项核对商品价格。'.repeat(600) + '单价 25 元'
  const f = await service(t, (res, { input }, n) => {
    if (n === 1) return reply(res, { ...progress('done', '价格均以元计，先核对单价再计算合计', '按两项核对'), tasks })
    if (n === 2) return reply(res, progress('done', '商品单价为 25 元', answer))
    if (n === 3) return reply(res, progress('working', '核对件数'))
    assert.ok(n <= 5)
    reply(res, progress('done', input.plan.stage, '两件合计 50 元'))
  })
  const goal = await f.submit('核对两件商品的金额', '--plan', '--context-tokens', '2400')
  const done = await f.state(goal.id, 'completed')
  assert.equal(done.checkpoints[1].result.answer, answer)
  const [first, second, summary] = f.requests.slice(2).map(call => call.input)
  assert.equal(first.session.id, second.session.id)
  assert.equal(summary.plan.stage, 'summarizing')
  for (const input of [first, second, summary]) {
    assert.equal(input.plan.tasks[0].summary, '商品单价为 25 元')
    assert.equal(input.plan.summary, '价格均以元计，先核对单价再计算合计')
    assert.ok(!JSON.stringify(input).includes(answer))
  }
  assert.equal(summary.plan.tasks[1].result, '两件合计 50 元')
})

test('规划中补充与执行中追问立即替换旧请求，跨任务传递成果，完成后追问开启下一轮计划', async t => {
  let stalePlan, staleTask
  const expanded = [...tasks, { title: '核账', description: '对照最初单价和合计核账' }]
  const plan = { ...progress('done', '完成分析', '开始核对订单'), tasks }
  const f = await service(t, (res, { input }, n) => {
    switch (n) {
      case 1: stalePlan = res; return
      case 2: return reply(res, plan)
      case 3: staleTask = res; return
      case 4: return reply(res, { ...plan, tasks: expanded })
      case 5: return reply(res, progress('done', '核对单价', '单价为 125 分'))
      case 6: return reply(res, progress('done', '计算合计', '合计为 375 分'))
      case 7: return reply(res, progress('done', '核账', '数量为 3 件'))
      case 8: return reply(res, progress('done', '订单已确认', '3 件合计 375 分'))
      case 9: return reply(res, { ...plan, tasks: [{ title: '换算', description: '用元表示合计' }] })
      case 10: return reply(res, progress('done', '单位换算完成', '3.75 元'))
      case 11: return reply(res, progress('done', '新订单结果', '合计 3.75 元'))
      default: assert.fail('多余请求：' + input.plan.stage)
    }
  })
  const goal = await f.submit('核对订单', '--plan')
  await until('主会话正在等待响应', () => stalePlan)
  await f.run('note', goal.id, '单价以分为单位')
  assert.equal(f.onDisk(goal.id).notes[0].text, '单价以分为单位')
  await until('旧规划没有返回也能进入新任务', () => staleTask)
  assert.equal(f.requests[1].input.notes[0].text, '单价以分为单位')
  assert.equal(f.requests[2].input.plan.stage, 'executing')
  reply(stalePlan, { ...plan, answer: '过期安排' })
  const revised = await f.run('message', goal.id, '再加一项核账')
  assert.equal(revised.plan.stage, 'planning')
  assert.equal(revised.plan.cycle, 2)
  assert.equal(f.onDisk(goal.id).notes[1].text, '再加一项核账')
  await until('早于旧任务响应重启主会话', () => f.requests.length >= 4)
  reply(staleTask, progress('done', '旧单价', '过期结果'))
  const done = await f.state(goal.id, 'completed')
  assert.equal(f.requests.length, 8)
  const revisedPlan = f.requests[3].input
  assert.equal(revisedPlan.plan.stage, 'planning')
  assert.deepEqual(revisedPlan.notes, revised.notes)
  const audit = f.requests[6].input.plan
  assert.equal(audit.task.title, '核账')
  assert.deepEqual(audit.tasks.slice(0, 2).map(task => task.result), ['单价为 125 分', '合计为 375 分'])
  assert.doesNotMatch(JSON.stringify(done.checkpoints), /过期安排|过期结果/)
  await f.run('message', goal.id, '改用元表示合计')
  const final = await f.state(goal.id, 'completed')
  assert.equal(f.requests.length, 11)
  const reopened = f.requests[8].input
  assert.equal(reopened.plan.stage, 'planning')
  assert.equal(reopened.plan.cycle, 3)
  assert.equal(reopened.lastProgress.answer, '3 件合计 375 分')
  assert.deepEqual(reopened.notes.map(note => note.text), ['单价以分为单位', '再加一项核账', '改用元表示合计'])
  assert.deepEqual(final.checkpoints.slice(0, done.checkpoints.length), done.checkpoints)
  assert.equal(final.checkpoints.at(-1).result.answer, '合计 3.75 元')
})

test('重新规划跨段读取上次任务的真实报告，暂停后再次补充仍保留原周期', async t => {
  const command = ['node', '-e', "console.log('first build')"]
  const task = { title: '核对金额', description: '写入金额并构建。' }
  const assignment = { ...progress('done', '安排核算', '执行金额核对'), tasks: [task] }
  let held
  const f = await service(t, (res, { input }, n) => {
    if (n === 1 || n === 7) return reply(res, assignment)
    if (n === 2) return reply(res, { ...progress('working', '已准备金额'), runCommand: command,
      edits: [{ path: 'amount.txt', beforeSha256: null, text: '300' }] })
    if (n === 3 || n === 8) return reply(res, progress('done', '金额已核对', '单价和数量正确'))
    if (n === 4 || n === 9) return reply(res, progress('done', '汇总核对', '金额 300 分'))
    if (n === 5) { held = res; return }
    assert.equal(n, 6)
    const check = input.plan.previous[0].execution.checks[0]
    reply(res, { ...progress('working', '核对旧构建'), next: '核对上次构建的输出', readChecks: [check.id] })
  })
  const { repo } = orderProject(f.home, "import assert from 'node:assert/strict'\nimport { readFileSync } from 'node:fs'\n" +
    "assert.equal(readFileSync('amount.txt', 'utf8'), '300')\n")
  const goal = await f.run('submit', '计算金额', '--plan', '--executor', 'code', '--project', repo,
    '--criteria', '保留金额', '--test', '["node","verify.mjs"]', '--allow-command', JSON.stringify(command), '--rounds', '1')
  await f.state(goal.id, 'review')
  const done = await f.run('finish', goal.id)
  const first = done.plan.tasks[0]
  const report = done.lastCommand
  await f.run('message', goal.id, '保留金额并核对构建')
  await until('等待重规划首轮', () => held)
  const previousTask = f.requests[4].input.plan.previous[0]
  assert.deepEqual(previousTask, { ...first, cycle: 1, summary: '金额已核对', execution: taskExecution(done, first) })
  assert.deepEqual(previousTask.execution.editedFiles, ['amount.txt'])
  assert.deepEqual(previousTask.execution.checks.map(check => check.id), [report.id])
  await f.run('pause', goal.id)
  reply(held, assignment)
  await f.run('note', goal.id, '只读取原报告，不要重复构建')
  await f.stop()
  await f.run('start')
  await f.run('resume', goal.id, '--checked', '已确认主会话没有写入或执行命令')
  const review = await f.state(goal.id, 'review')
  const [restarted, handoff, child] = f.requests.slice(5).map(call => call.input)
  assert.equal(restarted.plan.cycle, 3)
  assert.deepEqual(restarted.plan.previous, [previousTask])
  assert.deepEqual(handoff.plan.previous, [previousTask])
  assert.equal(handoff.next, '核对上次构建的输出')
  assert.equal(handoff.code.checks[0].execution.cycle, 1)
  assert.equal(handoff.code.checks[0].execution.task.id, first.id)
  assert.equal(handoff.code.checks[0].output, 'first build')
  assert.notEqual(child.plan.task.id, first.id)
  assert.equal(child.plan.previous, undefined)
  assert.equal(child.plan.tasks[0].execution.totalChecks, 0)
  assert.deepEqual(review.checkpoints.slice(0, 4), done.checkpoints)
  assert.equal(review.workspace, done.workspace)
  assert.equal((await f.run('checks', goal.id)).checks.filter(check => check.purpose === 'tool').length, 1)
  assert.equal((await f.run('finish', goal.id)).state, 'completed')
})

test('重新规划接手进行中的任务时按新要求安排下一步，保留实际编辑和旧进度', async t => {
  const stale = '接着运行旧构建'
  const f = await service(t, (res, _, n) => {
    if (n === 1) return reply(res, { ...progress('done', '安排两项', '先做第一项'), tasks })
    if (n === 2) return reply(res, { ...progress('working', '已准备文件'), next: stale,
      edits: [{ path: 'draft.mjs', beforeSha256: null, text: 'export const price = 25' }] })
    if (n === 3) return problem(res, 403, 'denied', '服务暂时不可用')
    assert.equal(n, 4)
    reply(res, progress('blocked', '待用户确认新要求'))
  })
  const { repo } = orderProject(f.home, '')
  const goal = await f.run('submit', '先准备后构建', '--executor', 'code', '--project', repo, '--plan',
    '--criteria', '核对单价', '--test', '["node","verify.mjs"]', '--rounds', '1')
  const blocked = await f.state(goal.id, 'blocked')
  await f.run('message', goal.id, '取消旧构建，重新评估其余需求')
  await f.state(goal.id, 'blocked')
  const current = f.requests[3].input
  assert.equal(current.lastProgress.next, stale)
  assert.match(current.next, /最新要求.*规划/)
  assert.deepEqual(current.plan.previous.map(task => task.state), ['running', 'pending'])
  assert.equal(current.plan.previous[0].id, blocked.plan.tasks[0].id)
  assert.deepEqual(current.plan.previous[0].execution.editedFiles, ['draft.mjs'])
  assert.equal(current.plan.previous[1].execution.totalFiles, 0)
})

test('重新规划仅带入原修订的已核对执行，旧条目没有 ID 时保留已知要求', () => {
  const task = { ...tasks[0], id: 'price', revision: 1, state: 'running' }
  const check = { id: 'actual', purpose: 'tool', passed: false, exitCode: null, reason: 'cancelled', argv: ['node', 'build'] }
  const verified = { action: 'reconciled', task, cycle: 1, afterStep: 1, attemptId: check.id, check,
    editedFiles: ['confirmed.mjs'], editStates: [{ state: 'after', applied: true }] }
  const goal = { plan: { stage: 'executing', cycle: 1, tasks: [task] }, errors: [verified,
    { ...verified, cycle: 2, editedFiles: ['other-cycle.mjs'] },
    { ...verified, task: { ...task, revision: 0 }, editedFiles: ['obsolete.mjs'] }],
    checkpoints: [{ number: 1, input: { plan: { task }, session: { cycle: 2 } }, check: { id: 'other' } }] }
  restartPlan(goal)
  const prior = planBrief(goal).previous[0]
  assert.equal(prior.revision, 1)
  assert.deepEqual(prior.execution.editedFiles, ['confirmed.mjs'])
  assert.deepEqual(prior.execution.checks, [{ ...check, step: null, afterStep: 1, reconciled: true }])
  const legacy = [{ title: task.title, description: task.description, revision: 1, state: 'running' }]
  goal.plan.previous = structuredClone(legacy)
  restartPlan(goal)
  assert.deepEqual(planBrief(goal).previous, legacy)
})

test('桌面从已派发的历史修订恢复执行记录，包含仅在中断后核对的任务', () => {
  const task = { ...tasks[0], id: 'old', revision: 1 }
  const interrupted = { ...task, id: 'interrupted' }
  const current = { ...task, id: 'current' }
  const check = { id: 'test', passed: true, exitCode: 0, reason: null }
  const goal = { testCmd: ['node', 'check'], plan: { cycle: 3, tasks: [current] }, checkpoints: [
    { number: 1, input: { plan: { task: { ...task, revision: 0 } } }, editedFiles: ['obsolete.mjs'] },
    { number: 2, input: { plan: { task, cycle: 1 } }, editedFiles: ['price.mjs'], check },
    { number: 3, input: { plan: { task: current, cycle: 3 } }, editedFiles: ['discount.mjs'] }
  ], errors: [
    { action: 'reconciled', task: interrupted, session: { cycle: 2 }, afterStep: 2, attemptId: 'build',
      check: { ...check, id: 'build', purpose: 'tool', argv: ['node', 'build'] } },
    { action: 'interrupted', task: { ...task, revision: 0 }, session: { cycle: 1 } }
  ] }
  const original = structuredClone(goal)
  const history = pastTaskExecutions(goal)
  assert.deepEqual(Object.keys(history), ['old', 'interrupted'])
  assert.equal(history.old.revision, 1)
  assert.equal(history.old.cycle, 1)
  assert.deepEqual(history.old.execution.editedFiles, ['price.mjs'])
  assert.deepEqual(history.old.execution.checks, [{ ...check, step: 2, purpose: 'model', argv: goal.testCmd }])
  assert.equal(history.interrupted.cycle, 2)
  assert.equal(history.interrupted.execution.checks[0].id, 'build')
  assert.equal(history.interrupted.execution.checks[0].reconciled, true)
  assert.deepEqual(goal, original)
})

test('空计划或计划中任一无效条目阻止整批派发', async t => {
  const invalid = [[], [tasks[0], { title: '  ', description: '缺少标题' }]]
  const f = await service(t, (res, call, n) => {
    reply(res, { ...progress('done', '声称规划完毕', '准备派发'), tasks: invalid[n - 1] })
  })
  for (const entries of invalid) {
    const goal = await f.submit('无效条目检查 ' + entries.length, '--plan', '--retries', '0')
    const blocked = await f.state(goal.id, 'blocked')
    assert.equal(blocked.plan.stage, 'planning')
    assert.deepEqual(blocked.plan.tasks, [])
    assert.ok(blocked.errors.length)
  }
  assert.deepEqual(f.requests.map(call => call.input.plan.stage), ['planning', 'planning'])
})

function orderProject(home, verify) {
  const repo = join(home, 'source')
  mkdirSync(repo)
  writeFileSync(join(repo, 'verify.mjs'), verify)
  const git = (...args) => execFileSync('git', args, { cwd: repo, windowsHide: true })
  git('init', '-q')
  git('config', 'core.autocrlf', 'false')
  git('add', 'verify.mjs')
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base')
  return { repo, git }
}

test('代码计划共用工作树，仅子任务可写，拒绝旧指令产生的修改，汇总后整体验收', async t => {
  const price = 'export const price = 150\n'
  const source = price + 'export const total = count => price * count\n'
  const verify = "import { total } from './order.mjs'\nif (total(2) !== 300) process.exit(1)\nconsole.log('verified 300')\n"
  const plan = { ...progress('done', '分析完成', '核对单价和合计'), tasks }
  const forbidden = [{ path: 'main.txt', beforeSha256: null, text: '主会话越权写入' }]
  const read = path => ({ ...progress('working', '读取 ' + path), readFiles: [path] })
  let staleRequest
  const f = await service(t, (res, { input }, n) => {
    switch (n) {
      case 1: return reply(res, { ...plan, edits: forbidden })
      case 2: return reply(res, read('verify.mjs'))
      case 3:
        assert.equal(input.code.contents.find(file => file.path === 'verify.mjs').text, verify)
        return reply(res, plan)
      case 4: staleRequest = res; return
      case 5:
        assert.equal(input.plan.task.description, '导出单价 150 分')
        return reply(res, { ...progress('done', '导出单价', '已完成单价'),
          edits: [{ path: 'order.mjs', beforeSha256: null, text: price }] })
      case 6: return reply(res, read('order.mjs'))
      case 7: {
        const file = input.code.contents.find(file => file.path === 'order.mjs')
        assert.equal(file.text, price)
        return reply(res, { ...progress('done', '增加合计', '已完成合计'),
          edits: [{ path: file.path, beforeSha256: file.sha256, text: source }] })
      }
      case 8: return reply(res, { ...progress('done', '汇总', '完成'), edits: forbidden })
      case 9: return reply(res, progress('done', '汇总', '等待整体验收'))
      default: assert.fail('出现多余的模型请求：' + input.plan.stage)
    }
  })
  const { repo, git } = orderProject(f.home, verify)
  const goal = await f.run('submit', '实现订单合计', '--executor', 'code', '--plan', '--project', repo,
    '--criteria', '核对两件商品的合计', '--test', '["node","verify.mjs"]', '--retries', '0')
  const planning = await f.state(goal.id, 'blocked')
  assert.equal(planning.plan.stage, 'planning')
  assert.deepEqual(planning.plan.tasks, [])
  assert.equal(existsSync(join(goal.workspace, 'main.txt')), false)
  await f.run('resume', goal.id)
  await until('旧指令请求到达', () => staleRequest)
  const first = f.onDisk(goal.id).plan.tasks[0]
  await f.run('edit-task', goal.id, first.id, '--title', '单价', '--description', '导出单价 150 分')
  reply(staleRequest, { ...progress('done', '过时的编辑', '旧结果'),
    edits: [{ path: 'stale.txt', beforeSha256: null, text: '不应写入' }] })
  const summary = await f.state(goal.id, 'blocked')
  assert.equal(summary.plan.stage, 'summarizing')
  assert.deepEqual(summary.plan.tasks.map(task => task.state), ['done', 'done'])
  assert.equal(readFileSync(join(goal.workspace, 'order.mjs'), 'utf8'), source)
  for (const file of ['main.txt', 'stale.txt']) assert.equal(existsSync(join(goal.workspace, file)), false)
  assert.equal(summary.lastRealTest, null)
  await f.run('resume', goal.id)
  const review = await f.state(goal.id, 'review')
  assert.equal(review.plan.stage, 'done')
  assert.equal(review.lastRealTest.exitCode, 0)
  assert.match(review.lastRealTest.output, /verified 300/)
  assert.equal((await f.run('checks', goal.id)).checks.length, 1)
  assert.deepEqual(f.requests.map(call => call.input.plan.stage), [
    'planning', 'planning', 'planning', 'executing', 'executing', 'executing', 'executing', 'summarizing', 'summarizing'
  ])
  assert.ok(f.requests.every(call => call.input.workspace.path === goal.workspace))
  assert.equal(git('status', '--porcelain').toString(), '')
})

test('已核对报告绑定派发时的旧修订，在途更新后不计入新任务记录', async t => {
  const initial = { title: '登记旧要求', description: '写入 old.txt，保存 old requirement，并核对准备工具。' }
  const updated = { title: '登记新要求', description: '保留旧文件，写入 new.txt 并保存 new requirement。' }
  const slow = ['node', '-e', "const fs = require('node:fs'); fs.writeFileSync('old.txt', 'old requirement'); fs.writeFileSync('tool.pid', String(process.pid)); setInterval(() => {}, 1000)"]
  let resumedRequest, directoryRequest, evidenceRequest
  const f = await service(t, (res, _, number) => {
    if (number === 1) return reply(res, { ...progress('done', '安排登记任务', '保存旧要求对应的文件'), tasks: [initial] })
    if (number === 2) return reply(res, { ...progress('working', '保存旧要求并执行工具'), runCommand: slow,
      readFiles: ['old.txt'], listChecks: true, search: { query: 'old requirement', path: 'old.txt' } })
    if (number === 3) { resumedRequest = res; return }
    if (number === 4) { directoryRequest = res; return }
    if (number === 5) { evidenceRequest = res; return }
    if (number === 6) return reply(res, progress('done', '汇总新修订的登记结果', '保留旧文件，新的登记文件已完成'))
    assert.equal(number, 7)
    reply(res, { ...progress('done', '独立核对修订后的登记文件', '新旧登记文件与实际验收一致'),
      review: { verdict: 'pass', scenario: '旧工具运行期间将任务更新为写入新文件', expected: '保留旧登记并完成新登记',
        actual: 'old.txt 与 new.txt 内容符合要求，自动验收通过', impact: '两份登记内容均可继续读取', paths: ['old.txt', 'new.txt'] } })
  })
  const verify = "import assert from 'node:assert/strict'\nimport { readFileSync } from 'node:fs'\nassert.equal(readFileSync('old.txt', 'utf8'), 'old requirement')\nassert.equal(readFileSync('new.txt', 'utf8'), 'new requirement')\nconsole.log('current revision passed')\n"
  const { repo, git } = orderProject(f.home, verify)
  writeFileSync(join(repo, '.gitignore'), 'tool.pid\n')
  git('add', '.gitignore')
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'ignore tool marker')
  const goal = await f.run('submit', '暂停核对保留派发时的修订', '--executor', 'code', '--plan', '--quality-review',
    '--project', repo, '--criteria', '保留旧文件并完成新的登记要求', '--test', '["node","verify.mjs"]',
    '--rounds', '1', '--allow-command', JSON.stringify(slow))
  const pidFile = join(goal.workspace, 'tool.pid')
  const pid = await until('旧修订工具已运行', () => existsSync(pidFile) && Number(readFileSync(pidFile, 'utf8')))
  const pending = f.onDisk(goal.id).inFlight
  const task = f.requests[1].input.plan.task
  const changed = await f.run('edit-task', goal.id, task.id, '--title', updated.title, '--description', updated.description)
  assert.equal(changed.plan.tasks[0].revision, 1)
  assert.equal(changed.inFlight.id, pending.id)
  await f.run('pause', goal.id)
  await waitForExit(pid)
  await waitForExit(pending.workerPid)
  await until('旧修订取消报告已保存', () => f.onDisk(goal.id).lastCommand?.id === pending.id && f.onDisk(goal.id).lastCommand.reason === 'cancelled')
  await f.stop()
  await f.run('start')
  const resumed = await f.run('resume', goal.id, '--checked', '旧工具已退出，保留旧文件，按新要求继续。')
  const reconciled = resumed.errors.find(error => error.action === 'reconciled')
  assert.equal(reconciled.task.revision, 0, '已核对报告应归属真正派发时的旧修订')
  assert.equal(reconciled.task.title, initial.title)
  assert.equal(reconciled.task.description, initial.description)
  assert.equal(reconciled.check.id, pending.id)
  assert.equal(reconciled.afterStep, 1)
  assert.equal(reconciled.cycle, 1)
  assert.deepEqual(reconciled.readRequests, pending.readRequests)
  assert.deepEqual(resumed.readFiles, ['old.txt'])
  assert.deepEqual(resumed.pendingSearch, { query: 'old requirement', path: 'old.txt' })
  const { input: current } = await until('恢复后的新修订请求', () => f.requests[2])
  assert.equal(current.plan.task.revision, 1)
  assert.equal(current.code.contents.find(file => file.path === 'old.txt').text, 'old requirement')
  assert.ok(current.code.checkHistory.checks.some(check => check.id === pending.id))
  assert.deepEqual(current.code.search.matches, [{ path: 'old.txt', line: 1, text: 'old requirement' }])
  assert.equal(current.plan.tasks[0].execution.totalChecks, 0)
  assert.deepEqual(current.plan.tasks[0].execution.editedFiles, [])
  reply(resumedRequest, { ...progress('working', '定位旧修订的实际报告'), listChecks: true, readFiles: ['old.txt'] })
  const { input: directory } = await until('旧修订报告目录请求', () => f.requests[3])
  const row = directory.code.checkHistory.checks.find(check => check.id === pending.id)
  assert.equal(row.execution.sessionId, pending.sessionId)
  assert.equal(row.execution.afterStep, 1)
  assert.equal(row.execution.reconciled, true)
  assert.deepEqual(row.execution.task, { id: task.id, title: initial.title, revision: 0 })
  assert.equal(directory.plan.tasks[0].execution.totalChecks, 0)
  reply(directoryRequest, { ...progress('working', '核对旧要求对应的命令正文'),
    readChecks: [row.id], readFiles: ['old.txt'], listChecks: true })
  const { input: inspected } = await until('旧修订报告正文请求', () => f.requests[4])
  const report = inspected.code.checks[0]
  assert.equal(report.reason, 'cancelled')
  assert.deepEqual(report.execution.task, { id: task.id, title: initial.title, description: initial.description, revision: 0 })
  assert.equal(inspected.plan.task.description, updated.description)
  assert.equal(inspected.plan.tasks[0].execution.totalChecks, 0)
  reply(evidenceRequest, { ...progress('done', '完成新的登记要求', '旧文件保留，新文件已写入'),
    edits: [{ path: 'new.txt', beforeSha256: null, text: 'new requirement' }] })
  await until('独立复核请求已到达', () => f.requests[6])
  const result = await f.state(goal.id, 'review')
  assert.equal(result.quality.stage, 'passed')
  assert.equal(result.plan.stage, 'done')
  assert.equal(f.requests[6].input.plan.tasks[0].execution.totalChecks, 0)
  assert.deepEqual(f.requests[6].input.plan.tasks[0].execution.editedFiles, ['new.txt'])
  assert.equal(readFileSync(join(goal.workspace, 'old.txt'), 'utf8'), 'old requirement')
  assert.equal(readFileSync(join(goal.workspace, 'new.txt'), 'utf8'), 'new requirement')
  assert.equal(result.checkpoints.filter(step => step.check).length, 1)
  assert.equal((await f.run('checks', goal.id)).checks.length, 2)
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 10)
})

test('子任务可主动执行预设验收并按返回值修复，交接前收到实测输出', async t => {
  const verify = "import { existsSync } from 'node:fs'\nif (!existsSync('fixed.txt')) process.exit(6)\nconsole.log('confirmed')\n"
  const f = await service(t, (res, { input }, n) => {
    if (n === 1) return reply(res, { ...progress('done', '已规划', '执行修复'), tasks: [tasks[0]] })
    if (n === 2) return reply(res, { ...progress('working', '核对基线'), runTest: true })
    if (n === 3) {
      assert.equal(input.plan.stage, 'executing')
      assert.equal(input.lastRealTest.exitCode, 6)
      return reply(res, { ...progress('working', '修正后再验收'), runTest: true,
        edits: [{ path: 'fixed.txt', beforeSha256: null, text: 'confirmed' }] })
    }
    assert.match(input.lastRealTest.output, /confirmed/)
    assert.ok(n <= 5)
    return reply(res, progress('done', '交付', '收到实测输出'))
  })
  const { repo } = orderProject(f.home, verify)
  const goal = await f.run('submit', '子任务检查', '--plan', '--executor', 'code', '--project', repo,
    '--criteria', '实测通过', '--test', '["node","verify.mjs"]', '--rounds', '1')
  const done = await f.state(goal.id, 'review')
  assert.equal(done.plan.tasks.length, 1)
  assert.deepEqual(f.requests.map(request => request.input.plan.stage), ['planning', 'executing', 'executing', 'executing', 'summarizing'])
  assert.deepEqual((await f.run('checks', goal.id)).checks.map(check => check.exitCode), [0, 0, 6])
})

test('同一子任务以相同进度重试命令，项目外的依赖恢复后记录并交接最新报告', async t => {
  const verify = "import { existsSync } from 'node:fs'\nif (!existsSync(process.argv[2])) process.exit(8)\nconsole.log('ready')\n"
  const f = await service(t, (res, { input }, n) => {
    if (n === 1) return reply(res, { ...progress('done', '规划完成', '核对依赖'), tasks: [tasks[0]] })
    if (n === 3) {
      assert.equal(input.lastRealTest.exitCode, 8)
      writeFileSync(dependency, 'ok')
    }
    if (n === 2 || n === 3) return reply(res, { ...progress('working', '检查依赖'), runTest: true })
    assert.ok(n <= 5)
    reply(res, progress('done', '验证完成', '依赖就绪'))
  })
  const { repo } = orderProject(f.home, verify)
  const dependency = join(f.home, 'dependency')
  const goal = await f.run('submit', '核对外部依赖', '--plan', '--executor', 'code', '--project', repo,
    '--criteria', '命令成功', '--test', JSON.stringify(['node', 'verify.mjs', dependency]), '--retries', '1')
  const review = await f.state(goal.id, 'review')
  assert.deepEqual(review.checkpoints.filter(step => step.check).map(step => step.check.exitCode), [8, 0, 0])
  const report = f.requests[3].input.lastRealTest
  assert.equal(report.id, review.checkpoints[2].check.id)
  assert.match(report.output, /ready/)
})

test('整体命令连续失败受重试预算限制，恢复后按真实输出修复再验收', async t => {
  const verify = "import { readFileSync } from 'node:fs'\nconst value = readFileSync('amount.txt','utf8')\nconsole.log('actual ' + value)\nif (value !== '300') process.exit(5)\n"
  const f = await service(t, (res, { input }, n) => {
    if (n === 1) return reply(res, { ...progress('done', '汇总前准备', '先计算金额'), tasks: [tasks[1]] })
    if (input.plan.stage === 'summarizing') return reply(res, progress('done', '核对金额', '运行整体命令'))
    assert.equal(input.plan.stage, 'executing')
    if (n === 4 || n === 7) return reply(res, { ...progress('working', '读取待修复金额'), readFiles: ['amount.txt'] })
    const current = input.code.contents.find(file => file.path === 'amount.txt')
    const value = { 2: '100', 5: '200', 8: '300' }[n]
    assert.ok(value, '额外的修复尝试')
    reply(res, { ...progress('done', '已调整金额', value),
      edits: [{ path: 'amount.txt', beforeSha256: current?.sha256 ?? null, text: value }] })
  })
  const { repo } = orderProject(f.home, verify)
  const goal = await f.run('submit', '计算金额', '--plan', '--executor', 'code', '--project', repo,
    '--criteria', '合计为 300', '--test', '["node","verify.mjs"]', '--retries', '1')
  const blocked = await f.state(goal.id, 'blocked')
  assert.equal(f.requests.length, 6)
  assert.equal(blocked.plan.stage, 'executing')
  assert.deepEqual(blocked.plan.tasks.map(task => task.state), ['done', 'done', 'running'])
  assert.equal(blocked.lastRealTest.exitCode, 5)
  assert.match(f.requests[3].input.lastRealTest.output, /actual 100/)
  assert.match(blocked.lastRealTest.output, /actual 200/)
  await f.run('resume', goal.id)
  const review = await f.state(goal.id, 'review')
  assert.equal(f.requests.length, 9)
  assert.equal(f.requests[6].input.plan.task.id, blocked.plan.tasks[2].id)
  assert.equal(f.requests[6].input.lastRealTest.id, blocked.lastRealTest.id)
  assert.equal(review.plan.stage, 'done')
  assert.equal(review.lastRealTest.passed, true)
  assert.match(review.lastRealTest.output, /actual 300/)
  assert.deepEqual((await f.run('checks', goal.id)).checks.map(check => check.exitCode), [0, 5, 5])
})

test('汇总验收中收到新要求并暂停，重启核对后先重规划再执行', async t => {
  const verify = "import { existsSync, writeFileSync } from 'node:fs'\nif (!existsSync('confirmed.txt')) { writeFileSync('pending.pid', String(process.pid)); setInterval(() => {}, 1000) } else console.log('confirmed')\n"
  const f = await service(t, (res, { input }, n) => {
    if (n === 1 || n === 4) return reply(res, { ...progress('done', '分析完成', '登记结果'), tasks: [tasks[0]] })
    if (n === 2 || n === 5) return reply(res, { ...progress('done', '已登记', '等待验收'),
      edits: [{ path: n === 2 ? 'initial.txt' : 'confirmed.txt', beforeSha256: null, text: 'ok' }] })
    assert.equal(input.plan.stage, 'summarizing')
    reply(res, progress('done', '已汇总', '运行验收'))
  })
  const { repo } = orderProject(f.home, verify)
  const goal = await f.run('submit', '登记结果', '--plan', '--executor', 'code', '--project', repo,
    '--criteria', '确认登记', '--test', '["node","verify.mjs"]')
  const pidFile = join(goal.workspace, 'pending.pid')
  await until('整体验收命令开始', () => existsSync(pidFile))
  const pending = f.onDisk(goal.id).inFlight
  const changed = await f.run('message', goal.id, '增加确认文件')
  assert.equal(changed.inFlight.id, pending.id)
  assert.equal(changed.plan.stage, 'summarizing')
  await f.run('pause', goal.id)
  await waitForExit(pending.workerPid)
  await until('验收取消报告落盘', () => f.onDisk(goal.id).lastRealTest?.reason === 'cancelled')
  await f.stop()
  await f.run('start')
  await assert.rejects(f.run('resume', goal.id), { code: 1, stderr: /核对/ })
  assert.equal(f.requests.length, 3)
  await f.run('resume', goal.id, '--checked', '确认验收已结束，保留已登记结果')
  const review = await f.state(goal.id, 'review')
  const restarted = f.requests[3].input
  assert.equal(restarted.plan.stage, 'planning')
  assert.equal(restarted.plan.cycle, 2)
  assert.equal(restarted.lastRealTest.id, pending.id)
  assert.equal(restarted.lastRealTest.reason, 'cancelled')
  assert.equal(restarted.recentErrors.at(-1).action, 'reconciled')
  assert.equal(restarted.notes.at(-1).text, '增加确认文件')
  assert.equal(review.workspace, goal.workspace)
  assert.equal(readFileSync(join(review.workspace, 'initial.txt'), 'utf8'), 'ok')
  assert.equal(review.lastRealTest.passed, true)
  assert.equal(f.requests.length, 6)
})

test('文件阶段核对进入任务执行记录，遵循修订与完成位置并保留旧未知记录', () => {
  const task = { id: 'files', revision: 0, completedStep: 3 }
  const checkpoint = (number, editedFiles) => ({ number, editedFiles,
    input: { plan: { task } } })
  const recovery = (afterStep, files, assignment = task) => ({ action: 'reconciled', afterStep,
    task: assignment, editedFiles: files, editStates: files.map(path => ({ path, state: 'after', applied: true })) })
  const goal = { testCmd: ['node', 'check.mjs'], checkpoints: [checkpoint(1, []), checkpoint(2, ['beta.txt']), checkpoint(3, [])],
    errors: [
      recovery(1, ['alpha.txt']),
      recovery(3, ['later.txt']),
      recovery(0, ['older.txt'], { id: task.id, revision: 1 }),
      { action: 'reconciled', task, afterStep: 0, editedFiles: ['unknown.txt'] }
    ] }
  const before = structuredClone(goal)
  assert.deepEqual(taskExecution(goal, task), { editedFiles: ['alpha.txt', 'beta.txt'], totalFiles: 2, checks: [], totalChecks: 0 })
  assert.deepEqual(goal, before)
  const active = { ...task, completedStep: undefined }
  assert.deepEqual(taskExecution(goal, active).editedFiles, ['alpha.txt', 'beta.txt', 'later.txt'])
})

test('文件核对保留最近十六个实际路径与完整总数，无效报告不会生成命令记录', () => {
  const task = { id: 'files', revision: 2 }
  const goal = { checkpoints: [], errors: Array.from({ length: 20 }, (_, index) => ({
    action: 'reconciled', task, afterStep: 0, at: String(index).padStart(2, '0'),
    editedFiles: ['file-' + index + '.txt'], editStates: [{ state: 'after', applied: true }],
    ...(index === 0 && { attemptId: 'real', check: { id: 'wrong', purpose: 'tool', passed: true } })
  })) }
  const actual = taskExecution(goal, task)
  assert.equal(actual.totalFiles, 20)
  assert.deepEqual(actual.editedFiles, Array.from({ length: 16 }, (_, index) => 'file-' + (index + 4) + '.txt'))
  assert.deepEqual(actual.checks, [])
  assert.equal(actual.totalChecks, 0)
})

test('任务交接按最后一次编辑保留最近文件，早期文件重新修改后进入预览', () => {
  const task = { id: 'recent', revision: 0, completedStep: 3 }
  const paths = Array.from({ length: 16 }, (_, index) => 'b' + (index + 1) + '.txt')
  const step = (number, editedFiles) => ({ number, editedFiles, input: { plan: { task } } })
  const goal = { checkpoints: [step(1, ['a.txt']), step(2, paths), step(3, ['a.txt'])], errors: [] }
  const before = structuredClone(goal)
  const actual = taskExecution(goal, task)
  assert.equal(actual.totalFiles, 17)
  assert.deepEqual(actual.editedFiles, [...paths.slice(1), 'a.txt'])
  assert.deepEqual(goal, before)
})

test('已核对的再次编辑更新最近文件顺序，完成边界外的记录保留原归属', () => {
  const task = { id: 'recent', revision: 0, completedStep: 3 }
  const paths = Array.from({ length: 16 }, (_, index) => 'b' + (index + 1) + '.txt')
  const step = (number, editedFiles) => ({ number, editedFiles, input: { plan: { task } } })
  const goal = { checkpoints: [step(1, ['a.txt']), step(2, paths), step(3, [])], errors: [
    { action: 'reconciled', task, afterStep: 2, editedFiles: ['a.txt'], editStates: [{ path: 'a.txt', applied: true }] },
    { action: 'reconciled', task, afterStep: 3, editedFiles: ['later.txt'], editStates: [{ path: 'later.txt', applied: true }] }
  ] }
  const actual = taskExecution(goal, task)
  assert.equal(actual.totalFiles, 17)
  assert.deepEqual(actual.editedFiles, [...paths.slice(1), 'a.txt'])
  assert.equal(actual.totalChecks, 0)
})

test('完成报告来源使用已保存快照，跨周期投影保持独立', () => {
  const session = { id: 'finish-source', number: 4, cycle: 1, turns: 1, requests: 1,
    previous: { id: 'prior-source', number: 3 } }
  const savedSession = structuredClone(session)
  const goal = { finishExecutions: [{ id: 'finish-report', session: savedSession, afterStep: 4, cycle: 1 }],
    session: { id: 'later-session', cycle: 7, taskId: 'later-task' },
    plan: { cycle: 7, stage: 'executing', tasks: [{ id: 'later-task', revision: 3, state: 'running' }] },
    checkpoints: [], errors: [] }
  const before = structuredClone(goal)
  session.id = 'changed-live-session'
  session.previous.id = 'changed-live-prior'
  const projected = checkExecution(goal, 'finish-report')
  assert.deepEqual(projected, { sessionId: 'finish-source', afterStep: 4, cycle: 1 })
  assert.equal(projected.task, undefined)
  projected.sessionId = 'changed-projection'
  projected.cycle = 99
  assert.deepEqual(checkExecution(goal, 'finish-report'), { sessionId: 'finish-source', afterStep: 4, cycle: 1 })
  assert.deepEqual(goal, before)
  assert.deepEqual(goal.finishExecutions[0].session, before.finishExecutions[0].session)
})

test('完成报告来源沿旧直接验收、规划汇总和独立复核的前序记录派生', () => {
  const sources = [
    { input: { session: { id: 'direct-source' } }, check: { id: 'direct-check', passed: true } },
    { sessionId: 'summary-source', input: { plan: { stage: 'summarizing', cycle: 1 } },
      check: { id: 'summary-check', passed: true, purpose: 'model' } },
    { sessionId: 'review-source', input: { plan: { stage: 'done', cycle: 1 }, quality: { stage: 'reviewing' } },
      review: { verdict: 'pass' } }
  ]
  for (const source of sources) {
    const checkpoints = [
      { number: 1, kind: 'model', input: {}, result: { status: 'working' } },
      { number: 2, kind: 'model', input: {}, result: { status: 'working' } },
      { number: 3, kind: 'model', result: { status: 'done' }, ...source }
    ]
    const receiver = { number: 4, kind: 'model', sessionId: 'new-receiver', result: { status: 'working' },
      input: { lastRealTest: { id: 'old-finish', purpose: 'finish' },
        session: { id: 'new-receiver' }, handoff: { id: 'misleading-handoff' },
        plan: { stage: 'executing', cycle: 3, task: { id: 'new-task', revision: 2 } } } }
    const goal = { checkpoints: [...checkpoints, receiver], lastRealTest: { id: 'new-check', purpose: 'model' },
      session: { id: 'current-session', cycle: 3 }, plan: { cycle: 3, tasks: [] }, errors: [] }
    const before = structuredClone(goal)
    const expected = { sessionId: source.sessionId || source.input.session.id, afterStep: 3,
      ...(source.input.plan && { cycle: source.input.plan.cycle }) }
    assert.deepEqual(checkExecution(goal, 'old-finish'), expected)
    assert.deepEqual(goal, before)
    const current = { ...goal, checkpoints, lastRealTest: { id: 'old-finish', purpose: 'finish' } }
    assert.deepEqual(checkExecution(current, 'old-finish'), expected)
  }
})

test('完成报告来源拒绝以规划、执行或尚未复核的完成记录推断审查来源', () => {
  const variations = [
    { input: { plan: { stage: 'planning', cycle: 1 } } },
    { input: { plan: { stage: 'executing', cycle: 1, task: { id: 'child-task' } } } },
    { input: { quality: { stage: 'coding' } } },
    { check: { id: 'tool-report', passed: true, purpose: 'tool' } },
    { result: { status: 'working' } },
    { kind: 'capture' }
  ]
  for (const variation of variations) {
    const source = { number: 1, kind: 'model', sessionId: 'possible-source',
      input: {}, result: { status: 'done' }, check: { id: 'accepted-check', passed: true }, ...variation }
    const receiver = { number: 2, kind: 'model', sessionId: 'receiver',
      input: { lastRealTest: { id: 'old-finish', purpose: 'finish' }, handoff: { id: 'possible-source' } },
      result: { status: 'working' } }
    const goal = { checkpoints: [source, receiver], errors: [] }
    const before = structuredClone(goal)
    assert.equal(checkExecution(goal, 'old-finish'), undefined)
    assert.deepEqual(goal, before)
  }
})

test('完成报告来源保持未锚定记录缺省，忽略接收会话与误导交接', () => {
  const ready = { number: 1, kind: 'model', sessionId: 'ready-source', input: {},
    result: { status: 'done' }, check: { id: 'accepted-check', passed: true } }
  const receiver = { number: 2, kind: 'model', sessionId: 'receiver',
    input: { lastRealTest: { id: 'different-report', purpose: 'finish' }, handoff: { id: 'ready-source' } } }
  const goals = [
    { checkpoints: [], errors: [] },
    { checkpoints: [], lastRealTest: { id: 'unknown-finish', purpose: 'finish' }, errors: [] },
    { checkpoints: [ready, receiver], lastRealTest: { id: 'different-report', purpose: 'finish' }, errors: [] },
    { checkpoints: [{ ...receiver, number: 1, input: { lastRealTest: { id: 'unknown-finish', purpose: 'finish' },
      handoff: { id: 'claimed-source' } } }], errors: [] },
    { checkpoints: [ready, { ...receiver, input: { lastRealTest: { id: 'unknown-finish', purpose: 'model' } } }], errors: [] },
    { checkpoints: [{ ...ready, sessionId: undefined },
      { ...receiver, input: { lastRealTest: { id: 'unknown-finish', purpose: 'finish' }, handoff: { id: 'claimed-source' } } }], errors: [] }
  ]
  for (const goal of goals) {
    Object.assign(goal, { session: { id: 'current-session', cycle: 9 },
      inFlight: { id: 'unknown-finish', phase: 'check' } })
    assert.equal(checkExecution(goal, 'unknown-finish'), undefined)
  }
  const invalid = { checkpoints: [ready], errors: [],
    finishExecutions: [{ id: undefined, session: { id: 'unrelated-source' }, afterStep: 1 }] }
  for (const id of [undefined, null, 0, '']) assert.equal(checkExecution(invalid, id), undefined)
})

test('完成报告来源采用精确变化记录，并保留已提交与已核对报告的归属', () => {
  const source = { number: 1, kind: 'model', sessionId: 'legacy-source', input: { plan: { stage: 'summarizing', cycle: 1 } },
    result: { status: 'done' }, check: { id: 'accepted-check', passed: true } }
  const receiver = { number: 2, kind: 'model', sessionId: 'receiver',
    input: { lastRealTest: { id: 'old-finish', purpose: 'finish' } } }
  const goal = { checkpoints: [source, receiver], errors: [
    { code: 'WORKSPACE_CHANGED', purpose: 'tool', attemptId: 'old-finish', sessionId: 'wrong-purpose' },
    { code: 'WORKSPACE_CHANGED', purpose: 'finish', attemptId: 'other-report', sessionId: 'wrong-attempt' }
  ] }
  assert.deepEqual(checkExecution(goal, 'old-finish'), { sessionId: 'legacy-source', afterStep: 1, cycle: 1 })
  const changed = { code: 'WORKSPACE_CHANGED', purpose: 'finish', attemptId: 'old-finish',
    session: { id: 'confirmed-source', cycle: 4 } }
  goal.errors.push(changed)
  assert.deepEqual(checkExecution(goal, 'old-finish'), { sessionId: 'confirmed-source', cycle: 4 })
  changed.afterStep = 7
  assert.deepEqual(checkExecution(goal, 'old-finish'), { sessionId: 'confirmed-source', cycle: 4, afterStep: 7 })
  changed.session = { id: 'legacy-source', cycle: 1 }
  delete changed.afterStep
  assert.deepEqual(checkExecution(goal, 'old-finish'), { sessionId: 'legacy-source', afterStep: 1, cycle: 1 })
  const task = { id: 'old-task', title: '原任务', description: '核对原修订', revision: 2 }
  goal.errors.push({ action: 'reconciled', attemptId: 'old-finish', sessionId: 'checked-source',
    afterStep: 8, cycle: 2, check: { id: 'old-finish', purpose: 'finish' }, task })
  goal.finishExecutions = [{ id: 'old-finish', session: { id: 'ledger-source' }, afterStep: 5, cycle: 5 }]
  assert.deepEqual(checkExecution(goal, 'old-finish'), { sessionId: 'checked-source', afterStep: 8, cycle: 2, reconciled: true, task })
  goal.checkpoints.push({ number: 3, kind: 'model', sessionId: 'committed-source',
    check: { id: 'old-finish', purpose: 'tool' }, input: { plan: { cycle: 3, task } } })
  const before = structuredClone(goal)
  const actual = checkExecution(goal, 'old-finish')
  assert.deepEqual(actual, { sessionId: 'committed-source', step: 3, cycle: 3, task })
  actual.task.title = '修改投影副本'
  assert.deepEqual(goal, before)
})

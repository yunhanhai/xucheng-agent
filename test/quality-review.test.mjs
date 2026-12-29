import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { digest } from '../src/code-workspace.mjs'
import { acknowledgeUnknown } from '../src/model-run.mjs'
import { progress, reply, service } from './model-support.mjs'
import { until, waitForExit } from './support.mjs'

const criteria = '首重 1000 克收 600 分，超出后每开始 500 克加收 200 分。'
const source = 'export function shippingCents(grams) { return 600 + Math.floor(Math.max(0, grams - 1000) / 500) * 200 }\n'
const fixed = source.replace('Math.floor', 'Math.ceil')
const boundary = {
  path: 'boundary.mjs', beforeSha256: null,
  text: "import assert from 'node:assert/strict'\nimport { total } from './checkout.mjs'\nassert.equal(total(1001), 900)\n"
}
const issue = {
  verdict: 'revise', scenario: '订单重 1001 克', expected: '800 分', actual: '600 分',
  impact: 'checkout.mjs 使用该报价，少收首段续重的 200 分。', paths: ['shipping.mjs']
}
const passed = { ...issue, verdict: 'pass', actual: '800 分', impact: '结算调用点按首段续重计费。' }
const review = result => ({ ...progress('done', '复核续重边界', result.impact), evidence: '核对运费计算和结算入口', review: result })
const deliver = (text = source) => ({ ...progress('done', '实现运费计算', '已新增运费函数'),
  edits: [{ path: 'shipping.mjs', beforeSha256: null, text }] })
const repair = {
  ...progress('done', '修正向上取整', '按开始的每 500 克收费'),
  edits: [{ path: 'shipping.mjs', beforeSha256: digest(source), replacements: [{ before: 'Math.floor', after: 'Math.ceil' }] }]
}

async function project(t, respond, extraChecks = []) {
  const f = await service(t, respond)
  const repo = join(f.home, 'source')
  mkdirSync(repo)
  const git = (...args) => execFileSync('git', args, { cwd: repo, windowsHide: true })
  git('init', '-q')
  git('config', 'core.autocrlf', 'false')
  writeFileSync(join(repo, 'checkout.mjs'), "import { shippingCents } from './shipping.mjs'\nexport const total = grams => 100 + shippingCents(grams)\n")
  writeFileSync(join(repo, 'check.mjs'), [
    "import { existsSync } from 'node:fs'",
    "import { total } from './checkout.mjs'",
    "if (total(1500) !== 900) process.exit(1)",
    "if (existsSync('boundary.mjs')) await import('./boundary.mjs')",
    ...extraChecks,
    "console.log('checkout passed')", ''
  ].join('\n'))
  git('add', '.')
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base')
  const submit = (title, ...args) => f.run('submit', title, '--executor', 'code', '--project', repo,
    '--test', '["node","check.mjs"]', '--criteria', criteria, '--quality-review', ...args)
  // Wait per turn so a multi-stage run can share the machine with the desktop suite.
  const request = n => until('运费任务第 ' + n + ' 轮', () => f.requests[n - 1])
  return { ...f, repo, submit, request }
}

test('初验漏过续重反例，独立复核跨段查调用点，退回后补失败用例、修正、再审和完成前复验', async t => {
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, deliver())
    if (n === 2) return reply(res, { ...progress('working', '核对结算调用点'),
      search: 'shippingCents', readFiles: ['checkout.mjs'] })
    if (n === 3) return reply(res, review(issue))
    if (n === 4) return reply(res, { ...progress('working', '按反例复现少收运费'), runTest: true,
      readFiles: ['shipping.mjs'], edits: [boundary] })
    if (n === 5) return reply(res, repair)
    assert.equal(n, 6)
    assert.equal(input.quality.stage, 'reviewing')
    reply(res, review(passed))
  })
  const goal = await f.submit('修正结算运费', '--rounds', '1')
  const stages = ['coding', 'reviewing', 'reviewing', 'repairing', 'repairing', 'reviewing']
  for (const [index, stage] of stages.entries()) {
    const { input } = await f.request(index + 1)
    assert.equal(input.quality.stage, stage)
  }
  const result = await f.state(goal.id, 'review')
  const inputs = f.requests.map(item => item.input)
  assert.equal(new Set(inputs.map(input => input.session.id)).size, 6)
  assert.ok(f.requests.every(call => call.messages.length === 2 && call.input.guard.round === 1))
  assert.ok(inputs.every(input => input.workspace.path === goal.workspace && input.criteria === criteria))
  const [, first, inspected, fix, failing, next] = inputs
  for (const input of [first, next]) {
    assert.deepEqual(input.recentProgress, [])
    assert.equal(input.lastProgress, null)
  }
  assert.equal(first.lastRealTest.passed, true)
  assert.deepEqual(first.quality.changes.files, ['shipping.mjs'])
  assert.match(first.quality.changes.diff, /Math\.floor/)
  assert.ok(first.quality.changes.references.some(hit => hit.path === 'checkout.mjs' && hit.symbol === 'shippingCents'))
  assert.ok(inspected.code.search.matches.some(hit => hit.path === 'checkout.mjs'))
  assert.match(inspected.code.contents[0].text, /100 \+ shippingCents/)
  assert.deepEqual(fix.quality.issue, issue)
  assert.equal(failing.lastRealTest.exitCode, 1)
  assert.match(failing.lastRealTest.output, /700 !== 900/)
  assert.equal(failing.code.contents[0].sha256, digest(source))
  assert.equal(next.lastRealTest.passed, true)
  assert.equal(next.quality.failedTest.id, failing.lastRealTest.id)
  assert.equal(next.quality.failedTest.exitCode, failing.lastRealTest.exitCode)
  assert.notEqual(next.lastRealTest.id, first.lastRealTest.id)
  assert.match(next.quality.changes.diff, /Math\.ceil/)
  assert.deepEqual(result.checkpoints.filter(step => step.review).map(step => step.review), [issue, passed])
  assert.equal(result.quality.stage, 'passed')
  assert.equal(result.lastRealTest.id, next.lastRealTest.id)
  assert.equal(readFileSync(join(goal.workspace, 'shipping.mjs'), 'utf8'), fixed)
  assert.equal(existsSync(join(f.repo, 'shipping.mjs')), false)
  const finished = await f.run('finish', goal.id)
  assert.equal(finished.state, 'completed')
  assert.equal(finished.lastRealTest.purpose, 'finish')
  assert.deepEqual((await f.run('checks', goal.id)).checks.map(check => check.exitCode), [0, 0, 1, 0])
  const failedId = next.quality.failedTest.id
  const reportFile = join(goal.runtime, 'checks', failedId + '.json')
  const report = readFileSync(reportFile, 'utf8')
  writeFileSync(reportFile, JSON.stringify({ ...JSON.parse(report), passed: true, exitCode: 0 }))
  await assert.rejects(f.run('check', goal.id, failedId), { code: 1, stderr: /不匹配/ })
  writeFileSync(reportFile, report)
  assert.equal((await f.run('check', goal.id, failedId)).exitCode, 1)
})

test('规划目标的首次复核退回修复子任务，再汇总和复核通过后才允许完成及应用', async t => {
  let pending
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, { ...progress('done', '安排运费实现', '按约定计算续重'),
      tasks: [{ title: '开发运费函数', description: criteria }] })
    if (n === 2) return reply(res, deliver())
    if (n === 3 || n === 6) return reply(res, progress('done', '已汇总', '运费已实现'))
    if (n === 4) return reply(res, review(issue))
    if (n === 5) {
      assert.deepEqual(input.quality.issue, issue)
      return reply(res, repair)
    }
    assert.equal(n, 7)
    pending = res
  })
  const goal = await f.submit('规划运费任务', '--plan', '--retries', '1')
  const stages = ['coding', 'coding', 'coding', 'reviewing', 'repairing', 'repairing', 'reviewing']
  for (const [index, stage] of stages.entries()) {
    const { input, messages } = await f.request(index + 1)
    assert.equal(input.quality.stage, stage)
    assert.equal(messages.length, 2)
  }
  const inputs = f.requests.map(request => request.input)
  const [, originalTask, summary, first, fixing, secondSummary, second] = inputs
  assert.equal(new Set(inputs.map(input => input.session.id)).size, 7)
  assert.deepEqual(inputs.slice(0, 3).map(input => input.plan.stage), ['planning', 'executing', 'summarizing'])
  assert.equal(summary.lastRealTest, null)
  assert.equal(fixing.plan.stage, 'executing')
  assert.notEqual(fixing.plan.task.id, originalTask.plan.task.id)
  assert.equal(secondSummary.plan.stage, 'summarizing')
  assert.equal(secondSummary.lastRealTest.id, first.lastRealTest.id)
  assert.notEqual(second.lastRealTest.id, first.lastRealTest.id)
  assert.deepEqual(second.quality.issue, issue)
  assert.match(second.quality.changes.diff, /Math\.ceil/)
  const apply = () => f.run('apply', goal.id, '--file', 'shipping.mjs', '--hash', second.lastRealTest.workspaceHash)
  await assert.rejects(f.run('finish', goal.id), { code: 1 })
  await assert.rejects(apply(), { code: 1 })
  assert.equal(existsSync(join(f.repo, 'shipping.mjs')), false)
  reply(pending, review(passed))
  const result = await f.state(goal.id, 'review')
  assert.deepEqual(result.plan.tasks.map(task => task.state), ['done', 'done'])
  assert.equal(result.plan.stage, 'done')
  assert.equal(result.quality.stage, 'passed')
  assert.deepEqual(result.checkpoints.filter(step => step.review).map(step => step.review), [issue, passed])
  assert.deepEqual(result.checkpoints.filter(step => step.check).map(step => step.check.id), [first.lastRealTest.id, second.lastRealTest.id])
  assert.equal((await f.run('finish', goal.id)).state, 'completed')
  await apply()
  assert.equal(readFileSync(join(f.repo, 'shipping.mjs'), 'utf8'), fixed)
})

test('两项代码任务跨多段后保留各自验收与完整要求，汇总和独立复核可核对早期命令', async t => {
  const assignments = [
    { title: '共享运费', description: '新增 shippingCents，首重与开始续重按约定收费。保留结算接口，检查 1500 克与 1001 克。' },
    { title: '边界回归', description: '通过结算入口新增 1001 克回归断言，保留原测试，并检查共享运费在调用方的使用。' }
  ]
  const tool = ['node', '-e', "import('./shipping.mjs').then(({ shippingCents }) => { if (shippingCents(1001) !== 800) process.exit(7); console.log('first-task boundary 800') })"]
  const readings = [
    { readFiles: ['check.mjs'] },
    { search: { query: 'shippingCents', path: 'checkout.mjs' } },
    { readFiles: ['checkout.mjs'] },
    { search: { query: '1001', path: 'boundary.mjs' } },
    { readFiles: ['boundary.mjs'] },
    { search: { query: 'total', path: 'check.mjs' } },
    { readFiles: ['check.mjs'] }
  ]
  let firstTest, firstTool, secondTest
  const f = await project(t, (res, { input, messages }, number) => {
    if (number === 1) return reply(res, { ...progress('done', '安排实现和回归', 'AUTHOR_PLANNING'), tasks: assignments })
    if (number === 2) return reply(res, { ...progress('working', '实现共享运费'), runTest: true, readFiles: ['shipping.mjs'],
      edits: [{ path: 'shipping.mjs', beforeSha256: null, text: fixed }] })
    if (number === 3) {
      firstTest = input.lastRealTest
      assert.equal(firstTest.passed, true)
      assert.equal(input.code.contents[0].text, fixed)
      return reply(res, { ...progress('working', '单独检查开始续重边界'), runCommand: tool, readFiles: ['shipping.mjs'] })
    }
    if (number === 4) {
      firstTool = input.lastCommand
      assert.equal(firstTool.exitCode, 0)
      assert.match(firstTool.output, /first-task boundary 800/)
      assert.equal(input.lastRealTest.id, firstTest.id)
      return reply(res, { ...progress('done', '第一项已完成', 'AUTHOR_FIRST_ANSWER'), evidence: 'AUTHOR_FIRST_EVIDENCE' })
    }
    const descriptions = input.plan.tasks.map(task => task.description)
    assert.deepEqual(descriptions, assignments.map(task => task.description))
    const first = input.plan.tasks[0]
    assert.equal(first.revision, 0)
    assert.deepEqual(first.execution.editedFiles, ['shipping.mjs'])
    assert.deepEqual(first.execution.checks.map(check => check.id), [firstTest.id, firstTool.id])
    assert.deepEqual(first.execution.checks.map(check => [check.purpose, check.exitCode]), [['model', 0], ['tool', 0]])
    if (number === 5) {
      assert.equal(input.plan.task.title, assignments[1].title)
      assert.equal(first.result, 'AUTHOR_FIRST_ANSWER')
      assert.equal(first.evidence, 'AUTHOR_FIRST_EVIDENCE')
      return reply(res, { ...progress('working', '核对回归入口'), readFiles: ['shipping.mjs', 'check.mjs'] })
    }
    if (number === 6) return reply(res, { ...progress('working', '补上结算回归并验收'), edits: [boundary],
      runTest: true, readFiles: ['boundary.mjs'] })
    if (number === 7) {
      secondTest = input.lastRealTest
      assert.equal(secondTest.passed, true)
      assert.notEqual(secondTest.id, firstTest.id)
      assert.equal(input.code.contents[0].text, boundary.text)
    }
    if (number <= 13) return reply(res, { ...progress('working', '核对回归关联的第 ' + (number - 6) + ' 项'), ...readings[number - 7] })
    if (number === 14) return reply(res, { ...progress('done', '第二项已完成', 'AUTHOR_SECOND_ANSWER'), evidence: 'AUTHOR_SECOND_EVIDENCE' })
    const second = input.plan.tasks[1]
    assert.deepEqual(second.execution.editedFiles, [boundary.path])
    assert.deepEqual(second.execution.checks.map(check => check.id), [secondTest.id])
    assert.ok(!input.recentProgress.some(step => step.number === 4))
    if (number === 15) {
      assert.equal(input.plan.stage, 'summarizing')
      assert.equal(first.result, 'AUTHOR_FIRST_ANSWER')
      assert.equal(first.evidence, 'AUTHOR_FIRST_EVIDENCE')
      assert.equal(second.result, 'AUTHOR_SECOND_ANSWER')
      assert.equal(second.evidence, 'AUTHOR_SECOND_EVIDENCE')
      assert.equal(input.lastRealTest.id, secondTest.id)
      return reply(res, progress('done', '汇总实现与测试', 'AUTHOR_SUMMARY_ANSWER'))
    }
    assert.equal(input.quality.stage, 'reviewing')
    assert.deepEqual(input.code.toolCommands, [])
    assert.ok(input.plan.tasks.every(task => !('result' in task) && !('evidence' in task) && !('state' in task)))
    assert.doesNotMatch(JSON.stringify(messages), /AUTHOR_/)
    if (number === 16) {
      assert.equal(messages.length, 2)
      assert.equal(input.lastProgress, null)
      assert.deepEqual(input.recentProgress, [])
      assert.equal(input.lastRealTest.passed, true)
      assert.notEqual(input.lastRealTest.id, secondTest.id)
      return reply(res, { ...progress('working', '独立核对结算边界与原测试'),
        readFiles: ['shipping.mjs', 'checkout.mjs', 'boundary.mjs', 'check.mjs'] })
    }
    assert.equal(number, 17)
    assert.equal(input.code.contents.find(file => file.path === 'shipping.mjs').text, fixed)
    assert.equal(input.code.contents.find(file => file.path === boundary.path).text, boundary.text)
    reply(res, review({ ...passed, expected: '运费 800 分，结算 900 分', actual: '共享函数向上取整，结算边界断言及原验收均通过。',
      paths: ['shipping.mjs', 'checkout.mjs', boundary.path] }))
  })
  const goal = await f.submit('实现并独立复核结算边界', '--plan', '--rounds', '2', '--allow-command', JSON.stringify(tool))
  for (let number = 1; number <= 17; number++) await f.request(number)
  const result = await f.state(goal.id, 'review')
  assert.equal(result.quality.stage, 'passed')
  assert.equal(result.plan.stage, 'done')
  assert.deepEqual(result.plan.tasks.map(task => task.completedStep), [4, 14])
  const secondRequests = f.requests.slice(4, 14)
  assert.equal(new Set(secondRequests.map(request => request.input.session.id)).size, 5)
  assert.deepEqual(secondRequests.map(request => request.input.guard.round), [1, 2, 1, 2, 1, 2, 1, 2, 1, 2])
  assert.deepEqual(result.checkpoints.filter(step => step.check).map(step => step.check.id),
    [firstTest.id, firstTool.id, secondTest.id, f.requests[15].input.lastRealTest.id])
  assert.equal(readFileSync(join(goal.workspace, boundary.path), 'utf8'), boundary.text)
  assert.equal(existsSync(join(f.repo, 'shipping.mjs')), false)
  const finished = await f.run('finish', goal.id)
  assert.equal(finished.state, 'completed')
  const reports = (await f.run('checks', goal.id)).checks.toReversed()
  assert.deepEqual(reports.map(check => [check.purpose, check.exitCode]),
    [['model', 0], ['tool', 0], ['model', 0], ['model', 0], ['finish', 0]])
  for (const expected of [firstTest, firstTool, secondTest]) {
    const saved = await f.run('check', goal.id, expected.id)
    assert.equal(saved.output, expected.output)
    assert.deepEqual(saved.argv, expected.argv)
  }
})

test('复核拒绝写文件、运行已授权命令、重跑验收和缺少依据的通过结论', async t => {
  const tool = ['node', '-e', "require('node:fs').writeFileSync('extra.txt','unexpected')"]
  const attempts = {
    '越权修改': { ...progress('working', '直接修复'), edits: repair.edits },
    '越权工具': { ...progress('working', '运行命令'), runCommand: tool },
    '越权验收': { ...progress('working', '再次验收'), runTest: true },
    '只有断言': progress('done', '复核完成', '通过'),
    '缺少依据': { ...review(passed), evidence: '  ' },
    '声称查阅未提供的文件': review({ ...passed, paths: ['shipping.mjs', 'ghost.mjs'] }),
    '只汇报进展未查阅': progress('working', '准备检查更多边界'),
    '未核对变更': review({ ...passed, paths: ['check.mjs'] })
  }
  const f = await project(t, (res, { input, messages }) => {
    assert.equal(messages.length, 2)
    if (!input.completedTurns) return reply(res, deliver())
    assert.equal(input.quality.stage, 'reviewing')
    reply(res, attempts[input.title])
  })
  await assert.rejects(f.run('submit', '非代码', '--criteria', criteria, '--executor', 'model', '--quality-review'), { code: 1 })
  for (const title of Object.keys(attempts)) {
    const previous = f.requests.length
    const goal = await f.submit(title, '--allow-command', JSON.stringify(tool), '--retries', '0')
    await f.request(previous + 2)
    const blocked = await f.state(goal.id, 'blocked')
    assert.notEqual(blocked.quality.stage, 'passed', title)
    assert.equal(readFileSync(join(goal.workspace, 'shipping.mjs'), 'utf8'), source, title)
    assert.equal(existsSync(join(goal.workspace, 'extra.txt')), false, title)
    assert.equal((await f.run('checks', goal.id)).checks.length, 1, title)
    await assert.rejects(f.run('finish', goal.id), { code: 1 })
  }
})

test('大差异仅有路径时拒绝直接通过，跨段补读后可引用本次复核拿到的源码', async t => {
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) {
      const result = deliver(fixed)
      result.edits.unshift({ path: 'a.txt', beforeSha256: null, text: 'a'.repeat(26000) })
      return reply(res, result)
    }
    assert.equal(input.quality.changes.truncated, true)
    assert.doesNotMatch(input.quality.changes.diff, /Math\.ceil/)
    if (n === 2) return reply(res, review(passed))
    if (n === 3) {
      assert.match(input.recentErrors.at(-1).message, /变更原文/)
      return reply(res, { ...progress('working', '补读运费实现'), readFiles: ['shipping.mjs'] })
    }
    if (n === 4) {
      assert.equal(input.code.contents[0].text, fixed)
      return reply(res, { ...progress('working', '交叉检查调用点'), readFiles: ['checkout.mjs'] })
    }
    assert.equal(n, 5)
    assert.equal(input.code.contents[0].path, 'checkout.mjs')
    reply(res, review({ ...passed, paths: ['shipping.mjs', 'checkout.mjs'] }))
  })
  const goal = await f.submit('检查大差异', '--rounds', '1')
  for (let n = 1; n <= 5; n++) await f.request(n)
  const result = await f.state(goal.id, 'review')
  assert.equal(result.errors.length, 1)
  assert.equal(result.errors[0].session.turns, 1)
  assert.equal(result.session.number, 5)
  assert.equal(result.quality.stage, 'passed')
})

test('同轮新增忽略规则隐藏待交付运费模块，在首次验收前阻断', async t => {
  const f = await project(t, res => {
    const result = deliver(fixed)
    result.edits.push({ path: '.gitignore', beforeSha256: null, text: 'shipping.mjs\n' })
    reply(res, result)
  })
  const goal = await f.submit('检查忽略的新增文件', '--retries', '0')
  const blocked = await f.state(goal.id, 'blocked')
  assert.match(blocked.errors.at(-1).message, /忽略.*shipping\.mjs/)
  assert.equal(blocked.lastRealTest, null)
  assert.deepEqual((await f.run('checks', goal.id)).checks, [])
  assert.equal(f.requests.length, 1)
})

test('编辑后命令中断，核对后仍能发现该轮已写入但被忽略的模块', async t => {
  const tool = ['node', '-e', 'setInterval(() => {}, 1000)']
  const f = await project(t, (res, _, n) => {
    if (n === 1) {
      const edits = [...deliver(fixed).edits, { path: '.gitignore', beforeSha256: null, text: 'shipping.mjs\n' }]
      return reply(res, { ...progress('working', '准备运行工具'), edits, runCommand: tool })
    }
    assert.equal(n, 2)
    reply(res, progress('done', '已核对中断', '按现有文件交付'))
  })
  const goal = await f.submit('核对遗漏的交付文件', '--allow-command', JSON.stringify(tool), '--retries', '0')
  const pid = await until('已写入并开始执行', () => f.onDisk(goal.id).inFlight?.workerPid)
  await f.run('pause', goal.id)
  await waitForExit(pid)
  await until('保存中断报告', () => f.onDisk(goal.id).lastCommand?.reason === 'cancelled')
  await f.run('resume', goal.id, '--checked', '进程已退出，保留当前文件。')
  const blocked = await f.state(goal.id, 'blocked')
  assert.equal(blocked.lastRealTest, null)
  assert.match(blocked.errors.at(-1).message, /忽略.*shipping\.mjs/)
  assert.equal(f.requests.length, 2)
})

test('自动验收成功但命令改动工作树，保留真实报告并阻止复核和完成', async t => {
  const f = await project(t, res => reply(res, deliver(fixed)), [
    "import { writeFileSync } from 'node:fs'",
    "writeFileSync('receipt.txt', String(total(1500)))"
  ])
  const goal = await f.submit('拒绝验收时变动的文件')
  const blocked = await f.state(goal.id, 'blocked')
  assert.equal(blocked.errors.at(-1).code, 'WORKSPACE_CHANGED')
  assert.equal(readFileSync(join(goal.workspace, 'receipt.txt'), 'utf8'), '900')
  const report = await f.run('check', goal.id, blocked.lastRealTest.id)
  assert.equal(report.passed, true)
  assert.equal(report.exitCode, 0)
  assert.match(report.output, /checkout passed/)
  assert.equal(f.requests.length, 1)
  assert.equal(blocked.quality.stage, 'coding')
  await assert.rejects(f.run('finish', goal.id), { code: 1 })
})

test('退回后原样提交两次消耗重试预算，中途读文件不重置次数', async t => {
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, deliver())
    if (n === 2) return reply(res, review(issue))
    assert.ok(n <= 5)
    assert.equal(input.quality.stage, 'repairing')
    if (n === 4) return reply(res, { ...progress('working', '重新读取运费函数'), readFiles: ['shipping.mjs'] })
    reply(res, progress('done', '声称完成修复', '运费已修复'))
  })
  const goal = await f.submit('重复交付未修复的运费代码', '--retries', '1')
  await f.request(2)
  await f.request(5)
  const blocked = await f.state(goal.id, 'blocked')
  assert.equal(blocked.quality.stage, 'repairing')
  assert.deepEqual(blocked.quality.issue, issue)
  assert.deepEqual(blocked.errors.map(error => error.code), ['NO_PROGRESS', 'NO_PROGRESS'])
  assert.equal(f.requests.length, 5)
  assert.equal(readFileSync(join(goal.workspace, 'shipping.mjs'), 'utf8'), source)
  await assert.rejects(f.run('finish', goal.id), { code: 1 })
})

test('反例退回后用户更新计费要求，可按新要求重新验收和复核原有实现', async t => {
  const note = '续重改为只按满 500 克收费，1001 克应收 600 分。'
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, deliver())
    if (n === 2) return reply(res, review(issue))
    assert.deepEqual(input.notes.map(item => item.text), [note])
    if (n === 3) return reply(res, progress('done', '核对新口径', '已有实现符合补充要求'))
    assert.equal(n, 4)
    reply(res, review({ ...passed, expected: '600 分', actual: '600 分', impact: '按满 500 克收费。' }))
  })
  const goal = await f.submit('核对计费要求', '--retries', '0')
  const prior = await f.state(goal.id, 'blocked')
  assert.equal(prior.quality.stage, 'repairing')
  await f.run('message', goal.id, note)
  const result = await f.state(goal.id, 'review')
  assert.equal(f.requests[2].input.quality.stage, 'coding')
  assert.equal(f.requests[2].input.session.number, 3)
  assert.equal(result.quality.stage, 'passed')
  assert.equal(result.lastRealTest.workspaceHash, prior.lastRealTest.workspaceHash)
  assert.notEqual(result.lastRealTest.id, prior.lastRealTest.id)
})

test('修复时先补用例、跨段运行验收，复核收到后来被删除的失败用例路径', async t => {
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, deliver())
    if (n === 2) return reply(res, review(issue))
    if (n === 3) return reply(res, { ...progress('working', '新增边界测试'), edits: [boundary] })
    if (n === 4) return reply(res, { ...progress('working', '运行验收'), runTest: true })
    if (n === 5) {
      assert.equal(input.lastRealTest.exitCode, 1)
      const remove = { path: boundary.path, beforeSha256: digest(boundary.text), text: null }
      return reply(res, { ...repair, edits: [...repair.edits, remove] })
    }
    assert.equal(n, 6)
    reply(res, progress('blocked', '需要核对缺失的回归测试'))
  })
  const goal = await f.submit('保留回归用例', '--rounds', '1')
  for (let n = 1; n <= 6; n++) await f.request(n)
  const blocked = await f.state(goal.id, 'blocked')
  const { quality, lastRealTest } = f.requests[5].input
  assert.equal(lastRealTest.passed, true)
  assert.equal(quality.stage, 'reviewing')
  assert.equal(quality.failedTest.id, blocked.checkpoints[3].check.id)
  assert.deepEqual(quality.failedTest.addedFiles, [boundary.path])
  assert.deepEqual(quality.failedTest.missingFiles, [boundary.path])
})

test('修复命令报告先于检查点落盘，核对时只保留该次有效验收的失败证据', () => {
  const report = { id: 'current', purpose: 'model', passed: false, reason: null, exitCode: 1, output: '700 !== 900' }
  const goal = {
    quality: { stage: 'repairing', addedFiles: [boundary.path] }, errors: [],
    session: { id: 'repair', turns: 1, qualityStage: 'repairing' },
    inFlight: { id: report.id, sessionId: 'repair', phase: 'check', edits: [boundary.path], answered: true },
    lastRealTest: report
  }
  for (const change of [{ id: 'previous' }, { purpose: 'tool' }, { reason: 'cancelled' }, { exitCode: 0, passed: true }]) {
    const other = structuredClone(goal)
    Object.assign(other.lastRealTest, change)
    acknowledgeUnknown(other, '已核对中断')
    assert.ok(!other.quality.failedTest)
  }
  acknowledgeUnknown(goal, '已核对命令报告与新增用例')
  assert.deepEqual(goal.quality.failedTest, { id: report.id, exitCode: 1, output: report.output,
    editedFiles: [boundary.path], addedFiles: [boundary.path] })
  assert.equal(goal.errors[0].session.qualityStage, 'repairing')
  assert.equal(goal.session.turns, 1)
})

test('复核退回耗尽预算，重启后保留反例，继续时从修复阶段恢复并重新复核', async t => {
  const f = await project(t, (res, { input, messages }, n) => {
    assert.equal(messages.length, 2)
    if (n === 1) return reply(res, deliver())
    if (n === 2) return reply(res, review(issue))
    if (n === 3) {
      assert.deepEqual(input.quality.issue, issue)
      assert.equal(input.quality.stage, 'repairing')
      return reply(res, repair)
    }
    assert.equal(n, 4)
    assert.equal(input.quality.stage, 'reviewing')
    reply(res, review(passed))
  })
  const goal = await f.submit('保留待修复反例', '--retries', '0')
  await f.request(2)
  const stopped = await f.state(goal.id, 'blocked')
  assert.equal(stopped.lastRealTest.passed, true)
  assert.equal(stopped.quality.stage, 'repairing')
  const rejected = stopped.checkpoints.at(-1)
  assert.deepEqual(rejected.review, issue)
  assert.deepEqual(stopped.quality.issue, rejected.review)
  assert.equal(stopped.errors.at(-1).code, 'REVIEW_LIMIT')
  assert.equal(stopped.errors.at(-1).sessionId, rejected.sessionId)
  assert.notEqual(stopped.session.id, rejected.sessionId)
  await f.stop()
  await f.run('start')
  const prior = await f.run('status', goal.id)
  assert.equal(prior.state, 'blocked')
  assert.deepEqual(prior.quality, stopped.quality)
  await assert.rejects(f.run('finish', goal.id), { code: 1 })
  const preview = await f.run('diff', goal.id, 'shipping.mjs')
  await assert.rejects(f.run('apply', goal.id, '--file', 'shipping.mjs', '--hash', preview.hash), { code: 1, stderr: /复核/ })
  await f.run('resume', goal.id)
  await f.request(4)
  const result = await f.state(goal.id, 'review')
  assert.equal(result.quality.stage, 'passed')
  assert.equal(result.workspace, goal.workspace)
  assert.notEqual(result.lastRealTest.id, stopped.lastRealTest.id)
  assert.deepEqual(result.checkpoints.at(-1).review, passed)
  assert.equal(new Set(f.requests.map(item => item.input.session.id)).size, 4)
})

test('等待复核结论时工作树变化，过期通过无效，继续后重新验收最新文件', async t => {
  let pending
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, deliver(fixed))
    if (n === 2) { pending = res; return }
    assert.ok(n <= 4)
    if (input.quality.stage === 'reviewing') return reply(res, review(passed))
    reply(res, progress('done', '已核对额外文件', '保留用户修改'))
  })
  const goal = await f.submit('核对变动文件')
  await until('首次复核等待结论', () => pending)
  const receipt = f.requests[1].input.lastRealTest
  writeFileSync(join(goal.workspace, 'manual.txt'), '保留这份用户修改')
  reply(pending, review(passed))
  const blocked = await f.state(goal.id, 'blocked')
  assert.notEqual(blocked.quality.stage, 'passed')
  await assert.rejects(f.run('finish', goal.id), { code: 1 })
  await f.run('resume', goal.id)
  await f.request(4)
  const result = await f.state(goal.id, 'review')
  const latest = f.requests.at(-1).input
  assert.equal(result.quality.stage, 'passed')
  assert.ok(latest.quality.changes.files.includes('manual.txt'))
  assert.notEqual(latest.lastRealTest.id, receipt.id)
  assert.notEqual(latest.lastRealTest.workspaceHash, receipt.workspaceHash)
  const preview = await f.run('diff', goal.id, 'shipping.mjs')
  writeFileSync(join(goal.workspace, 'manual.txt'), '复核通过后修改另一个文件')
  await assert.rejects(f.run('apply', goal.id, '--file', 'shipping.mjs', '--hash', preview.hash), { code: 1, stderr: /复核/ })
  assert.equal(existsSync(join(f.repo, 'shipping.mjs')), false)
})

test('复核途中新增要求丢弃旧结论，暂停新复核后重启核对，沿用最新验收和要求', async t => {
  const note = '再复核 1500 克整段续重。'
  let pending, second
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, deliver(fixed))
    if (n === 2) { pending = res; return }
    assert.equal(input.notes.at(-1).text, note)
    if (n === 3) {
      assert.equal(input.quality.stage, 'coding')
      return reply(res, progress('done', '补核续重', '已核对整段续重'))
    }
    assert.equal(input.quality.stage, 'reviewing')
    if (n === 4) { second = res; return }
    assert.equal(n, 5)
    reply(res, review(passed))
  })
  const goal = await f.submit('中断独立复核')
  await until('首次复核在途', () => pending)
  await f.run('message', goal.id, note)
  reply(pending, review(issue))
  await until('新验收完成后再次复核', () => second)
  const paused = await f.run('pause', goal.id)
  reply(second, review(issue))
  await f.stop()
  await f.run('start')
  await assert.rejects(f.run('resume', goal.id), { code: 1, stderr: /核对/ })
  await f.run('resume', goal.id, '--checked', '已确认执行停止，继续检查当前文件')
  const result = await f.state(goal.id, 'review')
  assert.equal(result.quality.stage, 'passed')
  assert.equal(result.lastRealTest.id, paused.lastRealTest.id)
  const superseded = result.errors.find(error => error.action === 'superseded')
  assert.equal(superseded.sessionId, f.requests[1].input.session.id)
  assert.equal(superseded.session.requests, 1)
  assert.equal(superseded.session.turns, 0)
  assert.equal(result.errors.find(error => error.action === 'reconciled').session.qualityStage, 'reviewing')
  assert.equal(f.requests[4].input.lastRealTest.id, paused.lastRealTest.id)
  assert.notEqual(result.lastRealTest.id, f.requests[1].input.lastRealTest.id)
  assert.notEqual(f.requests[4].input.session.id, paused.session.id)
  assert.deepEqual(result.checkpoints.filter(step => step.review).map(step => step.review), [passed])
})

test('暂停复核后用 note 更新要求，一次核对即可回到编程并按新要求验收和复核', async t => {
  const note = '请为 1001 克的续重补回归测试。'
  let pending
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, deliver(fixed))
    if (n === 2) { pending = res; return }
    assert.deepEqual(input.notes.map(item => item.text), [note])
    if (n === 3) {
      assert.equal(input.quality.stage, 'coding')
      return reply(res, { ...progress('done', '按新要求补测试', '覆盖首段续重'), edits: [boundary] })
    }
    assert.equal(n, 4)
    assert.equal(input.quality.stage, 'reviewing')
    reply(res, review(passed))
  })
  const goal = await f.submit('暂停中补充要求')
  await f.request(2)
  const paused = await f.run('pause', goal.id)
  reply(pending, review(issue))
  const noted = await f.run('note', goal.id, note)
  assert.equal(noted.inFlight.id, paused.inFlight.id)
  const resumed = await f.run('resume', goal.id, '--checked', '已核对工作树，继续补测试。')
  assert.equal(resumed.quality.stage, 'coding')
  const { input } = await f.request(4)
  const result = await f.state(goal.id, 'review')
  assert.equal(result.quality.stage, 'passed')
  assert.ok(input.quality.changes.files.includes('boundary.mjs'))
  assert.notEqual(input.lastRealTest.id, paused.lastRealTest.id)
  assert.equal(result.lastRealTest.id, input.lastRealTest.id)
  assert.deepEqual(result.checkpoints.filter(step => step.review).map(step => step.review), [passed])
})

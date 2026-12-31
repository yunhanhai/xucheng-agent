import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { digest, git, snapshot } from '../src/code-workspace.mjs'
import { GoalStore } from '../src/goals.mjs'
import { acknowledgeUnknown } from '../src/model-run.mjs'
import { hiddenEdits, removedRepairChanges, repairFiles } from '../src/quality-review.mjs'
import { progress, reply, service } from './model-support.mjs'
import { fixture, until, waitForExit } from './support.mjs'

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

test('复核证据数组跨段保留，完成时合并为限长文本并一次通过', async t => {
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, deliver(fixed))
    if (n === 2) return reply(res, { ...progress('working', '复核计费和结算'),
      evidence: ['  已核对差异  ', '   ', '验收退出码 0'], readChecks: [input.lastRealTest.id] })
    assert.equal(n, 3)
    reply(res, { ...review(passed), evidence: ['  已核对验收报告 ', '', '调用方与边界'.repeat(600)] })
  })
  const goal = await f.submit('保留复核证据数组', '--rounds', '1', '--retries', '0')
  const { input } = await f.request(3)
  assert.equal(input.handoff.number, 2)
  assert.equal(input.lastProgress.evidence, '已核对差异\n验收退出码 0')
  assert.equal(input.recentProgress.at(-1).evidence, input.lastProgress.evidence)
  assert.equal(input.code.checks[0].id, input.lastRealTest.id)
  const result = await f.state(goal.id, 'review')
  assert.deepEqual(result.errors, [])
  assert.equal(result.checkpoints[1].result.evidence, input.lastProgress.evidence)
  assert.equal(result.checkpoints[2].result.evidence, ('已核对验收报告\n' + '调用方与边界'.repeat(600)).slice(0, 3000))
  assert.deepEqual(result.checkpoints[2].review, passed)
  assert.equal(f.requests.length, 3)
  assert.equal((await f.run('finish', goal.id)).state, 'completed')
})

test('复核证据数组为空或混入非文本时拒收通过结论', async t => {
  const attempts = { '空证据': [], '仅空白': ['  ', '\n'], '混合类型': ['已有依据', { path: 'shipping.mjs' }] }
  const f = await project(t, (res, { input }) => {
    if (!input.completedTurns) return reply(res, deliver(fixed))
    reply(res, { ...review(passed), evidence: attempts[input.title] })
  })
  for (const title of Object.keys(attempts)) {
    const goal = await f.submit(title, '--retries', '0')
    const result = await f.state(goal.id, 'blocked')
    assert.equal(result.errors.at(-1).code, 'INVALID_PROGRESS', title)
    assert.match(result.errors.at(-1).message, /evidence.*字符串/, title)
    assert.equal(result.quality.stage, 'reviewing', title)
    assert.equal(result.checkpoints.length, 1, title)
    assert.equal(result.session.turns, 1, title)
  }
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

test('两项代码任务跨多段后保留完整要求，独立复核跨段读取早期失败验收和成功工具报告', async t => {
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
  let firstTest, firstTool, secondTest, candidateTest
  const f = await project(t, (res, { input, messages }, number) => {
    if (number === 1) return reply(res, { ...progress('done', '安排实现和回归', 'AUTHOR_PLANNING'), tasks: assignments })
    if (number === 2) return reply(res, { ...progress('working', '实现共享运费'), runTest: true, readFiles: ['shipping.mjs'],
      edits: [{ path: 'shipping.mjs', beforeSha256: null, text: source }] })
    if (number === 3) {
      firstTest = input.lastRealTest
      assert.equal(firstTest.exitCode, 1)
      assert.equal(firstTest.passed, false)
      assert.match(firstTest.output, /700 !== 900/)
      assert.equal(input.code.contents[0].text, source)
      return reply(res, { ...progress('working', '修正并单独检查开始续重边界'),
        edits: repair.edits, runCommand: tool, readFiles: ['shipping.mjs'] })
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
    assert.deepEqual(first.execution.checks.map(check => [check.purpose, check.exitCode]), [['model', 1], ['tool', 0]])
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
    if (number <= 13) return reply(res, { ...progress('working', '核对回归关联的第 ' + (number - 6) + ' 项'),
      ...readings[number - 7], ...(number === 13 && { readChecks: [firstTest.id, firstTool.id] }) })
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
      assert.ok(!Object.hasOwn(input.code, 'checks'))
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
      candidateTest = input.lastRealTest
      assert.ok(!Object.hasOwn(input.code, 'checks'))
      return reply(res, { ...progress('working', '独立核对结算边界与原测试'),
        readFiles: ['shipping.mjs', 'checkout.mjs', 'boundary.mjs', 'check.mjs'],
        readChecks: [firstTest.id, firstTool.id] })
    }
    assert.deepEqual(input.lastRealTest, candidateTest)
    assert.deepEqual(input.lastCommand, firstTool)
    if (number === 17) {
      assert.equal(input.code.contents.find(file => file.path === 'shipping.mjs').text, fixed)
      assert.equal(input.code.contents.find(file => file.path === boundary.path).text, boundary.text)
      return reply(res, { ...progress('working', '重新核对两份历史命令报告'), readChecks: [firstTest.id, firstTool.id] })
    }
    assert.equal(number, 18)
    reply(res, review({ ...passed, expected: '运费 800 分，结算 900 分', actual: '共享函数向上取整，结算边界断言及原验收均通过。',
      paths: ['shipping.mjs', 'checkout.mjs', boundary.path] }))
  }, [
    "import assert from 'node:assert/strict'",
    "assert.equal(total(1001), 900)"
  ])
  const goal = await f.submit('实现并独立复核结算边界', '--plan', '--rounds', '2', '--allow-command', JSON.stringify(tool))
  for (let number = 1; number <= 18; number++) {
    const { input } = await f.request(number)
    if (![14, 17, 18].includes(number)) continue
    assert.ok(Array.isArray(input.code.checks), '第 ' + number + ' 轮应收到历史报告')
    assert.deepEqual(input.code.checks.map(check => check.id), [firstTest.id, firstTool.id])
    for (const [index, expected] of [firstTest, firstTool].entries()) {
      const actual = input.code.checks[index]
      assert.equal(actual.output, expected.output)
      assert.deepEqual(actual.argv, expected.argv)
      assert.equal(actual.exitCode, expected.exitCode)
      assert.equal(actual.purpose, expected.purpose)
      assert.equal(actual.passed, expected.passed)
    }
  }
  const result = await f.state(goal.id, 'review')
  assert.equal(result.quality.stage, 'passed')
  assert.equal(result.plan.stage, 'done')
  assert.deepEqual(result.plan.tasks.map(task => task.completedStep), [4, 14])
  const secondRequests = f.requests.slice(4, 14)
  assert.equal(new Set(secondRequests.map(request => request.input.session.id)).size, 5)
  assert.deepEqual(secondRequests.map(request => request.input.guard.round), [1, 2, 1, 2, 1, 2, 1, 2, 1, 2])
  assert.deepEqual(f.requests.slice(15).map(request => request.input.guard.round), [1, 2, 1])
  assert.notEqual(f.requests[17].input.session.id, f.requests[16].input.session.id)
  assert.deepEqual(result.checkpoints.filter(step => step.check).map(step => step.check.id),
    [firstTest.id, firstTool.id, secondTest.id, candidateTest.id])
  assert.deepEqual(result.lastRealTest, candidateTest)
  assert.deepEqual(result.lastCommand, firstTool)
  assert.equal((await f.run('checks', goal.id)).checks.length, 4)
  assert.equal(readFileSync(join(goal.workspace, boundary.path), 'utf8'), boundary.text)
  assert.equal(existsSync(join(f.repo, 'shipping.mjs')), false)
  const finished = await f.run('finish', goal.id)
  assert.equal(finished.state, 'completed')
  const reports = (await f.run('checks', goal.id)).checks.toReversed()
  assert.deepEqual(reports.map(check => [check.purpose, check.exitCode]),
    [['model', 1], ['tool', 0], ['model', 0], ['model', 0], ['finish', 0]])
  for (const expected of [firstTest, firstTool, secondTest]) {
    const saved = await f.run('check', goal.id, expected.id)
    assert.equal(saved.output, expected.output)
    assert.deepEqual(saved.argv, expected.argv)
    assert.equal(saved.exitCode, expected.exitCode)
    assert.equal(saved.purpose, expected.purpose)
    if (expected === secondTest) continue
    for (const request of [f.requests[13], f.requests[16], f.requests[17]]) {
      const received = request.input.code.checks.find(check => check.id === expected.id)
      assert.equal(received.output, saved.output)
      assert.deepEqual(received.argv, saved.argv)
      assert.equal(received.exitCode, saved.exitCode)
      assert.equal(received.purpose, saved.purpose)
    }
  }
})

test('历史报告参数在写文件和运行命令前校验，拒绝无效或重复 ID、超额和非 working 请求', async t => {
  const ids = Array.from({ length: 5 }, () => randomUUID())
  const attempts = {
    '报告列表不是数组': { readChecks: ids[0] },
    '报告 ID 不是 UUID': { readChecks: ['../goals'] },
    '报告 ID 不是字符串': { readChecks: [7] },
    '报告 ID 重复': { readChecks: [ids[0], ids[0]] },
    '超过四份报告': { readChecks: ids },
    '完成时读取报告': { status: 'done', readChecks: [ids[0]] },
    '阻断时读取报告': { status: 'blocked', readChecks: [ids[0]] }
  }
  const tool = ['node', '-e', "require('node:fs').writeFileSync('extra.txt','unexpected')"]
  const f = await project(t, (res, { input }) => {
    const attempt = attempts[input.title]
    const status = attempt.status ?? 'working'
    reply(res, { ...progress(status, '写入前核对历史报告', '核对参数后交付'), ...attempt,
      edits: deliver(fixed).edits, ...(status === 'working' && { runCommand: tool }) })
  })
  for (const title of Object.keys(attempts)) {
    const previous = f.requests.length
    const goal = await f.submit(title, '--allow-command', JSON.stringify(tool), '--retries', '0')
    const blocked = await f.state(goal.id, 'blocked')
    assert.equal(blocked.errors.at(-1).code, 'INVALID_PROGRESS', title)
    assert.deepEqual(blocked.checkpoints, [], title)
    assert.equal(f.requests.length, previous + 1, title)
    assert.equal(existsSync(join(goal.workspace, 'shipping.mjs')), false, title)
    assert.equal(existsSync(join(goal.workspace, 'extra.txt')), false, title)
    assert.equal(blocked.lastRealTest, null, title)
    assert.ok(!blocked.lastCommand, title)
    assert.deepEqual((await f.run('checks', goal.id)).checks, [], title)
  }
})

test('历史报告逐项返回坏 JSON、跨目标和缺失错误，修复报告后同一读取请求可以继续', async t => {
  let pending, repairing, reading, originalTest
  const f = await project(t, (res, { input }, number) => {
    if (input.title === '另一目标的报告') {
      return reply(res, input.quality.stage === 'coding' ? deliver(fixed) : review(passed))
    }
    if (number === 3) return reply(res, deliver(fixed))
    if (number === 4) { originalTest = input.lastRealTest; pending = res; return }
    if (number === 5) { repairing = res; return }
    if (number === 6) return reply(res, reading)
    assert.equal(number, 7)
    reply(res, review(passed))
  })
  const other = await f.submit('另一目标的报告')
  const otherResult = await f.state(other.id, 'review')
  const otherId = otherResult.lastRealTest.id
  const goal = await f.submit('检查损坏的历史报告', '--rounds', '10', '--retries', '0')
  await f.request(4)
  const file = join(goal.runtime, 'checks', originalTest.id + '.json')
  const bytes = readFileSync(file)
  writeFileSync(file, '{ incomplete')
  writeFileSync(join(goal.runtime, 'checks', otherId + '.json'),
    readFileSync(join(other.runtime, 'checks', otherId + '.json')))
  const missingId = randomUUID()
  reading = { ...progress('working', '继续核对同一批历史报告'), readFiles: ['shipping.mjs'],
    readChecks: [originalTest.id, otherId, missingId] }
  reply(pending, reading)
  const { input: broken } = await f.request(5)
  assert.deepEqual(broken.code.checks.map(check => check.id), reading.readChecks)
  for (const [index, pattern] of [/JSON.*损坏/, /不匹配/, /不存在/].entries()) {
    assert.deepEqual(Object.keys(broken.code.checks[index]).filter(key => key !== 'execution').sort(), ['error', 'id'])
    if (index === 0) assert.ok(broken.code.checks[index].execution)
    else assert.equal(broken.code.checks[index].execution, undefined)
    assert.match(broken.code.checks[index].error, pattern)
    await assert.rejects(f.run('check', goal.id, reading.readChecks[index]), { code: 1, stderr: pattern })
  }
  assert.deepEqual(f.onDisk(goal.id).lastRealTest, originalTest)
  writeFileSync(file, bytes)
  reply(repairing, reading)
  const { input: repaired } = await f.request(6)
  const report = repaired.code.checks[0]
  assert.equal(report.id, originalTest.id)
  assert.equal(report.output, originalTest.output)
  assert.deepEqual(report.argv, originalTest.argv)
  assert.equal(report.exitCode, 0)
  assert.equal(report.purpose, 'model')
  assert.equal(report.workspaceHash, undefined)
  await f.request(7)
  const result = await f.state(goal.id, 'review')
  assert.equal(result.quality.stage, 'passed')
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.lastRealTest, originalTest)
  assert.ok(!result.lastCommand)
  assert.equal(result.checkpoints.filter(step => step.check).length, 1)
  assert.equal(f.requests.length, 7)
  assert.equal(readFileSync(join(goal.workspace, 'shipping.mjs'), 'utf8'), fixed)
  assert.equal((await f.run('check', goal.id, originalTest.id)).output, report.output)
})

test('历史报告待取请求跨轮数上限、暂停和重启保留，核对后新会话继续独立复核并保存格式 8', async t => {
  let pending, originalTest
  const f = await project(t, (res, { input }, number) => {
    if (number === 1) return reply(res, deliver(fixed))
    if (number === 2) {
      originalTest = input.lastRealTest
      return reply(res, { ...progress('working', '核对源码和历史验收'), readFiles: ['shipping.mjs'],
        readChecks: [originalTest.id] })
    }
    if (number === 3) { pending = res; return }
    assert.equal(number, 4)
    reply(res, review(passed))
  })
  const goal = await f.submit('重启后继续读取报告', '--rounds', '1')
  const { input: interrupted } = await f.request(3)
  assert.deepEqual(interrupted.code.checks.map(check => check.id), [originalTest.id])
  assert.equal(interrupted.code.contents[0].text, fixed)
  const paused = await f.run('pause', goal.id)
  reply(pending, review(issue))
  assert.ok(paused.inFlight.dispatchedAt)
  assert.deepEqual(paused.readChecks, [originalTest.id])
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 8)
  await f.stop()
  const saved = new GoalStore(f.home).get(goal.id)
  assert.deepEqual(saved.readChecks, [originalTest.id])
  assert.equal(saved.state, 'paused')
  await f.run('start')
  await assert.rejects(f.run('resume', goal.id), { code: 1, stderr: /核对/ })
  await f.run('resume', goal.id, '--checked', '已核对旧请求停止，继续读取原报告和当前源码。')
  const { input: resumed } = await f.request(4)
  assert.notEqual(resumed.session.id, paused.session.id)
  assert.equal(resumed.guard.round, 1)
  assert.deepEqual(resumed.code.checks, interrupted.code.checks)
  assert.equal(resumed.code.contents[0].text, fixed)
  assert.deepEqual(resumed.lastRealTest, originalTest)
  const result = await f.state(goal.id, 'review')
  assert.equal(result.quality.stage, 'passed')
  assert.deepEqual(result.checkpoints.filter(step => step.review).map(step => step.review), [passed])
  assert.deepEqual(result.lastRealTest, originalTest)
  assert.equal((await f.run('checks', goal.id)).checks.length, 1)
  assert.equal(result.readChecks?.length ?? 0, 0)
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 10)
  assert.ok(resumed.code.checks[0].execution)
  assert.deepEqual(new GoalStore(f.home).get(goal.id).checkpoints.at(-1).input.code.checks, resumed.code.checks)
})

test('命令目录让单个子任务超过八份报告后在新复核会话自主找回首次失败', async t => {
  const tool = ['node', '-e', "import('./shipping.mjs').then(({ shippingCents }) => { if (shippingCents(1001) !== 800) process.exit(7); console.log('catalog boundary passed') })"]
  let discoveredId
  const f = await project(t, (res, { input }, number) => {
    if (number === 1) return reply(res, { ...progress('done', '安排实现和构建检查', '完成运费实现后核对结算边界'),
      tasks: [{ title: '实现运费并检查边界', description: criteria }] })
    if (number === 2) return reply(res, { ...progress('working', '先复现结算边界'),
      edits: deliver().edits, runTest: true, readFiles: ['shipping.mjs'] })
    if (number === 3) {
      assert.equal(input.lastRealTest.passed, false)
      return reply(res, { ...progress('working', '修正边界并执行第一次构建检查'),
        edits: repair.edits, runCommand: tool })
    }
    if (number <= 10) return reply(res, { ...progress('working', '执行第 ' + (number - 2) + ' 次构建检查'), runCommand: tool })
    if (number === 11) return reply(res, progress('done', '子任务已完成', '结算边界已修正，八次构建检查通过'))
    if (number === 12) return reply(res, progress('done', '汇总运费实现和构建检查', '运费函数已修正，交给后台整体验收'))
    if (number === 13) {
      assert.equal(input.quality.stage, 'reviewing')
      assert.equal(input.plan.tasks[0].execution.totalChecks, 9)
      assert.equal(input.plan.tasks[0].execution.checks.length, 8)
      assert.ok(input.plan.tasks[0].execution.checks.every(check => check.passed && check.purpose === 'tool'))
      assert.deepEqual(input.recentProgress, [])
      assert.deepEqual(input.recentErrors, [])
      assert.ok(!input.quality.failedTest)
      return reply(res, { ...progress('working', '列出实现期命令目录'), listChecks: true, readFiles: ['shipping.mjs'] })
    }
    if (number === 14) {
      const history = input.code.checkHistory
      assert.ok(history, '独立复核应收到可自主定位早期报告的命令目录')
      assert.equal(history.totalChecks, 10)
      assert.equal(history.checks.length, 10)
      const failed = history.checks.find(check => check.passed === false)
      assert.ok(failed, '模型须从目录发现首次失败报告')
      discoveredId = failed.id
      return reply(res, { ...progress('working', '核对目录中的早期失败和当前实现'), listChecks: true,
        readChecks: [failed.id], readFiles: ['shipping.mjs', 'checkout.mjs'] })
    }
    assert.equal(number, 15)
    assert.equal(input.code.checks[0].id, discoveredId)
    assert.equal(input.code.checks[0].passed, false)
    assert.match(input.code.checks[0].output, /700 !== 900/)
    assert.equal(input.code.contents.find(file => file.path === 'shipping.mjs').text, fixed)
    reply(res, review({ ...passed, paths: ['shipping.mjs', 'checkout.mjs'] }))
  }, [
    "import assert from 'node:assert/strict'",
    "assert.equal(total(1001), 900)"
  ])
  const goal = await f.submit('自主发现长子任务的早期失败', '--plan', '--rounds', '2', '--allow-command', JSON.stringify(tool))
  for (let number = 1; number <= 15; number++) {
    const { input } = await f.request(number)
    if (number === 14) assert.ok(input.code.checkHistory, '查询后应返回 code.checkHistory')
  }
  const result = await f.state(goal.id, 'review')
  const firstCheck = result.checkpoints.find(step => step.check?.passed === false).check
  const initialReview = f.requests[12].input
  assert.ok(!JSON.stringify(initialReview).includes(firstCheck.id), '复核首轮不能预先获知被省略的失败 ID')
  assert.equal(discoveredId, firstCheck.id)
  assert.equal(result.quality.stage, 'passed')
  assert.equal(result.plan.stage, 'done')
  assert.deepEqual(result.lastRealTest, initialReview.lastRealTest)
  assert.deepEqual(result.lastCommand, initialReview.lastCommand)
  assert.equal(result.checkpoints.filter(step => step.check).length, 10)
  assert.equal((await f.run('checks', goal.id)).checks.length, 10)
  assert.ok(!Object.hasOwn(result, 'listChecks'))
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 10)
  assert.ok(result.checkpoints.some(step => step.input.code?.checkHistory?.checks?.some(check => check.execution)))
})

test('命令目录分页跨段遍历二十一份真实报告，查询期间新增命令后仍找回首份成功', async t => {
  const tool = ['node', '-e', "console.log('catalog build passed')"]
  let firstPageIds, selectedId
  const f = await project(t, (res, { input }, number) => {
    if (number <= 21) return reply(res, { ...progress('working', '执行第 ' + number + ' 次构建'),
      ...(number === 1 && { edits: deliver(fixed).edits }), runCommand: tool })
    if (number === 22) return reply(res, { ...progress('working', '按页列出已执行的命令'),
      listChecks: true, readFiles: ['shipping.mjs'] })
    if (number === 23) {
      const history = input.code.checkHistory
      assert.ok(history, '长直接编码任务应收到第一页命令目录')
      assert.equal(history.totalChecks, 21)
      assert.equal(history.checks.length, 20)
      firstPageIds = history.checks.map(check => check.id)
      assert.deepEqual(firstPageIds, [...firstPageIds].sort((a, b) => b.localeCompare(a)))
      assert.equal(history.nextBefore, firstPageIds.at(-1))
      assert.equal(history.truncated, true)
      const oldest = history.checks.toSorted((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))[0]
      return reply(res, { ...progress('working', '保留首份报告候选并继续查询下一页'),
        evidence: JSON.stringify({ id: oldest.id, startedAt: oldest.startedAt }),
        listChecks: { before: history.nextBefore.toUpperCase() }, runCommand: tool, readFiles: ['shipping.mjs'] })
    }
    if (number === 24) {
      const history = input.code.checkHistory
      assert.ok(history, '游标查询应返回下一页命令目录')
      assert.equal(history.before, firstPageIds.at(-1))
      assert.equal(history.totalChecks, 22)
      assert.ok(history.checks.length >= 1 && history.checks.length <= 2)
      assert.ok(history.checks.every(check => check.id < history.before && !firstPageIds.includes(check.id)))
      assert.ok(!history.nextBefore)
      assert.ok(!history.truncated)
      const previous = JSON.parse(input.lastProgress.evidence)
      const oldest = [previous, ...history.checks].toSorted((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))[0]
      selectedId = oldest.id
      return reply(res, { ...progress('working', '读取目录中最早执行的成功报告'),
        readChecks: [oldest.id], listChecks: true, readFiles: ['shipping.mjs'] })
    }
    if (number === 25) {
      assert.equal(input.code.checks[0].id, selectedId)
      assert.equal(input.code.checks[0].passed, true)
      assert.match(input.code.checks[0].output, /catalog build passed/)
      assert.equal(input.code.checkHistory.totalChecks, 22)
      const checks = input.code.checkHistory.checks.filter(check => check.id !== selectedId).slice(0, 4)
      return reply(res, { ...progress('working', '补查目录中的四份成功报告'),
        readChecks: checks.map(check => check.id), listChecks: true, readFiles: ['shipping.mjs'] })
    }
    if (number === 26) {
      assert.equal(input.code.checks.length, 4)
      assert.ok(input.code.checks.every(check => check.id !== selectedId && check.passed && check.purpose === 'tool'))
      assert.ok(input.code.checks.every(check => /catalog build passed/.test(check.output)))
      return reply(res, progress('done', '已找回首份成功并核对当前实现', '运费模块和二十二份构建报告已核对'))
    }
    assert.equal(number, 27)
    assert.equal(input.quality.stage, 'reviewing')
    assert.ok(!Object.hasOwn(input.code, 'checkHistory'), '角色切换应清理目录请求')
    assert.ok(!Object.hasOwn(input.code, 'checks'))
    reply(res, review(passed))
  })
  const goal = await f.submit('长直接编码自主分页定位报告', '--rounds', '1', '--allow-command', JSON.stringify(tool))
  for (let number = 1; number <= 27; number++) {
    const { input } = await f.request(number)
    if (number === 23 || number === 24) assert.ok(input.code.checkHistory, '查询后应返回 code.checkHistory')
  }
  const result = await f.state(goal.id, 'review')
  const firstPage = f.requests[22].input.code.checkHistory.checks
  const secondPage = f.requests[23].input.code.checkHistory.checks
  const observed = new Set([...firstPage, ...secondPage].map(check => check.id))
  const initialChecks = result.checkpoints.slice(0, 21).map(step => step.check.id)
  assert.ok(initialChecks.every(id => observed.has(id)), '分页期间新增报告不能跳过原来的任何报告')
  assert.equal(selectedId, initialChecks[0])
  const readIds = new Set(f.requests.slice(24, 26).flatMap(request => request.input.code.checks.map(check => check.id)))
  assert.equal(readIds.size, 5, '超过四份正文应根据目录分轮读取')
  assert.ok(!JSON.stringify(f.requests[21].input).includes(selectedId), '目录查询前不能预知首份报告 ID')
  assert.notEqual(f.requests[22].input.session.id, f.requests[23].input.session.id)
  assert.equal(result.quality.stage, 'passed')
  assert.equal(result.checkpoints.filter(step => step.check).length, 23)
  assert.equal((await f.run('checks', goal.id)).checks.length, 23)
  assert.equal(result.checkpoints.filter(step => step.check?.purpose === 'tool').length, 22)
  assert.ok(!Object.hasOwn(result, 'listChecks'))
})

test('命令目录参数在写文件和运行命令前校验，拒绝错误形状、游标和非 working 请求', async t => {
  const attempts = {
    '目录请求为字符串': { listChecks: 'true' },
    '目录请求为数字': { listChecks: 1 },
    '目录请求为零': { listChecks: 0 },
    '目录请求为空字符串': { listChecks: '' },
    '目录请求为数组': { listChecks: [] },
    '目录游标不是字符串': { listChecks: { before: 7 } },
    '目录游标为空值': { listChecks: { before: null } },
    '目录游标为空字符串': { listChecks: { before: '' } },
    '目录游标越界': { listChecks: { before: '../goals' } },
    '完成时查询目录': { status: 'done', listChecks: true },
    '阻断时查询目录': { status: 'blocked', listChecks: true }
  }
  const tool = ['node', '-e', "require('node:fs').writeFileSync('extra.txt','unexpected')"]
  const f = await project(t, (res, { input }) => {
    const attempt = attempts[input.title]
    const status = attempt.status ?? 'working'
    reply(res, { ...progress(status, '写入前核对命令目录', '核对参数后交付'), ...attempt,
      edits: deliver(fixed).edits, ...(status === 'working' && { runCommand: tool }) })
  })
  for (const title of Object.keys(attempts)) {
    const previous = f.requests.length
    const goal = await f.submit(title, '--allow-command', JSON.stringify(tool), '--retries', '0')
    const blocked = await f.state(goal.id, 'blocked')
    assert.equal(blocked.errors.at(-1).code, 'INVALID_PROGRESS', title)
    assert.deepEqual(blocked.checkpoints, [], title)
    assert.equal(f.requests.length, previous + 1, title)
    assert.equal(existsSync(join(goal.workspace, 'shipping.mjs')), false, title)
    assert.equal(existsSync(join(goal.workspace, 'extra.txt')), false, title)
    assert.equal(blocked.lastRealTest, null, title)
    assert.ok(!blocked.lastCommand, title)
    assert.deepEqual((await f.run('checks', goal.id)).checks, [], title)
  }
})

test('命令目录请求跨轮数上限和暂停重启保留，核对后继续复核并保存格式九', async t => {
  let pending
  const f = await project(t, (res, _, number) => {
    if (number === 1) return reply(res, deliver(fixed))
    if (number === 2) return reply(res, { ...progress('working', '列出实际验收目录'), listChecks: true, readFiles: ['shipping.mjs'] })
    if (number === 3) { pending = res; return }
    assert.equal(number, 4)
    reply(res, review(passed))
  })
  const goal = await f.submit('重启后继续查询命令目录', '--rounds', '1')
  const { input: interrupted } = await f.request(3)
  assert.ok(interrupted.code.checkHistory, '暂停前应收到命令目录')
  assert.equal(interrupted.code.checkHistory.totalChecks, 1)
  assert.equal(interrupted.code.contents[0].text, fixed)
  const reportFile = join(goal.runtime, 'checks', interrupted.lastRealTest.id + '.json')
  const reportBytes = readFileSync(reportFile)
  const paused = await f.run('pause', goal.id)
  reply(pending, review(issue))
  assert.ok(paused.inFlight.dispatchedAt)
  assert.deepEqual(paused.listChecks, {})
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 9)
  await f.stop()
  const saved = new GoalStore(f.home).get(goal.id)
  assert.deepEqual(saved.listChecks, {})
  assert.equal(saved.state, 'paused')
  await f.run('start')
  await assert.rejects(f.run('resume', goal.id), { code: 1, stderr: /核对/ })
  await f.run('resume', goal.id, '--checked', '已核对旧请求停止，继续读取原目录和当前源码。')
  const { input: resumed } = await f.request(4)
  assert.notEqual(resumed.session.id, paused.session.id)
  assert.equal(resumed.guard.round, 1)
  assert.deepEqual(resumed.code.checkHistory, interrupted.code.checkHistory)
  assert.equal(resumed.code.contents[0].text, fixed)
  assert.deepEqual(resumed.lastRealTest, interrupted.lastRealTest)
  const result = await f.state(goal.id, 'review')
  assert.equal(result.quality.stage, 'passed')
  assert.deepEqual(result.lastRealTest, interrupted.lastRealTest)
  assert.ok(!result.lastCommand)
  assert.equal((await f.run('checks', goal.id)).checks.length, 1)
  assert.deepEqual(readFileSync(reportFile), reportBytes)
  assert.ok(!Object.hasOwn(result, 'listChecks'))
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 10)
  assert.ok(resumed.code.checkHistory.checks[0].execution)
  assert.deepEqual(new GoalStore(f.home).get(goal.id).checkpoints.at(-1).input.code.checkHistory, resumed.code.checkHistory)
})

test('命令目录变化允许相同请求继续，空页和错误页保存格式九，重复相同页面仍拒绝无进展', async t => {
  const reading = { ...progress('working', '核对同一命令目录'), listChecks: true, readFiles: ['check.mjs'] }
  let pending
  const f = await project(t, (res, _, number) => {
    if (number === 2) { pending = res; return }
    assert.ok(number <= 4, '重复目录读取应按重试预算停止')
    reply(res, reading)
  })
  const goal = await f.submit('相同目录请求核对实际变化', '--rounds', '10', '--retries', '0')
  const { input: empty } = await f.request(2)
  assert.ok(empty.code.checkHistory, '空目录应返回明确的目录结果')
  assert.equal(empty.code.checkHistory.totalChecks, 0)
  assert.deepEqual(empty.code.checkHistory.checks, [])
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 9)
  const badId = randomUUID()
  mkdirSync(join(goal.runtime, 'checks'), { recursive: true })
  writeFileSync(join(goal.runtime, 'checks', badId + '.json'), '{ incomplete')
  reply(pending, reading)
  const { input: changed } = await f.request(3)
  assert.equal(changed.code.checkHistory.totalChecks, 1)
  assert.equal(changed.code.checkHistory.checks[0].id, badId)
  assert.match(changed.code.checkHistory.checks[0].error, /JSON.*损坏/)
  const blocked = await f.state(goal.id, 'blocked')
  assert.equal(blocked.errors.length, 1)
  assert.equal(blocked.errors[0].code, 'NO_PROGRESS')
  assert.equal(blocked.checkpoints.length, 3, '目录变化应先被接受，下一次相同页面才拒绝')
  assert.equal(f.requests.length, 4)
  assert.deepEqual(blocked.listChecks, {})
  assert.equal(blocked.lastRealTest, null)
  assert.ok(!blocked.lastCommand)
  assert.equal(blocked.checkpoints.filter(step => step.check).length, 0)
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 9)
  const saved = new GoalStore(f.home).get(goal.id)
  assert.deepEqual(saved.checkpoints[1].input.code.checkHistory, empty.code.checkHistory)
  assert.deepEqual(saved.checkpoints[2].input.code.checkHistory, changed.code.checkHistory)
  assert.equal((await f.run('checks', goal.id)).checks.length, 1)
})

test('命令目录删除和未知游标返回错误，重新列出后收到空目录并保留原验收结果', async t => {
  const missingId = randomUUID()
  let pending, relisted
  const f = await project(t, (res, _, number) => {
    if (number === 1) return reply(res, deliver(fixed))
    if (number === 2) return reply(res, { ...progress('working', '定位验收目录'), listChecks: true, readFiles: ['shipping.mjs'] })
    if (number === 3) { pending = res; return }
    if (number === 4) return reply(res, { ...progress('working', '重新定位命令目录'),
      listChecks: { before: missingId.toUpperCase() }, readFiles: ['shipping.mjs'] })
    if (number === 5) return reply(res, { ...progress('working', '重新定位命令目录'), listChecks: true, readFiles: ['shipping.mjs'] })
    assert.equal(number, 6)
    relisted = res
  })
  const goal = await f.submit('删除游标后重新定位目录', '--rounds', '1', '--retries', '0')
  const { input: first } = await f.request(3)
  assert.ok(first.code.checkHistory, '应先从目录取得有效游标')
  const cursor = first.code.checkHistory.checks[0].id
  const reportFile = join(goal.runtime, 'checks', cursor + '.json')
  const reportBytes = readFileSync(reportFile)
  unlinkSync(reportFile)
  try {
    reply(pending, { ...progress('working', '重新定位命令目录'),
      listChecks: { before: cursor.toUpperCase() }, readFiles: ['shipping.mjs'] })
    for (const [number, before] of [[4, cursor], [5, missingId]]) {
      const { input } = await f.request(number)
      const history = input.code.checkHistory
      assert.ok(history, '游标失效时应返回目录读取结果')
      assert.equal(history.before, before)
      assert.equal(typeof history.error, 'string')
      assert.ok(history.error.length)
      assert.ok(!Object.hasOwn(history, 'checks'), '失效游标应明确报错')
      assert.deepEqual(input.lastRealTest, first.lastRealTest)
    }
    const { input: empty } = await f.request(6)
    assert.equal(empty.code.checkHistory.totalChecks, 0)
    assert.deepEqual(empty.code.checkHistory.checks, [])
    assert.ok(!empty.code.checkHistory.error)
    assert.ok(!empty.code.checkHistory.nextBefore)
    writeFileSync(reportFile, reportBytes)
    reply(relisted, review(passed))
    const result = await f.state(goal.id, 'review')
    assert.equal(result.quality.stage, 'passed')
    assert.deepEqual(result.lastRealTest, first.lastRealTest)
    assert.ok(!result.lastCommand)
    assert.equal(result.errors.length, 0)
    assert.equal(result.checkpoints.filter(step => step.check).length, 1)
    assert.equal((await f.run('checks', goal.id)).checks.length, 1)
    assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 10)
  } finally { writeFileSync(reportFile, reportBytes) }
})

test('已核对报告跨暂停重启进入前序任务记录，后续任务和复核读到完整执行归属', async t => {
  const assignments = [
    { title: '准备运费实现', description: '新增 shipping.mjs 和 prepared.txt，按开始续重计费，执行准备命令并保留中断核对依据。' },
    { title: '核对准备结果', description: '读取第一项的实际命令和运费代码，核对已取消命令与后来成功命令的执行范围。' }
  ]
  const slow = ['node', '-e', "require('node:fs').writeFileSync('tool.pid', String(process.pid)); setInterval(() => {}, 1000)"]
  const fast = ['node', '-e', "console.log('prepared boundary passed')"]
  let nextTask, evidence
  const f = await project(t, (res, _, number) => {
    if (number === 1) return reply(res, { ...progress('done', '安排准备和核对两项任务', '先准备运费实现，再独立核对实际命令'), tasks: assignments })
    if (number === 2) return reply(res, { ...progress('working', '写入准备结果并执行工具'), runCommand: slow,
      edits: [...deliver(fixed).edits, { path: 'prepared.txt', beforeSha256: null, text: 'first task prepared' },
        { path: '.gitignore', beforeSha256: null, text: 'tool.pid\n' }] })
    if (number === 3) return reply(res, { ...progress('working', '核对中断后执行另一条准备命令'), runCommand: fast })
    if (number === 4) return reply(res, progress('done', '准备工作已完成', '保留已核对的取消报告和后续成功报告'))
    if (number === 5) { nextTask = res; return }
    if (number === 6) { evidence = res; return }
    if (number === 7) return reply(res, progress('done', '汇总准备和核对结果', '运费模块与实际命令记录已核对'))
    assert.equal(number, 8)
    reply(res, review(passed))
  })
  const goal = await f.submit('恢复已核对的前序准备记录', '--plan', '--rounds', '2',
    '--allow-command', JSON.stringify(slow), '--allow-command', JSON.stringify(fast))
  const pidFile = join(goal.workspace, 'tool.pid')
  const pid = await until('第一项工具已运行', () => existsSync(pidFile) && Number(readFileSync(pidFile, 'utf8')))
  const pending = f.onDisk(goal.id).inFlight
  const assignment = f.requests[1].input.plan.task
  await f.run('pause', goal.id)
  await waitForExit(pid)
  await waitForExit(pending.workerPid)
  const cancelled = await until('第一项取消报告已保存', () => {
    const check = f.onDisk(goal.id).lastCommand
    return check?.id === pending.id && check.reason === 'cancelled' && check
  })
  const reportFile = join(goal.runtime, 'checks', pending.id + '.json')
  const reportBytes = readFileSync(reportFile)
  await f.stop()
  await f.run('start')
  await f.run('resume', goal.id, '--checked', '已核对工具退出与准备文件，保留取消报告后继续。')
  const { input: next } = await f.request(5)
  const first = next.plan.tasks[0]
  assert.equal(first.execution.totalChecks, 2, '前序任务应包含已核对的取消报告和后来成功报告')
  assert.deepEqual(first.execution.checks.map(check => check.id), [pending.id, next.lastCommand.id])
  assert.deepEqual(first.execution.editedFiles.toSorted(), ['.gitignore', 'prepared.txt', 'shipping.mjs'])
  assert.equal(first.execution.totalFiles, 3)
  const recovered = first.execution.checks[0]
  assert.equal(recovered.step, null)
  assert.equal(recovered.afterStep, 1)
  assert.equal(recovered.reconciled, true)
  assert.equal(recovered.passed, false)
  assert.equal(recovered.reason, 'cancelled')
  assert.deepEqual(recovered.argv, slow)
  assert.equal(first.execution.checks[1].step, 2)
  assert.equal(first.execution.checks[1].passed, true)
  const reconciled = f.onDisk(goal.id).errors.find(error => error.action === 'reconciled')
  assert.equal(reconciled.check.id, pending.id)
  assert.equal(reconciled.afterStep, 1)
  assert.equal(reconciled.cycle, 1)
  assert.equal(reconciled.task.id, assignment.id)
  assert.equal(reconciled.task.description, assignments[0].description)
  assert.equal(reconciled.task.revision, 0)
  assert.equal(readFileSync(join(goal.workspace, 'prepared.txt'), 'utf8'), 'first task prepared')
  reply(nextTask, { ...progress('working', '读取前序任务已核对的命令和代码'), listChecks: true,
    readChecks: [recovered.id], readFiles: ['shipping.mjs'] })
  const { input: inspected } = await f.request(6)
  const row = inspected.code.checkHistory.checks.find(check => check.id === recovered.id)
  assert.equal(row.execution.sessionId, pending.sessionId)
  assert.equal(row.execution.cycle, 1)
  assert.equal(row.execution.afterStep, 1)
  assert.equal(row.execution.reconciled, true)
  assert.deepEqual(row.execution.task, { id: assignment.id, title: assignments[0].title, revision: 0 })
  const historical = inspected.code.checks[0]
  assert.equal(historical.id, pending.id)
  assert.equal(historical.reason, 'cancelled')
  assert.equal(historical.execution.sessionId, pending.sessionId)
  assert.equal(historical.execution.afterStep, 1)
  assert.equal(historical.execution.reconciled, true)
  assert.deepEqual(historical.execution.task, { id: assignment.id, title: assignments[0].title,
    description: assignments[0].description, revision: 0 })
  assert.equal(inspected.code.contents[0].text, fixed)
  assert.equal(inspected.lastCommand.id, next.lastCommand.id)
  reply(evidence, progress('done', '核对前序任务的两份命令', '取消报告属于准备阶段，后续准备命令成功，运费代码符合约定'))
  await f.request(8)
  const result = await f.state(goal.id, 'review')
  assert.equal(result.quality.stage, 'passed')
  assert.equal(result.plan.stage, 'done')
  assert.equal(f.requests[7].input.plan.tasks[0].execution.totalChecks, 2)
  assert.deepEqual(f.requests[7].input.recentErrors, [])
  assert.equal(result.checkpoints.filter(step => step.check).length, 2)
  assert.equal((await f.run('checks', goal.id)).checks.length, 3)
  assert.equal((await f.run('check', goal.id, cancelled.id)).reason, 'cancelled')
  assert.deepEqual(readFileSync(reportFile), reportBytes)
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 10)
  assert.deepEqual(new GoalStore(f.home).get(goal.id).errors.find(error => error.action === 'reconciled').check, reconciled.check)
})

test('复核拒绝写文件、运行已授权命令、重跑验收和缺少依据的通过结论', async t => {
  const tool = ['node', '-e', "require('node:fs').writeFileSync('extra.txt','unexpected')"]
  const attempts = {
    '越权修改': { ...progress('working', '直接修复'), edits: repair.edits },
    '越权工具': { ...progress('working', '运行命令'), runCommand: tool },
    '越权验收': { ...progress('working', '再次验收'), runTest: true },
    '只有断言': progress('done', '复核完成', '通过'),
    '结论夹带待读报告': { ...review(passed), readChecks: [randomUUID()] },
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

test('大差异仅有路径时历史报告仍需补查变更原文，跨段读取后可独立复核通过', async t => {
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) {
      const result = deliver(fixed)
      result.edits.unshift({ path: 'a.txt', beforeSha256: null, text: 'a'.repeat(26000) })
      return reply(res, result)
    }
    assert.equal(input.quality.changes.truncated, true)
    assert.doesNotMatch(input.quality.changes.diff, /Math\.ceil/)
    if (n === 2) return reply(res, { ...progress('working', '先核对历史验收报告'), readChecks: [input.lastRealTest.id] })
    if (n === 3) return reply(res, review(passed))
    if (n === 4) {
      assert.match(input.recentErrors.at(-1).message, /变更原文/)
      return reply(res, { ...progress('working', '补读运费实现'), readFiles: ['shipping.mjs'] })
    }
    if (n === 5) {
      assert.equal(input.code.contents[0].text, fixed)
      return reply(res, { ...progress('working', '交叉检查调用点'), readFiles: ['checkout.mjs'] })
    }
    assert.equal(n, 6)
    assert.equal(input.code.contents[0].path, 'checkout.mjs')
    reply(res, review({ ...passed, paths: ['shipping.mjs', 'checkout.mjs'] }))
  })
  const goal = await f.submit('检查大差异', '--rounds', '1')
  for (let n = 1; n <= 6; n++) {
    const { input } = await f.request(n)
    if (n !== 3) continue
    assert.deepEqual(input.code.checks.map(check => check.id), [input.lastRealTest.id])
    assert.deepEqual(input.code.contents, [])
  }
  const result = await f.state(goal.id, 'review')
  assert.equal(result.errors.length, 1)
  assert.equal(result.errors[0].session.turns, 1)
  assert.equal(result.session.number, 6)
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

for (const [mode, staged, baseTracked, basePath = 'shipping.mjs'] of [
  ['已暂存新增源码', true, false], ['未暂存新增源码', false, false], ['基线源码恢复原文', true, true],
  ['Windows混合大小写基线源码恢复原文', false, true, 'Shipping.mjs']
]) {
  for (const qualityReview of [false, true]) {
    test('忽略检查核对' + mode + (qualityReview ? '并独立复核' : '并直接交付'),
      { skip: basePath !== 'shipping.mjs' && process.platform !== 'win32' }, async t => {
      const tool = ['node', '-e', "require('node:child_process').execFileSync('git', ['add', '--', 'shipping.mjs'], { windowsHide: true })"]
      let repairing = false
      const f = await project(t, (res, { input }, n) => {
        if (n === 1) return reply(res, { ...progress('working', '准备运费源码'),
          edits: [{ path: 'shipping.mjs', beforeSha256: baseTracked ? digest(fixed) : null, text: baseTracked ? source : fixed }],
          ...(staged && { runCommand: tool }) })
        if (n === 2) return reply(res, { ...progress('done', '核对忽略规则', '提交运费源码'),
          edits: [{ path: '.gitignore', beforeSha256: null, text: 'shipping.mjs\n' },
            ...(baseTracked ? [{ path: 'shipping.mjs', beforeSha256: digest(source), text: fixed }] : [])] })
        if (input.quality?.stage === 'reviewing') {
          if (!input.code.contents.some(file => file.path === 'shipping.mjs')) {
            return reply(res, { ...progress('working', '核对已验收源码'), readFiles: ['shipping.mjs', '.gitignore'] })
          }
          assert.equal(input.code.contents.find(file => file.path === 'shipping.mjs').text, fixed)
          return reply(res, review({ ...passed, paths: ['shipping.mjs', ...(baseTracked ? ['.gitignore'] : [])] }))
        }
        assert.ok(repairing)
        const ignore = input.code.contents.find(file => file.path === '.gitignore')
        if (!ignore) return reply(res, { ...progress('working', '读取交付忽略规则'), readFiles: ['.gitignore'] })
        reply(res, { ...progress('done', '恢复源码交付', '保留运费源码并重新验收'),
          edits: [{ path: '.gitignore', beforeSha256: ignore.sha256, text: null }] })
      })
      if (baseTracked) {
        writeFileSync(join(f.repo, basePath), fixed)
        execFileSync('git', ['add', '--', basePath], { cwd: f.repo, windowsHide: true })
        execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base shipping'],
          { cwd: f.repo, windowsHide: true })
      }
      const goal = await f.run('submit', mode, '--executor', 'code', '--project', f.repo, '--criteria', criteria,
        '--test', '["node","check.mjs"]', '--rounds', '1', '--retries', '0',
        ...(staged ? ['--allow-command', JSON.stringify(tool)] : []), ...(qualityReview ? ['--quality-review'] : []))
      for (let number = 1; number <= (baseTracked && qualityReview ? 4 : 2); number++) await f.request(number)
      const first = await until('忽略检查结束', () => {
        const current = f.onDisk(goal.id)
        return ['blocked', 'review'].includes(current.state) && current
      })
      if (!baseTracked) {
        assert.equal(first.state, 'blocked')
        assert.equal(first.errors.at(-1).code, 'NO_PROGRESS')
        assert.match(first.errors.at(-1).message, /忽略.*shipping\.mjs/)
        assert.equal(first.lastRealTest, null)
        assert.equal(f.requests.length, 2)
        const reports = (await f.run('checks', goal.id)).checks
        assert.equal(reports.length, staged ? 1 : 0)
        if (staged) {
          assert.equal(reports[0].purpose, 'tool')
          assert.equal(reports[0].passed, true)
        }
        await assert.rejects(f.run('finish', goal.id), { code: 1, stderr: /review/ })
        await f.stop()
        await f.run('start')
        const held = await f.run('status', goal.id)
        assert.equal(held.state, 'blocked')
        assert.deepEqual(held.errors, first.errors)
        assert.deepEqual(held.checkpoints, first.checkpoints)
        assert.deepEqual(held.lastCommand, first.lastCommand)
        assert.deepEqual((await f.run('checks', goal.id)).checks, reports)
        repairing = true
        await f.run('resume', goal.id)
        for (let number = 3; number <= (qualityReview ? 6 : 4); number++) await f.request(number)
      } else {
        assert.equal(first.state, 'review')
        assert.equal(first.errors.length, 0)
        assert.deepEqual((await f.run('diff', goal.id)).files, ['.gitignore'])
        assert.equal(readFileSync(join(goal.workspace, 'shipping.mjs'), 'utf8'), fixed)
      }
      const result = await f.state(goal.id, 'review')
      assert.equal(result.lastRealTest.passed, true)
      assert.equal(result.quality?.stage, qualityReview ? 'passed' : undefined)
      const view = await f.run('diff', goal.id)
      assert.deepEqual(view.files, baseTracked ? ['.gitignore'] : ['shipping.mjs'])
      await f.run('apply', goal.id, '--hash', view.hash, ...view.files.flatMap(path => ['--file', path]))
      assert.equal(readFileSync(join(f.repo, 'shipping.mjs'), 'utf8'), fixed)
      assert.match(execFileSync(process.execPath, ['check.mjs'], { cwd: f.repo, windowsHide: true }).toString(), /checkout passed/)
      assert.equal((await f.run('finish', goal.id)).state, 'completed')
      assert.ok(f.requests.every(call => call.input.guard.round === 1))
    })
  }
}

test('忽略检查按基线文件类型核对目录与Git链接，并跳过已删除的新增路径', async t => {
  const { home } = fixture(t)
  const workspace = join(home, 'source')
  mkdirSync(join(workspace, 'directory'), { recursive: true })
  writeFileSync(join(workspace, 'base.mjs'), 'export const answer = 42\n')
  writeFileSync(join(workspace, 'Price[1].mjs'), 'export const price = 42\n')
  writeFileSync(join(workspace, 'directory', 'source.mjs'), 'export const value = 1\n')
  await git(workspace, ['init', '-q'])
  await git(workspace, ['config', 'core.autocrlf', 'false'])
  await git(workspace, ['add', '.'])
  await git(workspace, ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base files'])
  const firstCommit = (await git(workspace, ['rev-parse', 'HEAD'])).toString().trim()
  await git(workspace, ['update-index', '--add', '--cacheinfo', '160000', firstCommit, 'gitlink'])
  await git(workspace, ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base gitlink'])
  const base = (await git(workspace, ['rev-parse', 'HEAD'])).toString().trim()
  unlinkSync(join(workspace, 'directory', 'source.mjs'))
  rmdirSync(join(workspace, 'directory'))
  for (const path of ['new.mjs', 'directory', 'gitlink']) writeFileSync(join(workspace, path), 'prepared source\n')
  writeFileSync(join(workspace, 'price[1].mjs.extra'), 'new source with a similar name\n')
  await git(workspace, ['add', '--', 'new.mjs'])
  writeFileSync(join(workspace, 'deleted.mjs'), 'temporary source\n')
  unlinkSync(join(workspace, 'deleted.mjs'))
  writeFileSync(join(workspace, '.gitignore'), 'base.mjs\nnew.mjs\ndeleted.mjs\ndirectory\ngitlink\nprice\\[1\\].mjs\nprice\\[1\\].mjs.extra\n')
  const goal = { project: workspace, workspace, base, runtime: join(home, 'runtime'), errors: [],
    checkpoints: [{ editedFiles: ['base.mjs', 'price[1].mjs', 'new.mjs', 'deleted.mjs', 'directory/source.mjs', 'gitlink', 'price[1].mjs.extra'] }] }
  await assert.rejects(snapshot(goal), /文件路径含链接或特殊文件.*directory\/source\.mjs/)
  unlinkSync(join(workspace, 'directory'))
  mkdirSync(join(workspace, 'directory'))
  const view = await snapshot(goal)
  assert.ok(view.files.includes('gitlink'))
  assert.ok(view.files.includes('directory/source.mjs'))
  assert.deepEqual((await hiddenEdits(goal, view, [])).toSorted(), ['new.mjs', 'price[1].mjs.extra'])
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

test('已有测试跨段复现失败后还原，复审能按原路径和报告查证替代覆盖', async t => {
  const path = 'check.mjs'
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, deliver())
    if (n === 2) return reply(res, review(issue))
    if (n === 3) return reply(res, { ...progress('working', '查现有验收'), readFiles: [path] })
    if (n === 4) {
      const file = input.code.contents[0]
      return reply(res, { ...progress('working', '补充失败用例'), readFiles: [path], edits: [
        { path, beforeSha256: file.sha256, text: file.text + "if (total(1001) !== 900) process.exit(7)\n" }
      ] })
    }
    if (n === 5) return reply(res, { ...progress('working', '单独验收'), runTest: true, readFiles: [path] })
    if (n === 6) {
      assert.equal(input.lastRealTest.exitCode, 7)
      const restore = { path, beforeSha256: input.code.contents[0].sha256, text: readFileSync(join(f.repo, path), 'utf8') }
      return reply(res, { ...repair, edits: [...repair.edits, restore, boundary] })
    }
    if (n === 7) return reply(res, { ...progress('working', '核对原测试与替代用例'),
      readChecks: [input.quality.failedTest.id], readFiles: [path, boundary.path] })
    assert.equal(n, 8)
    reply(res, review({ ...passed, paths: ['shipping.mjs', path, boundary.path] }))
  })
  const goal = await f.submit('把复现用例移入独立边界测试', '--rounds', '1')
  await f.request(5)
  const { input: next } = await f.request(7)
  const result = await f.state(goal.id, 'review')
  const failure = next.quality.failedTest
  assert.equal(failure.id, result.checkpoints[4].check.id)
  assert.deepEqual(failure.editedFiles, [])
  assert.deepEqual(failure.addedFiles, [])
  assert.deepEqual(failure.modifiedFiles, [path])
  assert.deepEqual(failure.restoredFiles, [path])
  assert.ok(!failure.missingFiles)
  assert.deepEqual(next.quality.changes.files, [boundary.path, 'shipping.mjs'])
  const { input: last } = f.requests[7]
  assert.deepEqual(last.quality.failedTest, failure)
  assert.equal(last.code.checks[0].exitCode, 7)
  assert.doesNotMatch(last.code.contents[0].text, /1001/)
  assert.match(last.code.contents[1].text, /total\(1001\)/)
  assert.equal(result.quality.stage, 'passed')
  assert.equal((await f.run('finish', goal.id)).state, 'completed')
})

test('失败验收按最近退回、已核对写入和当前差异取证，兼容旧版的新增清单', () => {
  const recovered = { action: 'reconciled', session: { qualityStage: 'repairing' }, afterStep: 2 }
  const goal = { checkpoints: [
    { editedFiles: ['old.mjs'] }, { review: issue }, { editedFiles: ['check.mjs', 'reverted.mjs'] }
  ], errors: [
    { ...recovered, afterStep: 1, editedFiles: ['old.mjs'] },
    { ...recovered, action: 'interrupted', editedFiles: ['unknown.mjs'] },
    { ...recovered, editedFiles: ['agent.mjs'], attemptedFiles: ['agent.mjs', 'unfinished.mjs'] }
  ], inFlight: { writtenFiles: ['test.mjs'] }, quality: { addedFiles: ['test.mjs', 'unfinished.mjs'] } }
  const path = process.platform === 'win32' ? 'Check.mjs' : 'check.mjs'
  const files = [path, 'agent.mjs', 'test.mjs', 'unrelated.mjs', 'old.mjs', 'unfinished.mjs', 'unknown.mjs']
  const failure = repairFiles(goal, files)
  assert.deepEqual(failure, { addedFiles: ['test.mjs'], modifiedFiles: [path, 'agent.mjs'] })
  assert.deepEqual(removedRepairChanges(failure, ['check.mjs']), {
    missingFiles: ['test.mjs'], restoredFiles: ['agent.mjs']
  })
  assert.deepEqual(removedRepairChanges(failure, files), {})
  assert.deepEqual(removedRepairChanges({ addedFiles: ['old.mjs'] }, []), { missingFiles: ['old.mjs'] })
})

test('失败后仅撤回同一测试文件的一行，跨段复核收到失败行原文和报告', async t => {
  const path = 'check.mjs'
  const retained = 'if (total(1000) !== 700) process.exit(6)'
  const withdrawn = 'if (total(1001) !== 900) process.exit(7)'
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, deliver())
    if (n === 2) return reply(res, review(issue))
    if (n === 3) return reply(res, { ...progress('working', '读取原验收'), readFiles: [path] })
    if (n === 4) {
      const file = input.code.contents[0]
      return reply(res, { ...progress('working', '在同一文件补两个边界'), runTest: true, readFiles: [path], edits: [
        { path, beforeSha256: file.sha256, text: file.text + retained + '\n' + withdrawn + '\n' }
      ] })
    }
    if (n === 5) {
      const file = input.code.contents[0]
      const remove = { path, beforeSha256: file.sha256, replacements: [{ before: withdrawn + '\n', after: '' }] }
      return reply(res, { ...repair, edits: [...repair.edits, remove] })
    }
    if (n === 6) return reply(res, { ...progress('working', '核对复现报告与现有测试'),
      readChecks: [input.quality.failedTest.id], readFiles: [path] })
    assert.equal(n, 7)
    reply(res, progress('blocked', '1001 克覆盖已撤回'))
  })
  const goal = await f.submit('核对新补的两个边界', '--rounds', '1')
  for (let n = 1; n <= 7; n++) await f.request(n)
  const result = await f.state(goal.id, 'blocked')
  const [, , , , failing, reviewing, next] = f.requests.map(item => item.input)
  assert.equal(failing.lastRealTest.exitCode, 7)
  assert.ok(!failing.lastRealTest.output.includes(withdrawn))
  assert.ok(!failing.quality.failedTest.removedLines)
  assert.ok(reviewing.lastRealTest.passed)
  assert.ok(reviewing.quality.changes.diff.includes(retained))
  assert.ok(!reviewing.quality.changes.diff.includes(withdrawn))
  const failure = reviewing.quality.failedTest
  assert.equal(failure.id, result.checkpoints[3].check.id)
  assert.deepEqual(failure.modifiedFiles, [path])
  assert.ok(!failure.restoredFiles && !failure.missingFiles)
  assert.deepEqual(failure.removedLines, [{ path, line: 7, text: withdrawn }])
  assert.ok(!failure.linesTruncated)
  assert.notEqual(next.session.id, reviewing.session.id)
  assert.deepEqual(next.quality.failedTest, failure)
  assert.equal(next.code.checks[0].id, failure.id)
  assert.equal(next.code.checks[0].exitCode, 7)
  assert.ok(!next.code.contents[0].text.includes(withdrawn))
  assert.ok(!result.quality.repairLines)
})

test('中断后按验收启动时的修复记录恢复失败依据，排除工具和未确认报告', () => {
  const check = { id: 'red', purpose: 'model', passed: false, reason: null, exitCode: 7, output: '回归失败' }
  const repairFiles = { addedFiles: ['edge.mjs'], modifiedFiles: ['check.mjs'] }
  const repairLines = { lines: [{ path: 'edge.mjs', line: 2, text: 'testBoundary()' }], truncated: false }
  const goal = { quality: { stage: 'repairing', addedFiles: ['edge.mjs', 'removed-before-test.mjs'] }, errors: [],
    session: { id: 'fix', turns: 1, qualityStage: 'repairing' }, lastRealTest: check,
    inFlight: { id: check.id, sessionId: 'fix', phase: 'check', answered: true, repairFiles, repairLines } }
  for (const invalid of [{ reportError: '报告无法读取' }, { id: 'other' }, { purpose: 'tool' }]) {
    const other = structuredClone(goal)
    Object.assign(other.inFlight, invalid)
    acknowledgeUnknown(other, '本次未取得验收依据')
    assert.ok(!other.quality.failedTest)
    assert.ok(!other.quality.repairLines)
  }
  acknowledgeUnknown(goal, '确认失败后继续修复')
  assert.deepEqual(goal.quality.failedTest, { id: 'red', exitCode: 7, output: check.output, editedFiles: [], ...repairFiles })
  assert.deepEqual(goal.quality.repairLines, repairLines)
  assert.equal(goal.session.turns, 1)
})

test('已核对报告仅保存匹配的有效验收，坏报告和旧最近结果不伪造任务执行记录', async () => {
  const { taskExecution } = await import('../src/plan.mjs')
  const task = { id: 'prepared-task', title: '准备模块', description: '写入 prepared.mjs 并执行验收', revision: 0, state: 'running' }
  const report = { id: '10000000-0000-4000-8000-000000000001', purpose: 'model', argv: ['node', 'check.mjs'],
    cwd: 'worktree', startedAt: '2026-12-01T00:00:00.000Z', finishedAt: '2026-12-01T00:00:01.000Z',
    workerPid: 1234, passed: true, exitCode: 0, reason: null, output: 'prepared passed' }
  const goal = {
    executor: 'code', testCmd: report.argv, quality: { stage: 'coding' }, errors: [],
    plan: { stage: 'executing', cycle: 1, tasks: [task] },
    checkpoints: [{ number: 1, input: { plan: { stage: 'planning', cycle: 1 } }, result: progress('done', '已安排', '准备模块') }],
    session: { id: 'prepared-session', number: 2, turns: 1, stage: 'executing', cycle: 1 },
    inFlight: { id: report.id, sessionId: 'prepared-session', task: structuredClone(task), cycle: 1,
      phase: 'check', workerPid: report.workerPid, edits: ['prepared.mjs'], answered: true },
    lastRealTest: structuredClone(report)
  }
  const variants = [
    { name: '磁盘报告不可用', change: value => { value.inFlight.reportError = '命令报告 JSON 已损坏。' } },
    { name: '最近报告来自之前执行', change: value => { value.lastRealTest.id = '10000000-0000-4000-8000-000000000002' } },
    { name: '验收报告来源不符', change: value => { value.lastRealTest.purpose = 'tool' } },
    { name: '自动验收误用人工完成报告', change: value => { value.lastRealTest.purpose = 'finish' } },
    { name: '文件编辑尚未完成', change: value => { value.inFlight.phase = 'editing' } },
    { name: '没有本次报告', change: value => { value.lastRealTest = null } }
  ]
  for (const { name, change } of variants) {
    const other = structuredClone(goal)
    change(other)
    acknowledgeUnknown(other, '已核对未知操作')
    assert.ok(!other.errors[0].check, name)
    const execution = taskExecution(other, task)
    assert.equal(execution.totalChecks, 0, name)
    assert.equal(execution.totalFiles, 0, name)
  }
  acknowledgeUnknown(goal, '已核对本次完成的验收报告')
  const saved = goal.errors[0]
  assert.equal(saved.check.id, report.id)
  assert.equal(saved.check.purpose, 'model')
  assert.equal(saved.check.passed, true)
  assert.equal(saved.afterStep, 1)
  assert.equal(saved.cycle, 1)
  assert.deepEqual(saved.task, task)
  const execution = taskExecution(goal, task)
  assert.equal(execution.totalChecks, 1)
  assert.equal(execution.checks[0].step, null)
  assert.equal(execution.checks[0].reconciled, true)
  assert.equal(execution.checks[0].afterStep, 1)
  assert.deepEqual(execution.editedFiles, ['prepared.mjs'])
  assert.deepEqual(goal.lastRealTest, report)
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

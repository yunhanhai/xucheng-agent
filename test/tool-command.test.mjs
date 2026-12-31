import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { verifyCode } from '../src/acceptance.mjs'
import { problem, progress, reply, service } from './model-support.mjs'
import { fixture, until, waitForExit } from './support.mjs'

const build = ['node', 'build.mjs']
const acceptance = ['node', 'check.mjs']
const markerScript = "import { writeFileSync } from 'node:fs'\nwriteFileSync('started', 'yes')\n"

async function project(t, respond, files) {
  const f = await service(t, respond)
  const repo = join(f.home, 'source')
  mkdirSync(repo)
  const git = (...args) => execFileSync('git', args, { cwd: repo, windowsHide: true })
  git('init', '-q')
  git('config', '--local', 'core.autocrlf', 'false')
  const initial = { 'check.mjs': "console.log('acceptance passed')\n", ...files }
  for (const [path, contents] of Object.entries(initial)) writeFileSync(join(repo, path), contents)
  git('add', '.')
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base')
  const submit = (title, ...args) => f.run('submit', title, '--executor', 'code', '--project', repo,
    '--criteria', '通过项目验收', '--test', JSON.stringify(acceptance), '--allow-command', JSON.stringify(build), ...args)
  return { ...f, repo, submit }
}

test('npm 在工作树本地按锁文件安装，跳过安装脚本，缺少清单时禁止向上寻找原项目', async t => {
  const { home } = fixture(t)
  const workspace = join(home, 'worktree')
  mkdirSync(workspace)
  execFileSync('git', ['init', '-q'], { cwd: workspace, windowsHide: true })
  const goal = { executor: 'code', workspace, runtime: join(home, 'reports'), testTimeoutMs: 20000 }
  const run = argv => verifyCode(goal, randomUUID(), new AbortController().signal, undefined, 'tool', argv)
  const scripts = { build: 'node marker.mjs', preinstall: 'node marker.mjs' }
  writeFileSync(join(home, 'package.json'), JSON.stringify({ scripts, workspaces: ['worktree'] }))
  writeFileSync(join(home, 'marker.mjs'), markerScript)
  const refused = await run(['npm', 'run', 'build'])
  assert.equal(existsSync(join(home, 'started')), false)
  assert.equal(refused.passed, false)
  assert.match(refused.output, /package.json/)
  const quiet = await run(['npm', '--silent', 'run', 'build'])
  assert.equal(quiet.passed, false)
  assert.equal(existsSync(join(home, 'started')), false)

  const install = ['npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund']
  writeFileSync(join(workspace, 'marker.mjs'), markerScript)
  writeFileSync(join(workspace, 'package.json'), JSON.stringify({ name: 'local', scripts }))
  writeFileSync(join(workspace, 'package-lock.json'), JSON.stringify({ lockfileVersion: 3, packages: { '': { name: 'local' } } }))
  assert.match((await run(install)).output, /node_modules/)
  writeFileSync(join(workspace, '.gitignore'), 'node_modules/\n')
  const installed = await run(install)
  assert.equal(installed.exitCode, 0, installed.output)
  assert.deepEqual(installed.argv, install)
  assert.equal(existsSync(join(workspace, 'started')), false)
  const built = await run(['npm', 'run', 'build'])
  assert.equal(built.exitCode, 0, built.output)
  assert.equal(existsSync(join(workspace, 'started')), true)
  assert.equal(existsSync(join(home, 'started')), false)
  mkdirSync(join(workspace, 'node_modules'), { recursive: true })
  writeFileSync(join(workspace, 'node_modules', 'keep'), 'keep')
  execFileSync('git', ['add', '-f', 'node_modules/keep'], { cwd: workspace, windowsHide: true })
  assert.match((await run(install)).output, /已跟踪/)
  assert.match((await run(['npm', '--silent', ...install.slice(1)])).output, /已跟踪/)
  assert.equal(readFileSync(join(workspace, 'node_modules', 'keep'), 'utf8'), 'keep')
})

test('每轮换会话后可依据命令诊断修复并重试，工具报告与最终验收独立且撤权后仍可核对', async t => {
  const before = 'export const price: number = "7"\n'
  const fixed = 'export const price: number = 7\n'
  const message = "Type 'string' is not assignable to type 'number'."
  const read = "import { readFileSync } from 'node:fs'\nconst price = readFileSync('price.ts', 'utf8')\n"
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, { ...progress('working', '检查类型'), runCommand: build })
    if (n === 2) return reply(res, { ...progress('working', '读取出错文件'), readFiles: [input.lastCommand.diagnostics[0].path] })
    if (n === 3) {
      const file = input.code.contents.find(item => item.path === 'price.ts')
      return reply(res, { ...progress('working', '改成数字'), edits: [{ path: file.path, beforeSha256: file.sha256, text: fixed }] })
    }
    if (n === 4) return reply(res, { ...progress('working', '复查类型'), runCommand: build })
    assert.equal(n, 5)
    reply(res, progress('done', '编译通过', '已修正价格类型'))
  }, {
    'price.ts': before,
    'build.mjs': read + 'if (price === ' + JSON.stringify(before) + ') {\n' +
      '  console.error("price.ts(1,14): error TS2322: ' + message + '")\n  process.exit(2)\n}\n',
    'check.mjs': read + 'if (price !== ' + JSON.stringify(fixed) + ') process.exit(4)\n'
  })
  const goal = await f.submit('修复类型错误', '--rounds', '1')
  const review = await f.state(goal.id, 'review')
  const inputs = f.requests.map(call => call.input)
  assert.deepEqual(inputs.map(input => input.session.number), [1, 2, 3, 4, 5])
  assert.deepEqual(inputs[0].code.toolCommands, [build])
  assert.ok(inputs.every(input => input.lastRealTest === null))
  const failed = inputs[1].lastCommand
  assert.equal(failed.exitCode, 2)
  assert.deepEqual(failed.diagnostics, [{ path: 'price.ts', line: 1, column: 14, severity: 'error', code: 'TS2322', message }])
  assert.equal(inputs[4].lastCommand.id, review.lastCommand.id)
  assert.equal(review.lastCommand.passed, true)
  assert.deepEqual(review.lastCommand.argv, build)
  assert.equal(review.lastRealTest.passed, true)
  assert.deepEqual(review.lastRealTest.argv, acceptance)
  assert.equal(readFileSync(join(goal.workspace, 'price.ts'), 'utf8'), fixed)
  assert.equal(readFileSync(join(f.repo, 'price.ts'), 'utf8'), before)
  const first = review.checkpoints[0].check
  assert.equal(first.id, failed.id)
  assert.equal(first.passed, false)
  assert.equal(first.purpose, 'tool')
  assert.deepEqual(first.argv, build)

  await f.run('commands', goal.id, '--clear')
  await f.stop()
  await f.run('start')
  assert.deepEqual(f.onDisk(goal.id).toolCommands, [])
  const { checks } = await f.run('checks', goal.id)
  assert.deepEqual(checks.map(item => [item.purpose, item.exitCode]), [['model', 0], ['tool', 0], ['tool', 2]])
  const report = await f.run('check', goal.id, failed.id)
  assert.deepEqual(report.argv, build)
  assert.deepEqual(report.diagnostics, failed.diagnostics)
  const path = join(goal.runtime, 'checks', failed.id + '.json')
  for (const change of [{ argv: [...build, '--extra'] }, { purpose: 'model', argv: acceptance },
    { passed: true, exitCode: 0 }, { diagnostics: [{ ...report.diagnostics[0], path: '../other.ts' }] }]) {
    writeFileSync(path, JSON.stringify({ ...report, ...change }))
    await assert.rejects(f.run('check', goal.id, failed.id), { code: 1, stderr: /不匹配/ })
    const history = await f.run('checks', goal.id)
    assert.deepEqual(history.checks.filter(item => item.error).map(item => item.id), [failed.id])
  }
})

test('规划模式仅在子任务内运行获准的构建，汇总保留报告且照常独立验收', async t => {
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, { ...progress('done', '先构建', '交由子任务准备'),
      tasks: [{ title: '构建项目', description: '运行构建并核对输出。' }] })
    if (n === 2) return reply(res, { ...progress('working', '准备构建'), runCommand: build })
    if (n === 3) return reply(res, progress('done', '构建通过', '已生成产物'))
    reply(res, progress('done', '汇总交付', '构建命令已通过，请执行独立验收。'))
  }, { 'build.mjs': markerScript, 'check.mjs': 'process.exit(7)\n' })
  const goal = await f.submit('按计划构建', '--plan', '--rounds', '1', '--retries', '0')
  const blocked = await f.state(goal.id, 'blocked')
  const inputs = f.requests.map(item => item.input)
  assert.deepEqual(inputs.map(input => input.plan.stage), ['planning', 'executing', 'executing', 'summarizing'])
  assert.equal(inputs[2].lastCommand.passed, true)
  assert.deepEqual(inputs[3].lastCommand, inputs[2].lastCommand)
  assert.equal(inputs[3].lastRealTest, null)
  assert.equal(blocked.lastCommand.id, inputs[2].lastCommand.id)
  assert.equal(blocked.lastRealTest.exitCode, 7)
  assert.equal(existsSync(join(blocked.workspace, 'started')), true)
  assert.equal(existsSync(join(f.repo, 'started')), false)
})

test('工具命令拒绝追加参数、同时验收和规划期间执行，均不启动进程', async t => {
  const cases = {
    '追加参数': { runCommand: [...build, '--extra'] },
    '同时验收': { runCommand: build, runTest: true },
    '规划阶段': { runCommand: build }
  }
  const f = await project(t, (res, { input }) => {
    reply(res, { ...progress('working', '请求命令'), ...cases[input.title], readFiles: ['check.mjs'],
      listChecks: true, search: 'check' })
  }, { 'build.mjs': markerScript })
  await assert.rejects(f.submit('重复命令', '--allow-command', JSON.stringify(build)), { code: 1, stderr: /重复/ })
  await assert.rejects(f.submit('命令格式', '--allow-command', '[1]'), { code: 1, stderr: /字符串数组/ })
  assert.deepEqual(await f.run('list'), [])
  for (const title of Object.keys(cases)) {
    const goal = await f.submit(title, '--retries', '0', ...(title === '规划阶段' ? ['--plan'] : []))
    const blocked = await f.state(goal.id, 'blocked')
    assert.equal(blocked.errors.at(-1).code, 'INVALID_PROGRESS', title)
    assert.deepEqual(blocked.readFiles, [])
    assert.equal(blocked.pendingSearch, undefined)
    assert.ok(blocked.errors.every(error => !error.readRequests))
    assert.equal(existsSync(join(goal.workspace, 'started')), false, title)
    assert.deepEqual((await f.run('checks', goal.id)).checks, [], title)
  }
})

test('模型请求在途时替换授权，旧响应不能执行已撤销命令，新轮可使用新列表', async t => {
  let held
  const replacement = ['node', 'new.mjs']
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) {
      held = res
      return
    }
    if (n === 2) {
      assert.deepEqual(input.code.toolCommands, [replacement])
      return reply(res, { ...progress('working', '按新权限运行'), runCommand: replacement, search: 'generated price', readFiles: ['new.txt'] })
    }
    assert.equal(n, 3)
    reply(res, progress('done', '新命令通过', '提交验收'))
  }, { 'build.mjs': markerScript, 'new.mjs': "import { writeFileSync } from 'node:fs'\n" +
    "writeFileSync('new.txt', 'generated ' + 'price\\n' + '正文\\n'.repeat(24000))\nconsole.log('new command')\n" })
  const goal = await f.submit('在途撤权', '--allow-command', '["node","another.mjs"]')
  await until('模型已取得旧授权', () => held)
  assert.deepEqual(f.requests[0].input.code.toolCommands, [build, ['node', 'another.mjs']])
  await f.run('commands', goal.id, '--allow-command', JSON.stringify(replacement))
  reply(held, { ...progress('working', '使用旧命令'), runCommand: build })
  const review = await f.state(goal.id, 'review')
  assert.equal(existsSync(join(goal.workspace, 'started')), false)
  assert.equal(review.errors[0].code, 'INVALID_PROGRESS')
  const code = f.requests[2].input.code
  assert.equal(code.search.matches[0].path, 'new.txt')
  assert.match(code.contents.find(file => file.path === 'new.txt').error, /按行/)
  assert.deepEqual(review.lastCommand.argv, replacement)
  assert.match(review.lastCommand.output, /new command/)
  assert.deepEqual((await f.run('checks', goal.id)).checks.map(item => item.purpose), ['model', 'tool'])
})

test('暂停工具后重启核对接续同轮读取、报告目录和检索，保留取消报告且不重放命令', async t => {
  const readFiles = [{ path: 'source.txt', startLine: 1, endLine: 1 }]
  const search = { query: 'shipping', path: 'source.txt' }
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, { ...progress('working', '先验收'), runTest: true })
    if (n === 2) return reply(res, { ...progress('working', '读取材料并运行长命令'), runCommand: build,
      readFiles, readChecks: [input.lastRealTest.id], listChecks: true, search })
    assert.equal(n, 3)
    assert.equal(input.lastCommand.reason, 'cancelled')
    assert.equal(input.code.contents[0].path, 'source.txt')
    assert.equal(input.code.contents[0].text, 'updated shipping fee\n')
    assert.equal(input.code.checks[0].id, input.lastRealTest.id)
    assert.match(input.code.checks[0].output, /acceptance passed/)
    assert.ok(input.code.checkHistory.checks.some(check => check.id === input.lastCommand.id))
    assert.deepEqual(input.code.search.matches, [{ path: 'source.txt', line: 1, text: 'updated shipping fee' }])
    reply(res, progress('done', '已核对中断', '重新交付'))
  }, {
    'source.txt': 'old shipping fee\n',
    'build.mjs': "import { writeFileSync } from 'node:fs'\nwriteFileSync('child.pid', String(process.pid))\nsetInterval(() => {}, 1000)\n",
    '.gitignore': 'child.pid\n'
  })
  const goal = await f.submit('中断工具命令')
  const pidFile = join(goal.workspace, 'child.pid')
  const pid = await until('工具命令启动', () => existsSync(pidFile) && Number(readFileSync(pidFile, 'utf8')))
  const pending = f.onDisk(goal.id)
  assert.equal(pending.lastRealTest.passed, true)
  assert.deepEqual(pending.inFlight.readRequests, { readFiles, readChecks: [pending.lastRealTest.id], listChecks: {}, search })
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 10)
  await f.run('pause', goal.id)
  await waitForExit(pid)
  await waitForExit(pending.inFlight.workerPid)
  await until('取消报告已保存', () => f.onDisk(goal.id).lastCommand?.reason === 'cancelled')
  writeFileSync(join(goal.workspace, 'source.txt'), 'updated shipping fee\n')
  await f.stop()
  await f.run('start')
  const paused = await f.run('status', goal.id)
  assert.deepEqual(paused.lastRealTest, pending.lastRealTest)
  assert.equal(paused.lastCommand.id, pending.inFlight.id)
  assert.equal(paused.lastCommand.purpose, 'tool')
  await assert.rejects(f.run('resume', goal.id), { code: 1, stderr: /核对/ })
  const resumed = await f.run('resume', goal.id, '--checked', '工具已退出，确认工作树可继续')
  assert.deepEqual(resumed.readFiles, readFiles)
  assert.deepEqual(resumed.readChecks, [pending.lastRealTest.id])
  assert.deepEqual(resumed.listChecks, {})
  assert.deepEqual(resumed.pendingSearch, search)
  const reconciled = resumed.errors.find(error => error.action === 'reconciled')
  assert.deepEqual(reconciled.readRequests, pending.inFlight.readRequests)
  assert.deepEqual(reconciled.session, pending.session)
  const review = await f.state(goal.id, 'review')
  assert.equal(review.workspace, goal.workspace)
  assert.equal(f.requests[2].input.handoff.turns, 2)
  assert.equal(f.requests[2].input.handoff.requests, 2)
  assert.deepEqual(f.requests[2].input.lastRealTest, pending.lastRealTest)
  assert.equal(review.lastRealTest.passed, true)
  assert.notEqual(review.lastRealTest.id, pending.lastRealTest.id)
  assert.equal(review.lastCommand.id, pending.inFlight.id)
  const { checks } = await f.run('checks', goal.id)
  assert.deepEqual(checks.map(item => item.purpose), ['model', 'tool', 'model'])
  assert.equal(checks[1].reason, 'cancelled')
  assert.equal(review.pendingSearch, undefined)
})

test('恢复检索失败清理请求并沿重试预算交付错误，文件读取失败保留实际原因', async t => {
  const missingCheck = randomUUID()
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, { ...progress('working', '先验收'), runTest: true })
    if (n === 2) return reply(res, { ...progress('working', '请求材料并运行长命令'), runCommand: build,
      readFiles: ['source.txt'], readChecks: [missingCheck], listChecks: { before: missingCheck },
      search: { query: 'shipping', path: 'ignored' } })
    assert.equal(n, 3)
    assert.equal(input.recentErrors.at(-1).code, 'INVALID_PROGRESS')
    assert.match(input.recentErrors.at(-1).message, /链接/)
    assert.equal(input.code.search, undefined)
    assert.match(input.code.contents[0].error, /128 KiB|按行/)
    assert.equal(input.code.checks[0].id, missingCheck)
    assert.match(input.code.checks[0].error, /不存在/)
    assert.match(input.code.checkHistory.error, /游标不存在/)
    reply(res, progress('blocked', '需要重新按行读取', '按错误提示核对当前文件和检索范围'))
  }, {
    'source.txt': 'shipping fee\n',
    'build.mjs': "import { writeFileSync } from 'node:fs'\nwriteFileSync('child.pid', String(process.pid))\nsetInterval(() => {}, 1000)\n",
    '.gitignore': 'child.pid\nignored/\n'
  })
  const goal = await f.submit('核对恢复读取失败')
  const pidFile = join(goal.workspace, 'child.pid')
  const pid = await until('工具命令启动', () => existsSync(pidFile) && Number(readFileSync(pidFile, 'utf8')))
  const pending = f.onDisk(goal.id)
  await f.run('pause', goal.id)
  await waitForExit(pid)
  await waitForExit(pending.inFlight.workerPid)
  await until('取消报告保存', () => f.onDisk(goal.id).lastCommand?.reason === 'cancelled')
  const outside = join(f.home, 'outside')
  mkdirSync(outside)
  symlinkSync(outside, join(goal.workspace, 'ignored'), 'junction')
  writeFileSync(join(goal.workspace, 'source.txt'), 'shipping fee\n' + 'x'.repeat(128 * 1024))
  await f.run('resume', goal.id, '--checked', '工具已退出，文件已由用户编辑，按当前现场继续读取')
  const blocked = await f.state(goal.id, 'blocked')
  assert.equal(f.requests.length, 3)
  assert.equal(blocked.pendingSearch, undefined)
  assert.equal(blocked.search, undefined)
  assert.equal(blocked.lastCommand.id, pending.inFlight.id)
  assert.equal((await f.run('checks', goal.id)).checks.filter(check => check.purpose === 'tool').length, 1)
})

test('文件预检失败阻止工具启动，未通过的读取和检索请求不进入后续输入', async t => {
  const f = await project(t, res => reply(res, { ...progress('working', '预检后运行工具'), runCommand: build,
    readFiles: ['large.txt'], listChecks: true, search: 'large' }), {
    'large.txt': 'x'.repeat(128 * 1024 + 1), 'build.mjs': markerScript
  })
  const goal = await f.submit('拒绝失败的读取预检', '--retries', '0')
  const blocked = await f.state(goal.id, 'blocked')
  assert.equal(f.requests.length, 1)
  assert.equal(existsSync(join(goal.workspace, 'started')), false)
  assert.deepEqual(blocked.readFiles, [])
  assert.equal(blocked.listChecks, undefined)
  assert.equal(blocked.pendingSearch, undefined)
  assert.equal(blocked.search, undefined)
  assert.ok(blocked.errors.every(error => !error.readRequests))
  assert.deepEqual((await f.run('checks', goal.id)).checks, [])
})

test('本地路径含 billing 的过期编辑按预算重试，跨段重读后只构建一次', async t => {
  const path = 'billing.mjs'
  const initial = 'export const price = 150\n'
  const updated = '// 用户补充\n' + initial
  const f = await project(t, (res, { input }, n) => {
    if (n === 1 || n === 3) return reply(res, { ...progress('working', '核对单价'), readFiles: [path] })
    if (n === 2 || n === 4) {
      const file = input.code.contents.find(item => item.path === path)
      assert.equal(file.text, n === 2 ? initial : updated)
      if (n === 2) writeFileSync(join(input.workspace.path, path), updated)
      return reply(res, { ...progress('working', '更新单价并构建'), runCommand: build,
        edits: [{ path, beforeSha256: file.sha256, replacements: [{ before: '150', after: '175' }] }] })
    }
    assert.equal(n, 5)
    assert.equal(input.lastCommand.output, 'build ok')
    reply(res, progress('done', '单价已修正', '两件商品合计 350 分'))
  }, {
    [path]: initial, 'build.mjs': "console.log('build ok')\n",
    'check.mjs': "import assert from 'node:assert/strict'\nimport { price } from './billing.mjs'\nassert.equal(price * 2, 350)\n"
  })
  const goal = await f.submit('调整单价', '--rounds', '2', '--retries', '1')
  const review = await f.state(goal.id, 'review')
  assert.deepEqual(review.errors.map(error => [error.code, error.action]), [['INVALID_PROGRESS', 'retry']])
  assert.deepEqual(f.requests.map(call => call.input.session.number), [1, 1, 2, 2, 3])
  assert.match(f.requests[2].input.session.reason, /轮数上限/)
  assert.equal(readFileSync(join(goal.workspace, path), 'utf8'), updated.replace('150', '175'))
  assert.equal((await f.run('checks', goal.id)).checks.filter(check => check.purpose === 'tool').length, 1)
  assert.equal(review.lastRealTest.passed, true)
})

test('换段遇到 403 后重启继续、429 后自动重试，检索和文件同步更新且不重放工具', async t => {
  const search = { query: 'shipping', path: 'source.txt', offset: 1 }
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, { ...progress('working', '查找第二条运费规则'),
      runCommand: build, readFiles: ['source.txt'], search, listChecks: true })
    if (n === 2) return problem(res, 403, 'denied', '服务拒绝本次请求')
    if (n === 3) {
      writeFileSync(join(input.workspace.path, 'source.txt'), 'shipping first\nshipping C\n')
      return problem(res, 429, 'rate_limit', '稍后重试')
    }
    assert.equal(n, 4)
    reply(res, progress('done', '已核对最新规则', '交付最新结果'))
  }, {
    'source.txt': 'shipping first\nshipping A\n',
    'build.mjs': "import { appendFileSync } from 'node:fs'\nappendFileSync('runs.txt', 'x')\n"
  })
  const goal = await f.submit('跨拒绝恢复检索', '--rounds', '1', '--retries', '1')
  const blocked = await f.state(goal.id, 'blocked')
  assert.deepEqual([blocked.session.number, blocked.session.requests, blocked.session.turns], [2, 1, 0])
  assert.equal(blocked.errors.at(-1).status, 403)
  await f.stop()
  writeFileSync(join(goal.workspace, 'source.txt'), 'shipping first\nshipping B\n')
  await f.run('start')
  await f.run('resume', goal.id)
  const review = await f.state(goal.id, 'review')
  const inputs = f.requests.slice(1).map(call => call.input)
  assert.deepEqual(inputs.map(input => input.code.contents[0].text), ['A', 'B', 'C'].map(tag => 'shipping first\nshipping ' + tag + '\n'))
  assert.deepEqual(inputs.map(input => input.code.search.matches), ['A', 'B', 'C'].map(tag =>
    [{ path: 'source.txt', line: 2, text: 'shipping ' + tag }]))
  assert.deepEqual(inputs.map(input => input.code.lastCommandMatches), [true, false, false])
  for (const input of inputs) {
    assert.equal(input.session.id, blocked.session.id)
    assert.equal(input.guard.round, 1)
    assert.equal(input.lastCommand.id, blocked.lastCommand.id)
    assert.deepEqual(input.code.checkHistory, inputs[0].code.checkHistory)
  }
  assert.deepEqual(review.checkpoints[0].search, blocked.checkpoints[0].search)
  assert.deepEqual(review.checkpoints[1].input.code.search, inputs[2].code.search)
  assert.deepEqual([review.session.requests, review.session.turns, review.checkpoints.length], [3, 1, 2])
  assert.equal(readFileSync(join(goal.workspace, 'runs.txt'), 'utf8'), 'x')
  assert.equal((await f.run('finish', goal.id)).state, 'completed')
})

test('恢复文件名检索时范围已失效，清除旧命中并按预算停下', async t => {
  const f = await project(t, (res, _, n) => {
    if (n === 1) return reply(res, { ...progress('working', '查找配置'),
      search: { query: 'price', mode: 'files', path: 'generated' } })
    if (n === 2) return problem(res, 403, 'denied', '等待服务恢复')
    reply(res, progress('blocked', '旧命中不应发送'))
  }, { '.gitignore': 'generated/\n' })
  const goal = await f.submit('恢复文件名检索', '--retries', '0')
  await f.state(goal.id, 'blocked')
  const outside = join(f.home, 'outside')
  mkdirSync(outside)
  symlinkSync(outside, join(goal.workspace, 'generated'), 'junction')
  await f.run('message', goal.id, '重新核对生成目录')
  const blocked = await f.state(goal.id, 'blocked')
  assert.equal(f.requests.length, 2)
  assert.equal(blocked.session.turns, 1)
  assert.equal(blocked.errors.at(-1).code, 'INVALID_PROGRESS')
  assert.match(blocked.errors.at(-1).message, /链接/)
  assert.equal(blocked.search, undefined)
  assert.equal(blocked.pendingSearch, undefined)
})

test('相同进度下工具返回新输出，下一段可以据此继续交付', async t => {
  const f = await project(t, (res, { input }, n) => {
    if (n <= 3) return reply(res, { ...progress('working', '核对外部构建结果'), runCommand: build })
    assert.equal(n, 4)
    assert.equal(input.lastCommand.output, 'ready')
    reply(res, progress('done', '已取得最新构建结果', '依赖就绪'))
  }, {
    '.gitignore': 'runs.txt\n',
    'build.mjs': "import { appendFileSync, readFileSync } from 'node:fs'\nappendFileSync('runs.txt', 'x')\n" +
      "console.log(readFileSync('runs.txt').length === 3 ? 'ready' : 'pending')\n"
  })
  const goal = await f.submit('检查构建队列', '--rounds', '1', '--retries', '0')
  const review = await f.state(goal.id, 'review')
  assert.deepEqual(review.errors, [])
  assert.deepEqual(f.requests.slice(1).map(call => call.input.lastCommand.output), ['pending', 'pending', 'ready'])
  assert.equal((await f.run('finish', goal.id)).state, 'completed')
})

test('相同进度反复运行验收并列目录，自己的新报告不能重置停滞预算', async t => {
  const f = await project(t, (res, _, n) => {
    if (n > 4) return reply(res, progress('blocked', '多余调用'))
    reply(res, { ...progress('working', '核对同一验收'), runTest: true, listChecks: true })
  })
  const goal = await f.submit('识别自增的命令目录', '--rounds', '1', '--retries', '1')
  const blocked = await f.state(goal.id, 'blocked')
  assert.equal(f.requests.length, 4)
  assert.deepEqual(blocked.errors.map(error => error.code), ['NO_PROGRESS', 'NO_PROGRESS'])
  assert.deepEqual(blocked.checkpoints.map(step => step.input.code.checkHistory?.totalChecks), [undefined, 1, 2, 3])
  assert.equal(blocked.lastRealTest.id, blocked.checkpoints.at(-1).check.id)
  assert.equal((await f.run('checks', goal.id)).checks.length, 4)
})

test('单独的读取和目录检索请求正常接续，后续完成无需重复执行工具', async t => {
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, { ...progress('working', '读取文件和空报告目录'),
      readFiles: ['source.txt'], listChecks: true, search: 'shipping' })
    assert.equal(n, 2)
    assert.equal(input.code.contents[0].text, 'shipping fee\n')
    assert.deepEqual(input.code.checkHistory, { checks: [], totalChecks: 0 })
    assert.deepEqual(input.code.search.matches, [{ path: 'source.txt', line: 1, text: 'shipping fee' }])
    reply(res, progress('done', '已核对所读材料', '正常完成并独立验收'))
  }, { 'source.txt': 'shipping fee\n', 'build.mjs': markerScript })
  const goal = await f.submit('只读取材料后完成', '--rounds', '1')
  const review = await f.state(goal.id, 'review')
  assert.equal(f.requests.length, 2)
  assert.equal(review.pendingSearch, undefined)
  assert.equal(existsSync(join(goal.workspace, 'started')), false)
  assert.deepEqual((await f.run('checks', goal.id)).checks.map(check => check.purpose), ['model'])
})

for (const material of ['contents', 'search', 'lastCommandMatches', 'lastTestMatches']) {
  test(`CLI 跨段收到变化的 ${material} 后相同进度可接续修复、验收和完成`, async t => {
    const fixed = 'export const amount = 42\n'
    const initial = material === 'lastTestMatches' ? fixed : 'export const amount = 1\n'
    const updated = 'export const amount = 2\n'
    const search = 'export const amount'
    const ongoing = progress('working', '继续核对新文件材料')
    const readFiles = ['draft.mjs']
    let finishRound = 5
    if (material === 'contents') finishRound = 4
    if (material === 'search') finishRound = 6
    const f = await project(t, (res, { input }, number) => {
      if (number === 1) {
        return reply(res, { ...ongoing, summary: '创建文件并核对基线',
          edits: [{ path: 'draft.mjs', beforeSha256: null, text: initial }],
          ...(material === 'contents' && { readFiles }),
          ...(material === 'lastCommandMatches' && { runCommand: build }),
          ...(material === 'lastTestMatches' && { runTest: true }) })
      }
      if (number === finishRound) {
        const file = input.code.contents.find(file => file.path === 'draft.mjs')
        assert.equal(file.text, updated)
        return reply(res, { ...progress('done', '按最新内容完成修复', '金额已修正为42，请运行项目验收'),
          edits: [{ path: file.path, beforeSha256: file.sha256,
            replacements: [{ before: 'amount = 2', after: 'amount = 42' }] }] })
      }
      if (material === 'search') {
        if (number === 2) return reply(res, { ...ongoing, search })
        if (number === 3) {
          assert.equal(input.code.search.matches[0].text, initial.trim())
          writeFileSync(join(input.workspace.path, 'draft.mjs'), updated)
          return reply(res, { ...ongoing, search })
        }
        if (number === 4) {
          const prior = f.requests[2].input
          assert.equal(input.code.search.matches[0].text, updated.trim())
          assert.notDeepEqual(input.code.search, prior.code.search)
          assert.deepEqual(input.workspace, prior.workspace)
          return reply(res, { ...ongoing, search })
        }
        assert.equal(number, 5)
        return reply(res, { ...ongoing, readFiles })
      }
      if (material === 'contents') {
        const file = input.code.contents.find(file => file.path === 'draft.mjs')
        if (number === 2) {
          assert.equal(file.text, initial)
          writeFileSync(join(input.workspace.path, 'draft.mjs'), updated)
        } else {
          assert.equal(number, 3)
          const prior = f.requests[1].input
          assert.equal(file.text, updated)
          assert.notDeepEqual(input.code.contents, prior.code.contents)
          assert.deepEqual(input.workspace, prior.workspace)
        }
        return reply(res, { ...ongoing, readFiles })
      }
      if (number === 2) {
        assert.equal(input.code[material], true)
        writeFileSync(join(input.workspace.path, 'draft.mjs'), updated)
        return reply(res, ongoing)
      }
      if (number === 3) {
        assert.equal(input.code[material], false)
        assert.deepEqual(input.workspace, f.requests[1].input.workspace)
        return reply(res, ongoing)
      }
      assert.equal(number, 4)
      reply(res, { ...ongoing, readFiles })
    }, {
      'build.mjs': "console.log('tool confirmed')\n",
      'check.mjs': "import assert from 'node:assert/strict'\nimport { amount } from './draft.mjs'\nassert.equal(amount, 42)\nconsole.log('verified 42')\n"
    })
    const goal = await f.submit('收到新材料后继续修复', '--rounds', '1', '--retries', '0')
    const review = await f.state(goal.id, 'review')
    assert.equal(f.requests.length, finishRound)
    assert.equal(review.checkpoints.length, finishRound)
    assert.deepEqual(f.requests.map(call => call.input.session.number),
      Array.from({ length: finishRound }, (_, index) => index + 1))
    assert.equal(review.errors.length, 0)
    assert.equal(review.lastRealTest.passed, true)
    assert.match(review.lastRealTest.output, /verified 42/)
    assert.equal(readFileSync(join(goal.workspace, 'draft.mjs'), 'utf8'), fixed)
    assert.equal(existsSync(join(f.repo, 'draft.mjs')), false)
    assert.equal((await f.run('finish', goal.id)).state, 'completed')
    assert.equal(execFileSync('git', ['status', '--porcelain'], { cwd: f.repo, windowsHide: true }).toString(), '')
  })
}

test('CLI 三轮后换段保留最后重改文件，最近十六路径与实际验收一致', async t => {
  const paths = Array.from({ length: 16 }, (_, index) => 'b' + (index + 1) + '.txt')
  const expected = [...paths.slice(1), 'a.txt']
  const f = await project(t, (res, { input }, number) => {
    if (number === 1) return reply(res, { ...progress('working', '写入首个文件'),
      edits: [{ path: 'a.txt', beforeSha256: null, text: 'a1\n' }] })
    if (number === 2) return reply(res, { ...progress('working', '写入其余十六个文件'), readFiles: ['a.txt'],
      edits: paths.map((path, index) => ({ path, beforeSha256: null, text: 'b' + (index + 1) + '\n' })) })
    if (number === 3) {
      const file = input.code.contents.find(file => file.path === 'a.txt')
      assert.equal(file.text, 'a1\n')
      return reply(res, { ...progress('working', '调整首个文件'), edits: [{ path: file.path, beforeSha256: file.sha256,
        replacements: [{ before: 'a1', after: 'a2' }] }] })
    }
    assert.equal(number, 4)
    assert.equal(input.session.number, 2)
    assert.equal(input.handoff.turns, 3)
    assert.equal(input.handoff.requests, 3)
    assert.deepEqual(input.handoff.editedFiles, expected)
    reply(res, progress('done', '完成十七个文件', '最新a2已保留，请验收'))
  }, { 'check.mjs': "import assert from 'node:assert/strict'\nimport { readFileSync } from 'node:fs'\n" +
    "assert.equal(readFileSync('a.txt', 'utf8'), 'a2\\n')\n" +
    "for (let index = 1; index <= 16; index++) assert.equal(readFileSync('b' + index + '.txt', 'utf8'), 'b' + index + '\\n')\n" +
    "console.log('seventeen files verified')\n" })
  const goal = await f.submit('新段核对最后修改的文件', '--rounds', '3', '--retries', '0')
  const review = await f.state(goal.id, 'review')
  assert.equal(review.checkpoints.length, 4)
  assert.equal(review.errors.length, 0)
  assert.equal(review.lastRealTest.passed, true)
  assert.match(review.lastRealTest.output, /seventeen files verified/)
  assert.equal(readFileSync(join(goal.workspace, 'a.txt'), 'utf8'), 'a2\n')
  assert.equal(existsSync(join(f.repo, 'a.txt')), false)
  assert.equal((await f.run('finish', goal.id)).state, 'completed')
  assert.equal(execFileSync('git', ['status', '--porcelain'], { cwd: f.repo, windowsHide: true }).toString(), '')
})

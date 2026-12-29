import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { verifyCode } from '../src/acceptance.mjs'
import { progress, reply, service } from './model-support.mjs'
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
    reply(res, { ...progress('working', '请求命令'), ...cases[input.title] })
  }, { 'build.mjs': markerScript })
  await assert.rejects(f.submit('重复命令', '--allow-command', JSON.stringify(build)), { code: 1, stderr: /重复/ })
  await assert.rejects(f.submit('命令格式', '--allow-command', '[1]'), { code: 1, stderr: /字符串数组/ })
  assert.deepEqual(await f.run('list'), [])
  for (const title of Object.keys(cases)) {
    const goal = await f.submit(title, '--retries', '0', ...(title === '规划阶段' ? ['--plan'] : []))
    const blocked = await f.state(goal.id, 'blocked')
    assert.equal(blocked.errors.at(-1).code, 'INVALID_PROGRESS', title)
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

test('暂停工具会终止子进程，重启核对后保留上次验收和取消报告，沿用工作树完成', async t => {
  const f = await project(t, (res, { input }, n) => {
    if (n === 1) return reply(res, { ...progress('working', '先验收'), runTest: true })
    if (n === 2) return reply(res, { ...progress('working', '运行长命令'), runCommand: build })
    assert.equal(n, 3)
    assert.equal(input.lastCommand.reason, 'cancelled')
    reply(res, progress('done', '已核对中断', '重新交付'))
  }, {
    'build.mjs': "import { writeFileSync } from 'node:fs'\nwriteFileSync('child.pid', String(process.pid))\nsetInterval(() => {}, 1000)\n",
    '.gitignore': 'child.pid\n'
  })
  const goal = await f.submit('中断工具命令')
  const pidFile = join(goal.workspace, 'child.pid')
  const pid = await until('工具命令启动', () => existsSync(pidFile) && Number(readFileSync(pidFile, 'utf8')))
  const pending = f.onDisk(goal.id)
  assert.equal(pending.lastRealTest.passed, true)
  await f.run('pause', goal.id)
  await waitForExit(pid)
  await waitForExit(pending.inFlight.workerPid)
  await until('取消报告已保存', () => f.onDisk(goal.id).lastCommand?.reason === 'cancelled')
  await f.stop()
  await f.run('start')
  const paused = await f.run('status', goal.id)
  assert.deepEqual(paused.lastRealTest, pending.lastRealTest)
  assert.equal(paused.lastCommand.id, pending.inFlight.id)
  assert.equal(paused.lastCommand.purpose, 'tool')
  await assert.rejects(f.run('resume', goal.id), { code: 1, stderr: /核对/ })
  await f.run('resume', goal.id, '--checked', '工具已退出，确认工作树可继续')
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
})

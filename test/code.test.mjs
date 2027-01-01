import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { problem, progress, reply, service } from './model-support.mjs'
import { fixture, until, waitForExit } from './support.mjs'
import { GoalStore } from '../src/goals.mjs'
import { CodeReview } from '../src/code-review.mjs'
import { codeActions, searchCode } from '../src/code-files.mjs'
import { checkExecution } from '../src/plan.mjs'

function project(home, files = {}) {
  const repo = join(home, 'source')
  mkdirSync(repo)
  const git = (...args) => execFileSync('git', args, { cwd: repo, windowsHide: true })
  git('init', '-q')
  git('config', '--local', 'core.autocrlf', 'false')
  const initial = {
    'calc.mjs': 'export const answer = 0\n',
    'check.mjs': "import { answer } from './calc.mjs'\nif (answer !== 42) { console.error('expected 42, actual ' + answer); process.exit(3) }\nconsole.log('verified 42')\n",
    'AGENTS.md': 'Keep the acceptance check intact.\n',
    ...files
  }
  for (const [name, text] of Object.entries(initial)) writeFileSync(join(repo, name), text)
  git('add', '.')
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base')
  return { repo, git }
}

const hash = text => createHash('sha256').update(text).digest('hex')
const edit = (path, before, text) => ({ path, beforeSha256: before === null ? null : hash(before), text })
const read = name => ({ ...progress('working', '准备读取 ' + name), readFiles: [name] })
const holdCheck = {
  'check.mjs': "import { existsSync, writeFileSync } from 'node:fs'; if (existsSync('hold.flag')) { writeFileSync('child.pid', String(process.pid)); setInterval(()=>{}, 1000) } else console.log('verified')\n",
  '.gitignore': 'child.pid\nhold.flag\n'
}

async function submit(f, repo, title, ...args) {
  return f.run('submit', title, '--executor', 'code', '--project', repo, '--criteria', '真实验收命令通过',
    '--test', '["node","check.mjs"]', ...args)
}

test('源码合计超预算且同批有超大文件，纯读取逐项交接，按行补读后局部修改并验收', async t => {
  const path = 'calc.mjs'
  const body = '// 运费按分计算。\r\n'.repeat(2000) + 'export const answer = 0\r\n'
  const f = await service(t, (res, { input }, n) => {
    if (n === 1) return reply(res, { ...progress('working', '核对实现、说明和测试'), readFiles: ['large.txt', path, 'check.mjs'] })
    const [first, file, check, rules] = input.code.contents
    if (n === 2) {
      assert.match(first.error, /128 KiB/)
      assert.equal(first.text, null)
      assert.equal(file.truncated, true)
      assert.equal(file.sha256, hash(body))
      assert.equal(file.totalLines, 2001)
      assert.ok(file.text.endsWith('\r\n') && body.startsWith(file.text))
      assert.match(check.text, /verified 42/)
      assert.equal(rules.text, 'Keep the acceptance check intact.\n')
      return reply(res, { ...progress('working', '补读末行和大文件首行'), readFiles: [
        { path, startLine: file.totalLines, endLine: file.totalLines }, { path: first.path, startLine: 1, endLine: 1 }] })
    }
    assert.equal(n, 3)
    assert.equal(first.text, 'export const answer = 0\r\n')
    assert.equal(file.text, '说明\n')
    reply(res, { ...progress('done', '修正答案', '已按分核算'), edits: [{ path, beforeSha256: first.sha256,
      replacements: [{ before: 'answer = 0', after: 'answer = 42' }] }] })
  })
  const { repo } = project(f.home, { [path]: body, 'large.txt': '说明\n'.repeat(20000) })
  const goal = await submit(f, repo, '核对并修正结果', '--rounds', '1', '--context-tokens', '6000', '--retries', '0')
  const done = await f.state(goal.id, 'review')
  assert.deepEqual(f.requests.map(call => call.input.session.number), [1, 2, 3])
  assert.deepEqual(done.checkpoints[1].input, f.requests[1].input)
  assert.deepEqual(done.errors, [])
  assert.equal(done.lastRealTest.exitCode, 0)
  assert.equal(readFileSync(join(done.workspace, path), 'utf8'), body.replace('answer = 0', 'answer = 42'))
  assert.equal(readFileSync(join(repo, path), 'utf8'), body)
})

test('源码读取与写入或验收同轮时，任一预检失败都应在产生副作用前停止', async t => {
  const f = await service(t, (res, { input }) => reply(res, { ...read('large.txt'),
    ...(input.title === '写入' ? { edits: [edit('new.txt', null, 'write')] } : { runTest: true }) }))
  const { repo } = project(f.home, { 'large.txt': 'x'.repeat(128 * 1024 + 1) })
  for (const title of ['写入', '验收']) {
    const goal = await submit(f, repo, title, '--retries', '0')
    const blocked = await f.state(goal.id, 'blocked')
    assert.match(blocked.errors.at(-1).message, /128 KiB/)
    assert.deepEqual(blocked.readFiles, [])
    assert.equal(blocked.lastRealTest, null)
    assert.equal(existsSync(join(goal.workspace, 'new.txt')), false)
  }
})

test('项目搜索按原文匹配并限制结果，排除忽略文件、二进制和超大文件', async t => {
  const f = fixture(t)
  const { repo } = project(f.home, { '.gitignore': 'ignored.txt\n' })
  const query = '金额.*(分)'
  writeFileSync(join(repo, 'untracked.txt'), '标题\n' + query + '\n')
  writeFileSync(join(repo, 'ignored.txt'), query)
  writeFileSync(join(repo, 'zero.bin'), query + '\0')
  writeFileSync(join(repo, 'large.txt'), query + 'x'.repeat(129 * 1024))
  const signal = new AbortController().signal
  const found = await searchCode(repo, query, signal)
  assert.deepEqual(found.matches, [{ path: 'untracked.txt', line: 2, text: query }])
  assert.equal(found.skipped, 1)
  writeFileSync(join(repo, 'lines.txt'), (query + '\n').repeat(25))
  const many = await searchCode(repo, query, signal)
  assert.ok(many.truncated)
  assert.equal(many.matches.length, 20)
  for (const search of ['a\nb', '   ', 'a'.repeat(201), true]) {
    assert.throws(() => codeActions(JSON.stringify({ status: 'working', search })), /检索/)
  }
})

test('直接编程按两轮交接，搜索、读取、先验收、修复和复核均以实际工具结果为准', async t => {
  const fixed = 'export const answer = 42\n'
  const f = await service(t, (res, { input }, n) => {
    if (n === 1) return reply(res, { ...progress('working', '定位定义'), search: 'const answer = ' })
    if (n === 2) return reply(res, { ...read('calc.mjs'), runTest: true })
    if (n === 3) {
      const file = input.code.contents.find(item => item.path === 'calc.mjs')
      return reply(res, { ...progress('working', '修正答案并核对命令'),
        edits: [edit('calc.mjs', file.text, fixed)], runTest: true })
    }
    if (n === 4) return reply(res, { ...progress('working', '验证已写入文件'), readFiles: ['calc.mjs'], search: 'const answer = 0' })
    assert.equal(n, 5)
    reply(res, progress('done', '已验证为 42', '修改 calc.mjs，验收通过。'))
  })
  const { repo, git } = project(f.home)
  const g = await submit(f, repo, '修正答案', '--rounds', '2')
  const review = await f.state(g.id, 'review')
  const [a, b, c, d, e] = f.requests.map(call => call.input)
  assert.deepEqual(f.requests.map(call => call.input.session.number), [1, 1, 2, 2, 3])
  assert.deepEqual(f.requests.map(call => call.messages.length), [2, 4, 2, 4, 2])
  assert.equal(a.guard.rounds, 2)
  assert.equal(b.guard.prepare, true)
  assert.deepEqual(b.code.search.matches, [{ path: 'calc.mjs', line: 1, text: 'export const answer = 0' }])
  assert.equal(c.handoff.id, b.session.id)
  assert.equal(c.handoff.turns, 2)
  assert.equal(c.lastRealTest.exitCode, 3)
  assert.match(c.lastRealTest.output, /actual 0/)
  assert.match(c.next, /验收失败/)
  assert.equal(c.code.lastTestMatches, true)
  assert.equal(d.lastRealTest.passed, true)
  assert.match(d.lastRealTest.output, /verified 42/)
  assert.deepEqual(e.code.search.matches, [])
  assert.equal(e.code.contents.find(item => item.path === 'calc.mjs').text, fixed)
  assert.deepEqual(e.handoff.editedFiles, ['calc.mjs'])
  assert.equal(e.lastRealTest.id, d.lastRealTest.id)
  assert.deepEqual(review.checkpoints.map(step => step.check?.exitCode), [undefined, 3, 0, undefined, 0])
  assert.equal(review.session.turns, 1)
  assert.equal(git('status', '--porcelain').toString(), '')
})

test('代码目标隔离、实际失败后修正、选择应用及保护用户编辑的撤销', async t => {
  const counts = new Map()
  const f = await service(t, (res, { input }) => {
    const n = (counts.get(input.goalId) || 0) + 1
    counts.set(input.goalId, n)
    if (n === 1 || input.lastRealTest?.exitCode === 3 && !input.code.contents.some(file => file.path === 'calc.mjs')) {
      return reply(res, read('calc.mjs'))
    }
    const current = input.code.contents.find(file => file.path === 'calc.mjs')
    assert.ok(current)
    const answer = input.title === '目标甲' && n === 2 ? 41 : 42
    if (n > 2) {
      assert.equal(input.lastRealTest.exitCode, 3)
      assert.match(input.lastRealTest.output, /expected 42, actual 41/)
    }
    reply(res, {
      ...progress('done', '完成修改 ' + answer, '等待真实验收'),
      edits: [{ path: 'calc.mjs', beforeSha256: current.sha256, text: 'export const answer = ' + answer + '\n' },
        ...(n === 2 ? [edit(input.title + '.txt', null, input.title + '\n')] : [])]
    })
  })
  const { repo, git } = project(f.home)
  writeFileSync(join(repo, 'calc.mjs'), 'user staged content\n')
  git('add', 'calc.mjs')
  writeFileSync(join(repo, 'calc.mjs'), 'user working content\n')
  const staged = git('show', ':calc.mjs')
  const a = await submit(f, repo, '目标甲', '--rounds', '1')
  const b = await submit(f, repo, '目标乙')
  const first = await f.state(a.id, 'review')
  const second = await f.state(b.id, 'review')
  assert.deepEqual((await f.run('list')).map(item => item.project), [first.project, second.project])
  assert.equal(new Set(f.requests.filter(x => x.input.goalId === a.id).map(x => x.input.session.id)).size, 4)
  assert.notEqual(first.workspace, second.workspace)
  assert.equal(first.project, repo)
  assert.equal(first.workspace, join(repo, 'worktrees', first.id))
  assert.equal(first.lastRealTest.exitCode, 0)
  assert.equal(first.lastRealTest.argv[0], 'node')
  assert.match(first.lastRealTest.output, /verified 42/)
  assert.ok(first.checkpoints.some(step => step.input.lastRealTest?.exitCode === 3))
  const history = await f.run('checks', a.id)
  assert.deepEqual(history.checks.map(check => check.exitCode), [0, 3])
  assert.ok(history.checks.every(check => check.purpose === 'model' && !Object.hasOwn(check, 'output')))
  const failedReport = await f.run('check', a.id, history.checks[1].id)
  assert.match(failedReport.output, /expected 42, actual 41/)
  assert.deepEqual(failedReport.argv, ['node', 'check.mjs'])
  await f.stop(); await f.run('start')
  assert.deepEqual(await f.run('checks', a.id), history)
  assert.deepEqual(await f.run('check', a.id, failedReport.id), failedReport)
  assert.equal(readFileSync(join(repo, 'calc.mjs'), 'utf8'), 'user working content\n')
  assert.deepEqual(git('show', ':calc.mjs'), staged)
  assert.equal(existsSync(join(second.workspace, '目标甲.txt')), false)

  const preview = await f.run('diff', a.id, '目标甲.txt')
  assert.match(preview.text, /目标甲/)
  writeFileSync(join(first.workspace, '目标甲.txt'), 'later task edit\n')
  await assert.rejects(f.run('apply', a.id, '--hash', preview.hash, '--file', '目标甲.txt'), { code: 1, stderr: /差异已变化/ })
  writeFileSync(join(first.workspace, '目标甲.txt'), '目标甲\n')
  const dirty = await f.run('diff', a.id, 'calc.mjs')
  assert.deepEqual(dirty.conflict.files, ['calc.mjs'])
  assert.equal(dirty.conflict.goalId, undefined)
  assert.ok(!dirty.text.includes('user working content'))
  await assert.rejects(f.run('apply', a.id, '--hash', dirty.hash, '--file', 'calc.mjs'), { code: 1, stderr: /已有修改/ })
  const fresh = await f.run('diff', a.id, '目标甲.txt')
  const batch = await f.run('apply', a.id, '--hash', fresh.hash, '--file', '目标甲.txt')
  assert.equal(readFileSync(join(repo, '目标甲.txt'), 'utf8'), '目标甲\n')
  writeFileSync(join(repo, '目标甲.txt'), 'user later edit\n')
  await assert.rejects(f.run('undo', a.id, batch.id), { code: 1, stderr: /已有变化/ })
  writeFileSync(join(repo, '目标甲.txt'), '目标甲\n')
  git('add', '目标甲.txt')
  await assert.rejects(f.run('undo', a.id, batch.id), { code: 1, stderr: /暂存区/ })
  git('reset', '-q', 'HEAD', '--', '目标甲.txt')
  await f.run('undo', a.id, batch.id)
  assert.equal(existsSync(join(repo, '目标甲.txt')), false)
  assert.deepEqual(git('show', ':calc.mjs'), staged)
  const finished = await f.run('finish', a.id)
  assert.equal(finished.state, 'completed')
  const completedChecks = (await f.run('checks', a.id)).checks
  assert.equal(completedChecks.length, 3)
  assert.equal(completedChecks[0].purpose, 'finish')
  assert.equal(completedChecks[0].id, finished.lastRealTest.id)
  assert.deepEqual(completedChecks.slice(1), history.checks)
  t.diagnostic('goal=' + a.id + ' worktree=' + first.workspace + '；真实验收退出码 3 → 0；逐文件应用与撤销通过')
})

test('代码修改后追问遇到 429，暂停重启再换会话时保留现场和真实验收', async t => {
  const original = 'export const answer = 0\n'
  const fixed = 'export const answer = 42\n'
  const edited = '// 用户在暂停期间补充的说明\n' + fixed
  const followUp = '再导出一个读取答案的函数'
  const detail = '函数名用 getAnswer，保留已有说明'
  const addition = 'export const getAnswer = () => answer\n'
  const f = await service(t, (res, { input }, n) => {
    if (n === 1 || n === 5) return reply(res, read('calc.mjs'))
    if (n === 3) return problem(res, 429, 'rate_limit', '暂时限流', '4')
    if (n === 4) return problem(res, 400, 'context_length_exceeded', '请开启新会话')
    const current = input.code.contents.find(file => file.path === 'calc.mjs')
    assert.equal(current.text, n === 2 ? original : edited)
    const text = n === 2 ? fixed : current.text + addition
    reply(res, {
      ...progress('done', n === 2 ? '已修正答案' : '已增加读取函数', '等待验收'),
      edits: [{ path: current.path, beforeSha256: current.sha256, text }]
    })
  })
  const { repo } = project(f.home)
  const goal = await submit(f, repo, '修正答案', '--retries', '2')
  const first = await f.state(goal.id, 'review')
  const file = join(first.workspace, 'calc.mjs')
  assert.equal(readFileSync(file, 'utf8'), fixed)
  await f.run('message', goal.id, followUp)
  const waiting = await f.state(goal.id, 'retry')
  assert.ok(waiting.retryAt >= f.requests[2].at + 4000)
  const paused = await f.run('pause', goal.id)
  await f.stop()
  writeFileSync(file, edited)
  const restarted = await f.run('start')
  assert.deepEqual(await f.run('status', goal.id), paused)
  assert.equal(f.requests.length, 3)
  const resumed = await f.run('message', goal.id, detail)
  assert.equal(resumed.retryAt, waiting.retryAt)
  assert.equal(resumed.failures, 1)
  const final = await f.state(goal.id, 'review')
  assert.equal(f.requests.length, 6)
  const [, , limited, retry, handoff] = f.requests
  assert.ok(retry.at >= waiting.retryAt)
  assert.equal(retry.input.session.id, first.session.id)
  assert.notEqual(handoff.input.session.id, first.session.id)
  assert.equal(handoff.input.session.number, 2)
  assert.deepEqual(handoff.messages.map(message => message.role), ['system', 'user'])
  assert.notEqual(retry.input.workspace.unstagedSha256, limited.input.workspace.unstagedSha256)
  assert.deepEqual(handoff.input.workspace, retry.input.workspace)
  assert.equal(handoff.input.workspace.path, first.workspace)
  assert.equal(handoff.input.goalId, goal.id)
  assert.deepEqual(handoff.input.notes.map(note => note.text), [followUp, detail])
  assert.deepEqual(handoff.input.recentErrors.map(error => error.action), ['retry', 'rotate'])
  assert.equal(handoff.input.lastProgress.summary, '已修正答案')
  assert.equal(handoff.input.lastRealTest.id, first.lastRealTest.id)
  assert.equal(handoff.input.code.lastTestMatches, false)
  assert.match(handoff.input.lastRealTest.output, /verified 42/)
  assert.deepEqual(final.checkpoints.slice(0, 2), first.checkpoints)
  assert.deepEqual(final.checkpoints.map(step => step.pid), [f.pid, f.pid, restarted.pid, restarted.pid])
  assert.equal(readFileSync(file, 'utf8'), edited + addition)
  assert.equal(readFileSync(join(repo, 'calc.mjs'), 'utf8'), original)
  const history = await f.run('checks', goal.id)
  assert.deepEqual(history.checks.map(check => check.id), [final.lastRealTest.id, first.lastRealTest.id])
  assert.ok(history.checks.every(check => check.exitCode === 0))
  t.diagnostic(`模拟模型 6 次请求，429 后间隔 ${retry.at - limited.at} ms，目标 ${goal.id} 在原工作树接续，2 个会话、2 次真实验收通过`)
})

test('原项目新增提交后旧差异仍可读，保留工作树、验收记录和原项目的暂存与编辑', async t => {
  const initial = 'export const answer = 0\n', applied = 'export const answer = 42\n'
  const f = await service(t, res => reply(res, {
    ...progress('done', '修正答案', '等待审查'), edits: [edit('calc.mjs', initial, applied)]
  }))
  const { repo, git } = project(f.home)
  const first = await submit(f, repo, '先应用'), second = await submit(f, repo, '仍在审查')
  await f.state(first.id, 'review')
  const old = await f.state(second.id, 'review')
  const preview = id => f.run('diff', id, 'calc.mjs')
  const view = await preview(second.id)
  assert.equal(view.conflict, null)
  const report = await f.run('check', second.id, old.lastRealTest.id)
  await f.run('apply', first.id, '--hash', (await preview(first.id)).hash, '--file', 'calc.mjs')
  git('add', 'calc.mjs')
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'accept first')
  const head = git('rev-parse', 'HEAD').toString().trim()
  const file = join(repo, 'calc.mjs')
  writeFileSync(file, '// staged\n' + applied)
  git('add', 'calc.mjs')
  const index = git('ls-files', '--stage', '-z')
  writeFileSync(file, '// editing\n' + applied)
  await assert.rejects(f.run('apply', second.id, '--hash', view.hash, '--file', 'calc.mjs'), { code: 1, stderr: /HEAD/ })
  await f.stop(); await f.run('start')
  const latest = await preview(second.id)
  assert.equal(latest.hash, view.hash)
  assert.equal(latest.text, view.text)
  assert.deepEqual(f.onDisk(second.id), old)
  assert.deepEqual(await f.run('check', second.id, old.lastRealTest.id), report)
  assert.equal(readFileSync(join(old.workspace, 'calc.mjs'), 'utf8'), applied)
  assert.equal(readFileSync(file, 'utf8'), '// editing\n' + applied)
  assert.deepEqual(git('ls-files', '--stage', '-z'), index)
  assert.equal(git('rev-parse', 'HEAD').toString().trim(), head)
  assert.equal(latest.conflict.goalId, undefined, '提交变化不能归因于另一条对话的旧应用记录')
  for (const { conflict } of [latest, await preview(first.id)]) {
    assert.equal(conflict.kind, 'head-changed')
    assert.equal(conflict.base, old.base)
    assert.equal(conflict.head, head)
    assert.deepEqual(conflict.files, ['calc.mjs'])
  }
  t.diagnostic(`原项目 ${old.base} → ${head}，拒绝过期应用，重启后原差异和报告仍可读`)
})

test('同一项目同名对话的列表保留各自起始提交和创建顺序，重启后仍可找回', async t => {
  const f = await service(t, res => reply(res, progress('done', '已核对', '等待审查')))
  const { repo, git } = project(f.home, { 'check.mjs': "console.log('ok')\n" })
  const title = '核对当前项目'
  const first = await submit(f, repo, title)
  await f.state(first.id, 'review')
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-qm', 'next')
  const second = await submit(f, repo, title), third = await submit(f, repo, title)
  await f.state(third.id, 'review')
  const expected = [first.id, second.id, third.id].map(id => {
    const base = git('rev-parse', id === first.id ? 'HEAD^' : 'HEAD').toString().trim()
    return { id, title, project: repo, base }
  })
  const list = async () => (await f.run('list')).map(({ id, title, project, base }) => ({ id, title, project, base }))
  assert.deepEqual(await list(), expected)
  await f.stop(); await f.run('start')
  assert.deepEqual(await list(), expected)
})

test('同一项目的两条对话不能覆盖原文件或撤销另一批次的同样内容', async t => {
  const initial = 'export const answer = 0\n', applied = 'export const answer = 42\n'
  const f = await service(t, (res, { input }) => reply(res, {
    ...progress('done', '已修改同一文件', '等待审查'),
    edits: [edit('calc.mjs', initial, applied), ...(input.title === '后一条' ? [edit('extra.txt', null, '独立的改动\n')] : [])]
  }))
  const { repo, git } = project(f.home)
  const file = join(repo, 'calc.mjs')
  const first = await submit(f, repo, '前一条'), second = await submit(f, repo, '后一条')
  await f.state(first.id, 'review'); await f.state(second.id, 'review')
  writeFileSync(join(repo, 'AGENTS.md'), 'unrelated staged change\n')
  git('add', 'AGENTS.md')
  const index = git('ls-files', '--stage', '-z')
  const preview = goal => f.run('diff', goal.id, 'calc.mjs')
  const apply = (goal, diff) => f.run('apply', goal.id, '--hash', diff.hash, '--file', 'calc.mjs')
  const oldView = await preview(second)
  assert.equal(oldView.conflict, null)
  const earlier = await apply(first, await preview(first))
  await assert.rejects(apply(second, oldView), { code: 1, stderr: /已有修改/ })
  const blocked = await f.run('diff', second.id, 'calc.mjs', 'extra.txt')
  assert.equal(blocked.conflict.goalId, first.id)
  assert.deepEqual(blocked.conflict.files, ['calc.mjs'])
  assert.match(blocked.text, /answer = 42/)
  await assert.rejects(f.run('apply', second.id, '--hash', blocked.hash, '--file', 'calc.mjs', '--file', 'extra.txt'), { code: 1, stderr: /calc\.mjs/ })
  assert.equal(existsSync(join(repo, 'extra.txt')), false)
  assert.equal(readFileSync(file, 'utf8'), applied)
  assert.deepEqual(git('ls-files', '--stage', '-z'), index)
  assert.deepEqual(f.onDisk(second.id).batches, [])
  assert.equal(f.onDisk(second.id).reviewTx, null)

  // The user restored the file to HEAD outside the app, leaving the first receipt intact.
  writeFileSync(file, initial)
  const later = await apply(second, await preview(second))
  assert.notEqual(later.id, earlier.id)
  assert.deepEqual(later.after, earlier.after)
  assert.deepEqual(f.onDisk(first.id).batches[0].supersededBy, { goalId: second.id, batchId: later.id })
  await f.stop(); await f.run('start')
  await assert.rejects(f.run('undo', first.id, earlier.id), { code: 1, stderr: /后续应用/ })
  assert.equal(readFileSync(file, 'utf8'), applied)
  await f.run('undo', second.id, later.id)
  assert.equal(readFileSync(file, 'utf8'), initial)
  writeFileSync(file, applied)
  await assert.rejects(f.run('undo', first.id, earlier.id), { code: 1, stderr: /后续应用/ })
  assert.equal(readFileSync(file, 'utf8'), applied)
  assert.deepEqual(git('ls-files', '--stage', '-z'), index)
  t.diagnostic('两批写入相同内容，旧批次在重启、新批次撤销及用户再次写入后均拒绝撤销，其他文件的暂存内容未变')
})

test('另一条对话应用中断时保护重叠文件，核对后停用旧撤销，旧版顺序不明时保留现场', async t => {
  const f = await service(t, res => reply(res, {
    ...progress('done', '写入文件', '待审查'), edits: [edit('共享.txt', null, '相同内容\n'), edit('独立.txt', null, '单独核对\n')]
  }))
  const { repo } = project(f.home, { 'check.mjs': "console.log('checked')\n" })
  const first = await submit(f, repo, '第一次应用'), second = await submit(f, repo, '中断后恢复')
  await f.state(first.id, 'review'); await f.state(second.id, 'review')
  const view = await f.run('diff', first.id, '共享.txt')
  const batch = await f.run('apply', first.id, '--hash', view.hash, '--file', '共享.txt')
  const shared = join(repo, '共享.txt')
  rmSync(shared)
  const next = await f.run('diff', second.id, '共享.txt')
  await f.stop()
  const store = new GoalStore(f.home), commit = store.commit.bind(store)
  let writes = 0
  store.commit = edit => {
    if (++writes === 2) throw new Error('模拟同一文件写入后中断')
    return commit(edit)
  }
  await assert.rejects(new CodeReview(store, () => false).run({
    command: 'apply', id: second.id, files: ['共享.txt'], hash: next.hash
  }), /写入后中断/)
  // An old interrupted write may predate another receipt for exactly the same bytes.
  const savedTx = f.onDisk(second.id).reviewTx
  assert.deepEqual(savedTx.previousBatchIds, [batch.id])
  store.change(second.id, goal => { delete goal.reviewTx.previousBatchIds })
  await assert.rejects(new CodeReview(store, () => false).run({ command: 'reconcile', id: second.id }), /无法确认应用顺序/)
  assert.equal(f.onDisk(first.id).batches[0].supersededBy, undefined)
  assert.equal(f.onDisk(second.id).reviewTx.batch.id, savedTx.batch.id)
  assert.equal(readFileSync(shared, 'utf8'), '相同内容\n')
  store.change(second.id, goal => { goal.reviewTx = savedTx })
  await f.run('start')
  const pending = (await f.run('diff', first.id, '共享.txt')).conflict
  assert.equal(pending.goalId, second.id)
  assert.match(pending.message, /中断/)
  await assert.rejects(f.run('undo', first.id, batch.id), { code: 1, stderr: /核对文件状态/ })
  assert.equal(readFileSync(shared, 'utf8'), '相同内容\n')
  assert.equal(f.onDisk(first.id).batches[0].supersededBy, undefined)
  const other = await f.run('diff', first.id, '独立.txt')
  assert.equal(other.conflict, null)
  const independent = await f.run('apply', first.id, '--hash', other.hash, '--file', '独立.txt')
  assert.equal((await f.run('reconcile', second.id)).reconciled, 'applied')
  const latest = f.onDisk(second.id).batches[0]
  assert.equal(f.onDisk(first.id).batches[0].supersededBy.batchId, latest.id)
  await assert.rejects(f.run('undo', first.id, batch.id), { code: 1, stderr: /后续应用/ })
  await f.run('undo', first.id, independent.id)
  assert.equal(existsSync(join(repo, '独立.txt')), false)

  // Reproduce the pre-0.2.3 format, where neither receipt records which one came last.
  await f.stop()
  new GoalStore(f.home).change(first.id, goal => { delete goal.batches[0].supersededBy })
  await f.run('start')
  for (const [goal, item] of [[first, batch], [second, latest]]) {
    await assert.rejects(f.run('undo', goal.id, item.id), { code: 1, stderr: /无法确认应用顺序/ })
    assert.equal(f.onDisk(goal.id).reviewTx, null)
    assert.equal(f.onDisk(goal.id).batches[0].undone, false)
  }
  assert.equal(readFileSync(shared, 'utf8'), '相同内容\n')
})

test('拒绝文件摘要过期、越界和链接修改，验收超时保存真实结果', async t => {
  let root, mode = 'stale'
  const f = await service(t, (res, { input }) => {
    if (input.title === '超时') return reply(res, progress('done', '等待验收', '请执行命令'))
    if (mode === 'stale') {
      mode = 'escape'
      return reply(res, { ...progress('working', '过期内容'), edits: [edit('calc.mjs', 'wrong old content', 'overwritten')] })
    }
    if (mode === 'escape') {
      mode = 'link'
      return reply(res, { ...progress('working', '路径核对'), edits: [edit('../outside.txt', null, 'escape')] })
    }
    if (mode === 'link') {
      mode = 'done'
      symlinkSync(root, join(input.workspace.path, 'linked'), 'junction')
      return reply(res, { ...progress('working', '链接核对'), edits: [edit('linked/escaped.txt', null, 'escape')] })
    }
    assert.ok(input.recentErrors.some(e => /文件内容已变化/.test(e.message)))
    assert.ok(input.recentErrors.some(e => /文件路径/.test(e.message)))
    assert.ok(input.recentErrors.some(e => /链接/.test(e.message)))
    reply(res, progress('blocked', '已记录无效修改'))
  })
  const { repo } = project(f.home, { 'hang.mjs': "console.log('started'); setInterval(() => {}, 1000)\n" })
  root = repo
  const bad = await submit(f, repo, '保护边界')
  const stopped = await f.state(bad.id, 'blocked')
  assert.equal(readFileSync(join(stopped.workspace, 'calc.mjs'), 'utf8'), 'export const answer = 0\n')
  assert.equal(existsSync(join(repo, 'worktrees', 'outside.txt')), false)
  assert.equal(existsSync(join(repo, 'escaped.txt')), false)
  const slow = await f.run('submit', '超时', '--executor', 'code', '--project', root, '--criteria', '停止挂起命令',
    '--test', '["node","hang.mjs"]', '--test-timeout-ms', '300', '--retries', '0')
  const timeout = await f.state(slow.id, 'blocked')
  assert.equal(timeout.lastRealTest.reason, 'timeout')
  assert.equal(timeout.lastRealTest.passed, false)
  await waitForExit(timeout.lastRealTest.pid)
})

test('后台中断时验收子进程退出，重启保留待核对记录和工作树', async t => {
  const f = await service(t, res => reply(res, progress('done', '已准备', '运行验收')))
  const { repo } = project(f.home, {
    'hold.mjs': "import {writeFileSync} from 'node:fs'; writeFileSync('child.pid',String(process.pid)); setInterval(()=>{},1000)\n"
  })
  const goal = await f.run('submit', '中断验收', '--executor', 'code', '--project', repo, '--criteria', '保留现场',
    '--test', '["node","hold.mjs"]')
  const pidFile = join(goal.workspace, 'child.pid')
  await until('验收命令启动', () => existsSync(pidFile))
  const childPid = Number(readFileSync(pidFile, 'utf8'))
  process.kill(f.pid, 'SIGKILL')
  await waitForExit(f.pid)
  await waitForExit(childPid)
  await f.run('start')
  const recovered = await f.run('status', goal.id)
  assert.equal(recovered.state, 'blocked')
  assert.equal(recovered.workspace, goal.workspace)
  assert.equal(recovered.inFlight.phase, 'check')
  await assert.rejects(f.run('resume', goal.id), { code: 1, stderr: /核对/ })
  assert.equal(f.requests.length, 1)
  const report = join(recovered.runtime, 'checks', recovered.inFlight.id + '.json')
  await until('验收中断报告已写入', () => existsSync(report))
  assert.equal(JSON.parse(readFileSync(report, 'utf8')).reason, 'cancelled')
  await f.stop()
  await f.run('start')
  assert.equal((await f.run('status', goal.id)).lastRealTest?.reason, 'cancelled')
  const interruptedHistory = (await f.run('checks', goal.id)).checks
  assert.equal(interruptedHistory.length, 1)
  assert.equal(interruptedHistory[0].id, recovered.inFlight.id)
  assert.equal(interruptedHistory[0].reason, 'cancelled')
  assert.equal((await f.run('check', goal.id, interruptedHistory[0].id)).passed, false)
  t.diagnostic('后台 ' + f.pid + ' 强杀后验收子进程 ' + childPid + ' 已退出，目标 ' + goal.id + ' 保留检查现场')
})

test('中断报告损坏不阻止后台重启和队列推进，核对后保留上次可信验收并复测', async t => {
  const f = await service(t, res => reply(res, progress('done', '准备验收', '检查工作树')))
  const { repo } = project(f.home, holdCheck)
  const goal = await submit(f, repo, '中断报告隔离')
  const first = await f.state(goal.id, 'review')
  const flag = join(goal.workspace, 'hold.flag'), pidFile = join(goal.workspace, 'child.pid')
  writeFileSync(flag, 'hold')
  await f.run('resume', goal.id)
  const childPid = await until('第二次验收启动', () => existsSync(pidFile) && Number(readFileSync(pidFile, 'utf8')))
  const pending = f.onDisk(goal.id).inFlight
  const next = await f.run('submit', '排队的演示', '--criteria', '后台重启后完成', '--step-ms', '50')
  assert.equal(next.state, 'queued')
  process.kill(f.pid, 'SIGKILL')
  await waitForExit(f.pid)
  await waitForExit(pending.workerPid)
  await waitForExit(childPid)
  assert.equal(JSON.parse(readFileSync(pending.report, 'utf8')).reason, 'cancelled')
  const broken = '{"output":"private-broken-output",'
  writeFileSync(pending.report, broken)

  const restarted = await f.run('start')
  await f.waitForSteps(next.id, 2)
  const held = await f.run('status', goal.id)
  assert.equal(held.state, 'blocked')
  assert.equal(held.inFlight.id, pending.id)
  await assert.rejects(f.run('message', goal.id, '不应绕过核对'), { code: 1, stderr: /核对/ })
  assert.match(held.inFlight.reportError, /损坏/)
  assert.deepEqual(held.lastRealTest, first.lastRealTest)
  assert.equal(held.errors.at(-1).code, 'UNKNOWN_OUTCOME')
  assert.equal(JSON.stringify(held).includes('private-broken-output'), false)
  assert.equal((await f.run('status', next.id)).state, 'completed')
  assert.match((await f.run('checks', goal.id)).checks.find(item => item.id === pending.id).error, /损坏/)
  await assert.rejects(f.run('resume', goal.id), { code: 1, stderr: /核对/ })
  await assert.rejects(f.run('finish', goal.id), { code: 1, stderr: /核对/ })
  await f.stop()
  const saved = readFileSync(f.file)
  await f.run('start')
  assert.deepEqual(readFileSync(f.file), saved)
  assert.equal(f.requests.length, 2)

  rmSync(flag)
  await f.run('resume', goal.id, '--checked', '已核对文件，原命令已退出，可重新验收')
  const reviewed = await f.state(goal.id, 'review')
  assert.equal(f.requests.length, 3)
  assert.deepEqual(f.requests.at(-1).input.lastRealTest, first.lastRealTest)
  assert.ok(f.requests.at(-1).input.recentErrors.some(error => error.attemptId === pending.id && /报告.*损坏/.test(error.message)))
  assert.equal(f.requests.at(-1).input.recentErrors.at(-1).action, 'reconciled')
  assert.equal(reviewed.inFlight, null)
  assert.notEqual(reviewed.lastRealTest.id, first.lastRealTest.id)
  assert.equal(reviewed.lastRealTest.passed, true)
  assert.equal(readFileSync(pending.report, 'utf8'), broken)
  t.diagnostic(`中断 ${pending.id}；重启 PID ${restarted.pid} 完成排队目标 ${next.id}；核对后复测 ${reviewed.lastRealTest.id}`)
})

test('暂停验收终止命令，退出前拒绝继续，核对后沿用工作树完成', async t => {
  const f = await service(t, res => reply(res, progress('done', '已准备', '运行验收')))
  const { repo } = project(f.home, {
    'hold.mjs': "import {existsSync,writeFileSync} from 'node:fs'; if (!existsSync('continue.flag')) { writeFileSync('child.pid',String(process.pid)); setInterval(()=>{},1000) } else console.log('resumed check passed')\n",
    '.gitignore': 'child.pid\ncontinue.flag\n'
  })
  const goal = await f.run('submit', '暂停验收', '--executor', 'code', '--project', repo, '--criteria', '核对后继续',
    '--test', '["node","hold.mjs"]')
  const pidFile = join(goal.workspace, 'child.pid')
  await until('验收命令启动', () => existsSync(pidFile))
  const pending = f.onDisk(goal.id)
  const childPid = Number(readFileSync(pidFile, 'utf8'))
  // Read a separate store without saving: exercise the persisted PID guard while the real worker is alive.
  const store = new GoalStore(f.home)
  store.get(goal.id).state = 'paused'
  assert.throws(() => store.control(goal.id, 'resume', '已核对'), /工作进程仍在退出/)
  const paused = await f.run('pause', goal.id)
  assert.equal(paused.state, 'paused')
  await waitForExit(childPid)
  await waitForExit(pending.inFlight.workerPid)
  await until('后台已保存暂停验收结果', () => f.onDisk(goal.id).lastRealTest?.reason === 'cancelled')
  await assert.rejects(f.run('resume', goal.id), { code: 1, stderr: /核对/ })
  assert.equal(f.requests.length, 1)
  writeFileSync(join(goal.workspace, 'continue.flag'), 'checked')
  await f.run('resume', goal.id, '--checked', '已核对验收进程退出，工作树保留，允许重跑验收')
  const reviewed = await f.state(goal.id, 'review')
  assert.equal(reviewed.workspace, goal.workspace)
  assert.notEqual(reviewed.session.id, pending.session.id)
  assert.equal(f.requests.length, 2)
  assert.equal(f.requests[1].input.lastRealTest.reason, 'cancelled')
  assert.match(reviewed.lastRealTest.output, /resumed check passed/)
  assert.equal((await f.run('finish', goal.id)).state, 'completed')
  t.diagnostic('暂停后验收 PID ' + childPid + ' 与工作进程 ' + pending.inFlight.workerPid + ' 均退出；核对后目标 ' + goal.id + ' 沿用原工作树完成')
})

test('应用后落盘中断可从文件摘要恢复，未知文件改动阻止自动确认', async t => {
  const f = await service(t, res => reply(res, {
    ...progress('done', '新增文件', '待审查'), edits: [edit('new.txt', null, 'transaction evidence\n')]
  }))
  const { repo, git } = project(f.home, { 'check.mjs': "console.log('checked')\n" })
  git('config', '--local', 'core.autocrlf', 'true')
  const goal = await submit(f, repo, '恢复应用')
  await f.state(goal.id, 'review')
  const view = await f.run('diff', goal.id, 'new.txt')
  await f.stop()
  const store = new GoalStore(f.home)
  const original = store.commit.bind(store)
  let commits = 0
  store.commit = edit => {
    if (++commits === 2) throw new Error('模拟补丁写入后、确认保存前进程中断')
    return original(edit)
  }
  await assert.rejects(new CodeReview(store, () => false).run({
    command: 'apply', id: goal.id, files: ['new.txt'], hash: view.hash
  }), /模拟补丁写入/)
  const applied = readFileSync(join(repo, 'new.txt'))
  assert.equal(applied.toString(), 'transaction evidence\r\n')
  assert.equal(f.onDisk(goal.id).reviewTx.action, 'apply')
  // Legacy transactions without overlapping receipts are still recoverable.
  store.change(goal.id, current => { delete current.reviewTx.previousBatchIds })
  await f.run('start')
  writeFileSync(join(repo, 'new.txt'), 'user edit after interruption\n')
  await assert.rejects(f.run('reconcile', goal.id), { code: 1, stderr: /现场不匹配/ })
  writeFileSync(join(repo, 'new.txt'), applied)
  assert.equal((await f.run('reconcile', goal.id)).reconciled, 'applied')
  const restored = await f.run('status', goal.id)
  assert.equal(restored.reviewTx, null)
  assert.equal(restored.batches.length, 1)
  await f.run('undo', goal.id, restored.batches[0].id)
  assert.equal(existsSync(join(repo, 'new.txt')), false)
})

test('Windows 换行转换下应用和撤销恢复已有文件的原始字节', async t => {
  const f = await service(t, (res, { input }) => {
    if (!input.code.contents.some(file => file.path === 'change.txt')) {
      return reply(res, { ...progress('working', '读取原有文件'), readFiles: ['change.txt', 'remove.txt'] })
    }
    reply(res, {
      ...progress('done', '修改并删除原有文件', '待审查'),
      edits: input.code.contents.filter(file => file.path !== 'AGENTS.md').map(file => ({
        path: file.path, beforeSha256: file.sha256, text: file.path === 'change.txt' ? 'after\n' : null
      }))
    })
  })
  const { repo, git } = project(f.home, {
    'check.mjs': "console.log('checked')\n", 'change.txt': 'before\n', 'remove.txt': 'removed\n'
  })
  git('config', '--local', 'core.autocrlf', 'true')
  const originals = ['change.txt', 'remove.txt'].map(name => readFileSync(join(repo, name)))
  const index = git('ls-files', '--stage', '-z')
  const goal = await submit(f, repo, '换行往返')
  await f.state(goal.id, 'review')
  const view = await f.run('diff', goal.id, 'change.txt', 'remove.txt')
  const batch = await f.run('apply', goal.id, '--hash', view.hash, '--file', 'change.txt', '--file', 'remove.txt')
  assert.equal(readFileSync(join(repo, 'change.txt'), 'utf8'), 'after\r\n')
  assert.equal(existsSync(join(repo, 'remove.txt')), false)
  const backup = join(goal.runtime, 'patches', batch.id + '.before', '0')
  const saved = readFileSync(backup)
  writeFileSync(backup, 'damaged backup')
  await assert.rejects(f.run('undo', goal.id, batch.id), { code: 1, stderr: /原始文件已变化/ })
  assert.equal(readFileSync(join(repo, 'change.txt'), 'utf8'), 'after\r\n')
  writeFileSync(backup, saved)
  await f.stop()
  const store = new GoalStore(f.home)
  const commit = store.commit.bind(store)
  let commits = 0
  store.commit = edit => {
    if (++commits === 2) throw new Error('模拟撤销后、确认保存前进程中断')
    return commit(edit)
  }
  await assert.rejects(new CodeReview(store, () => false).run({ command: 'undo', id: goal.id, batch: batch.id }), /模拟撤销后/)
  assert.deepEqual(['change.txt', 'remove.txt'].map(name => readFileSync(join(repo, name))), originals)
  assert.deepEqual(git('ls-files', '--stage', '-z'), index)
  assert.equal(f.onDisk(goal.id).reviewTx.action, 'undo')
  await f.run('start')
  assert.equal((await f.run('reconcile', goal.id)).reconciled, 'applied')
  assert.equal((await f.run('status', goal.id)).batches[0].undone, true)
})

test('停止后台中断完成前复验时保留待核对记录，普通继续不能重跑命令', async t => {
  const f = await service(t, res => reply(res, progress('done', '等待验收', '检查工作树')))
  const { repo } = project(f.home, holdCheck)
  const goal = await submit(f, repo, '停止时中断复验')
  const first = await f.state(goal.id, 'review')
  const flag = join(goal.workspace, 'hold.flag'), pidFile = join(goal.workspace, 'child.pid')
  writeFileSync(flag, 'hold')
  const finishing = f.run('finish', goal.id).catch(error => error)
  const childPid = await until('复验进程就绪', () => existsSync(pidFile) && Number(readFileSync(pidFile, 'utf8')))
  const active = await f.run('status', goal.id)
  assert.equal(active.verifying, true)
  assert.equal(active.inFlight.sessionId, undefined)
  const source = active.finishExecutions.find(record => record.id === active.inFlight.id)
  assert.deepEqual(source.session, first.session)
  assert.equal(source.afterStep, first.checkpoints.length)
  assert.equal(source.cycle, undefined)
  assert.deepEqual(active.session, first.session)
  assert.deepEqual(active.checkpoints, first.checkpoints)
  await assert.rejects(f.run('message', goal.id, '不要打断复验'), { code: 1, stderr: /正在审查/ })
  assert.equal(f.onDisk(goal.id).verifying, undefined)
  await f.stop()
  await waitForExit(childPid)
  await waitForExit(active.inFlight.workerPid)
  const result = await finishing
  await f.run('start')
  const held = await f.run('status', goal.id)
  assert.equal(held.state, 'blocked')
  assert.equal(held.inFlight?.id, active.inFlight.id)
  assert.equal(held.verifying, undefined)
  assert.equal(held.lastRealTest.reason, 'cancelled')
  assert.equal(held.lastRealTest.purpose, 'finish')
  assert.equal(held.lastRealTest.id, active.inFlight.id)
  assert.equal(held.lastRealTest.workspaceHash, undefined)
  assert.deepEqual(held.finishExecutions, active.finishExecutions)
  assert.deepEqual(held.session, first.session)
  assert.deepEqual(held.checkpoints, first.checkpoints)
  assert.match(result.stderr, /中断|核对/)
  await assert.rejects(f.run('resume', goal.id), { code: 1, stderr: /核对/ })
  assert.equal(f.requests.length, 1)
  rmSync(flag)
  await f.run('resume', goal.id, '--checked', '确认复验进程已退出，可以继续')
  const resumed = await f.state(goal.id, 'review')
  assert.deepEqual(resumed.finishExecutions, active.finishExecutions)
  assert.equal(f.requests.at(-1).input.lastRealTest.reason, 'cancelled')
  assert.equal((await f.run('finish', goal.id)).state, 'completed')
  assert.equal((await f.run('status', goal.id)).verifying, undefined)
})

test('审查后补充要求必须先续跑，完成前再次检查文件与真实命令', async t => {
  const f = await service(t, res => reply(res, progress('done', '已有结果', '待审查')))
  const check = "import {existsSync} from 'node:fs'; if (existsSync('fail.flag')) { console.error('late failure'); process.exit(8) }; console.log('checked')\n"
  const { repo } = project(f.home, { 'check.mjs': check, '.gitignore': 'fail.flag\n' })
  const goal = await submit(f, repo, '完成前核对')
  await f.state(goal.id, 'review')
  await f.run('note', goal.id, '请按新要求重新核对')
  await assert.rejects(f.run('finish', goal.id), { code: 1, stderr: /补充|重新验收/ })
  assert.equal((await f.run('status', goal.id)).state, 'review')
  await f.run('resume', goal.id)
  const reviewed = await f.state(goal.id, 'review')
  assert.equal(f.requests.at(-1).input.notes.at(-1).text, '请按新要求重新核对')
  writeFileSync(join(reviewed.workspace, 'check.mjs'), "console.error('late failure'); process.exit(8)\n")
  await assert.rejects(f.run('finish', goal.id), { code: 1, stderr: /文件已变化/ })
  writeFileSync(join(reviewed.workspace, 'check.mjs'), check)
  writeFileSync(join(reviewed.workspace, 'fail.flag'), 'fail')
  const failed = await f.run('finish', goal.id)
  assert.equal(failed.state, 'blocked')
  assert.equal(failed.lastRealTest.exitCode, 8)
  assert.match(failed.lastRealTest.output, /late failure/)
  rmSync(join(reviewed.workspace, 'fail.flag'))
  await f.run('resume', goal.id)
  await f.state(goal.id, 'review')
  assert.equal((await f.run('finish', goal.id)).state, 'completed')
})

for (const restart of [false, true]) {
  test('完成前复验收尾快照异常保留报告，' + (restart ? '重启后核对' : '直接核对') + '可继续完成', async t => {
    const initial = 'export const answer = 0\n'
    const fixed = 'export const answer = 42\n'
    let continuing = false
    let finishReport
    const f = await service(t, (res, { input }) => {
      if (input.quality?.stage === 'reviewing') return reply(res, {
        ...progress('done', '独立核对42', '源码与Node验收一致'),
        review: { verdict: 'pass', scenario: '导入calc.mjs', expected: '42', actual: '导出42',
          impact: 'check.mjs使用该答案', paths: ['calc.mjs'] }
      })
      if (!continuing) return reply(res, { ...progress('done', '修正答案', '等待实际验收'),
        edits: [edit('calc.mjs', initial, fixed)] })
      assert.equal(input.lastRealTest.id, finishReport.id)
      assert.equal(input.lastRealTest.purpose, 'finish')
      assert.equal(input.lastRealTest.passed, true)
      assert.equal(input.lastRealTest.workspaceHash, undefined)
      reply(res, progress('done', '核对已恢复的源码', '允许重新验收'))
    })
    const check = [
      "import assert from 'node:assert/strict'",
      "import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'",
      "import { answer } from './calc.mjs'",
      'assert.equal(answer, 42)',
      "if (existsSync('snapshot.flag')) {",
      "  rmSync('calc.mjs')",
      "  mkdirSync('calc.mjs')",
      "  writeFileSync('calc.mjs/source.mjs', 'export const retained = true\\n')",
      "  console.log('finish replaced the source file with a directory')",
      '}',
      "console.log('verified 42')", ''
    ].join('\n')
    const { repo, git } = project(f.home, { 'check.mjs': check, '.gitignore': 'snapshot.flag\n' })
    const goal = await submit(f, repo, '核对收尾快照异常', '--rounds', '1', '--retries', '0',
      ...(restart ? ['--quality-review'] : []))
    for (let count = 1; count <= (restart ? 2 : 1); count++) await until('首次模型请求', () => f.requests[count - 1])
    const reviewed = await f.state(goal.id, 'review')
    writeFileSync(join(goal.workspace, 'snapshot.flag'), 'run')
    await assert.rejects(f.run('finish', goal.id), { code: 1, stderr: /路径含链接或特殊文件/ })
    const pending = await f.run('status', goal.id)
    assert.equal(pending.state, 'review')
    assert.equal(pending.inFlight.phase, 'check')
    assert.equal(pending.inFlight.sessionId, undefined)
    const source = pending.finishExecutions.find(record => record.id === pending.inFlight.id)
    assert.deepEqual(source.session, reviewed.session)
    assert.equal(source.afterStep, reviewed.checkpoints.length)
    assert.deepEqual(pending.lastRealTest, reviewed.lastRealTest)
    assert.deepEqual(pending.session, reviewed.session)
    finishReport = await f.run('check', goal.id, pending.inFlight.id)
    assert.equal(finishReport.purpose, 'finish')
    assert.equal(finishReport.passed, true)
    assert.equal(finishReport.workerPid, pending.inFlight.workerPid)
    assert.equal(finishReport.workspaceHash, undefined)
    assert.match(finishReport.output, /finish replaced the source/)
    const reportPath = join(goal.runtime, 'checks', finishReport.id + '.json')
    const reportBytes = readFileSync(reportPath)
    await assert.rejects(f.run('resume', goal.id), { code: 1, stderr: /核对/ })
    await waitForExit(pending.inFlight.workerPid)
    if (restart) {
      await f.stop()
      await f.run('start')
      const recovered = await f.run('status', goal.id)
      assert.equal(recovered.state, 'blocked')
      assert.equal(recovered.inFlight.id, finishReport.id)
      assert.deepEqual(recovered.lastRealTest, finishReport)
    }
    rmSync(join(goal.workspace, 'calc.mjs', 'source.mjs'))
    rmdirSync(join(goal.workspace, 'calc.mjs'))
    writeFileSync(join(goal.workspace, 'calc.mjs'), fixed)
    rmSync(join(goal.workspace, 'snapshot.flag'))
    continuing = true
    const countBefore = f.requests.length
    const resumed = await f.run('resume', goal.id, '--checked', '已核对本次报告与退出进程，源码目录已恢复')
    assert.deepEqual(resumed.finishExecutions, pending.finishExecutions)
    const record = resumed.errors.find(error => error.action === 'reconciled' && error.attemptId === finishReport.id)
    assert.equal(record.check.purpose, 'finish')
    assert.equal(record.check.passed, true)
    assert.deepEqual(resumed.checkpoints, reviewed.checkpoints)
    for (let count = 1; count <= (restart ? 2 : 1); count++) {
      await until('核对后的模型请求', () => f.requests[countBefore + count - 1])
    }
    const stable = await f.state(goal.id, 'review')
    assert.equal(stable.lastRealTest.passed, true)
    assert.notEqual(stable.lastRealTest.id, finishReport.id)
    assert.equal((await f.run('finish', goal.id)).state, 'completed')
    assert.deepEqual(await f.run('check', goal.id, finishReport.id), finishReport)
    assert.deepEqual(readFileSync(reportPath), reportBytes)
    assert.equal(readFileSync(join(repo, 'calc.mjs'), 'utf8'), initial)
    assert.equal(git('status', '--porcelain').toString(), '')
  })
}

for (const planned of [false, true]) {
  const mode = planned ? '主会话汇总' : '直接编码'

  test('关闭独立复核的' + mode + '阻止忽略新增源码，重启修复后可完整应用', async t => {
    let delivered = false
    const f = await service(t, (res, { input }) => {
      if (input.plan?.stage === 'planning') return reply(res, {
        ...progress('done', '安排答案模块', '新增模块并保留可交付的源码'),
        tasks: [{ title: '编写答案模块', description: '新增 answer.mjs，导出 answer 为 42，通过真实命令。' }]
      })
      if (input.plan?.stage === 'summarizing') return reply(res, progress('done', '汇总答案模块', '核对全部交付文件'))
      if (!delivered) {
        delivered = true
        return reply(res, { ...progress('done', '写入答案模块', '等待真实验收'),
          edits: [edit('answer.mjs', null, 'export const answer = 42\n'), edit('.gitignore', '', 'answer.mjs\n')] })
      }
      const file = input.code.contents.find(item => item.path === '.gitignore')
      if (!file) return reply(res, read('.gitignore'))
      reply(res, { ...progress('done', '修复交付忽略规则', '保留答案模块并恢复源码交付'),
        edits: [{ path: file.path, beforeSha256: file.sha256, text: '' }] })
    })
    const check = "import assert from 'node:assert/strict'\nimport { answer } from './answer.mjs'\nassert.equal(answer, 42)\nconsole.log('answer module passed')\n"
    const { repo } = project(f.home, { '.gitignore': '', 'check.mjs': check })
    const goal = await submit(f, repo, '核对新增源码的交付', '--retries', '0', '--rounds', '1', ...(planned ? ['--plan'] : []))
    const blocked = await f.state(goal.id, 'blocked')
    assert.equal(blocked.quality, undefined)
    assert.equal(blocked.inFlight, null)
    assert.equal(blocked.lastRealTest, null)
    assert.equal(blocked.errors.at(-1).code, 'NO_PROGRESS')
    assert.match(blocked.errors.at(-1).message, /忽略.*answer\.mjs/)
    assert.deepEqual((await f.run('checks', goal.id)).checks, [])
    assert.equal(existsSync(join(repo, 'answer.mjs')), false)
    assert.equal(readFileSync(join(goal.workspace, 'answer.mjs'), 'utf8'), 'export const answer = 42\n')
    await assert.rejects(f.run('finish', goal.id), { code: 1, stderr: /review/ })

    await f.stop()
    await f.run('start')
    const held = await f.run('status', goal.id)
    assert.equal(held.state, 'blocked')
    assert.deepEqual(held.errors, blocked.errors)
    assert.deepEqual(held.checkpoints, blocked.checkpoints)
    await f.run('resume', goal.id)
    const reviewed = await f.state(goal.id, 'review')
    assert.equal(reviewed.lastRealTest.passed, true)
    assert.ok(reviewed.lastRealTest.workspaceHash)
    assert.match(reviewed.lastRealTest.output, /answer module passed/)
    const view = await f.run('diff', goal.id)
    assert.deepEqual(view.files, ['answer.mjs'])
    await f.run('apply', goal.id, '--hash', view.hash, ...view.files.flatMap(path => ['--file', path]))
    assert.match(execFileSync(process.execPath, ['check.mjs'], { cwd: repo, windowsHide: true }).toString(), /answer module passed/)
    assert.equal((await f.run('finish', goal.id)).state, 'completed')
    assert.ok(f.requests.every(call => call.input.guard.round === 1))
  })

  test('关闭独立复核的' + mode + '保留验收改动的真实报告，重启复验后绑定稳定差异', async t => {
    let delivered = false
    const f = await service(t, (res, { input }) => {
      if (input.plan?.stage === 'planning') return reply(res, {
        ...progress('done', '安排答案修正', '修正答案后核对最终命令'),
        tasks: [{ title: '修正答案', description: '将 calc.mjs 中 answer 改为 42，保留现有验收命令。' }]
      })
      if (input.plan?.stage === 'summarizing') return reply(res, progress('done', '汇总答案修正', '执行最终验收'))
      if (!delivered) {
        delivered = true
        return reply(res, { ...progress('done', '修正答案', '等待真实验收'),
          edits: [edit('calc.mjs', 'export const answer = 0\n', 'export const answer = 42\n')] })
      }
      assert.equal(input.lastRealTest.passed, true)
      assert.equal(input.lastRealTest.workspaceHash, undefined)
      reply(res, progress('done', '核对命令生成的文件', '保留当前文件后重新验收'))
    })
    const check = "import assert from 'node:assert/strict'\nimport { answer } from './calc.mjs'\nimport { writeFileSync } from 'node:fs'\nassert.equal(answer, 42)\nwriteFileSync('receipt.txt', 'verified 42')\nconsole.log('verified 42 before generation')\n"
    const { repo } = project(f.home, { 'check.mjs': check })
    const goal = await submit(f, repo, '核对验收时生成的交付文件', '--retries', '0', '--rounds', '1', ...(planned ? ['--plan'] : []))
    const blocked = await f.state(goal.id, 'blocked')
    assert.equal(blocked.quality, undefined)
    assert.equal(blocked.inFlight, null)
    assert.equal(blocked.errors.at(-1).code, 'WORKSPACE_CHANGED')
    assert.equal(blocked.lastRealTest.passed, true)
    assert.equal(blocked.lastRealTest.workspaceHash, undefined)
    const first = await f.run('check', goal.id, blocked.lastRealTest.id)
    assert.equal(first.passed, true)
    assert.equal(first.exitCode, 0)
    assert.match(first.output, /verified 42 before generation/)
    assert.equal(readFileSync(join(goal.workspace, 'receipt.txt'), 'utf8'), 'verified 42')
    assert.equal(readFileSync(join(repo, 'calc.mjs'), 'utf8'), 'export const answer = 0\n')
    await assert.rejects(f.run('finish', goal.id), { code: 1, stderr: /review/ })

    await f.stop()
    await f.run('start')
    const held = await f.run('status', goal.id)
    assert.equal(held.state, 'blocked')
    assert.deepEqual(held.lastRealTest, blocked.lastRealTest)
    assert.deepEqual(held.checkpoints, blocked.checkpoints)
    await f.run('resume', goal.id)
    const reviewed = await f.state(goal.id, 'review')
    assert.equal(reviewed.lastRealTest.passed, true)
    assert.ok(reviewed.lastRealTest.workspaceHash)
    assert.notEqual(reviewed.lastRealTest.id, first.id)
    assert.deepEqual(await f.run('check', goal.id, first.id), first)
    const view = await f.run('diff', goal.id)
    assert.deepEqual(view.files, ['calc.mjs', 'receipt.txt'])
    assert.equal(view.hash, reviewed.lastRealTest.workspaceHash)
    await f.run('apply', goal.id, '--hash', view.hash, ...view.files.flatMap(path => ['--file', path]))
    assert.match(execFileSync(process.execPath, ['check.mjs'], { cwd: repo, windowsHide: true }).toString(), /verified 42 before generation/)
    assert.equal((await f.run('finish', goal.id)).state, 'completed')
  })
}

test('关闭独立复核的直接交付夹读材料仍累计失败，手工继续重置预算后可修复', async t => {
  let repairing = false
  const f = await service(t, (res, { input }, number) => {
    if (!repairing) assert.ok(number <= 3, '读取成功后应保留已经失败的交付次数')
    if (number === 1) return reply(res, { ...progress('done', '写入答案并提交交付', '等待真实验收'),
      edits: [edit('answer.mjs', null, 'export const answer = 42\n'), edit('.gitignore', '', 'answer.mjs\n')] })
    if (number === 2 || number === 5) return reply(res, read('.gitignore'))
    if (number === 3 || number === 4) return reply(res, progress('done', '核对当前交付', '保留现有文件并提交验收'))
    assert.equal(number, 6)
    const file = input.code.contents.find(item => item.path === '.gitignore')
    assert.ok(file)
    reply(res, { ...progress('done', '恢复源码交付', '修复忽略规则后重新验收'),
      edits: [{ path: file.path, beforeSha256: file.sha256, text: '' }] })
  })
  const check = "import assert from 'node:assert/strict'\nimport { answer } from './answer.mjs'\nassert.equal(answer, 42)\nconsole.log('answer module passed')\n"
  const { repo } = project(f.home, { '.gitignore': '', 'check.mjs': check })
  const goal = await submit(f, repo, '核对直接交付失败预算', '--retries', '1', '--rounds', '1')
  let blocked
  try { blocked = await f.state(goal.id, 'blocked') }
  catch (error) {
    t.diagnostic(JSON.stringify({ goal: f.onDisk(goal.id), requests: f.requests }))
    throw error
  }
  assert.equal(f.requests.length, 3)
  assert.equal(blocked.lastRealTest, null)
  assert.deepEqual(blocked.errors.map(error => error.code), ['NO_PROGRESS', 'NO_PROGRESS'])
  assert.equal(blocked.failures, 2)
  repairing = true
  await f.run('resume', goal.id)
  const reviewed = await f.state(goal.id, 'review')
  assert.equal(f.requests.length, 6)
  assert.equal(reviewed.lastRealTest.passed, true)
  assert.deepEqual(reviewed.errors.map(error => error.code), ['NO_PROGRESS', 'NO_PROGRESS', 'NO_PROGRESS'])
  const view = await f.run('diff', goal.id)
  assert.deepEqual(view.files, ['answer.mjs'])
  await f.run('apply', goal.id, '--hash', view.hash, '--file', 'answer.mjs')
  assert.match(execFileSync(process.execPath, ['check.mjs'], { cwd: repo, windowsHide: true }).toString(), /answer module passed/)
  assert.equal((await f.run('finish', goal.id)).state, 'completed')
})

test('差异格式验收允许工具准备源码和新增文件，稳定候选可应用并完成', async t => {
  const tool = ['node', '-e', "require('node:fs').writeFileSync('receipt.txt', 'tool prepared')"]
  const f = await service(t, (res, _, number) => {
    if (number === 1) return reply(res, { ...progress('working', '准备命令生成的文件'), runCommand: tool })
    if (number === 2) return reply(res, { ...progress('working', '补齐实现并提前检查格式'), runTest: true,
      edits: [edit('calc.mjs', 'export const answer = 0\n', 'export const answer = 42\n'), edit('answer.txt', null, '42\n')] })
    assert.equal(number, 3)
    reply(res, progress('done', '实现和格式已核对', '交付全部差异文件'))
  })
  const { repo } = project(f.home)
  const goal = await f.run('submit', '核对默认差异格式验收', '--executor', 'code', '--project', repo,
    '--criteria', '答案为 42，交付新增文件并通过差异格式检查', '--test', '["git","diff","--check","HEAD"]',
    '--allow-command', JSON.stringify(tool), '--rounds', '1')
  const reviewed = await f.state(goal.id, 'review')
  assert.equal(reviewed.errors.length, 0)
  assert.equal(reviewed.lastCommand.passed, true)
  assert.deepEqual(reviewed.checkpoints.map(step => step.check.passed), [true, true, true])
  const view = await f.run('diff', goal.id)
  assert.deepEqual(view.files, ['answer.txt', 'calc.mjs', 'receipt.txt'])
  await f.run('apply', goal.id, '--hash', view.hash, ...view.files.flatMap(path => ['--file', path]))
  assert.match(execFileSync(process.execPath, ['check.mjs'], { cwd: repo, windowsHide: true }).toString(), /verified 42/)
  assert.equal((await f.run('finish', goal.id)).state, 'completed')
})

test('提前验收准备生成文件后，最终验收仍可绑定稳定候选并完成', async t => {
  const f = await service(t, (res, _, number) => {
    if (number === 1) return reply(res, { ...progress('working', '提前生成验收文件'), runTest: true })
    assert.equal(number, 2)
    reply(res, progress('done', '核对生成结果后交付', '重新执行最终验收'))
  })
  const check = "import assert from 'node:assert/strict'\nimport { answer } from './calc.mjs'\nimport { writeFileSync } from 'node:fs'\nassert.equal(answer, 42)\nwriteFileSync('receipt.txt', 'verified 42')\nconsole.log('verified 42')\n"
  const { repo } = project(f.home, { 'calc.mjs': 'export const answer = 42\n', 'check.mjs': check })
  const goal = await submit(f, repo, '核对提前验收准备的文件', '--rounds', '1')
  let reviewed
  try { reviewed = await f.state(goal.id, 'review') }
  catch (error) {
    t.diagnostic(JSON.stringify({ goal: f.onDisk(goal.id), requests: f.requests }))
    throw error
  }
  assert.equal(reviewed.errors.length, 0)
  assert.deepEqual(reviewed.checkpoints.map(step => step.check.passed), [true, true])
  assert.ok(reviewed.lastRealTest.workspaceHash)
  assert.equal((await f.run('finish', goal.id)).state, 'completed')
})

for (const qualityReview of [false, true]) {
  for (const exitCode of [0, 8]) {
    const mode = qualityReview ? '独立复核' : '直接交付'
    test('完成前复验变化保留真实报告，' + mode + '退出' + exitCode + '可重新验收并完成', async t => {
      const initial = 'export const answer = 0\n'
      const fixed = 'export const answer = 42\n'
      let repairing = false
      let changedReport
      const f = await service(t, (res, { input }) => {
        if (input.quality?.stage === 'reviewing') return reply(res, {
          ...progress('done', '独立核对答案', '源码导出42，实际Node验收通过'),
          review: { verdict: 'pass', scenario: '导入calc.mjs读取answer', expected: '42', actual: '答案为42',
            impact: 'check.mjs使用该导出', paths: ['calc.mjs'] }
        })
        if (!repairing) return reply(res, { ...progress('done', '修正答案', '保留原验收命令'),
          edits: [edit('calc.mjs', initial, fixed)] })
        assert.equal(input.lastRealTest.id, changedReport.id)
        assert.equal(input.lastRealTest.purpose, 'finish')
        assert.equal(input.lastRealTest.exitCode, exitCode)
        assert.equal(input.lastRealTest.passed, exitCode === 0)
        assert.equal(input.lastRealTest.workspaceHash, undefined)
        assert.equal(input.recentErrors.at(-1).code, 'WORKSPACE_CHANGED')
        assert.equal(input.recentErrors.at(-1).attemptId, changedReport.id)
        reply(res, progress('done', '核对复验生成的文件', '保留当前差异后重新验收'))
      })
      const check = [
        "import assert from 'node:assert/strict'",
        "import { existsSync, writeFileSync } from 'node:fs'",
        "import { answer } from './calc.mjs'",
        'assert.equal(answer, 42)',
        "if (existsSync('finish.flag')) {",
        "  writeFileSync('receipt.txt', 'verified 42\\n')",
        "  console.log('finish changed the workspace')",
        '  process.exitCode = ' + exitCode,
        '}',
        "console.log('verified 42')", ''
      ].join('\n')
      const { repo, git } = project(f.home, { 'check.mjs': check, '.gitignore': 'finish.flag\n' })
      const goal = await submit(f, repo, '核对完成前复验差异', '--rounds', '1', '--retries', '0',
        ...(qualityReview ? ['--quality-review'] : []))
      for (let number = 1; number <= (qualityReview ? 2 : 1); number++) await until('首次模型请求', () => f.requests[number - 1])
      const reviewed = await f.state(goal.id, 'review')
      const firstReport = await f.run('check', goal.id, reviewed.lastRealTest.id)
      writeFileSync(join(goal.workspace, 'finish.flag'), 'run')
      const changed = await f.run('finish', goal.id)
      changedReport = changed.lastRealTest
      const source = changed.finishExecutions.find(record => record.id === changedReport.id)
      assert.deepEqual(source.session, reviewed.session)
      assert.equal(source.afterStep, reviewed.checkpoints.length)
      assert.deepEqual(checkExecution(changed, changedReport.id), { sessionId: reviewed.session.id, afterStep: reviewed.checkpoints.length })
      assert.equal(changed.state, 'blocked')
      assert.equal(changed.inFlight, null)
      assert.equal(changed.verifying, undefined)
      assert.equal(changedReport.purpose, 'finish')
      assert.equal(changedReport.passed, exitCode === 0)
      assert.equal(changedReport.exitCode, exitCode)
      assert.equal(changedReport.reason, null)
      assert.equal(changedReport.workspaceHash, undefined)
      assert.notEqual(changedReport.id, firstReport.id)
      assert.match(changedReport.output, /finish changed the workspace/)
      const error = changed.errors.at(-1)
      assert.equal(error.code, 'WORKSPACE_CHANGED')
      assert.equal(error.action, 'stop')
      assert.equal(error.purpose, 'finish')
      assert.equal(error.attemptId, changedReport.id)
      assert.equal(error.sessionId, reviewed.session.id)
      assert.deepEqual(error.session, reviewed.session)
      assert.equal(error.at, changedReport.finishedAt)
      assert.deepEqual(changed.session, reviewed.session)
      assert.deepEqual(changed.checkpoints, reviewed.checkpoints)
      assert.equal(changed.failures, reviewed.failures)
      assert.equal(changed.retryAt, reviewed.retryAt)
      assert.notEqual((await f.run('diff', goal.id)).hash, reviewed.lastRealTest.workspaceHash)
      assert.equal(readFileSync(join(goal.workspace, 'receipt.txt'), 'utf8'), 'verified 42\n')
      assert.deepEqual(await f.run('check', goal.id, firstReport.id), firstReport)
      assert.deepEqual(await f.run('check', goal.id, changedReport.id), changedReport)
      const reportFile = join(goal.runtime, 'checks', changedReport.id + '.json')
      const reportBytes = readFileSync(reportFile)
      await f.stop()
      await f.run('start')
      assert.deepEqual(await f.run('status', goal.id), changed)
      assert.deepEqual(readFileSync(reportFile), reportBytes)
      rmSync(join(goal.workspace, 'finish.flag'))
      repairing = true
      const requestCount = f.requests.length
      await f.run('resume', goal.id)
      for (let number = 1; number <= (qualityReview ? 2 : 1); number++) {
        await until('重新验收模型请求', () => f.requests[requestCount + number - 1])
      }
      const stable = await f.state(goal.id, 'review')
      assert.equal(stable.lastRealTest.passed, true)
      assert.equal(stable.lastRealTest.workspaceHash, (await f.run('diff', goal.id)).hash)
      assert.notEqual(stable.lastRealTest.id, changedReport.id)
      assert.equal((await f.run('finish', goal.id)).state, 'completed')
      assert.deepEqual(await f.run('check', goal.id, changedReport.id), changedReport)
      assert.deepEqual(readFileSync(reportFile), reportBytes)
      assert.equal(readFileSync(join(repo, 'calc.mjs'), 'utf8'), initial)
      assert.equal(git('status', '--porcelain').toString(), '')
    })
  }
}

test('完成前复验来源与在途记录同事务保存，保存失败保持原目标和报告', async t => {
  const initial = 'export const answer = 0\n'
  const fixed = 'export const answer = 42\n'
  const f = await service(t, res => reply(res, { ...progress('done', '修正答案42', '允许实际验收'),
    edits: [edit('calc.mjs', initial, fixed)] }))
  const { repo } = project(f.home)
  const goal = await submit(f, repo, '保存复验来源', '--rounds', '1')
  const reviewed = await f.state(goal.id, 'review')
  await f.stop()
  const store = new GoalStore(f.home)
  const original = structuredClone(store.get(goal.id))
  const archiveBytes = readFileSync(f.file)
  const directory = join(goal.runtime, 'checks')
  const reportNames = readdirSync(directory).sort()
  const commit = store.commit.bind(store)
  store.commit = () => { throw new Error('模拟完成前复验来源保存失败') }
  await assert.rejects(new CodeReview(store, () => false).run({ command: 'finish', id: goal.id }), /来源保存失败/)
  assert.deepEqual(store.get(goal.id), original)
  assert.deepEqual(readFileSync(f.file), archiveBytes)
  assert.deepEqual(readdirSync(directory).sort(), reportNames)
  store.commit = commit
  const completed = await new CodeReview(store, () => false).run({ command: 'finish', id: goal.id })
  assert.equal(completed.state, 'completed')
  assert.equal(completed.inFlight, null)
  assert.equal(completed.finishExecutions.length, 1)
  const source = completed.finishExecutions[0]
  assert.equal(source.id, completed.lastRealTest.id)
  assert.deepEqual(source.session, reviewed.session)
  assert.notEqual(source.session, completed.session)
  assert.equal(source.afterStep, reviewed.checkpoints.length)
  assert.deepEqual(completed.session, reviewed.session)
  assert.deepEqual(completed.checkpoints, reviewed.checkpoints)
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).schema, 10)
  assert.deepEqual(checkExecution(completed, source.id), { sessionId: reviewed.session.id, afterStep: reviewed.checkpoints.length })
  await f.run('start')
  assert.deepEqual((await f.run('status', goal.id)).finishExecutions, completed.finishExecutions)
})

for (const qualityReview of [false, true]) {
  test('多次继续后旧完成前复验报告核对原结果，' + (qualityReview ? '开启独立复核' : '直接编程'), async t => {
    const initial = 'export const answer = 0\n'
    const fixed = 'export const answer = 42\n'
    let failedReport
    let reading = false
    const f = await service(t, (res, { input }) => {
      if (input.quality?.stage === 'reviewing') return reply(res, {
        ...progress('done', '独立核对答案42', '源码与实际验收一致'),
        review: { verdict: 'pass', scenario: '导入calc.mjs', expected: '42', actual: '导出42',
          impact: 'check.mjs读取该导出', paths: ['calc.mjs'] }
      })
      if (reading) {
        if (!input.code.checks) return reply(res, { ...progress('working', '读取早期完成报告'), readChecks: [failedReport.id] })
        assert.equal(input.code.checks.length, 1)
        assert.equal(input.code.checks[0].id, failedReport.id)
        assert.match(input.code.checks[0].error, /不匹配/)
        return reply(res, progress('done', '已核对早期报告读取错误', '当前源码继续通过实际验收'))
      }
      const result = progress('done', '核对答案42与最新要求', '实际命令验证当前源码')
      if (!input.lastRealTest) result.edits = [edit('calc.mjs', initial, fixed)]
      reply(res, result)
    })
    const check = [
      "import assert from 'node:assert/strict'",
      "import { existsSync } from 'node:fs'",
      "import { answer } from './calc.mjs'",
      'assert.equal(answer, 42)',
      "if (existsSync('fail.flag')) { console.log('original finish failed'); process.exitCode = 7 }",
      "console.log('verified 42')", ''
    ].join('\n')
    const { repo, git } = project(f.home, { 'check.mjs': check, '.gitignore': 'fail.flag\n' })
    const goal = await submit(f, repo, '核对旧完成报告', '--rounds', '1', '--retries', '0',
      ...(qualityReview ? ['--quality-review'] : []))
    for (let count = 1; count <= (qualityReview ? 2 : 1); count++) await until('首次模型请求', () => f.requests[count - 1])
    await f.state(goal.id, 'review')
    writeFileSync(join(goal.workspace, 'fail.flag'), 'fail')
    const blocked = await f.run('finish', goal.id)
    assert.equal(blocked.state, 'blocked')
    failedReport = await f.run('check', goal.id, blocked.lastRealTest.id)
    assert.equal(failedReport.purpose, 'finish')
    assert.equal(failedReport.exitCode, 7)
    assert.equal(failedReport.passed, false)
    const reportPath = join(goal.runtime, 'checks', failedReport.id + '.json')
    const originalBytes = readFileSync(reportPath)
    rmSync(join(goal.workspace, 'fail.flag'))
    await f.run('resume', goal.id)
    await f.state(goal.id, 'review')
    await f.run('finish', goal.id)
    for (let number = 1; number <= 5; number++) {
      const requestCount = f.requests.length
      await f.run('message', goal.id, '第' + number + '次重新核对当前源码')
      for (let count = 1; count <= (qualityReview ? 2 : 1); count++) {
        await until('再次核对模型请求', () => f.requests[requestCount + count - 1])
      }
      await f.state(goal.id, 'review')
      assert.equal((await f.run('finish', goal.id)).state, 'completed')
    }
    const saved = f.onDisk(goal.id).checkpoints.find(step => step.input.lastRealTest?.id === failedReport.id)
    assert.equal(saved.input.lastRealTest.passed, false)
    assert.equal(saved.input.lastRealTest.exitCode, 7)
    const directory = await f.run('checks', goal.id)
    assert.ok(directory.checks.findIndex(check => check.id === failedReport.id) >= 8)
    try {
      writeFileSync(reportPath, JSON.stringify({ ...failedReport, passed: true, exitCode: 0 }))
      await assert.rejects(f.run('check', goal.id, failedReport.id), { code: 1, stderr: /不匹配/ })
      reading = true
      const requestCount = f.requests.length
      await f.run('message', goal.id, '读取旧完成前复验报告，核对当前结果')
      for (let count = 1; count <= (qualityReview ? 3 : 2); count++) {
        await until('旧报告读取模型请求', () => f.requests[requestCount + count - 1])
      }
      await f.state(goal.id, 'review')
      assert.equal((await f.run('finish', goal.id)).state, 'completed')
    } finally {
      writeFileSync(reportPath, originalBytes)
    }
    assert.deepEqual(await f.run('check', goal.id, failedReport.id), failedReport)
    assert.deepEqual(readFileSync(reportPath), originalBytes)
    assert.equal(readFileSync(join(repo, 'calc.mjs'), 'utf8'), initial)
    assert.equal(git('status', '--porcelain').toString(), '')
  })
}

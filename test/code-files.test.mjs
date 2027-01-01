import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import fs from 'node:fs'
import sourceFiles from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import test from 'node:test'
import { codeActions, codeContext, editHashes, inspectEdits, searchCode, validateEdits, writeEdits } from '../src/code-files.mjs'
import { digest } from '../src/code-workspace.mjs'
import { progress, reply, service } from './model-support.mjs'
import { fixture } from './support.mjs'

function repo(t) {
  const { home } = fixture(t)
  const workspace = join(home, 'repo')
  mkdirSync(workspace)
  execFileSync('git', ['init', '-q'], { cwd: workspace, windowsHide: true })
  return { workspace, runtime: join(home, 'runtime') }
}

const actions = data => codeActions(JSON.stringify({ status: 'working', ...data }))

test('CLI 每轮交接后按目录定位引用、读取命中行、跨文件局部改名并真实验收', async t => {
  const f = await service(t, (res, { input }, n) => {
    if (n === 1) return reply(res, { ...progress('working', '定位定义和引用'), search: { query: 'unitPrice', path: 'src' } })
    if (n === 2) {
      const readFiles = input.code.search.matches.map(({ path, line }) => ({ path, startLine: line, endLine: line }))
      return reply(res, { ...progress('working', '核对命中行'), readFiles })
    }
    if (n === 3) {
      const edits = input.code.contents.map(file => ({ path: file.path, beforeSha256: file.sha256,
        replacements: [{ before: 'unitPrice', after: 'amount' }] }))
      return reply(res, { ...progress('working', '同步改名并验收'), edits, runTest: true })
    }
    assert.equal(n, 4)
    reply(res, progress('done', '改名后验收通过', '已更新定义和引用。'))
  })
  const root = join(f.home, 'source')
  mkdirSync(join(root, 'src'), { recursive: true })
  const git = (...args) => execFileSync('git', args, { cwd: root, windowsHide: true })
  git('init', '-q')
  git('config', '--local', 'core.autocrlf', 'false')
  const files = ['src/money.mjs', 'src/order.mjs']
  const lines = ['export const unitPrice = 42\n', "export { unitPrice as total } from './money.mjs'\n"]
  const header = '// keep this line\n'
  files.forEach((path, i) => writeFileSync(join(root, path), header + lines[i]))
  writeFileSync(join(root, 'check.mjs'), "// unitPrice\nimport { amount } from './src/money.mjs'\n" +
    "import { total } from './src/order.mjs'\nif (amount !== 42 || total !== amount) process.exit(3)\n")
  git('add', '.')
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base')
  const goal = await f.run('submit', '改名价格字段', '--executor', 'code', '--project', root, '--criteria', '真实验收通过',
    '--test', '["node","check.mjs"]', '--rounds', '1')
  const review = await f.state(goal.id, 'review')
  const inputs = f.requests.map(call => call.input)
  assert.deepEqual(inputs.map(input => input.session.number), [1, 2, 3, 4])
  assert.deepEqual(inputs[2].code.contents.map(file => file.text), lines)
  assert.deepEqual(review.checkpoints[2].patches, files.map(path => ({ path, count: 1 })))
  assert.deepEqual(inputs[3].handoff.editedFiles, files)
  assert.equal(inputs[3].lastRealTest.passed, true)
  for (const [i, path] of files.entries()) {
    assert.equal(readFileSync(join(goal.workspace, path), 'utf8'), header + lines[i].replace('unitPrice', 'amount'))
    assert.equal(readFileSync(join(root, path), 'utf8'), header + lines[i])
  }
})

test('大仓库按文件名和限定路径分页搜索，超出 128 KiB 的实现按行读取，保留整文件摘要', async t => {
  const goal = repo(t)
  const { workspace } = goal
  const signal = new AbortController().signal
  const folder = 'src/结算'
  const path = folder + '/coupon.mjs'
  mkdirSync(join(workspace, folder), { recursive: true })
  for (let i = 0; i < 1002; i++) writeFileSync(join(workspace, folder, 'a' + i + '.mjs'), '')
  writeFileSync(join(workspace, 'AGENTS.md'), '项目约定')
  writeFileSync(join(workspace, '.gitignore'), 'ignored-coupon.mjs\n')
  writeFileSync(join(workspace, folder, 'ignored-coupon.mjs'), 'splitCoupon')
  writeFileSync(join(workspace, 'other.mjs'), 'splitCoupon')
  const lines = Array.from({ length: 42 }, (_, i) => 'splitCoupon(' + i + ')')
  const text = '// header\r\n'.repeat(14000) + lines.join('\r\n') + '\r\n'
  writeFileSync(join(workspace, path), text)
  const files = await codeContext(goal)
  assert.equal(files.totalFiles, 1006)
  assert.ok(files.files.includes('AGENTS.md'))
  assert.ok(!files.files.includes(path))
  const byPath = await searchCode(workspace, { mode: 'files', query: 'COUPON' }, signal)
  assert.deepEqual(byPath.matches, [{ path }])
  const query = { query: 'splitCoupon', path: 'src/结算' }
  const first = await searchCode(workspace, query, signal)
  assert.equal(first.offset, 0)
  assert.equal(first.nextOffset, 20)
  const second = await searchCode(workspace, { ...query, offset: first.nextOffset }, signal)
  assert.equal(second.nextOffset, 40)
  const last = await searchCode(workspace, { ...query, offset: second.nextOffset }, signal)
  assert.equal(last.truncated, false)
  assert.equal(last.nextOffset, undefined)
  assert.deepEqual([first, second, last].flatMap(page => page.matches),
    lines.map((text, i) => ({ path, line: 14001 + i, text })))
  const readFiles = [{ path, startLine: 14040, endLine: 14045 }]
  assert.deepEqual(actions({ readFiles }).reads, readFiles)
  const { contents } = await codeContext({ ...goal, readFiles })
  assert.deepEqual(contents[0], { path, text: lines.slice(-3).join('\r\n') + '\r\n', sha256: digest(text),
    startLine: 14040, endLine: 14042, totalLines: 14042 })
  assert.equal(contents[1].text, '项目约定')
  await assert.rejects(codeContext({ ...goal, readFiles: [path] }), /128 KiB/)
  const { contents: beyond } = await codeContext({ ...goal, readFiles: [{ path, startLine: 14043, endLine: 14044 }] })
  assert.deepEqual(beyond[0], { path, text: '', sha256: digest(text), startLine: 14043, endLine: 14042, totalLines: 14042 })
  const parsed = actions({ edits: [{ path, beforeSha256: contents[0].sha256, replacements: [
    { before: 'splitCoupon(40)', after: 'allocate(40)' }, { before: 'splitCoupon(0)', after: 'allocate(0)' }
  ] }] })
  const { edits, changed } = await validateEdits(goal, parsed.edits)
  assert.equal(changed, true)
  await writeEdits(goal, edits, 'large-patch')
  assert.equal(readFileSync(join(workspace, path), 'utf8'), text.replace('splitCoupon(0)', 'allocate(0)').replace('splitCoupon(40)', 'allocate(40)'))
})

test('字符串与对象搜索共享分页，忽略过长匹配行，跨过旧的 32 文件上限', async t => {
  const { workspace } = repo(t)
  const signal = new AbortController().signal
  const query = 'AmountDue'
  const long = query + 'x'.repeat(128 * 1024)
  writeFileSync(join(workspace, 'a.txt'), [long, long, query].join('\n'))
  for (let i = 0; i < 45; i++) writeFileSync(join(workspace, 'item-' + i + '.txt'), query)
  const first = await searchCode(workspace, query, signal)
  assert.equal(first.skipped, 1)
  assert.deepEqual(first.matches[0], { path: 'a.txt', line: 3, text: query })
  const middle = await searchCode(workspace, { query, offset: first.nextOffset }, signal)
  const last = await searchCode(workspace, { query, offset: middle.nextOffset }, signal)
  assert.equal(last.matches.length, 6)
  const names = [first, middle, last].flatMap(page => page.matches.map(hit => hit.path))
  assert.equal(new Set(names).size, 46)
  const path = process.platform === 'win32' ? 'A.TXT' : 'a.txt'
  const one = await searchCode(workspace, { query, path }, signal)
  assert.deepEqual(one.matches, [first.matches[0]])
  const none = await searchCode(workspace, { query, path: 'missing' }, signal)
  assert.deepEqual(none.matches, [])
})

test('分段读取兼容空文件和文件消失，未换行的末行保持原样', async t => {
  const goal = repo(t)
  writeFileSync(join(goal.workspace, 'empty'), '')
  writeFileSync(join(goal.workspace, 'text'), 'line 1\nline 2')
  const readFiles = ['empty', 'missing', 'text'].map(path => ({ path, startLine: 1, endLine: 4 }))
  const { contents: [empty, missing, text] } = await codeContext({ ...goal, readFiles })
  assert.deepEqual(empty, { path: 'empty', text: '', sha256: digest(''), startLine: 1, endLine: 0, totalLines: 0 })
  assert.deepEqual(missing, { path: 'missing', sha256: null, text: null })
  assert.deepEqual(text, { path: 'text', text: 'line 1\nline 2', sha256: digest('line 1\nline 2'), startLine: 1, endLine: 2, totalLines: 2 })
})

test('接力时读取失败仅标记受影响的文件，严格预检和根目录约定仍拦截错误', async t => {
  const goal = repo(t)
  const { workspace, runtime } = goal
  const config = { tolerateReadErrors: true }
  const valid = 'safe\n'
  const large = 'large\n'.repeat(22000)
  writeFileSync(join(workspace, 'valid'), valid)
  writeFileSync(join(workspace, 'large'), large)
  writeFileSync(join(workspace, 'invalid'), Buffer.from([0xff, 0xff]))
  writeFileSync(join(workspace, 'binary'), 'private\0')
  mkdirSync(runtime)
  writeFileSync(join(runtime, 'outside'), 'private')
  symlinkSync(runtime, join(workspace, 'linked'), 'junction')
  const bad = ['large', 'invalid', 'binary', 'linked/outside']
  const request = { ...goal, readFiles: [...bad, 'valid', 'missing'] }
  await assert.rejects(codeContext(request), /128 KiB/)
  const { contents } = await codeContext(request, config)
  for (const [index, path] of bad.entries()) {
    const { error, ...failed } = contents[index]
    assert.deepEqual(failed, { path, text: null, sha256: null })
    assert.ok(error)
    assert.doesNotMatch(error, /private/)
  }
  assert.equal(contents.at(-2).text, valid)
  assert.deepEqual(contents.at(-1), { path: 'missing', text: null, sha256: null })
  writeFileSync(join(workspace, 'AGENTS.md'), 'invalid\0')
  await assert.rejects(codeContext(request, config), /AGENTS\.md/)
  await assert.rejects(codeContext({ ...goal, readFiles: ['AGENTS.md'] }, config), /AGENTS\.md/)
})

test('自动缩减源码后，跨段拦截整写和删除，允许局部修改与重新整读后的写入', async t => {
  const goal = repo(t)
  const path = 'price.mjs'
  const source = 'const price = 32\nexport { price }\n'
  writeFileSync(join(goal.workspace, path), source)
  const sha256 = digest(source)
  const excerpt = { path, sha256, text: 'const price = 32\n', truncated: true, startLine: 1, endLine: 1,
    nextStartLine: 2, requestedEndLine: 2, totalLines: 2 }
  const write = { path, beforeSha256: sha256, text: 'const price = 42\n' }
  const patch = { path, beforeSha256: sha256, replacements: [{ before: '32', after: '42' }] }
  const checkpoint = contents => ({ input: { code: { contents } } })
  for (const item of [excerpt, { ...excerpt, text: null, endLine: 0, nextStartLine: 1 }]) {
    await assert.rejects(validateEdits(goal, [write], [item]), /局部替换/)
    const remove = { ...write, path: process.platform === 'win32' ? 'PRICE.mjs' : path, text: null }
    await assert.rejects(validateEdits(goal, [remove], [item]), /局部替换/)
  }
  goal.checkpoints = [checkpoint([excerpt]), checkpoint([])]
  await assert.rejects(validateEdits(goal, [write]), /局部替换/)
  assert.equal((await validateEdits(goal, [patch])).edits[0].text, source.replace('32', '42'))
  const full = { path, sha256, text: source }
  assert.equal((await validateEdits(goal, [write], [full])).changed, true)
  goal.checkpoints.push(checkpoint([full]))
  assert.equal((await validateEdits(goal, [write])).changed, true)
  assert.equal(readFileSync(join(goal.workspace, path), 'utf8'), source)
})

test('局部补丁按修改前的原文定位，保护 BOM、换行和其他文件，拒绝歧义、重叠及过期修改', async t => {
  const goal = repo(t)
  const { workspace } = goal
  const source = '\uFEFFconst price = 32\r\nconst total = price * 2\r\n'
  const consumer = 'import { total } from "./order.mjs"\n// discard\n'
  const path = 'order.mjs'
  const file = join(workspace, path)
  const user = join(workspace, 'consumer.mjs')
  writeFileSync(file, source)
  writeFileSync(user, consumer)
  const patch = { path, beforeSha256: digest(source), replacements: [{
    before: 'const price = 32\nconst total = price * 2', after: 'const price = 32\nexport const subtotal = price * 3'
  }] }
  const patchUse = { path: 'consumer.mjs', beforeSha256: digest(consumer), replacements: [
    { before: '// discard\n', after: '' }, { before: 'total', after: 'subtotal' }
  ] }
  const { edits } = await validateEdits(goal, actions({ edits: [patch, patchUse] }).edits)
  assert.equal(edits[0].text, '\uFEFFconst price = 32\r\nexport const subtotal = price * 3\r\n')
  assert.equal(edits[1].text, 'import { subtotal } from "./order.mjs"\n')
  for (const replacements of [
    [{ before: 'price', after: 'a' }], [{ before: 'absent', after: 'b' }],
    [{ before: 'price =', after: 'a' }, { before: ' = 32', after: 'b' }]
  ]) {
    await assert.rejects(validateEdits(goal, [patchUse, { ...patch, replacements }]), /不唯一|找不到|重叠/)
  }
  writeFileSync(user, 'external edit')
  await assert.rejects(validateEdits(goal, [patch, patchUse]), /变化/)
  await assert.rejects(writeEdits(goal, edits, 'outdated'), /变化/)
  assert.equal(readFileSync(file, 'utf8'), source)
  assert.equal(readFileSync(user, 'utf8'), 'external edit')
  writeFileSync(user, consumer)
  await writeEdits(goal, edits, 'current')
  assert.equal(readFileSync(file, 'utf8'), edits[0].text)
  assert.equal(readFileSync(user, 'utf8'), edits[1].text)
})

test('新建或修改被忽略文件时整批预检失败，后来被忽略规则匹配的已跟踪文件可以修改', async t => {
  const goal = repo(t)
  const { workspace } = goal
  writeFileSync(join(workspace, 'tracked.txt'), 'a')
  execFileSync('git', ['add', 'tracked.txt'], { cwd: workspace, windowsHide: true })
  writeFileSync(join(workspace, '.gitignore'), '*.txt\nreports/\n')
  writeFileSync(join(workspace, 'ignored.txt'), 'a')
  const edit = { path: 'tracked.txt', text: 'b', beforeSha256: digest('a') }
  for (const path of ['new.txt', 'reports/build.log', 'ignored.txt']) {
    const beforeSha256 = path === 'ignored.txt' ? digest('a') : null
    await assert.rejects(validateEdits(goal, [edit, { path, beforeSha256, text: 'overwritten' }]), /忽略/)
  }
  const { edits } = await validateEdits(goal, [edit, { path: 'other.js', beforeSha256: null, text: 'ok' }])
  assert.deepEqual(edits[0], edit)
  assert.equal(readFileSync(join(workspace, 'tracked.txt'), 'utf8'), 'a')
})

test('检索分页、行范围和局部编辑参数校验，限定路径拒绝越界和目录链接', async t => {
  const goal = repo(t)
  const { workspace, runtime } = goal
  const path = 'a.txt'
  const patch = { path, beforeSha256: digest('a'), replacements: [{ before: 'a', after: 'b' }] }
  for (const search of [{ query: 'ok', offset: -1 }, { query: 'ok', offset: 1.1 },
    { query: 'x', path: '../outside' }, { query: 'x', mode: 'unknown' }, { query: '' }]) {
    assert.throws(() => actions({ search }))
  }
  for (const [startLine, endLine] of [[0, 1], [1, 401], [7, 6], [42.5, 47], [1, null]]) {
    assert.throws(() => actions({ readFiles: [{ path, startLine, endLine }] }))
  }
  for (const edits of [[{ ...patch, beforeSha256: null }], [{ ...patch, text: 'x' }],
    [{ ...patch, replacements: [{ before: '', after: 'c' }] }], [patch, { ...patch, path: 'a.txt/b' }]]) {
    assert.throws(() => actions({ edits }))
  }
  if (process.platform === 'win32') assert.throws(() => actions({ edits: [patch, { ...patch, path: 'A.txt' }] }))
  mkdirSync(runtime)
  writeFileSync(join(runtime, path), 'a')
  symlinkSync(runtime, join(workspace, 'linked'), 'junction')
  const signal = new AbortController().signal
  await assert.rejects(searchCode(workspace, { query: 'a', path: 'linked' }, signal), /链接/)
  await assert.rejects(validateEdits(goal, [{ ...patch, path: 'linked/' + path }]), /链接/)
})

test('文件恢复摘要确认写入、新增和删除，保留未写状态且不制造命令报告', t => {
  const goal = repo(t)
  writeFileSync(join(goal.workspace, 'written.txt'), 'new')
  writeFileSync(join(goal.workspace, 'pending.txt'), 'old')
  writeFileSync(join(goal.workspace, 'added.txt'), 'added')
  const edits = [
    { path: 'written.txt', beforeSha256: digest('old'), text: 'new' },
    { path: 'added.txt', beforeSha256: null, text: 'added' },
    { path: 'removed.txt', beforeSha256: digest('removed'), text: null },
    { path: 'pending.txt', beforeSha256: digest('old'), text: 'new' }
  ]
  goal.inFlight = { editHashes: editHashes(edits), writtenFiles: ['written.txt', 'added.txt'] }
  const before = structuredClone(goal)
  const inspected = inspectEdits(goal)
  assert.deepEqual(inspected.files, ['written.txt', 'added.txt', 'removed.txt'])
  assert.deepEqual(inspected.states.map(({ state, applied }) => ({ state, applied })), [
    { state: 'after', applied: true }, { state: 'after', applied: true },
    { state: 'after', applied: true }, { state: 'before', applied: false }
  ])
  assert.deepEqual(goal, before)
  assert.equal(inspected.check, undefined)
})

test('文件恢复遇到用户再编辑保留当前差异，已记录的成功写入保持历史依据', t => {
  const goal = repo(t)
  writeFileSync(join(goal.workspace, 'file.txt'), 'user content')
  goal.inFlight = { editHashes: editHashes([{ path: 'file.txt', beforeSha256: digest('old'), text: 'new' }]) }
  const unknown = inspectEdits(goal)
  assert.deepEqual(unknown.files, [])
  assert.equal(unknown.states[0].state, 'changed')
  assert.equal(unknown.states[0].applied, false)
  goal.inFlight.writtenFiles = ['file.txt']
  const recorded = inspectEdits(goal)
  assert.deepEqual(recorded.files, ['file.txt'])
  assert.equal(recorded.states[0].state, 'changed')
  assert.equal(recorded.states[0].written, true)
})

test('文件恢复拒读越界、目录链接及被替换的工作树，超大文件保持未知', t => {
  const goal = repo(t)
  mkdirSync(goal.runtime)
  writeFileSync(join(goal.runtime, 'outside.txt'), 'new')
  symlinkSync(goal.runtime, join(goal.workspace, 'linked'), 'junction')
  writeFileSync(join(goal.workspace, 'large.txt'), Buffer.alloc(2 * 1024 * 1024 + 1, 'x'))
  goal.inFlight = { editHashes: editHashes([
    { path: '../outside.txt', beforeSha256: null, text: 'new' },
    { path: 'linked/outside.txt', beforeSha256: null, text: 'new' },
    { path: 'large.txt', beforeSha256: digest('old'), text: 'new' }
  ]) }
  const inspected = inspectEdits(goal)
  assert.deepEqual(inspected.files, [])
  assert.ok(inspected.states.every(item => item.state === 'unavailable'))
  assert.match(inspected.states[0].error, /路径/)
  assert.match(inspected.states[1].error, /链接/)
  assert.match(inspected.states[2].error, /2 MiB/)
  const linkedRoot = { ...goal, workspace: join(goal.workspace, 'linked'),
    inFlight: { editHashes: editHashes([{ path: 'outside.txt', beforeSha256: null, text: 'new' }]) } }
  assert.equal(inspectEdits(linkedRoot).states[0].state, 'unavailable')
})

test('旧文件恢复缺少摘要保持未知，同内容写入只采用成功记录', t => {
  const goal = repo(t)
  writeFileSync(join(goal.workspace, 'same.txt'), 'same')
  goal.inFlight = { edits: ['same.txt'] }
  assert.equal(inspectEdits(goal), undefined)
  goal.inFlight.phase = 'editing'
  assert.deepEqual(inspectEdits(goal), { files: [], states: [{ path: 'same.txt', state: 'unknown', written: false, applied: false }] })
  goal.inFlight.editHashes = editHashes([{ path: 'same.txt', beforeSha256: digest('same'), text: 'same' }])
  assert.deepEqual(inspectEdits(goal).files, [])
  goal.inFlight.writtenFiles = ['same.txt']
  assert.deepEqual(inspectEdits(goal).files, ['same.txt'])
  goal.inFlight.editHashes = [{ path: 'same.txt', beforeSha256: 'bad', afterSha256: digest('same') }]
  assert.deepEqual(inspectEdits(goal).files, [])
  assert.equal(inspectEdits(goal).states[0].state, 'unavailable')
})

test('逐文件写入回调在真实写入后保存路径，中断时后续文件保持原内容', async t => {
  const goal = repo(t)
  writeFileSync(join(goal.workspace, 'first.txt'), 'old')
  writeFileSync(join(goal.workspace, 'second.txt'), 'old')
  const edits = ['first.txt', 'second.txt'].map(path => ({ path, beforeSha256: digest('old'), text: 'new' }))
  const prepared = await validateEdits(goal, edits)
  const written = []
  await assert.rejects(writeEdits(goal, prepared.edits, 'callback-interrupted', path => {
    written.push(path)
    assert.equal(readFileSync(join(goal.workspace, path), 'utf8'), 'new')
    throw new Error('interrupt after successful write')
  }), /interrupt after successful write/)
  assert.deepEqual(written, ['first.txt'])
  assert.equal(readFileSync(join(goal.workspace, 'second.txt'), 'utf8'), 'old')
  goal.inFlight = { editHashes: editHashes(prepared.edits), writtenFiles: written }
  assert.deepEqual(inspectEdits(goal).files, ['first.txt'])
})

test('文件恢复只补认首个未回执项，后续用户写入保持未确认', t => {
  const goal = repo(t)
  writeFileSync(join(goal.workspace, 'first.txt'), 'new')
  writeFileSync(join(goal.workspace, 'second.txt'), 'old')
  writeFileSync(join(goal.workspace, 'third.txt'), 'new')
  goal.inFlight = { editHashes: editHashes(['first.txt', 'second.txt', 'third.txt'].map(path => ({
    path, beforeSha256: digest('old'), text: 'new'
  }))), writtenFiles: ['first.txt'] }
  const inspected = inspectEdits(goal)
  assert.deepEqual(inspected.files, ['first.txt'])
  assert.deepEqual(inspected.states.map(item => item.applied), [true, false, false])
  writeFileSync(join(goal.workspace, 'second.txt'), 'new')
  assert.deepEqual(inspectEdits(goal).files, ['first.txt', 'second.txt'])
  goal.inFlight.writtenFiles = []
  assert.deepEqual(inspectEdits(goal).files, ['first.txt'])
})

test('同步核对在已打开文件消失后保持未知，当前缺失才确认删除', t => {
  const goal = repo(t)
  const path = join(goal.workspace, 'removed.txt')
  writeFileSync(path, 'old')
  goal.inFlight = { editHashes: editHashes([{ path: 'removed.txt', beforeSha256: digest('old'), text: null }]) }
  const ino = fs.statSync(path).ino
  const read = fs.readSync
  let removed = false
  t.mock.method(fs, 'readSync', (...args) => {
    const count = read(...args)
    if (!removed && fs.fstatSync(args[0]).ino === ino) { fs.unlinkSync(path); removed = true }
    return count
  })
  syncBuiltinESMExports()
  try {
    const inspected = inspectEdits(goal)
    assert.equal(removed, true)
    assert.deepEqual(inspected.files, [])
    assert.equal(inspected.states[0].state, 'unavailable')
  } finally { t.mock.restoreAll(); syncBuiltinESMExports() }
  assert.deepEqual(inspectEdits(goal).files, ['removed.txt'])
})

test('同步核对拒绝读取期间同长度重写，文件身份与纳秒时间共同校验', t => {
  const goal = repo(t)
  const path = join(goal.workspace, 'changed.txt')
  writeFileSync(path, 'expected')
  goal.inFlight = { editHashes: editHashes([{ path: 'changed.txt', beforeSha256: digest('before'), text: 'expected' }]) }
  const ino = fs.statSync(path).ino
  const read = fs.readSync
  let changed = false
  t.mock.method(fs, 'readSync', (...args) => {
    const count = read(...args)
    if (!changed && fs.fstatSync(args[0]).ino === ino) {
      writeFileSync(path, 'changed!')
      fs.utimesSync(path, new Date('2020-01-01'), new Date('2020-01-01'))
      changed = true
    }
    return count
  })
  syncBuiltinESMExports()
  try {
    const inspected = inspectEdits(goal)
    assert.equal(changed, true)
    assert.deepEqual(inspected.files, [])
    assert.equal(inspected.states[0].state, 'unavailable')
    assert.match(inspected.states[0].error, /变化/)
  } finally { t.mock.restoreAll(); syncBuiltinESMExports() }
  assert.equal(readFileSync(path, 'utf8'), 'changed!')
})

test('文件写入遵守取消信号，单件成功先保存回执再停止后续写入', async t => {
  const goal = repo(t)
  const paths = ['first.txt', 'second.txt']
  for (const path of paths) writeFileSync(join(goal.workspace, path), 'old')
  const prepared = await validateEdits(goal, paths.map(path => ({ path, beforeSha256: digest('old'), text: 'new' })))
  const before = new AbortController()
  before.abort(new Error('cancel before write'))
  await assert.rejects(writeEdits(goal, prepared.edits, 'cancel-before', null, before.signal), /cancel before write/)
  assert.equal(readFileSync(join(goal.workspace, paths[0]), 'utf8'), 'old')
  const during = new AbortController()
  const written = []
  await assert.rejects(writeEdits(goal, prepared.edits, 'cancel-after-first', path => {
    written.push(path)
    during.abort(new Error('cancel after receipt'))
  }, during.signal), /cancel after receipt/)
  assert.deepEqual(written, ['first.txt'])
  assert.equal(readFileSync(join(goal.workspace, paths[0]), 'utf8'), 'new')
  assert.equal(readFileSync(join(goal.workspace, paths[1]), 'utf8'), 'old')
})

test('文件写入在异步原文校验后响应取消，保留整批原内容', async t => {
  const goal = repo(t)
  const paths = ['first.txt', 'second.txt']
  for (const path of paths) writeFileSync(join(goal.workspace, path), 'old')
  const prepared = await validateEdits(goal, paths.map(path => ({ path, beforeSha256: digest('old'), text: 'new' })))
  const controller = new AbortController()
  const read = sourceFiles.readFile
  const written = []
  t.mock.method(sourceFiles, 'readFile', async (...args) => {
    const bytes = await read(...args)
    if (args[0] === join(goal.workspace, paths[0])) controller.abort(new Error('cancel during source verification'))
    return bytes
  })
  syncBuiltinESMExports()
  try {
    await assert.rejects(writeEdits(goal, prepared.edits, 'cancel-validation', path => written.push(path), controller.signal),
      /cancel during source verification/)
    assert.deepEqual(written, [])
    for (const path of paths) assert.equal(readFileSync(join(goal.workspace, path), 'utf8'), 'old')
  } finally { t.mock.restoreAll(); syncBuiltinESMExports() }
})

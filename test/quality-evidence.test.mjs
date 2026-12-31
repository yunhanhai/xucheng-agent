import assert from 'node:assert/strict'
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { git, snapshot } from '../src/code-workspace.mjs'
import { qualityEvidence } from '../src/quality-evidence.mjs'
import { captureRepairLines, removedRepairLines } from '../src/quality-review.mjs'
import { fixture } from './support.mjs'

async function project(t, files) {
  const { home } = fixture(t)
  const workspace = join(home, 'project')
  const write = (name, text) => {
    const file = join(workspace, name)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
  for (const [path, text] of Object.entries(files)) write(path, text)
  await git(workspace, ['init', '-q'])
  await git(workspace, ['config', 'core.autocrlf', 'false'])
  await git(workspace, ['add', '-f', '.'])
  await git(workspace, ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base'])
  const base = (await git(workspace, ['rev-parse', 'HEAD'])).toString().trim()
  return { goal: { project: workspace, workspace, base, runtime: join(home, 'runtime') }, write }
}

test('从改动块定位新增、删除和函数体变更的跨文件调用，保留中文路径和真实行号', async t => {
  const source = 'export function shippingCents(weight: number) {\n  return weight * 2\n}\n'
  const { goal, write } = await project(t, {
    '.gitignore': 'ignored.ts\n',
    'src/运 费.ts': source,
    'src/checkout.ts': "import { shippingCents } from './运 费.js'\nexport const total = shippingCents(7)\n",
    'src/旧版.ts': 'export function 旧费率() { return 10 }\n',
    'tests/老接口.test.ts': 'assert.equal(旧费率(), 10)\n',
    'tests/quote.test.ts': 'assert.equal(quoteOrder(1), 20)\n',
    'src/noise.ts': '// shippingCents(2)\nexport const unrelated = shippingCentsPreview()\n',
    'node_modules/dependency/index.js': 'shippingCents()\n',
    'src/vendor/lib.ts': 'shippingCents()\n',
    'README.md': 'shippingCents()\n',
    'binary.ts': Buffer.from('shippingCents()\0')
  })
  write('src/运 费.ts', source.replace('* 2', '* 3'))
  unlinkSync(join(goal.workspace, 'src/旧版.ts'))
  write('src/cart.ts', 'export function cartTotal() { return quoteOrder(1) }\n')
  write('tests/cart.test.ts', 'assert.equal(cartTotal(), 20)\n')
  write('ignored.ts', 'shippingCents(0)\n')
  const view = await snapshot(goal)
  const evidence = await qualityEvidence(goal, view)
  assert.deepEqual(evidence.files, view.files)
  assert.equal(evidence.totalFiles, 4)
  assert.equal(evidence.diff, view.patch.toString('utf8'))
  assert.equal(evidence.truncated, false)
  assert.equal(evidence.referencesTruncated, false)
  const locations = evidence.references.map(hit => [hit.symbol, hit.path, hit.line])
  assert.ok(locations.some(([name, file, line]) => name === 'shippingCents' && file === 'src/checkout.ts' && line === 2))
  assert.ok(locations.some(([name, file, line]) => name === '旧费率' && file === 'tests/老接口.test.ts' && line === 1))
  assert.ok(locations.some(([name, file]) => name === 'cartTotal' && file === 'tests/cart.test.ts'))
  assert.ok(locations.some(([name, file]) => name === 'quoteOrder' && file === 'tests/quote.test.ts'))
  assert.deepEqual([...new Set(evidence.references.map(hit => hit.path))].sort(),
    ['src/checkout.ts', 'tests/cart.test.ts', 'tests/quote.test.ts', 'tests/老接口.test.ts'])
})

test('审查预览省略 Git 二进制补丁，按字节截断时保留完整字符并标明清单总数', async t => {
  const { goal, write } = await project(t, { 'README.md': '项目说明\n' })
  write('a.bin', Buffer.alloc(1024, 0))
  write('b.ts', 'export const 价格 = 19\n')
  const small = await qualityEvidence(goal, await snapshot(goal))
  assert.equal(small.truncated, true)
  assert.doesNotMatch(small.diff, /literal 1024/)
  assert.match(small.diff, /export const 价格 = 19/)
  write('c.ts', '// ' + '测🧪'.repeat(5000) + '\n')
  for (let index = 0; index < 80; index++) write('docs/条目' + index + '.txt', '记录\n')
  const large = await qualityEvidence(goal, await snapshot(goal))
  assert.equal(large.files.length, 80)
  assert.equal(large.totalFiles, 83)
  assert.equal(large.truncated, true)
  assert.ok(Buffer.byteLength(large.diff) <= 24 * 1024)
  assert.doesNotMatch(large.diff, /\ufffd/)
  assert.ok(large.diff.isWellFormed())
})

test('修复行按文件和出现次数核对完整差异，行号移动、预览截断和同名断言互不干扰', async t => {
  const path = '测试/价格 边界.test.ts'
  const original = Array.from({ length: 30 }, (_, i) => '// ' + i)
  const { goal, write } = await project(t, { [path]: original.join('\r\n') + '\r\n' })
  const changed = [...original]
  const assertion = 'assert.equal(total(1001), 900)'
  changed[0] = '++calls'
  changed[20] = assertion
  changed[21] = assertion
  write(path, changed.join('\r\n') + '\r\n')
  write('a.txt', 'irrelevant\n'.repeat(3000))
  write('another.test.ts', assertion + '\n')
  const failure = await snapshot(goal)
  const sample = captureRepairLines(failure, { addedFiles: [], modifiedFiles: [path] })
  assert.deepEqual(sample, { lines: [
    { path, line: 1, text: '++calls' }, { path, line: 21, text: assertion }, { path, line: 22, text: assertion }
  ], truncated: false })
  write(path, 'prefix\r\n' + changed.join('\r\n') + '\r\n')
  const moved = await snapshot(goal)
  const preview = await qualityEvidence(goal, moved)
  assert.ok(preview.truncated && !preview.diff.includes(assertion))
  assert.deepEqual(removedRepairLines(sample, moved), {})
  changed[21] = original[21]
  write(path, changed.join('\r\n') + '\r\n')
  const verified = await snapshot(goal)
  assert.deepEqual(removedRepairLines(sample, verified), { removedLines: [{ path, line: 22, text: assertion }] })
  assert.deepEqual(removedRepairLines({ lines: [sample.lines[0]] }, { files: [], patch: Buffer.alloc(0) }), {})
  assert.deepEqual(removedRepairLines(undefined, verified), {})
})

test('修复行采样跳过二进制、依赖和过长行，限制整行数量与序列化字节', () => {
  const file = 'check.mjs'
  const entry = (path, rows) => 'diff --git a/' + path + ' b/' + path + '\n@@ -0,0 +1,' + rows.length + ' @@\n' +
    rows.map(text => '+' + text + '\n').join('')
  const paths = { addedFiles: [file, 'vendor/lib.mjs', 'binary.mjs'], modifiedFiles: [] }
  const sample = rows => captureRepairLines({ files: paths.addedFiles,
    patch: Buffer.from(entry(file, rows) + entry('vendor/lib.mjs', ['vendor()']) + entry('binary.mjs', ['\0'])) }, paths)
  const short = sample(['测'.repeat(350), '   ', 'assert.ok(价格)'])
  assert.deepEqual(short, { lines: [{ path: file, line: 3, text: 'assert.ok(价格)' }], truncated: true })
  const binary = { files: [file], patch: Buffer.from(entry(file, ['\0'])) }
  assert.deepEqual(removedRepairLines({ ...short, truncated: false }, binary), { linesTruncated: true })
  const many = sample(Array(90).fill('check()'))
  assert.equal(many.lines.length, 64)
  assert.equal(many.truncated, true)
  const text = '🧪"'.repeat(140)
  const large = sample(Array(60).fill(text))
  assert.ok(large.truncated && large.lines.length > 0 && large.lines.every(line => line.text === text))
  assert.ok(Buffer.byteLength(JSON.stringify(large.lines)) <= 8192)
})

test('优先定位对外导出的符号，并标明引用采样超限', async t => {
  const { goal, write } = await project(t, {
    'checkout.ts': 'const total = reprice(1)\n',
    'tests/quote.ts': 'quoteTotal(1)\n'.repeat(12)
  })
  write('calculations.ts', Array.from({ length: 14 }, (_, i) => 'const step' + i + ' = 1').join('\n') +
    '\nexport function quoteTotal(amount: number) { return amount }\n')
  write('public.ts', "export { quoteTotal as reprice } from './calculations.js'\n")
  const sample = await qualityEvidence(goal, await snapshot(goal))
  assert.ok(sample.references.some(hit => hit.symbol === 'reprice' && hit.path === 'checkout.ts'))
  assert.ok(sample.references.some(hit => hit.symbol === 'quoteTotal' && hit.path === 'tests/quote.ts'))
  assert.equal(sample.referencesTruncated, true)
})

test('空差异、无引用、超量引用与取消均有明确结果', async t => {
  const { goal, write } = await project(t, { 'source.mjs': 'export const rateCents = 1\n' })
  const empty = await snapshot(goal)
  assert.deepEqual((await qualityEvidence(goal, empty)).references, [])
  await assert.rejects(qualityEvidence(goal, empty, AbortSignal.abort()), { name: 'AbortError' })
  write('source.mjs', 'export const rateCents = 2\n')
  assert.deepEqual((await qualityEvidence(goal, await snapshot(goal))).references, [])
  for (let i = 0; i < 35; i++) write('tests/' + i + '.mjs', 'assert.equal(rateCents, 2)\n')
  const view = await snapshot(goal)
  const sample = await qualityEvidence(goal, view)
  assert.equal(sample.references.length, 24)
  assert.equal(sample.referencesTruncated, true)
  const controller = new AbortController()
  const request = qualityEvidence(goal, view, controller.signal)
  controller.abort()
  await assert.rejects(request, { name: 'AbortError' })
})

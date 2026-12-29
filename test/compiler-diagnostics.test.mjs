import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { verifyCode } from '../src/acceptance.mjs'
import { compilerDiagnostics, isCompilerDiagnostic, maxDiagnostics } from '../src/compiler-diagnostics.mjs'
import { fixture } from './support.mjs'

function project(t) {
  const { home } = fixture(t)
  const workspace = join(home, 'sample')
  mkdirSync(join(workspace, 'src'), { recursive: true })
  writeFileSync(join(workspace, 'src', '品 项.ts'), 'const price: number = "bad"\n')
  return { executor: 'code', workspace, runtime: join(home, 'reports'), testTimeoutMs: 10000 }
}

test('工作进程在保留输出尾部前收集 stdout 和 stderr 的编译诊断，保留原始退出码', async t => {
  const goal = project(t)
  const program = [
    "console.log('src/品 项.ts(1,7): error TS2322: 类型错误')",
    "console.log('x'.repeat(16000))",
    "console.error('src/品 项.ts:1:12: warning: 未使用的变量')",
    'process.exitCode = 2'
  ]
  writeFileSync(join(goal.workspace, 'build.mjs'), program.join('\n'))
  goal.testCmd = ['node', 'build.mjs']
  const report = await verifyCode(goal, randomUUID(), new AbortController().signal)
  assert.equal(report.passed, false)
  assert.equal(report.exitCode, 2)
  assert.equal(report.output.length, 14000)
  assert.doesNotMatch(report.output, /TS2322/)
  assert.match(report.output, /未使用的变量/)
  assert.deepEqual(report.diagnostics, [
    { path: 'src/品 项.ts', line: 1, column: 7, severity: 'error', code: 'TS2322', message: '类型错误' },
    { path: 'src/品 项.ts', line: 1, column: 12, severity: 'warning', message: '未使用的变量' }
  ])
})

test('识别带颜色的 tsc、clang 和 esbuild，统一同一文件的绝对和相对路径，忽略重复诊断', async t => {
  const { workspace } = project(t)
  const path = 'src/品 项.ts'
  const lines = [
    '\x1b[96msrc/品 项.ts\x1b[0m:\x1b[93m1\x1b[0m:7 - \x1b[91merror\x1b[0m TS2322: 类型错误',
    join(workspace, path) + '(1,7): error TS2322: 类型错误',
    './src/品 项.ts:18:3: fatal error: 未声明类型',
    '✘ [ERROR] Missing export', '', '    src/品 项.ts:20:0:',
    '    20 │ import { price } from "./cart"',
    'src/品 项.ts:15: warning: 已弃用'
  ]
  const diagnostics = await compilerDiagnostics(workspace, { stdout: Buffer.from(lines.join('\r\n')), stderr: Buffer.alloc(0) })
  assert.deepEqual(diagnostics, [
    { path, line: 1, column: 7, severity: 'error', code: 'TS2322', message: '类型错误' },
    { path, line: 18, column: 3, severity: 'error', message: '未声明类型' },
    { path, line: 20, column: 1, severity: 'error', message: 'Missing export' },
    { path, line: 15, severity: 'warning', message: '已弃用' }
  ])
})

test('忽略越界、链接、目录和伪行，普通命令仍只返回原始报告', async t => {
  const goal = project(t)
  const outside = join(goal.workspace, '..', '{{ID_DOC_jr2jpvc6}}')
  mkdirSync(outside)
  writeFileSync(join(outside, 'hidden.ts'), 'const count = 5')
  symlinkSync(outside, join(goal.workspace, 'linked'), 'junction')
  const paths = ['../{{ID_DOC_jr2jpvc6}}/hidden.ts', join(outside, 'hidden.ts'), 'linked/hidden.ts', 'src', 'unknown.ts']
  const text = [
    ...paths.map(path => path + '(1,1): error TS1234: 错误'),
    'src/品 项.ts(0,1): error TS1234: 伪行号',
    'src/品 项.ts:1:0: error: 伪列号',
    'src/品 项.ts:1:1: note: 仅提示',
    'error TS1234: 未附带定位',
    '[ERROR] 此行没有路径',
    '普通命令输出',
    'src/品 项.ts:1:1:',
    '✘ [ERROR] 缺少列号',
    'src/品 项.ts:1:',
    'at src/品 项.ts:1:1'
  ].join('\n')
  goal.testCmd = ['node', '-e', 'console.log(' + JSON.stringify(text) + ')']
  const report = await verifyCode(goal, randomUUID(), new AbortController().signal)
  assert.equal(report.passed, true)
  assert.equal(report.output, text)
  assert.equal(Object.hasOwn(report, 'diagnostics'), false)
})

test('重复警告不能挤掉错误，限制数量和长度，拒绝无效报告字段', async t => {
  const { workspace } = project(t)
  const warning = Array.from({ length: 32 }, (_, i) => 'src/品 项.ts:' + (i + 1) + ': warning: message')
  const result = await compilerDiagnostics(workspace, {
    stdout: Buffer.from(warning.join('\n')),
    stderr: Buffer.from('src/品 项.ts:1:7: error: ' + '错'.repeat(499) + '💬'.repeat(16))
  })
  assert.equal(result.length, maxDiagnostics)
  assert.ok(result.every(isCompilerDiagnostic))
  assert.equal(result[0].severity, 'error')
  assert.equal(result[0].message.length, 500)
  assert.ok(result[0].message.isWellFormed())
  for (const fields of [{ column: 0 }, { path: '../x.ts' }, { message: '' }, { line: -1 }, { code: 123 }, { unrelated: true }]) {
    assert.equal(isCompilerDiagnostic({ ...result[0], ...fields }), false)
  }
})

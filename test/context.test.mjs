import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import test from 'node:test'
import { chatCompletion } from '../src/chat-completions.mjs'
import { estimateTokens, fitContext } from '../src/context.mjs'
import { codexTokenCount } from '../src/magpie.mjs'
import { disposition } from '../src/model-policy.mjs'
import { readVerdict } from '../src/quality-review.mjs'
import { progress, reply, sampleKey, service } from './model-support.mjs'

const system = { role: 'system', content: '按计划推进' }
const handoff = input => ({ role: 'user', content: JSON.stringify(input) })

test('新段交接合并前段已核对文件，旧尝试与其他会话记录保留原位置', async () => {
  const { beginTurn } = await import('../src/model-run.mjs')
  const checked = (sessionId, path) => ({ action: 'reconciled', sessionId,
    editedFiles: [path], editStates: [{ path, state: 'after', applied: true }] })
  const goal = { id: 'goal', title: '继续编码', criteria: '保留已确认结果', executor: 'code', rounds: 1,
    contextTokens: 244000, notes: [], checkpoints: [],
    session: { id: 'new', number: 2, turns: 0, requests: 0, previous: { id: 'old', number: 1, turns: 1, requests: 1, rounds: 1 } },
    errors: [checked('old', 'alpha.txt'), checked('old', 'alpha.txt'), checked('other', 'other.txt'),
      { action: 'reconciled', sessionId: 'old', editedFiles: ['unknown.txt'] }] }
  const before = structuredClone(goal.errors)
  const turn = beginTurn(goal, null, { files: [], totalFiles: 0 })
  assert.deepEqual(turn.handoff.handoff.editedFiles, ['alpha.txt'])
  assert.equal(turn.handoff.handoff.turns, 1)
  assert.deepEqual(goal.errors, before)
})

test('交接文件跨段保留完整编辑记录，最近八步仅限制进度，旧缺省字段保持可读', async () => {
  const { beginTurn } = await import('../src/model-run.mjs')
  const goal = { id: 'long', title: '继续编码', criteria: '保留早期编辑', executor: 'code', rounds: 100,
    contextTokens: 244000, notes: [], errors: [],
    session: { id: 'current', number: 3, turns: 0, requests: 0,
      previous: { id: 'previous', number: 2, turns: 9, requests: 9, rounds: 100 } },
    checkpoints: Array.from({ length: 10 }, (_, index) => ({ number: index + 1,
      sessionId: index ? 'previous' : 'first', input: { notes: [] },
      result: { status: 'working', summary: '累计进度' + index, next: '继续核对', evidence: '' },
      ...(index === 0 && { editedFiles: ['early.mjs'] }) })) }
  const before = structuredClone(goal.checkpoints)
  const turn = beginTurn(goal, null, { files: [], totalFiles: 0 })
  assert.deepEqual(turn.handoff.handoff.editedFiles, ['early.mjs'])
  assert.equal(turn.handoff.recentProgress.length, 8)
  assert.equal(turn.handoff.recentProgress[0].number, 3)
  assert.deepEqual(goal.checkpoints, before)
})

test('交接最近十六路径按最后编辑排序，普通检查点和核对记录按真实位置交织', async () => {
  const { beginTurn } = await import('../src/model-run.mjs')
  const paths = Array.from({ length: 16 }, (_, index) => 'b' + (index + 1) + '.txt')
  const expected = [...paths.slice(1), 'a.txt']
  const step = (number, editedFiles) => ({ number, sessionId: 'old', input: { notes: [] }, editedFiles,
    result: { status: 'working', summary: '保存实际编辑', next: '继续核对', evidence: '' } })
  const checked = (afterStep, editedFiles) => ({ action: 'reconciled', sessionId: 'earlier-role', afterStep,
    editedFiles, editStates: editedFiles.map(path => ({ path, applied: true, state: 'after' })) })
  const examples = [
    { checkpoints: [step(1, ['a.txt']), step(2, paths), step(3, ['a.txt'])], errors: [], expected },
    { checkpoints: [step(1, ['a.txt']), step(2, paths)], errors: [checked(2, ['a.txt'])], expected },
    { checkpoints: [step(1, ['a.txt']), step(2, paths)], errors: [checked(1, ['a.txt'])], expected: paths },
    { checkpoints: [step(1, ['a.txt']), step(2, paths), step(3, ['b1.txt'])],
      errors: [checked(2, ['a.txt'])], expected: [...paths.slice(2), 'a.txt', 'b1.txt'] },
    { checkpoints: [step(1, ['a.txt']), step(2, paths)], errors: [checked(2, ['a.txt']), checked(2, ['b1.txt'])],
      expected: [...paths.slice(2), 'a.txt', 'b1.txt'] }
  ]
  for (const example of examples) {
    const goal = { id: 'recent', title: '继续编码', criteria: '保留最近编辑', executor: 'code', rounds: 100,
      contextTokens: 244000, notes: [], ...example,
      session: { id: 'new', number: 2, turns: 0, requests: 0,
        previous: { id: 'old', number: 1, turns: 3, requests: 3, rounds: 100 } } }
    const before = structuredClone({ checkpoints: goal.checkpoints, errors: goal.errors })
    const turn = beginTurn(goal, null, { files: [], totalFiles: 0 })
    assert.deepEqual(turn.handoff.handoff.editedFiles, example.expected)
    assert.deepEqual({ checkpoints: goal.checkpoints, errors: goal.errors }, before)
  }
})

test('交接只合并已确认编辑，旧核对来源回退和独立复核差异清单保持既有语义', async () => {
  const { beginTurn } = await import('../src/model-run.mjs')
  const goal = { id: 'confirmed', title: '继续编码', criteria: '核对已完成编辑', executor: 'code', rounds: 100,
    contextTokens: 244000, notes: [], checkpoints: [],
    session: { id: 'new', number: 2, turns: 0, requests: 0,
      previous: { id: 'old', number: 1, turns: 1, requests: 1, rounds: 100 } },
    errors: [
      { action: 'reconciled', sessionId: 'old', editedFiles: ['legacy.txt'], editStates: [] },
      { action: 'reconciled', sessionId: 'other', editedFiles: ['other.txt'], editStates: [] },
      { action: 'reconciled', sessionId: 'old', afterStep: 0, editedFiles: ['unknown.txt'] },
      { action: 'interrupted', sessionId: 'old', afterStep: 0, editedFiles: ['attempt.txt'], editStates: [] }
    ] }
  assert.deepEqual(beginTurn(goal, null, { files: [], totalFiles: 0 }).handoff.handoff.editedFiles, ['legacy.txt'])
  goal.quality = { stage: 'reviewing', candidateStep: 0, errorStart: 0 }
  goal.inFlight = null
  const changes = { files: ['current-diff.mjs'], references: [], diff: '', totalFiles: 1 }
  assert.deepEqual(beginTurn(goal, null, { files: [], totalFiles: 0 }, changes).handoff.handoff.editedFiles, changes.files)
})

test('本地按 UTF-8 估算发送文本，刚好够用时保留同段历史，换段后只需本轮交接', () => {
  assert.equal(estimateTokens([system, { role: 'user', content: 'JS中文' }]), 5 + 4 + 3 + 4)
  const latest = handoff({ title: '首问', notes: [{ text: '追加要求' }], lastProgress: { summary: '保留进度' } })
  const messages = [system, handoff({ title: '首问' }), { role: 'assistant', content: '保留进度' }, latest]
  const all = estimateTokens(messages)
  assert.deepEqual(fitContext(messages, all), { messages, tokens: all })
  const fresh = [system, latest]
  const tokens = estimateTokens(fresh)
  assert.deepEqual(fitContext(messages, tokens), { messages: fresh, tokens })

  const lastProgress = { status: 'done', summary: '保留进度', answer: '上轮回答' }
  const repeated = [system, handoff({ lastProgress, recentProgress: [{ summary: lastProgress.summary }] })]
  const packed = fitContext(repeated, estimateTokens(repeated) - 1)
  assert.deepEqual(JSON.parse(packed.messages.at(-1).content).lastProgress, lastProgress)
})

test('原生续接以末检查点加本轮输入守护，刚好够用时保留线程，Chat 与无回执记录按重放估算', async () => {
  const { beginTurn } = await import('../src/model-run.mjs')
  const usage = { tokens: 12000, estimated: false, overhead: 1800 }
  const goal = { id: 'goal', title: '继续编码', criteria: '验收', executor: 'code', model: { transport: 'magpie' },
    rounds: 50, contextTokens: 16000, notes: [], errors: [],
    session: { id: 'current', number: 1, turns: 1, requests: 1, ...usage },
    checkpoints: [{ number: 1, sessionId: 'current', input: { notes: [] }, usage,
      native: { threadId: 'thread', turnId: 'turn', mode: 'started' }, editedFiles: ['total.mjs'],
      result: { status: 'working', summary: '已写入代码', next: '检查输入', evidence: '' } }] }
  const next = () => beginTurn(structuredClone(goal), null, { files: ['total.mjs'], totalFiles: 1 })
  const incoming = estimateTokens([next().messages.at(-1)])
  goal.contextTokens = usage.tokens + incoming
  assert.equal(next().handoff.guard.round, 2)
  goal.contextTokens--
  const rotated = next()
  assert.equal(rotated.handoff.guard.round, 1)
  assert.equal(rotated.handoff.session.number, 2)
  assert.match(rotated.handoff.session.reason, /上下文/)
  assert.deepEqual(rotated.handoff.handoff.editedFiles, ['total.mjs'])
  assert.equal(rotated.messages.length, 2)
  delete goal.checkpoints[0].native
  assert.equal(next().handoff.guard.round, 2)
  goal.model = {}
  assert.equal(next().handoff.guard.round, 2)
})

test('交接预算不足时压缩旧进度和命令输出，保留任务、用户要求、文件、核对记录和报告 ID', () => {
  const input = {
    title: '整理总价计算', criteria: '保留原接口', notes: [{ text: '小数舍入' }, { text: '再计算每箱价格' }],
    plan: { stage: 'executing', task: { id: 't2', description: '按箱计算' } },
    code: { contents: [{ path: 'cart.mjs', text: 'export const price = 3', sha256: 'abc' }] },
    recentProgress: [{ summary: '之前的进度'.repeat(500) }],
    lastProgress: { status: 'working', summary: '已实现舍入', next: '核对整箱价格', evidence: '旧输出'.repeat(500) },
    recentErrors: [{ action: 'reconciled', message: '已核对磁盘' }, { action: 'retry' }, { code: 'INVALID_PROGRESS' }],
    lastRealTest: { id: 'test-id', exitCode: 3, passed: false, output: '🧪\n"失败"'.repeat(2000) + '期望 36' }
  }
  const messages = [system, handoff(input)]
  const packed = fitContext(messages, 512)
  assert.ok(packed.tokens <= 512)
  assert.equal(packed.tokens, estimateTokens(packed.messages))
  assert.deepEqual(messages, [system, handoff(input)])
  const sent = JSON.parse(packed.messages.at(-1).content)
  for (const key of ['title', 'criteria', 'notes', 'plan', 'code']) assert.deepEqual(sent[key], input[key])
  assert.equal(sent.lastProgress.summary, input.lastProgress.summary)
  assert.equal(sent.lastProgress.next, input.lastProgress.next)
  assert.deepEqual(sent.recentErrors, [input.recentErrors[0], input.recentErrors.at(-1)])
  const { output, ...report } = sent.lastRealTest
  assert.deepEqual(report, { id: 'test-id', exitCode: 3, passed: false })
  assert.ok(output.startsWith('…') && output.endsWith('期望 36') && output.isWellFormed())
})

test('搜索结果过长时逐步精简命中片段，给必要文件和上次失败的命令输出留空间', () => {
  const input = {
    code: { contents: [{ path: 'a.mjs', text: 'export const price = 120' }], search: {
      query: 'price', matches: Array.from({ length: 20 }, (_, i) => ({ path: 'a.mjs', line: i + 1, text: 'price'.repeat(60) }))
    } },
    lastRealTest: { id: 'first', passed: false, exitCode: 1, output: 'expected 125, actual 120' }
  }
  for (const limit of [384, 160]) {
    const packed = fitContext([system, handoff(input)], limit)
    const actual = JSON.parse(packed.messages.at(-1).content)
    assert.ok(packed.tokens <= limit)
    assert.equal(actual.code.search.truncated, true)
    const hits = actual.code.search.matches
    assert.deepEqual(hits[0], { path: 'a.mjs', line: 1 })
    if (limit === 384) assert.equal(hits.length, 20)
    else assert.ok(hits.length < 20)
    assert.deepEqual(actual.code.contents, input.code.contents)
    assert.deepEqual(actual.lastRealTest, input.lastRealTest)
  }
})

test('大项目交接优先缩短文件目录，压缩搜索页后按实交位置续取，保留最新命令的错误位置', () => {
  const matches = Array.from({ length: 20 }, (_, i) => ({ path: `src/warehouse/price-${i}.ts`, line: i + 1, text: '价格'.repeat(90) }))
  const diagnostic = { path: 'src/cart.ts', line: 42, column: 4, severity: 'error', code: 'TS2322', message: '需要整数' }
  const input = {
    code: { files: Array.from({ length: 200 }, (_, i) => `docs/仓库-${i}.md`), totalFiles: 50000,
      search: { query: '价格', offset: 40, nextOffset: 60, matches, truncated: true } },
    lastRealTest: { id: 'test', passed: true, output: '确认通过'.repeat(1000) },
    lastCommand: { id: 'build', passed: false, diagnostics: [diagnostic], output: '编译详情'.repeat(1000) + 'TS2322' }
  }
  const messages = [system, handoff(input)]
  const result = fitContext(messages, 320)
  const sent = JSON.parse(result.messages.at(-1).content)
  assert.ok(result.tokens <= 320)
  assert.equal(estimateTokens(result.messages), result.tokens)
  assert.equal(sent.code.totalFiles, 50000)
  assert.ok(sent.code.files.length < 200)
  const page = sent.code.search
  assert.ok(page.matches.length > 0 && page.matches.length < 20)
  assert.equal(page.nextOffset, 40 + page.matches.length)
  assert.deepEqual(sent.lastCommand.diagnostics, [diagnostic])
  assert.ok(sent.lastCommand.output.endsWith('TS2322'))
  assert.equal(sent.lastRealTest.id, 'test')
  assert.deepEqual(messages, [system, handoff(input)])
})

test('复审交接在小预算下压缩差异和引用，区分已通过报告与反例失败记录，保留需求和已读源码', () => {
  const changes = {
    files: ['ship.ts', 'regression.test.ts'], totalFiles: 2, diff: '+运费🧪'.repeat(1900), truncated: false,
    references: Array.from({ length: 24 }, (_, n) => ({ symbol: 'shippingCents', path: 'checkout.ts', line: n + 1 })),
    referencesTruncated: false
  }
  const input = {
    notes: [{ text: '保留输入顺序' }], code: { contents: [{ path: 'ship.ts', text: 'return BigInt(a) * BigInt(b)' }] },
    quality: { stage: 'reviewing', changes, issue: { scenario: '乘法溢出' },
      failedTest: { id: 'red', exitCode: 1, output: '错误'.repeat(700), editedFiles: ['regression.test.ts'] } },
    lastRealTest: { id: 'green', passed: true, output: '回归用例通过' }
  }
  const messages = [system, handoff(input)]
  const result = fitContext(messages, 512)
  const sent = JSON.parse(result.messages.at(-1).content)
  assert.ok(result.tokens <= 512)
  assert.equal(estimateTokens(result.messages), result.tokens)
  assert.deepEqual(sent.notes, input.notes)
  assert.deepEqual(sent.code.contents, input.code.contents)
  assert.deepEqual(sent.quality.issue, input.quality.issue)
  assert.deepEqual(sent.quality.changes.files, changes.files)
  assert.equal(sent.quality.changes.truncated, true)
  assert.equal(sent.quality.changes.referencesTruncated, true)
  assert.ok(sent.quality.changes.diff.isWellFormed())
  assert.equal(sent.quality.failedTest.id, 'red')
  assert.deepEqual(sent.quality.failedTest.editedFiles, ['regression.test.ts'])
  assert.deepEqual(sent.lastRealTest, input.lastRealTest)
  assert.deepEqual(messages, [system, handoff(input)])
})

test('小预算按整行缩减退出差异的复现依据，保持失败 ID、当前源码和原始记录', () => {
  const removedLines = Array.from({ length: 20 }, (_, i) => ({
    path: '价格.test.ts', line: i + 1, text: 'assert.equal(total(' + i + '), 900) // ' + '运费🧪'.repeat(20)
  }))
  const input = {
    code: { contents: [{ path: '价格.test.ts', text: 'testPrice()' }] },
    quality: { stage: 'reviewing', failedTest: { id: 'failed', exitCode: 1, output: '失败', removedLines } },
    lastRealTest: { id: 'passed', passed: true, output: '通过' }
  }
  const messages = [system, handoff(input)]
  const result = fitContext(messages, 512)
  assert.ok(result.tokens <= 512)
  const sent = JSON.parse(result.messages.at(-1).content)
  assert.equal(sent.quality.failedTest.id, 'failed')
  assert.equal(sent.quality.failedTest.linesTruncated, true)
  const lines = sent.quality.failedTest.removedLines
  assert.ok(lines.length > 0 && lines.length < removedLines.length)
  assert.deepEqual(lines, removedLines.slice(0, lines.length))
  assert.deepEqual(sent.code, input.code)
  assert.deepEqual(sent.lastRealTest, input.lastRealTest)
  assert.deepEqual(messages, [system, handoff(input)])
  const tight = fitContext(messages, 128)
  const brief = JSON.parse(tight.messages.at(-1).content)
  assert.equal(brief.quality.failedTest.linesTruncated, true)
  assert.equal(brief.quality.failedTest.removedLines, undefined)
  assert.equal(brief.quality.failedTest.id, 'failed')
  assert.deepEqual(brief.code, input.code)
  assert.deepEqual(messages, [system, handoff(input)])
})

test('历史报告小预算优先保留请求的失败与成功尾部，标明省略并保留源码和报告依据', () => {
  const diagnostic = { path: 'src/checkout.ts', line: 5, column: 9, severity: 'error', code: 'TS2322', message: '应使用整数' }
  const checks = [
    { id: '7c7a2ab2-69fd-4f59-8749-6fd0acbff651', purpose: 'tool', argv: ['npm', 'run', 'build'],
      passed: false, exitCode: 2, reason: null, diagnostics: [diagnostic],
      output: '编译过程🧪\n'.repeat(1600) + 'TS2322 expected number at src/checkout.ts:5:9' },
    { id: 'a7a8afaf-f9b9-4b69-8175-f8a6c2e35e16', purpose: 'model', argv: ['node', 'shipping.test.mjs'],
      passed: true, exitCode: 0, reason: null,
      output: '用例输出🧪 "结果"\n'.repeat(1600) + 'shipping boundary passed: 800 cents' }
  ]
  const input = {
    title: '核对早期构建和边界报告', criteria: '按实际输出检查修复', notes: [{ text: '保留结算接口' }],
    code: { files: ['src/checkout.ts', 'shipping.test.mjs'], totalFiles: 2,
      contents: [{ path: 'src/checkout.ts', sha256: 'f'.repeat(64), text: 'export const total = grams => 100 + shippingCents(grams)\n' }], checks },
    lastRealTest: { id: 'b155cf3b-54f3-4729-9f12-47776ee041d4', purpose: 'model', argv: ['node', 'check.mjs'],
      passed: true, exitCode: 0, reason: null, output: '最新整体验收\n'.repeat(3000), finishedAt: '2026-12-30T00:00:00Z' }
  }
  const messages = [system, handoff(input)]
  const before = structuredClone(messages)
  const packed = fitContext(messages, 1536)
  const sent = JSON.parse(packed.messages.at(-1).content)
  assert.ok(packed.tokens <= 1536)
  assert.equal(packed.tokens, estimateTokens(packed.messages))
  for (const key of ['title', 'criteria', 'notes']) assert.deepEqual(sent[key], input[key])
  assert.deepEqual(sent.code.contents, input.code.contents)
  assert.equal(sent.code.checks.length, checks.length)
  for (const [index, expected] of checks.entries()) {
    const actual = sent.code.checks[index]
    for (const key of ['id', 'purpose', 'argv', 'passed', 'exitCode', 'reason', 'diagnostics']) assert.deepEqual(actual[key], expected[key])
    assert.equal(actual.outputTruncated, true)
    assert.ok(actual.output.length < expected.output.length && actual.output.isWellFormed())
  }
  assert.ok(sent.code.checks[0].output.endsWith('TS2322 expected number at src/checkout.ts:5:9'))
  assert.ok(sent.code.checks[1].output.endsWith('shipping boundary passed: 800 cents'))
  assert.equal(sent.lastRealTest.id, input.lastRealTest.id)
  assert.equal(sent.lastRealTest.passed, true)
  assert.ok(sent.lastRealTest.output.length < input.lastRealTest.output.length)
  assert.deepEqual(messages, before)
})

test('损坏历史报告的读取错误在压缩后可查，其他验收信息与原始消息保留', () => {
  const error = { id: 'edc1e87f-e9aa-4dbe-b16b-a19f554e4532', error: '命令报告 JSON 已损坏，请核对文件。' }
  const input = {
    title: '核对损坏的旧报告', notes: [{ text: '继续核对当前实现' }],
    code: { contents: [{ path: 'cart.mjs', sha256: 'c'.repeat(64), text: 'export const total = (price, count) => price * count\n' }], checks: [error] },
    lastRealTest: { id: '6338b161-ea9a-450b-b117-c6d6b6eb7379', purpose: 'model', argv: ['node', 'check.mjs'],
      passed: true, exitCode: 0, reason: null, output: '当前用例通过\n'.repeat(2000), finishedAt: '2026-12-30T00:00:00Z' }
  }
  const messages = [system, handoff(input)]
  const before = structuredClone(messages)
  const packed = fitContext(messages, 768)
  const sent = JSON.parse(packed.messages.at(-1).content)
  assert.ok(packed.tokens <= 768)
  assert.equal(packed.tokens, estimateTokens(packed.messages))
  assert.deepEqual(sent.code.checks, [error])
  assert.deepEqual(sent.code.contents, input.code.contents)
  assert.deepEqual(sent.notes, input.notes)
  assert.equal(sent.lastRealTest.id, input.lastRealTest.id)
  assert.equal(sent.lastRealTest.passed, true)
  assert.equal(sent.lastRealTest.exitCode, 0)
  assert.deepEqual(messages, before)
})

test('报告目录预算充足时保留整页、总数和游标，原始消息与最近报告保持一致', () => {
  const checkHistory = {
    checks: [
      { id: 'e0000000-0000-4000-8000-000000000002', purpose: 'model', passed: true, exitCode: 0, reason: null,
        startedAt: '2026-12-30T00:00:00.000Z', finishedAt: '2026-12-30T00:00:01.000Z' },
      { id: 'e0000000-0000-4000-8000-000000000001', error: '命令报告 JSON 已损坏。' }
    ], totalChecks: 42, before: 'f0000000-0000-4000-8000-000000000001',
    nextBefore: 'e0000000-0000-4000-8000-000000000001'
  }
  const input = {
    title: '查看早期命令目录', code: { checkHistory },
    lastCommand: { id: 'build', passed: false, exitCode: 2, output: 'build failed' },
    lastRealTest: { id: 'latest', passed: true, exitCode: 0, output: 'latest acceptance passed' }
  }
  const messages = [system, handoff(input)]
  const unchanged = structuredClone(messages)
  const tokens = estimateTokens(messages)
  assert.deepEqual(fitContext(messages, tokens), { messages, tokens })
  assert.deepEqual(JSON.parse(messages.at(-1).content).code.checkHistory, checkHistory)
  assert.deepEqual(messages, unchanged)
})

test('报告目录小预算缩短页并按实际末项续取，原末页压缩后也生成游标', () => {
  const checks = Array.from({ length: 20 }, (_, index) => ({
    id: 'd0000000-0000-4000-8000-' + (32 - index).toString(16).padStart(12, '0'),
    purpose: 'model', passed: index % 3 !== 0, exitCode: index % 3 === 0 ? 2 : 0, reason: null,
    startedAt: '2026-12-30T00:00:00.000Z', finishedAt: '2026-12-30T00:00:01.000Z'
  }))
  checks[0] = { id: checks[0].id, error: '命令报告 JSON 已损坏，请核对文件。' }
  const diagnostic = { path: 'src/cart.ts', line: 5, column: 9, severity: 'error', code: 'TS2322', message: '需要整数' }
  for (const finalPage of [false, true]) {
    const checkHistory = { checks, totalChecks: finalPage ? 40 : 60,
      before: 'e0000000-0000-4000-8000-000000000001',
      ...(!finalPage && { nextBefore: checks.at(-1).id }) }
    const input = {
      title: '继续核对历史构建', criteria: '保留结算接口', notes: [{ text: '核对最早失败的报告' }],
      code: { checkHistory, contents: [{ path: 'src/cart.ts', sha256: 'a'.repeat(64), text: 'export const total = 120\n' }] },
      lastCommand: { id: 'build', purpose: 'tool', argv: ['npm', 'run', 'build'], passed: false, exitCode: 2,
        reason: null, diagnostics: [diagnostic], output: 'TS2322 at src/cart.ts:5:9', finishedAt: '2026-12-30T00:00:01.000Z' },
      lastRealTest: { id: 'latest', purpose: 'model', argv: ['node', 'check.mjs'], passed: true, exitCode: 0,
        reason: null, output: 'latest acceptance passed', finishedAt: '2026-12-30T00:00:02.000Z' }
    }
    const messages = [system, handoff(input)]
    const unchanged = structuredClone(messages)
    const packed = fitContext(messages, 768)
    const sent = JSON.parse(packed.messages.at(-1).content)
    const page = sent.code.checkHistory
    assert.ok(packed.tokens <= 768)
    assert.equal(packed.tokens, estimateTokens(packed.messages))
    assert.ok(page.checks.length >= 1 && page.checks.length < checks.length)
    assert.equal(page.truncated, true)
    assert.equal(page.totalChecks, checkHistory.totalChecks)
    assert.equal(page.before, checkHistory.before)
    assert.equal(page.nextBefore, page.checks.at(-1).id)
    assert.deepEqual(page.checks, checks.slice(0, page.checks.length))
    assert.deepEqual(page.checks[0], checks[0])
    assert.deepEqual(sent.code.contents, input.code.contents)
    assert.deepEqual(sent.notes, input.notes)
    assert.deepEqual(sent.lastCommand.diagnostics, [diagnostic])
    for (const key of ['lastCommand', 'lastRealTest']) {
      for (const field of ['id', 'purpose', 'argv', 'passed', 'exitCode', 'reason']) {
        assert.deepEqual(sent[key][field], input[key][field])
      }
    }
    assert.deepEqual(messages, unchanged)
  }
})

test('报告目录单条必要错误仍超预算时明确停止，调高后保留原报告', () => {
  const error = { id: 'd0000000-0000-4000-8000-000000000001', error: '命令报告 JSON 已损坏，请核对文件和执行记录。'.repeat(12) }
  const input = { code: { checkHistory: { checks: [error], totalChecks: 1 } } }
  const messages = [system, handoff(input)]
  const unchanged = structuredClone(messages)
  assert.ok(estimateTokens(messages) > 128)
  assert.throws(() => fitContext(messages, 128), failure => {
    assert.equal(failure.code, 'CONTEXT_BUDGET')
    assert.equal(disposition(failure), 'stop')
    return true
  })
  assert.deepEqual(messages, unchanged)
  const resumed = fitContext(messages, estimateTokens(messages))
  assert.deepEqual(resumed.messages, unchanged)
  assert.deepEqual(JSON.parse(resumed.messages.at(-1).content).code.checkHistory.checks, [error])
})

test('报告目录整体读取错误在压缩后保留，最近验收结果与原记录可继续核对', () => {
  const checkHistory = { checks: [], totalChecks: 0, error: '无法读取命令报告目录，请核对后重新列举。' }
  const input = {
    title: '重新列举报告', code: { checkHistory },
    lastProgress: { status: 'working', summary: '继续核对报告目录', next: '重新请求目录', answer: '历史说明'.repeat(1000) },
    lastRealTest: { id: 'latest', passed: true, exitCode: 0, output: 'current acceptance passed' }
  }
  const messages = [system, handoff(input)]
  const unchanged = structuredClone(messages)
  const packed = fitContext(messages, 256)
  const sent = JSON.parse(packed.messages.at(-1).content)
  assert.ok(packed.tokens <= 256)
  assert.equal(packed.tokens, estimateTokens(packed.messages))
  assert.deepEqual(sent.code.checkHistory, checkHistory)
  assert.deepEqual(sent.lastRealTest, input.lastRealTest)
  assert.deepEqual(messages, unchanged)
})

test('子任务交接小预算先精简作者成果，保留完整任务约定、源码和真实报告位置', () => {
  const build = { id: 'e5c2b3fd-74ce-4ec3-a341-9d9252bea201', step: 4, passed: false, exitCode: 2,
    reason: null, purpose: 'tool', argv: ['npm', 'run', 'build'] }
  const checked = { id: 'c2b31f77-bb4a-425e-bf72-fc356fdd6dad', step: 6, passed: true, exitCode: 0,
    reason: null, purpose: 'model', argv: ['node', 'check.mjs'] }
  const summary = '保留计价接口，修正续重并通过边界用例。'
  const input = {
    title: '修正报价与结算', criteria: '保留接口和输入顺序', notes: [{ text: '检查空订单' }],
    plan: { stage: 'summarizing', tasks: [
      { id: 'shipping', title: '统一运费', description: '保持 shippingCents(number) 的接口，检查续重和大整数。',
        revision: 2, state: 'done', completedStep: 6, result: '计算过程'.repeat(700), evidence: '逐条核对🧪'.repeat(500),
        execution: { editedFiles: ['shipping.mjs', 'shipping.test.mjs'], totalFiles: 2, checks: [build, checked], totalChecks: 2 } },
      { id: 'quote', title: '核对报价', description: '输入金额以分计，保留 quoteOrder 的调用接口。',
        revision: 0, state: 'done', completedStep: 8, result: '报价 900 分',
        execution: { editedFiles: [], totalFiles: 0, checks: [], totalChecks: 0 } }
    ] },
    code: { files: ['shipping.mjs', 'shipping.test.mjs', 'quote.mjs'], totalFiles: 3,
      contents: [{ path: 'shipping.mjs', sha256: 'f'.repeat(64),
        text: 'export const shippingCents = grams => 600 + Math.ceil(Math.max(0, grams - 1000) / 500) * 200' }],
      search: { query: 'shippingCents', matches: [{ path: 'quote.mjs', line: 2, text: 'const fee = shippingCents(grams)' }] } },
    lastCommand: { ...build, output: 'build failed', finishedAt: '2026-12-29T00:00:00Z' },
    lastRealTest: { ...checked, output: 'boundary passed', finishedAt: '2026-12-29T00:00:01Z' }
  }
  const messages = [system, handoff(input)]
  const original = structuredClone(messages)
  const packed = fitContext(messages, 1024, [summary])
  const sent = JSON.parse(packed.messages.at(-1).content)
  assert.ok(packed.tokens <= 1024)
  assert.equal(packed.tokens, estimateTokens(packed.messages))
  for (const key of ['title', 'criteria', 'notes', 'code', 'lastCommand', 'lastRealTest']) assert.deepEqual(sent[key], input[key])
  for (const [index, task] of sent.plan.tasks.entries()) {
    for (const key of ['id', 'title', 'description', 'revision', 'state', 'completedStep', 'execution']) {
      assert.deepEqual(task[key], input.plan.tasks[index][key])
    }
  }
  const first = sent.plan.tasks[0]
  assert.equal(first.evidenceTruncated, true)
  assert.ok(first.evidence.length < input.plan.tasks[0].evidence.length && first.evidence.isWellFormed())
  assert.equal(first.result, undefined)
  assert.equal(first.summary, summary)
  assert.equal(sent.plan.tasks[1].result, input.plan.tasks[1].result)
  assert.ok(!Object.hasOwn(sent.plan.tasks[1], 'evidence'))
  assert.deepEqual(messages, original)
})

test('重新规划时均衡精简新旧任务摘要，保持任务约定、执行记录和当前材料完整', () => {
  const summary = '🧪'.repeat(1001)
  const previous = [
    { title: '旧计费任务', description: '金额使用分', revision: 0, state: 'done', summary },
    { id: 'quote', cycle: 1, title: '核对报价', description: '保留单参数报价', revision: 2,
      state: 'done', completedStep: 6, summary,
      execution: { editedFiles: ['quote.mjs'], totalFiles: 1, totalChecks: 1,
        checks: [{ id: 'build', step: 5, purpose: 'tool', passed: false, exitCode: 1 }] } },
    { title: '已查调用方', state: 'done', description: '检查调用点', revision: 0, summary: '通过' },
    { title: '未完成项', state: 'pending', description: '检查空订单', revision: 1 }
  ]
  const input = { title: '修正运费', criteria: '通过验收', notes: [{ text: '增加包邮条件' }],
    plan: { stage: 'planning', cycle: 2, previous },
    lastProgress: { summary: '已确认旧报价', next: '核对新要求' }, recentProgress: [{ summary: '当前进展' }],
    code: { files: ['quote.mjs'], contents: [{ path: 'quote.mjs', text: 'export const fee = 600' }],
      checks: [{ id: 'build', output: 'build failed', passed: false, exitCode: 1 }] } }
  const messages = [system, handoff(input)]
  const original = structuredClone(messages)
  assert.deepEqual(fitContext(messages, estimateTokens(messages)).messages, original)
  const packed = fitContext(messages, 1024)
  const sent = JSON.parse(packed.messages.at(-1).content)
  assert.ok(packed.tokens <= 1024)
  assert.equal(packed.tokens, estimateTokens(packed.messages))
  const retained = sent.plan.previous[0].summary
  assert.ok(retained && retained.length < summary.length && retained.isWellFormed() && summary.startsWith(retained))
  const expected = structuredClone(input)
  for (const task of expected.plan.previous.slice(0, 2)) Object.assign(task, { summary: retained, summaryTruncated: true })
  assert.deepEqual(sent, expected)
  assert.deepEqual(messages, original)
})

test('重新规划时旧任务完整要求放不下则停止，调高预算后恢复原摘要', () => {
  const previous = ['报价', '结算'].map(title => ({ title, state: 'done', revision: 1,
    description: '保留完整接口和验收要求。'.repeat(100), summary: '已验收'.repeat(1000) }))
  const messages = [system, handoff({ plan: { stage: 'planning', cycle: 2, previous } })]
  const original = structuredClone(messages)
  assert.throws(() => fitContext(messages, 1024), error => {
    assert.equal(error.code, 'CONTEXT_BUDGET')
    assert.equal(disposition(error), 'stop')
    return true
  })
  assert.deepEqual(fitContext(messages, 16000).messages, original)
  assert.deepEqual(messages, original)
})

test('完整子任务要求超过预算时明确停止，保留原输入供调高预算后继续', () => {
  const description = '保留报价与结算接口，只修改运费计算，空订单和重排均须按约定验收。'.repeat(60)
  const input = { title: '修正运费', notes: [{ text: '金额使用分' }], plan: { stage: 'summarizing', tasks: [
    { id: 'shipping', title: '统一计费', description, revision: 3, state: 'done',
      result: '旧成果'.repeat(300), evidence: '旧依据'.repeat(300),
      execution: { editedFiles: ['shipping.mjs'], totalFiles: 1,
        checks: [{ id: 'tested', step: 6, purpose: 'model', passed: true, exitCode: 0 }], totalChecks: 1 } }
  ] } }
  const messages = [system, handoff(input)]
  const original = structuredClone(messages)
  assert.throws(() => fitContext(messages, 512, ['已检查运费']), error => {
    assert.equal(error.code, 'CONTEXT_BUDGET')
    assert.match(error.message, /512.*提高/)
    return true
  })
  assert.deepEqual(messages, original)
  const resumed = fitContext(messages, 8192, ['已检查运费'])
  assert.deepEqual(resumed.messages, original)
  assert.equal(JSON.parse(resumed.messages.at(-1).content).plan.tasks[0].description, description)
})

test('源码合计超预算时按完整行交接，保留小文件、重复路径的区间、整文件摘要和报告', () => {
  const line = 'const 价格 = "🧪"\t// C:\\报价\r\n'
  const source = { path: 'src/price.mjs', text: line.repeat(360) + '// 末行', sha256: 'a'.repeat(64) }
  const range = { ...source, startLine: 41, endLine: 340, totalLines: 361, text: line.repeat(300) }
  const small = { path: 'main.mjs', sha256: 'b'.repeat(64), text: 'start()\n' }
  const rules = { path: 'src/AGENTS.md', sha256: 'c'.repeat(64), text: '金额单位为分。\n'.repeat(18) }
  const input = { title: '核对报价', notes: [{ text: '保持精度' }], criteria: '总额一致',
    code: { contents: [source, small, range, rules], checks: [{ id: 'last', exitCode: 1, output: 'price mismatch' }] } }
  const messages = [system, handoff(input)]
  const before = structuredClone(messages)
  const packed = fitContext(messages, 1600)
  assert.ok(packed.tokens <= 1600)
  assert.equal(packed.tokens, estimateTokens(packed.messages))
  const sent = JSON.parse(packed.messages.at(-1).content)
  const [whole, kept, excerpt, instructions] = sent.code.contents
  for (const [file, start, end] of [[whole, 1, 361], [excerpt, 41, 340]]) {
    assert.equal(file.truncated, true)
    assert.equal(file.startLine, start)
    assert.ok(file.endLine >= start && file.endLine < end)
    assert.equal(file.nextStartLine, file.endLine + 1)
    assert.equal(file.requestedEndLine, end)
    assert.equal(file.totalLines, 361)
    assert.equal(file.sha256, source.sha256)
    assert.equal(file.text, line.repeat(file.nextStartLine - start))
  }
  assert.deepEqual(kept, small)
  assert.deepEqual(instructions, rules)
  assert.deepEqual(sent.notes, input.notes)
  assert.equal(sent.criteria, input.criteria)
  assert.equal(sent.code.checks[0].id, 'last')
  assert.equal(sent.code.checks[0].exitCode, 1)
  assert.deepEqual(messages, before)
  assert.deepEqual(fitContext(messages, estimateTokens(messages)).messages, before)
})

test('源码首行放不下时标明待补读，复核只能引用实际送达的原文', () => {
  const path = '价目.mjs'
  const file = { path, sha256: 'd'.repeat(64), text: '测'.repeat(3000) + '\nsecond()\n' }
  const changes = { files: [path], references: [], truncated: true, diff: '' }
  const messages = [system, handoff({ code: { contents: [file], files: [] }, quality: { changes } })]
  const sent = JSON.parse(fitContext(messages, 512).messages.at(-1).content)
  assert.deepEqual(sent.code.contents[0], { ...file, text: null, truncated: true,
    startLine: 1, endLine: 0, nextStartLine: 1, requestedEndLine: 2, totalLines: 2 })
  const review = { verdict: 'pass', paths: [path], scenario: '查看第二行', expected: 'second()', actual: 'second()', impact: '调用正常' }
  const check = input => readVerdict(JSON.stringify({ review }), progress('done', '核对价格', '通过'), [path],
    { checkpoints: [], quality: { candidateStep: 0 } }, input)
  assert.throws(() => check(sent), /变更原文/)
  sent.code.contents = [{ ...file, text: 'second()\n', startLine: 2, endLine: 2, totalLines: 2 }]
  assert.deepEqual(check(sent), review)
})

test('根目录和子目录的项目规则超预算时保留原文并停止派发', () => {
  for (const path of ['AGENTS.md', 'src/Agents.md']) {
    const rules = { path, text: '规则\n'.repeat(900), sha256: 'a'.repeat(64) }
    const messages = [system, handoff({ code: { contents: [rules] } })]
    assert.throws(() => fitContext(messages, 512), { code: 'CONTEXT_BUDGET' })
    assert.deepEqual(JSON.parse(messages.at(-1).content).code.contents, [rules])
  }
})

test('必要文件本身超出预算时等待人调整，避免无限换会话或截断后发送', () => {
  const messages = [system, handoff({ code: { contents: [{ path: 'calc.mjs', text: 'a'.repeat(3000) }] } })]
  assert.throws(() => fitContext(messages, 512), error => {
    assert.equal(error.code, 'CONTEXT_BUDGET')
    assert.equal(disposition(error), 'stop')
    assert.match(error.message, /512.*提高/)
    return true
  })
  assert.deepEqual(fitContext(messages, 4096).messages, messages)
})

test('Chat 仅在成功返回有效用量时调用回调，缺失和错误用量留给本地估算', async t => {
  const connection = { name: 'fixture-chat', baseUrl: 'http://127.0.0.1:1/v1', key: sampleKey }
  const signal = new AbortController().signal
  const measured = []
  const onUsage = tokens => measured.push(tokens)
  const choice = { finish_reason: 'stop', message: { content: '结果' } }
  const data = { choices: [choice] }
  t.mock.method(globalThis, 'fetch', async () => Response.json(data))
  for (const tokens of [undefined, 0, -1, 0.5, '43', 1244]) {
    data.usage = tokens === undefined ? undefined : { total_tokens: tokens }
    assert.equal(await chatCompletion(connection, [system], signal, onUsage), '结果')
  }
  assert.equal(await chatCompletion(connection, [system], signal), '结果')
  choice.finish_reason = 'length'
  await assert.rejects(chatCompletion(connection, [system], signal, onUsage), { code: 'INVALID_PROGRESS' })
  assert.deepEqual(measured, [1244])
})

test('Chat 空白和缺少正文没有答复，非空截断仍标记答复，旧双参用量回调只收到成功用量', async t => {
  const connection = { name: 'fixture-chat', baseUrl: 'http://127.0.0.1:1/v1', key: sampleKey }
  const signal = new AbortController().signal
  const choice = { finish_reason: 'stop', message: {} }
  const data = { choices: [choice], usage: { total_tokens: 700 } }
  const measured = []
  const onUsage = (count, receipt) => measured.push([count, receipt])
  t.mock.method(globalThis, 'fetch', async () => Response.json(data))
  for (const content of ['', ' \n ', undefined, null, [], {}]) {
    choice.message.content = content
    await assert.rejects(chatCompletion(connection, [system], signal, onUsage), {
      code: 'INVALID_PROGRESS', answered: false
    })
  }
  choice.finish_reason = 'length'
  choice.message.content = ' \n '
  await assert.rejects(chatCompletion(connection, [system], signal, onUsage), { answered: false })
  choice.message.content = '非空但已截断的答复'
  await assert.rejects(chatCompletion(connection, [system], signal, onUsage), { answered: true })
  assert.deepEqual(measured, [])
  choice.finish_reason = 'stop'
  assert.equal(await chatCompletion(connection, [system], signal, onUsage), choice.message.content)
  assert.deepEqual(measured, [[700, undefined]])
})

test('Codex 取最近一次上下文用量，续接线程不把跨轮总量当作本轮上下文', () => {
  const last = { totalTokens: 123, cachedInputTokens: 20 }, total = { totalTokens: 456 }
  assert.equal(codexTokenCount({ last, total }), 123)
  assert.equal(codexTokenCount({ total }), 456)
  assert.equal(codexTokenCount({ total }, true), undefined)
  assert.equal(codexTokenCount({ last, total }, true), 123)
  assert.equal(codexTokenCount({ last: { totalTokens: 0 }, total }), 456)
  assert.equal(codexTokenCount({ total: { totalTokens: -1 } }), undefined)
  assert.equal(codexTokenCount(null), undefined)
})

test('Codex 续接累计用量未前进时拒绝旧量，相同有效用量、仅last和旧双参接口保持兼容', () => {
  const last = { totalTokens: 10000 }
  assert.equal(codexTokenCount({ last, total: { totalTokens: 20000 } }, true, 10000), 10000)
  for (const totalTokens of [10000, 9999, 0]) {
    assert.equal(codexTokenCount({ last, total: { totalTokens } }, true, 10000), undefined)
  }
  assert.equal(codexTokenCount({ last }, true, 10000), 10000)
  assert.equal(codexTokenCount({ last, total: { totalTokens: '20000' } }, true, 10000), 10000)
  assert.equal(codexTokenCount({ last, total: { totalTokens: 10000 } }, true), 10000)
  assert.equal(codexTokenCount({ total: { totalTokens: 10000 } }, false, 10000), 10000)
  for (const totalTokens of [undefined, 0, -1, 0.5, '10000', Number.MAX_SAFE_INTEGER + 1, NaN, Infinity]) {
    assert.equal(codexTokenCount({ last: { totalTokens }, total: { totalTokens: 20000 } }, true, 10000), undefined)
  }
})

test('旧版普通对话重启后按重放估算和服务用量分别换段，保留原答复和两次追问', async t => {
  const answer = '订单核对'.repeat(300)
  const limit = 2400
  const f = await service(t, (res, call, n) => {
    if (n === 1) return reply(res, progress('done', '已逐条核对', answer))
    if (n === 2) {
      const content = JSON.stringify(progress('done', '整理完成', '共有两类订单'))
      return res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content } }], usage: { total_tokens: limit } }))
    }
    reply(res, progress('done', '已列出两类', '批发和零售'))
  })
  const first = await f.submit('核对订单')
  const initial = await f.state(first.id, 'completed')
  assert.equal(initial.contextTokens, 244000)
  assert.ok(initial.session.estimated && initial.session.tokens < limit)
  await f.stop()
  // An ordinary schema 2 conversation predates both the guard and per-response usage.
  delete initial.contextTokens
  delete initial.checkpoints[0].usage
  delete initial.session.tokens
  delete initial.session.estimated
  delete initial.session.overhead
  writeFileSync(f.file, JSON.stringify({ schema: 2, goals: [initial] }))
  await f.run('start')
  await f.run('guards', first.id, '--context-tokens', String(limit))
  await f.run('message', first.id, '共有几类？')
  const second = await f.state(first.id, 'completed')
  assert.equal(second.session.tokens, limit)
  assert.equal(second.session.estimated, false)
  assert.equal(second.checkpoints[1].usage.tokens, limit)
  await f.run('message', first.id, '把类别列出来。')
  const done = await f.state(first.id, 'completed')
  assert.equal(done.rounds, 100)
  assert.equal(done.session.estimated, true)
  assert.deepEqual(done.checkpoints[0], initial.checkpoints[0])
  assert.equal(f.requests.length, 3)
  const inputs = f.requests.map(request => request.input)
  assert.ok(inputs.every(input => !input.plan && input.goalId === first.id))
  assert.deepEqual(inputs.map(input => input.session.number), [1, 2, 3])
  assert.equal(new Set(inputs.map(input => input.session.id)).size, 3)
  assert.ok(inputs.slice(1).every(input => input.session.reason.includes('上下文')))
  assert.ok(f.requests.every(request => request.messages.length === 2 && estimateTokens(request.messages) <= limit))
  assert.equal(inputs[1].lastProgress.answer, answer)
  assert.equal(inputs[2].lastProgress.answer, '共有两类订单')
  assert.deepEqual(inputs[2].notes.map(note => note.text), ['共有几类？', '把类别列出来。'])
})

test('普通对话必要输入超限时不发请求，非法设置不落盘，调高守护后原目标可继续', async t => {
  const f = await service(t, res => reply(res, progress('done', '已处理完整需求', '核对完成')))
  const title = '交接要求'.repeat(450)
  const goal = await f.submit(title, '--context-tokens', '1200', '--retries', 'forever')
  const blocked = await f.state(goal.id, 'blocked')
  assert.deepEqual(blocked.errors.map(error => [error.code, error.action]), [['CONTEXT_BUDGET', 'stop']])
  assert.equal(blocked.inFlight, null)
  assert.equal(blocked.session.turns, 0)
  assert.equal(blocked.checkpoints.length, 0)
  const saved = readFileSync(f.file)
  await assert.rejects(f.submit('非法上限', '--context-tokens', 'abc'), { code: 1, stderr: /上下文/ })
  await assert.rejects(f.run('guards', goal.id), { code: 1, stderr: /指定/ })
  for (const invalid of ['0', '1.5', '10000001']) {
    await assert.rejects(f.run('guards', goal.id, '--rounds', '2', '--context-tokens', invalid), { code: 1, stderr: /上下文/ })
  }
  assert.deepEqual(readFileSync(f.file), saved)
  // The local budget error itself must not increase the size needed to resume.
  const required = blocked.errors[0].message.match(/(\d+) 个 token/)[1]
  const changed = await f.run('guards', goal.id, '--context-tokens', required)
  assert.equal(changed.contextTokens, Number(required))
  assert.equal(changed.rounds, blocked.rounds)
  assert.equal(changed.state, 'blocked')
  assert.equal(f.requests.length, 0)
  await f.run('resume', goal.id)
  const done = await f.state(goal.id, 'completed')
  assert.equal(f.requests.length, 1)
  assert.equal(f.requests[0].input.title, title)
  assert.equal(f.requests[0].input.goalId, goal.id)
  assert.deepEqual(f.requests[0].input.recentErrors, [])
  assert.equal(done.session.id, blocked.session.id)
  assert.equal(done.session.turns, 1)
  assert.deepEqual(done.errors, blocked.errors)
})

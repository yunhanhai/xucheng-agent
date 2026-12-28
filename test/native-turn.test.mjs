import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import test from 'node:test'

// Exercise the installed app-server against a local Responses stream, without a Magpie account.
test('Codex 同段复用原生线程，换段使用新线程，缺失或错位时只重建已确认的历史', async t => {
  const root = join(import.meta.dirname, '..', 'scratch')
  mkdirSync(root, { recursive: true })
  const home = mkdtempSync(join(root, 'native-turn-'))
  const old = process.env.XUCHENG_AGENT_HOME
  process.env.XUCHENG_AGENT_HOME = home
  const { codexTurn } = await import('../src/magpie.mjs')
  if (old == null) delete process.env.XUCHENG_AGENT_HOME
  else process.env.XUCHENG_AGENT_HOME = old
  const calls = []
  const server = createServer(async (req, res) => {
    if (req.url !== '/v1/responses') return res.writeHead(404).end()
    let body = ''
    req.setEncoding('utf8')
    for await (const chunk of req) body += chunk
    const { input } = JSON.parse(body)
    calls.push(input.filter(item => item.role === 'user' && JSON.stringify(item.content).includes('核对订单')))
    const id = 'order-' + calls.length
    const text = JSON.stringify({ status: 'working', summary: '已核对订单 ' + id, next: '核对剩余明细' })
    const item = { type: 'message', id: 'msg-' + id, role: 'assistant', phase: 'final_answer',
      content: [{ type: 'output_text', text, annotations: [] }], status: 'completed' }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    function event(type, data) {
      res.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...data }) + '\n\n')
    }
    event('response.created', { response: { id, status: 'in_progress' } })
    event('response.output_item.added', { output_index: 0, item: { ...item, status: 'in_progress', content: [] } })
    event('response.output_text.delta', { output_index: 0, content_index: 0, item_id: item.id, delta: text })
    event('response.output_item.done', { output_index: 0, item })
    event('response.completed', { response: { id, status: 'completed', output: [item],
      usage: { input_tokens: 600, output_tokens: 100, total_tokens: 700 } } })
    res.end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
    rmSync(home, { recursive: true, maxRetries: 5 })
  })
  const connection = { baseUrl: 'http://127.0.0.1:' + server.address().port + '/v1', name: 'fixture/code' }
  const history = [{ role: 'system', content: '核对明细，按 JSON 输出状态。' }]
  const runs = []
  let sent = 0
  async function run(n, previous) {
    history.push({ role: 'user', content: '核对订单第 ' + n + ' 笔的结算金额。' })
    const answer = await codexTurn(connection, 'loopback-only', history, AbortSignal.timeout(20000), (count, receipt) => {
      assert.equal(count, 700)
      runs.push(receipt)
    }, { previous, onDispatch: () => { sent++ }, coding: true })
    assert.equal(JSON.parse(answer).summary, '已核对订单 order-' + n)
    history.push({ role: 'assistant', content: answer })
  }
  try { await run(1) } catch (error) {
    if (/找不到 codex\.exe/.test(error.message)) return t.skip('需要安装 Windows Codex CLI')
    throw error
  }
  await run(2, runs[0])
  history.splice(1)
  await run(3)
  await run(4, runs[2])
  await run(5, runs[2]) // Native thread contains a newer answer than the supplied receipt.
  await run(6, { ...runs[4], threadId: randomUUID() })
  await run(7, runs[5])
  assert.equal(sent, 7)
  assert.deepEqual(calls.map(items => items.length), [1, 2, 1, 2, 1, 1, 2])
  assert.deepEqual(runs.map(run => run.mode), ['started', 'resumed', 'started', 'resumed', 'rebuilt', 'rebuilt', 'resumed'])
  assert.equal(runs[0].threadId, runs[1].threadId)
  assert.equal(runs[2].threadId, runs[3].threadId)
  assert.equal(runs[5].threadId, runs[6].threadId)
  assert.equal(new Set(runs.map(run => run.threadId)).size, 4)
  assert.equal(new Set(runs.map(run => run.turnId)).size, 7)
  assert.doesNotMatch(JSON.stringify(calls[2]), /第 2 笔/)
  assert.match(JSON.stringify(calls[4]), /第 4 笔/)
  assert.match(JSON.stringify(calls[5]), /第 5 笔/)
})

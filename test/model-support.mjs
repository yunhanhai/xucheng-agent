import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { fixture, until } from './support.mjs'

export const sampleKey = 'local-test-credential'
export const criteria = '按用户要求交付可读文本'

export function progress(status, summary, answer) {
  return { status, summary, next: status === 'done' ? '' : '继续核对', evidence: '本轮文本', answer }
}

export function reply(res, value) {
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(value) } }] }))
}

export function problem(res, status, code, message, delay) {
  if (delay !== undefined) res.setHeader('Retry-After', delay)
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ error: { code, message } }))
}

export async function service(t, respond, environment = {}) {
  const requests = []
  let protocolError
  const server = createServer(async (req, res) => {
    try {
      assert.equal(req.method, 'POST')
      assert.equal(req.url, '/v1/chat/completions')
      assert.equal(req.headers.authorization, 'Bearer ' + sampleKey)
      let text = ''
      req.setEncoding('utf8')
      for await (const part of req) text += part
      const body = JSON.parse(text)
      assert.equal(body.model, 'fixture-chat')
      assert.deepEqual(body.response_format, { type: 'json_object' })
      const input = JSON.parse(body.messages.at(-1).content)
      const call = { at: Date.now(), messages: body.messages, input }
      requests.push(call)
      respond(res, call, requests.length)
    } catch (error) {
      protocolError = error
      res.destroy()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const f = fixture(t, {
    XUCHENG_MODEL_BASE_URL: 'http://127.0.0.1:' + server.address().port + '/v1',
    XUCHENG_MODEL_API_KEY: sampleKey, DEEPSEEK_API_KEY: '', XUCHENG_MODEL: 'fixture-chat', ...environment
  })
  t.after(async () => {
    const closed = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await closed
    if (protocolError) throw protocolError
  })
  const info = await f.run('start')
  function submit(title, ...args) {
    return f.run('submit', title, '--criteria', criteria, '--executor', 'model', ...args)
  }
  async function state(id, expected) {
    try { return await until(expected, () => {
      const goal = f.onDisk(id)
      if (protocolError) throw protocolError
      if (['blocked', 'completed'].includes(goal.state) && goal.state !== expected) {
        assert.fail('等待 ' + expected + ' 时目标进入 ' + goal.state + '：' + JSON.stringify(goal.errors.at(-1)))
      }
      if (goal.errors.length > 3) assert.fail('模型目标持续失败：' + JSON.stringify(goal))
      return goal.state === expected && goal
    }) } catch (error) {
      const current = f.onDisk(id)
      error.message += '；实际状态 ' + JSON.stringify({ state: current.state, inFlight: current.inFlight, errors: current.errors, requests: requests.length })
      throw error
    }
  }
  return { ...f, requests, submit, state, pid: info.pid }
}

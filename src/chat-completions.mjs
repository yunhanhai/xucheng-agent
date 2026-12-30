import { retryAfterAt } from './model-policy.mjs'
import { directModel } from './magpie.mjs'

const official = 'https://api.deepseek.com'

export function modelConfig(env = process.env) {
  let base
  try { base = new URL(env.XUCHENG_MODEL_BASE_URL || official) } catch { throw new Error('模型 API 基址无效。') }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)
  if (!(base.protocol === 'https:' || (local && base.protocol === 'http:')) ||
      base.username || base.password || base.search || base.hash) throw new Error('模型基址须为 HTTPS 或本机 HTTP，不可含凭据、查询参数或片段。')
  const transport = env.XUCHENG_MODEL_TRANSPORT || 'chat'
  const baseUrl = base.href.replace(/\/+$/, '')
  if (transport === 'magpie') {
    const name = env.XUCHENG_MODEL?.trim()
    if (!local || baseUrl !== base.origin + '/v1') throw new Error('请使用本机 Magpie 网关的 /v1 地址。')
    if (!directModel(name)) throw new Error('请指定单个 Magpie 供应商和模型全名。')
    return { baseUrl, name, transport }
  }
  if (transport !== 'chat') throw new Error('模型连接方式须为 chat 或 magpie。')
  const name = (env.XUCHENG_MODEL || 'deepseek-v4-flash').trim()
  if (!name) throw new Error('模型名称不能为空。')
  return { baseUrl, name }
}

export function connectionFor(goal, env = process.env) {
  const current = modelConfig(env)
  if (current.baseUrl !== goal.model.baseUrl || current.transport !== goal.model.transport) {
    throw new Error('后台当前模型基址或连接方式与此目标不同，请核对配置后继续。')
  }
  if (current.transport === 'magpie') {
    if (current.name !== goal.model.name) throw new Error('请在 Magpie 设置中选回此对话的模型：' + goal.model.name)
    return current
  }
  const key = env.XUCHENG_MODEL_API_KEY ||
    (new URL(goal.model.baseUrl).origin === official && env.DEEPSEEK_API_KEY)
  if (!key) throw new Error('后台缺少模型 API 密钥。设置启动环境后重启后台并继续目标。')
  return { ...goal.model, key }
}

function scrub(text, key) {
  return String(text ?? '').replaceAll(key, '[已隐藏]').replace(/(Bearer\s+|\bsk-)[\w.-]{8,}/gi, '$1••••').slice(0, 1600)
}

// The adapter makes one stateless request. The daemon owns the conversation and retry policy.
export async function chatCompletion(connection, messages, signal, onUsage, { onDispatch } = {}) {
  const deadline = AbortSignal.timeout(120000)
  let response, body
  signal.throwIfAborted()
  onDispatch?.()
  try {
    response = await fetch(connection.baseUrl + '/chat/completions', {
      method: 'POST', redirect: 'manual', signal: AbortSignal.any([signal, deadline]),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + connection.key },
      body: JSON.stringify({ model: connection.name, messages, response_format: { type: 'json_object' }, stream: false })
    })
    body = await response.text()
  } catch {
    signal.throwIfAborted()
    throw Object.assign(new Error(deadline.aborted ? '模型请求超时。' : '连接模型服务失败。'), {
      code: deadline.aborted ? 'TIMEOUT' : 'TRANSPORT',
      status: response?.status, notBefore: retryAfterAt(response?.headers.get('retry-after'))
    })
  }
  let data
  try { data = JSON.parse(body) } catch { /* Providers can return plain text or HTML errors. */ }
  if (!response.ok) {
    const detail = data?.error
    const message = scrub(detail?.message || (typeof detail === 'string' && detail) || body, connection.key)
    throw Object.assign(new Error('HTTP ' + response.status + ' ' + message), {
      status: response.status, code: scrub(detail?.code, connection.key), type: scrub(detail?.type, connection.key),
      notBefore: retryAfterAt(response.headers.get('retry-after'))
    })
  }
  const choice = data?.choices?.[0]
  const content = choice?.message?.content
  const answered = typeof content === 'string' && Boolean(content.trim())
  if (choice?.finish_reason !== 'stop' || !answered) {
    throw Object.assign(new Error('模型响应不完整或缺少可读取的文本。'), {
      code: 'INVALID_PROGRESS', answered
    })
  }
  const tokens = data.usage?.total_tokens
  if (Number.isSafeInteger(tokens) && tokens > 0) onUsage?.(tokens)
  return content
}

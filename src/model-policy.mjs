// Error classification and backoff adapted from Xucheng Desk (MIT, see LICENSES/xucheng-desk.txt).
export function disposition(error) {
  const { status, code, message } = error
  // Local validation messages can contain arbitrary project and file names.
  const fromProvider = status != null || error.fromProvider === true
  const detail = [code, error.type, fromProvider ? message : ''].join(' ')
  if ([401, 402, 403].includes(status) ||
      /^(?:AUTH|QUOTA|QUOTA_EXCEEDED|BILLING_HARD_LIMIT_REACHED)$/i.test(code) ||
      /insufficient[_ ](?:quota|balance|credit)|billing|account[_ ]quota|daily[_ ](?:quota|limit)|余额不足|账户配额|每日限额/i.test(detail)) return 'stop'
  if (/context_(?:window|length)_exceeded|conversation_limit|session_turn_limit|max_conversation_turns|(?:start|open|create) (?:a |another )?new (?:chat|conversation|session)|(?:conversation|session).{0,40}(?:turn|message) limit|maximum context length|context (?:window|length).{0,24}(?:exceeded|too (?:long|large)|full)|(?:会话|对话).{0,12}(?:轮数|轮次).{0,10}(?:上限|限制)|上下文.{0,10}(?:耗尽|过长)/i.test(detail)) return 'rotate'
  if (!fromProvider && ['INVALID_PROGRESS', 'NO_PROGRESS'].includes(code)) return 'retry'
  if ([408, 429, 500, 502, 503, 504].includes(status) || ['TRANSPORT', 'TIMEOUT'].includes(code)) return 'retry'
  return 'stop'
}

export function retryAfterAt(header, now = Date.now()) {
  if (!header?.trim()) return 0
  const value = header.trim()
  if (/^\d+(?:\.\d+)?$/.test(value)) {
    return Math.min(8640000000000000, now + Math.ceil(Number(value) * 1000))
  }
  if (!/[a-z]/i.test(value)) return 0
  const date = Date.parse(value)
  return Number.isFinite(date) ? Math.max(0, date) : 0
}

export function retryTime(error, failures, now = Date.now()) {
  const backoff = Math.min(60000, 1000 * 2 ** Math.min(6, failures - 1))
  return Math.max(now + backoff, error.notBefore || 0)
}

export function readProgress(content) {
  let data
  try { data = JSON.parse(content) } catch { /* A malformed answer consumes the same retry budget. */ }
  if (!['working', 'done', 'blocked'].includes(data?.status) ||
      typeof data.summary !== 'string' || !data.summary.trim() ||
      (data.status !== 'done' && (typeof data.next !== 'string' || !data.next.trim())) ||
      (data.status === 'done' && (typeof data.answer !== 'string' || !data.answer.trim()))) {
    throw Object.assign(new Error('模型须返回有效进度，working/blocked 需要下一步，done 需要非空文本成果。'), {
      code: 'INVALID_PROGRESS', answered: true
    })
  }
  let evidence = data.evidence
  if (Array.isArray(evidence) && evidence.every(item => typeof item === 'string')) {
    evidence = evidence.map(item => item.trim()).filter(Boolean).join('\n')
  }
  return {
    status: data.status, summary: data.summary.trim().slice(0, 6000),
    next: typeof data.next === 'string' ? data.next.trim().slice(0, 2400) : '',
    evidence: typeof evidence === 'string' ? evidence.trim().slice(0, 3000) : '',
    ...(data.status === 'done' && { answer: data.answer.trim() })
  }
}

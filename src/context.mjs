// A local estimate for text and message framing. Adapters report measured usage when available.
export function estimateTokens(messages) {
  let tokens = 0
  for (const { content } of messages) tokens += 4 + Math.ceil(Buffer.byteLength(content) / 3)
  return tokens
}

export function fitContext(messages, limit, taskSummaries = []) {
  let tokens = estimateTokens(messages)
  if (tokens <= limit) return { messages, tokens }

  // Compact the outgoing handoff. Original answers and full command reports stay on disk.
  const current = { ...messages.at(-1) }
  const fresh = [messages[0], current]
  tokens = estimateTokens(fresh)
  if (tokens <= limit) return { messages: fresh, tokens }

  const input = JSON.parse(current.content)
  if (input.lastProgress?.summary && input.recentProgress?.length) input.recentProgress = []
  if (input.recentErrors?.length) {
    input.recentErrors = input.recentErrors.filter((error, index, errors) =>
      error.action === 'interrupted' || error.action === 'reconciled' || index === errors.length - 1)
  }
  current.content = JSON.stringify(input)
  tokens = estimateTokens(fresh)
  if (tokens <= limit) return { messages: fresh, tokens }

  // Search hits are discovery aids. Keep file locations ahead of snippets and retain the precise report.
  const search = input.code?.search
  if (search?.matches?.length) {
    search.truncated = true
    for (const hit of search.matches) delete hit.text
    do {
      current.content = JSON.stringify(input)
      tokens = estimateTokens(fresh)
      if (tokens <= limit) return { messages: fresh, tokens }
      search.matches.length = Math.floor(search.matches.length / 2)
    } while (search.matches.length)
  }

  // Retain the latest reply if possible. Its cumulative summary and next action always carry over.
  if (input.lastProgress?.summary) {
    delete input.lastProgress.answer
    delete input.lastProgress.evidence
  }

  // Keep the report ID and outcome. If space permits, include the diagnostic tail.
  const report = input.lastRealTest
  const output = report?.output
  if (output) report.output = ''
  current.content = JSON.stringify(input)
  tokens = estimateTokens(fresh)
  // Prefer full results from the most recent tasks. Never shorten the current assignment or user edits.
  for (const [index, summary] of taskSummaries.entries()) {
    if (tokens <= limit) break
    if (!summary) continue
    const task = input.plan.tasks[index]
    if (Buffer.byteLength(JSON.stringify(summary)) + 1 >= Buffer.byteLength(JSON.stringify(task.result))) continue
    delete task.result
    task.summary = summary
    current.content = JSON.stringify(input)
    tokens = estimateTokens(fresh)
  }
  if (tokens > limit) {
    const message = `本轮必要输入估算为 ${tokens} 个 token，超过当前预算 ${limit}。请提高上下文上限后继续。`
    throw Object.assign(new Error(message), { code: 'CONTEXT_BUDGET' })
  }
  if (output) {
    const remaining = (limit - tokens) * 3
    report.output = output
    // Measure escaped text exactly as sent, including newlines and quotes in command output.
    while (Buffer.byteLength(JSON.stringify(report.output)) - 2 > remaining) {
      const keep = Math.floor(report.output.length / 2)
      report.output = keep > 1 ? '…' + report.output.slice(-keep).toWellFormed() : ''
    }
    current.content = JSON.stringify(input)
    tokens = estimateTokens(fresh)
  }
  return { messages: fresh, tokens }
}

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
  const measure = () => {
    current.content = JSON.stringify(input)
    return estimateTokens(fresh)
  }
  tokens = measure()
  for (const task of input.plan?.tasks || []) {
    while (tokens > limit && task.evidence?.length) {
      task.evidenceTruncated = true
      task.evidence = task.evidence.slice(0, Math.floor(task.evidence.length / 2)).toWellFormed()
      tokens = measure()
    }
  }
  for (const [index, summary] of taskSummaries.entries()) {
    if (tokens <= limit) break
    if (!summary) continue
    const task = input.plan.tasks[index]
    if (Buffer.byteLength(JSON.stringify(summary)) + 1 >= Buffer.byteLength(JSON.stringify(task.result))) continue
    delete task.result
    task.summary = summary
    tokens = measure()
  }
  // The index can be rediscovered by name. Keep requested source and exact matches first.
  const files = input.code?.files
  while (tokens > limit && files?.length) {
    files.length = Math.floor(files.length / 2)
    tokens = measure()
  }
  if (tokens <= limit) return { messages: fresh, tokens }

  // Search hits are discovery aids. Keep file locations ahead of snippets and retain the precise report.
  const search = input.code?.search
  if (search?.matches?.length) {
    search.truncated = true
    for (const hit of search.matches) delete hit.text
    tokens = measure()
    while (tokens > limit && search.matches.length > 1) {
      search.matches.length = Math.floor(search.matches.length / 2)
      search.nextOffset = (search.offset ?? 0) + search.matches.length
      tokens = measure()
    }
    if (tokens <= limit) return { messages: fresh, tokens }
  }

  // Retain the latest reply if possible. Its cumulative summary and next action always carry over.
  if (input.lastProgress?.summary) {
    delete input.lastProgress.answer
    delete input.lastProgress.evidence
  }

  // Keep report IDs, outcomes and source locations ahead of long command transcripts.
  const reports = [input.lastCommand, input.lastRealTest].filter(Boolean)
    .sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt))
  if (input.quality?.failedTest) reports.push(input.quality.failedTest)
  const outputs = reports.map(report => report.output)
  for (const report of reports) if (report.output) report.output = ''
  tokens = measure()
  const changes = input.quality?.changes
  // Keep locations and the beginning of the patch. The reviewer can request individual files.
  if (changes && tokens > limit) {
    while (tokens > limit && changes.references.length > 1) {
      changes.referencesTruncated = true
      changes.references.length = Math.floor(changes.references.length / 2)
      tokens = measure()
    }
    while (tokens > limit && changes.diff.length) {
      changes.truncated = true
      changes.diff = changes.diff.slice(0, Math.floor(changes.diff.length / 2)).toWellFormed()
      tokens = measure()
    }
    while (tokens > limit && changes.files.length > 1) {
      changes.truncated = true
      changes.files.length = Math.floor(changes.files.length / 2)
      tokens = measure()
    }
  }
  for (const report of reports.toReversed()) {
    while (tokens > limit && report.diagnostics?.length > 1) {
      report.diagnostics.length = Math.floor(report.diagnostics.length / 2)
      tokens = measure()
    }
  }
  if (tokens > limit) {
    const message = `本轮必要输入估算为 ${tokens} 个 token，超过当前预算 ${limit}。请提高上下文上限后继续。`
    throw Object.assign(new Error(message), { code: 'CONTEXT_BUDGET' })
  }
  for (const [index, report] of reports.entries()) {
    if (!outputs[index]) continue
    const remaining = (limit - tokens) * 3
    report.output = outputs[index]
    // Measure escaped text exactly as sent, including newlines and quotes in command output.
    while (Buffer.byteLength(JSON.stringify(report.output)) - 2 > remaining) {
      const keep = Math.floor(report.output.length / 2)
      report.output = keep > 1 ? '…' + report.output.slice(-keep).toWellFormed() : ''
    }
    tokens = measure()
  }
  return { messages: fresh, tokens }
}

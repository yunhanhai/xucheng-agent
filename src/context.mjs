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
  const measure = () => {
    current.content = JSON.stringify(input)
    return estimateTokens(fresh)
  }
  // Shorten old summaries together before dropping current progress. Keep tiny
  // summaries whose replacement marker would take more space than the text.
  if (input.plan?.stage === 'planning' && input.plan.previous) {
    const summaries = input.plan.previous.filter(task => task.summary &&
      Buffer.byteLength(JSON.stringify(task.summary)) > '"","summaryTruncated":true'.length)
    while (tokens > limit && summaries.some(task => task.summary.length)) {
      for (const task of summaries) {
        const chars = Array.from(task.summary.toWellFormed())
        task.summary = chars.slice(0, Math.floor(chars.length / 2)).join('')
        task.summaryTruncated = true
      }
      tokens = measure()
    }
    if (tokens <= limit) return { messages: fresh, tokens }
  }
  if (input.lastProgress?.summary && input.recentProgress?.length) input.recentProgress = []
  if (input.recentErrors?.length) {
    input.recentErrors = input.recentErrors.filter((error, index, errors) =>
      error.action === 'interrupted' || error.action === 'reconciled' || index === errors.length - 1)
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

  // Keep one complete example of a withdrawn line while compacting other previews.
  const failure = input.quality?.failedTest
  while (tokens > limit && failure?.removedLines?.length > 1) {
    failure.linesTruncated = true
    failure.removedLines.length = Math.floor(failure.removedLines.length / 2)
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
  const requested = (input.code?.checks || []).filter(report => report.output)
  const recent = [input.lastCommand, input.lastRealTest].filter(Boolean)
    .sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt))
  if (input.quality?.failedTest) recent.push(input.quality.failedTest)
  const reports = [...requested, ...recent]
  const outputs = reports.map(report => report.output)
  const truncation = requested.map(report => report.outputTruncated)
  for (const report of reports) if (report.output) report.output = ''
  // Reserve the marker before restoring requested transcripts within the remaining budget.
  for (const report of requested) report.outputTruncated = true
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
  const history = input.code?.checkHistory
  while (tokens > limit && history?.checks?.length > 1) {
    history.checks.length = Math.floor(history.checks.length / 2)
    history.truncated = true
    history.nextBefore = history.checks.at(-1).id
    tokens = measure()
  }
  for (const report of recent.toReversed()) {
    while (tokens > limit && report.diagnostics?.length > 1) {
      report.diagnostics.length = Math.floor(report.diagnostics.length / 2)
      tokens = measure()
    }
  }
  if (tokens > limit && failure?.removedLines?.length) {
    failure.linesTruncated = true
    delete failure.removedLines
    tokens = measure()
  }
  if (tokens > limit) {
    const message = `本轮必要输入估算为 ${tokens} 个 token，超过当前预算 ${limit}。请提高上下文上限后继续。`
    throw Object.assign(new Error(message), { code: 'CONTEXT_BUDGET' })
  }
  for (const [index, report] of reports.entries()) {
    if (!outputs[index]) continue
    // Share space between the requested reports, then fill with the latest command outputs.
    const share = index < requested.length ? requested.length - index : 1
    const remaining = Math.floor((limit - tokens) * 3 / share)
    report.output = outputs[index]
    // Measure escaped text exactly as sent, including newlines and quotes in command output.
    while (Buffer.byteLength(JSON.stringify(report.output)) - 2 > remaining) {
      const keep = Math.floor(report.output.length / 2)
      report.output = keep > 1 ? '…' + report.output.slice(-keep).toWellFormed() : ''
    }
    if (index < requested.length && report.output === outputs[index]) {
      if (truncation[index] === undefined) delete report.outputTruncated
      else report.outputTruncated = truncation[index]
    }
    tokens = measure()
  }
  return { messages: fresh, tokens }
}

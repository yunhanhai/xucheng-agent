export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
export const icon = name => `<svg class="icon" aria-hidden="true"><use href="vendor/lucide.svg#${name}"></use></svg>`
// Show only enough of each path to distinguish projects with the same folder name.
export function projectLabels(paths) {
  const folders = new Map(), counts = new Map(), seen = new Set()
  for (const path of new Set(paths.filter(Boolean))) {
    const parts = path.split(/[\\/]/).filter(Boolean)
    const labels = parts.map((_, i) => parts.slice(-i - 1).join('/'))
    folders.set(path, labels)
    const key = labels.at(-1)?.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    for (const name of labels) {
      const suffix = name.toLowerCase()
      counts.set(suffix, (counts.get(suffix) || 0) + 1)
    }
  }
  return new Map([...folders].map(([path, labels]) => [path, labels.find(name => counts.get(name.toLowerCase()) === 1) || path]))
}

// The daemon lists goals in creation order. Number before filtering or reversing the list.
export function duplicateNumbers(goals) {
  const groups = new Map(), numbers = new Map()
  for (const { id, title, project } of goals) {
    if (!project) continue
    const key = JSON.stringify([project, title.replace(/[ \t\r\n]+/g, ' ')])
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(id)
  }
  for (const ids of groups.values()) {
    if (ids.length > 1) ids.forEach((id, index) => numbers.set(id, index + 1))
  }
  return numbers
}

export const defaultTest = ['git', 'diff', '--check', 'HEAD']
export const commandLabel = argv => JSON.stringify(argv) === JSON.stringify(defaultTest) ? '差异格式检查' : argv.join(' ')

const sourceLocation = item => [item.path, item.line, item.column].filter(Boolean).join(':')

export function compilerLocations(report) {
  if (!report.diagnostics?.length) return ''
  return `<ul class="compiler-locations" aria-label="编译诊断">${report.diagnostics.map(item => {
    const location = sourceLocation(item)
    const label = item.severity === 'error' ? '错误' : '警告'
    return `<li><strong>${label} ${esc(item.code)}</strong> <code>${esc(location)}</code><p>${esc(item.message)}</p></li>`
  }).join('')}</ul>`
}

// Responses are display-only: never navigate to or fetch embedded model content.
const markdown = window.markdownit({ html: false, breaks: true }).disable(['image', 'link', 'autolink'])
const clock = at => new Date(at).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' })
const timestamp = at => `<time datetime="${esc(at)}" title="${esc(new Date(at).toLocaleString('zh-CN'))}">${clock(at)}</time>`

function user(text, at) {
  return `<article class="user-message" aria-label="你"><div class="prose">${esc(text)}</div>${timestamp(at)}</article>`
}

function operation(name, text, tab, extra = '', checkId = '', file = '') {
  const body = icon(name) + `<span>${esc(text)}</span>`
  if (!tab) return `<div class="operation">${body}</div>`
  const link = `<button type="button" class="operation ${extra}" data-action="tab" data-tab="${tab}" data-check="${esc(checkId)}" title="${file ? '打开文件审查' : '打开命令报告'}">${body}${icon('chevron-right')}</button>`
  if (!checkId && !file) return link
  return `<div class="tool-result"><div class="tool-row">${link}
    <button type="button" class="preview-toggle" data-action="preview" ${file ? `data-path="${esc(file)}"` : `data-check="${esc(checkId)}"`} aria-expanded="false">${file ? '当前差异' : '命令输出'}${icon('chevron-down')}</button></div>
    <div class="tool-preview" hidden></div></div>`
}

export function diffLines(text) {
  return esc(text).split('\n').map(line => `<span class="${line.startsWith('+') ? 'add' : line.startsWith('-') ? 'minus' : line.startsWith('@@') ? 'hunk' : ''}">${line}</span>`).join('')
}

export function closePreview(toggle) {
  toggle.setAttribute('aria-expanded', 'false')
  const box = toggle.closest('.tool-result').querySelector('.tool-preview')
  box.hidden = true
  box.replaceChildren()
}

// The daemon admits one review per project. Skip obsolete selections while a read is in flight.
const diffReads = new Map()
export async function readDiff({ id, project }, files, current) {
  while (diffReads.has(project)) await diffReads.get(project)
  if (!current()) return
  const request = window.agent.invoke({ command: 'diff', id, ...(files && { files }) })
  // Only the caller that started this read should receive its error.
  diffReads.set(project, request.catch(() => {}))
  try { return await request }
  finally { diffReads.delete(project) }
}

export async function preview(toggle, goal) {
  if (toggle.getAttribute('aria-expanded') === 'true') return closePreview(toggle)
  const { path, check } = toggle.dataset
  const box = toggle.closest('.tool-result').querySelector('.tool-preview')
  toggle.setAttribute('aria-expanded', 'true')
  box.hidden = false
  box.innerHTML = '<p role="status">正在读取…</p>'
  // Closing, navigating or starting another turn detaches this particular request's placeholder.
  const pending = box.firstElementChild
  try {
    const result = path ? await readDiff(goal, [path], () => pending.isConnected)
      : await window.agent.invoke({ command: 'check', id: goal.id, checkId: check })
    if (!pending.isConnected) return
    if (path) {
      const start = result.text.indexOf('\n@@')
      const patch = result.text.slice(start + 1).trimEnd()
      box.innerHTML = `<p>当前工作树与起始提交的差异${result.truncated ? '（未完整显示）' : ''}</p><pre class="diff" tabindex="0">${diffLines(patch)}</pre>`
    } else {
      box.innerHTML = `<p>${esc(result.argv.join(' '))} · 退出码 ${esc(result.exitCode ?? '未返回')}</p>
        ${compilerLocations(result)}<pre class="log" tabindex="0">${esc(result.output || '此命令没有输出。')}</pre>`
    }
  } catch (error) {
    if (!pending.isConnected) return
    pending.className = 'error-text'
    pending.textContent = error.message
  }
}

function checkLine(g, check) {
  const status = check.reason === 'cancelled' ? '已中断' : check.passed ? '通过' : `未通过${check.exitCode == null ? '' : ' · 退出码 ' + check.exitCode}`
  const purpose = check.purpose === 'finish' ? '完成前复验 · ' : check.purpose === 'tool' ? '工具命令 · ' : ''
  return operation('square-terminal', `${purpose}${commandLabel(check.argv || g.testCmd)} · ${status}`, 'checks', check.passed ? 'success' : 'failed', check.id)
}

function nativeDetails(native) {
  if (!native) return []
  const mode = { started: '新建', resumed: '续接', rebuilt: '重建' }[native.mode]
  return [native.threadId && `Codex 线程${mode ? '（' + mode + '）' : ''} ${native.threadId}`,
    native.turnId && '原生轮次 ' + native.turnId, native.rebuildReason].filter(Boolean)
}

function editDetails(record) {
  if (record.editStates?.length) {
    const states = { after: '当前与本次结果一致', before: '当前与写前内容一致',
      changed: '当前内容已有变化', unavailable: '当前文件无法核对' }
    return ['文件核对\n' + record.editStates.map(file => [file.path || '路径待核对',
      file.applied && '核对确认写入', states[file.state] || '当前状态未知', file.error].filter(Boolean).join(' · ')).join('\n')]
  }
  const written = record.writtenFiles || []
  const attempted = (record.attemptedFiles || record.edits || record.editedFiles || []).filter(path => !written.includes(path))
  return [written.length && '已记录写入\n' + written.join('、'),
    attempted.length && '尝试编辑（结果需核对）\n' + attempted.join('、')].filter(Boolean)
}

function readDetails(record) {
  return record.readRequests ? ['已保留读取请求\n' + JSON.stringify(record.readRequests, null, 2)] : []
}

function reportExecution(report) {
  const execution = report.execution
  if (!execution) return ''
  const task = execution.task
  return [
    (task?.title || task?.id) && '任务「' + (task.title || task.id) + '」', task?.revision != null && '修订 ' + task.revision,
    execution.reconciled && '中断后核对', execution.step != null && '第 ' + execution.step + ' 条记录',
    execution.afterStep != null && '前序记录 ' + execution.afterStep + ' 条', execution.cycle != null && '计划周期 ' + execution.cycle,
    execution.sessionId && '来源会话 ' + execution.sessionId
  ].filter(Boolean).join(' · ')
}

function qualityReport(step, index) {
  const { review, input } = step
  if (!review) return ''
  const passed = review.verdict === 'pass'
  const { changes, failedTest } = input.quality
  const references = changes.references.map(hit => `${hit.symbol} · ${hit.path}:${hit.line}`)
  const scope = references.length ? `<details data-detail="refs-${index}"><summary>可能受影响的位置（${references.length}）</summary>
    <p class="prose">${esc(references.join('\n'))}</p></details>` : ''
  const limited = changes.truncated || changes.referencesTruncated
  const report = input.lastRealTest
  const failure = failedTest ? `<button type="button" data-action="tab" data-tab="checks" data-check="${esc(failedTest.id)}">修复时的失败记录 · 退出码 ${esc(failedTest.exitCode)}${icon('chevron-right')}</button>` : ''
  const removed = [
    failedTest?.missingFiles?.length && '修复时新增的文件　' + failedTest.missingFiles.join('、'),
    failedTest?.restoredFiles?.length && '修复时修改的文件　' + failedTest.restoredFiles.join('、')
  ].filter(Boolean)
  const missing = removed.length ? `<p class="prose missing-files">这些文件在验收失败后已移出本次变更。请确认测试仍覆盖原反例。<br>${esc(removed.join('\n'))}</p>` : ''
  const lines = failedTest?.removedLines?.map(item => `${item.path}:${item.line}　${item.text}`)
  const earlier = lines?.length ? `<details data-detail="removed-${index}"><summary>复验时有变化的新增行（${lines.length}）</summary>
    <p class="muted">以下为验收失败时的行号和原文。请核对改写或迁移后的用例是否覆盖原反例。</p>
    <p class="prose">${esc(lines.join('\n'))}</p></details>` : ''
  const partial = failedTest?.linesTruncated ? '<p class="muted">失败前后的新增行仅作部分比对，请结合原报告核对测试。</p>' : ''
  return `<section class="quality-report" data-verdict="${passed ? 'pass' : 'revise'}" aria-label="独立复核报告">
    <div class="row between"><h3>${icon(passed ? 'circle-check' : 'rotate-ccw')}${passed ? '独立复核通过' : '发现反例，交回修复'}</h3>
      <div class="row">${failure}<button type="button" data-action="tab" data-tab="checks" data-check="${esc(report.id)}">查看验收报告${icon('chevron-right')}</button></div></div>
    <dl><dt>边界场景</dt><dd class="prose">${esc(review.scenario)}</dd>
      <dt>预期</dt><dd class="prose">${esc(review.expected)}</dd>
      <dt>实际或推断</dt><dd class="prose">${esc(review.actual)}</dd>
      <dt>影响范围</dt><dd class="prose">${esc(review.impact)}</dd>
      <dt>相关文件</dt><dd class="prose">${esc(review.paths.join('、') || '工作树无文件变更')}</dd></dl>
    ${missing}${earlier}${partial}${scope}${limited ? '<p class="muted">本轮差异或引用仅包含部分内容。</p>' : ''}
  </section>`
}

function assistant(g, step, index, check) {
  const { result, at, native, search } = step
  const guard = step.input.guard
  const round = guard ? `<span class="round-count">第 ${esc(guard.round)} / ${esc(guard.rounds)} 轮</span>` : ''
  const reads = step.readFiles || step.input.code?.contents?.filter(file => file.text !== null && file.path !== 'AGENTS.md').map(file => file.path) || []
  const actions = []
  if (native?.mode === 'rebuilt') actions.push(operation('rotate-ccw', '已从本段检查点恢复上下文'))
  if (reads.length) actions.push(operation('file-text', '读取 ' + reads.join('、')))
  if (search) {
    const label = search.mode === 'files' ? '查找路径' : '搜索'
    const scope = search.path ? `在 ${search.path} 中` : ''
    actions.push(operation('search', `${scope}${label}「${search.query}」 · ${search.count} 处${search.truncated ? '（部分）' : ''}`))
  }
  for (const path of step.editedFiles || []) {
    const patch = step.patches?.find(item => item.path === path)
    const label = patch ? `局部替换 ${path} · ${patch.count} 处` : '编辑 ' + path
    actions.push(operation('file-pen-line', label, 'files', '', '', path))
  }
  if (check) actions.push(checkLine(g, check))
  const text = result.answer || result.summary
  const progress = result.status === 'working' && !check && !search && !step.editedFiles?.length
  const details = [result.answer && result.summary !== result.answer && result.summary, result.evidence].filter(Boolean)
  const context = step.input.context
  if (context) {
    if (step.input.plan?.task) details.push('本轮任务要求\n' + step.input.plan.task.description)
    if (context.noteCount) details.push('已收到 ' + context.noteCount + ' 条补充\n' + g.notes[context.noteCount - 1].text)
    if (context.rules.length) details.push('已读项目规则\n' + context.rules.join('、'))
    for (const file of context.readIssues || []) {
      if (file.error) details.push('读取失败 · ' + file.path + '\n' + file.error)
      else details.push(`本轮因上下文上限省略 ${file.path} 第 ${file.nextStartLine}–${file.requestedEndLine} 行。`)
    }
    if (context.toolCommands.length) details.push('本轮可用命令\n' + context.toolCommands.map(commandLabel).join('\n'))
    if (context.partial) details.push('本轮目录、检索、差异或任务成果只包含部分内容。')
  }
  if (search?.locations?.length) details.push('匹配位置\n' + search.locations.join('\n'))
  if (search?.skipped) details.push(`${search.skipped} 个文件含超长行或无法读取，检索结果可能不完整。`)
  if (native) {
    details.push(...nativeDetails(native))
  }
  const history = (step.input.code?.checks || []).map(report => {
    const status = report.reason === 'cancelled' ? '已中断' : report.passed ? '通过' : `未通过${report.exitCode == null ? '' : ' · 退出码 ' + report.exitCode}`
    const purpose = report.purpose === 'tool' ? '工具命令' : report.purpose === 'finish' ? '完成前复验' : '验收'
    const label = report.error ? `历史报告 ${report.id.slice(0, 8)} · 读取失败 · ${report.error}`
      : `读取历史报告 ${report.id.slice(0, 8)} · ${purpose} · ${commandLabel(report.argv || g.testCmd)} · ${status}${report.outputTruncated ? '（本轮输出有省略）' : ''}`
    const source = reportExecution(report)
    const entry = operation('file-text', label, 'checks', 'history-report', report.id)
    return source ? `<div>${entry}<p class="prose report-execution">${esc(source)}</p></div>` : entry
  }).join('')
  const listing = step.input.code?.checkHistory
  let directory = ''
  if (listing) {
    const heading = listing.error ? '命令报告目录查询失败 · ' + listing.error
      : `命令报告目录 · 共 ${listing.totalChecks} 份 · 本轮 ${listing.checks.length} 份${listing.truncated ? '（本轮目录有省略）' : ''}`
    const pagination = [listing.before && '本页游标 ' + listing.before, listing.nextBefore && '下一页游标 ' + listing.nextBefore,
      !listing.error && !listing.nextBefore && !listing.truncated && '本页已到目录末尾'].filter(Boolean).join('\n')
    const entries = (listing.checks || []).map(report => {
      const status = report.reason === 'cancelled' ? '已中断' : report.passed ? '通过' : `未通过${report.exitCode == null ? '' : ' · 退出码 ' + report.exitCode}`
      const purpose = report.purpose === 'tool' ? '工具命令' : report.purpose === 'finish' ? '完成前复验' : '验收'
      const label = report.error ? `目录报告 ${report.id.slice(0, 8)} · 无法读取 · ${report.error}`
        : `目录报告 ${report.id.slice(0, 8)} · ${purpose} · ${commandLabel(report.argv || g.testCmd)} · ${status}`
      const source = reportExecution(report)
      const entry = operation('list-checks', label, 'checks', 'history-entry', report.id)
      return source ? `<div>${entry}<p class="prose report-execution">${esc(source)}</p></div>` : entry
    }).join('')
    directory = `<div class="operations check-history">${operation('list-checks', heading)}${entries}${pagination ? `<p class="prose">${esc(pagination)}</p>` : ''}</div>`
  }
  return `<article class="assistant-message" aria-label="续程 Agent" ${progress ? 'data-progress' : ''}>
    <div class="byline"><img src="icon.png" alt="">续程${timestamp(at)}${round}</div>
    ${actions.length ? `<div class="operations">${actions.join('')}</div>` : ''}
    ${qualityReport(step, index)}
    ${text === step.review?.impact ? '' : `<div class="reply">${markdown.render(text)}</div>`}
    ${result.status === 'blocked' && result.next ? `<p class="prose">${esc(result.next)}</p>` : ''}
    <div class="message-controls"><button type="button" data-action="copy" data-step="${index}" aria-label="复制回复" title="复制回复">${icon('copy')}</button>
    ${details.length || history || directory ? `<details data-detail="${index}"><summary>执行详情</summary>
      ${details.length ? `<p class="prose">${esc(details.join('\n'))}</p>` : ''}${history ? `<div class="operations">${history}</div>` : ''}${directory}</details>` : ''}</div>
  </article>`
}

// The same persisted sequence drives the sidebar and the conversation, including sessions with only errors.
export function conversationParts(g) {
  const events = [{ key: 'title', at: g.createdAt, render: () => user(g.title, g.createdAt) }]
  // Later turns carry earlier finish checks. Show ID-less legacy reports only when current.
  const reports = new Map()
  for (const step of g.checkpoints) {
    for (const previous of [step.input?.lastRealTest, step.input?.lastCommand]) {
      if (previous?.id && previous.finishedAt) reports.set(previous.id, previous)
    }
  }
  if (g.lastRealTest) reports.set(g.lastRealTest.id, g.lastRealTest)
  if (g.lastCommand) reports.set(g.lastCommand.id, g.lastCommand)
  for (const [i, note] of (g.notes || []).entries()) events.push({ key: `note:${i}`, at: note.at, render: () => user(note.text, note.at) })
  for (const [index, step] of g.checkpoints.entries()) {
    const check = step.check || (step.attemptId && reports.get(step.attemptId))
    if (check?.id) reports.delete(check.id)
    events.push({ key: `step:${index}:${check?.id || ''}`, at: step.at, step, sessionId: step.sessionId || step.input?.session?.id,
      render: () => step.kind === 'model'
        ? assistant(g, step, index, check)
        : operation('circle-check', step.kind === 'capture' ? '已记录目标和验收条件' : 'SHA-256：' + step.result) })
  }
  const errors = g.errors || []
  for (const [i, error] of errors.entries()) {
    const text = error.action === 'reconciled' ? '核对记录：' + error.message : error.message
    // Older CODE_INTERRUPTED records precede the reconciliation for the same attempt.
    const sessionId = error.sessionId || (error.code === 'CODE_INTERRUPTED' && (errors[i + 1]?.sessionId || g.inFlight?.sessionId))
    const check = error.action === 'reconciled' && error.check
    if (check?.id) reports.delete(check.id)
    const information = error.action === 'reconciled' || error.native || error.readRequests || error.editStates?.length || error.attemptedFiles?.length ? [
      (error.task?.title || error.task?.id) && '任务「' + (error.task.title || error.task.id) + '」',
      error.task?.revision != null && '修订 ' + error.task.revision, sessionId && '来源会话 ' + sessionId,
      error.native && '模型答复已确认', (error.native || error.readRequests) && error.session?.turns != null && '本段已计 ' + error.session.turns + ' 轮',
      ...nativeDetails(error.native), error.task?.description && '核对时的任务要求\n' + error.task.description, ...editDetails(error), ...readDetails(error)
    ].filter(Boolean).join('\n') : ''
    events.push({ key: `error:${i}:${check?.id || ''}`, at: error.at, sessionId, error,
      render: () => {
        const event = `<div class="event${['reconciled', 'superseded'].includes(error.action) ? ' reconciled' : ''}">${timestamp(error.at)}<span>${esc(text)}</span></div>`
        if (!check && !information) return event
        return `<div class="reconciled-record" ${check?.id ? `data-reconciled-check="${esc(check.id)}"` : ''}>${event}
          ${check ? `<div class="operations">${checkLine(g, check)}</div>` : ''}
          ${information ? `<div class="message-controls"><details data-detail="reconciled-${i}"><summary>核对详情</summary><p class="prose">${esc(information)}</p></details></div>` : ''}</div>`
      } })
  }
  for (const report of reports.values()) {
    const sessionId = report.execution?.sessionId || report.id &&
      (report.id === g.inFlight?.id ? g.inFlight.sessionId : errors.find(error => error.attemptId === report.id)?.sessionId)
    events.push({ key: `check:${report.id || report.finishedAt}`, at: report.finishedAt, sessionId, render: () => checkLine(g, report) })
  }
  let activity = ''
  if (g.verifying) activity = '正在复验'
  else if (g.state === 'queued') activity = '等待执行'
  else if (g.state === 'running') activity = g.executor === 'demo' ? '正在执行演示' :
    g.inFlight?.phase === 'check' ? '正在运行 ' + commandLabel(g.inFlight.argv || g.testCmd) :
    g.inFlight?.phase === 'editing' ? '正在编辑文件' : g.quality?.stage === 'reviewing' ? '正在复核边界场景与调用方' :
    g.inFlight?.answered ? '模型答复已确认，本轮调用仍在处理' : g.inFlight ? '正在等待模型回复' : '正在准备上下文'
  else if (g.inFlight?.answered || g.inFlight?.phase === 'editing') activity = g.inFlight.answered
    ? '模型答复已确认，待核对本轮操作' : '待核对本轮操作'
  const activityDetails = g.inFlight && [g.inFlight.answered && '本段已计 ' + g.session.turns + ' 轮',
    ...nativeDetails(g.inFlight.native), ...editDetails(g.inFlight), ...readDetails(g.inFlight)].filter(Boolean)
  events.sort((a, b) => a.at.localeCompare(b.at))
  const parts = new Map()
  function partFor(id) {
    if (!parts.has(id)) parts.set(id, { id, number: parts.size + 1, events: [], replies: 0 })
    return parts.get(id)
  }
  // A follow-up between two sessions leads the next one. A message sent mid-request stays in time order.
  const pending = []
  const firstSession = events.find(event => event.sessionId)?.sessionId || g.session?.id || ''
  let part
  for (const event of events) {
    if (event.key === 'title' || event.key.startsWith('note:')) {
      pending.push(event)
      continue
    }
    part = partFor(event.sessionId || part?.id || firstSession)
    part.events.push(...pending, event)
    pending.length = 0
    if (event.step) {
      part.replies++
      if (event.step.input?.handoff) part.transfer = event.step.input
      part.session = event.step.input?.session
      part.task = event.step.input?.plan?.task
      part.usage = event.step.usage
      part.summary = event.step.result.summary
    } else if (event.error) {
      // A rejected request costs no turn. A revised task can reuse the same session.
      part.session ||= event.error.session
      const task = event.error.task
      if (task && (!part.task || task.revision > (part.task.revision ?? 0))) part.task = task
      part.summary ||= event.error.action === 'rotate' ? '服务要求切换会话' : event.error.message
    }
  }
  const current = partFor(g.session?.id || '')
  current.session = g.session
  if (g.plan) {
    const tasks = new Map(g.plan.tasks.map(task => [task.id, task]))
    for (const section of parts.values()) {
      const taskId = section.session?.taskId
      section.task = tasks.get(taskId) || section.task
      section.scope = taskId || 'main'
      if (section.session?.qualityStage === 'reviewing') section.title = '独立复核'
      else section.title = taskId ? section.task?.title || '子任务' : section.session?.stage === 'summarizing' ? '主会话汇总' : '主会话规划'
    }
  } else {
    for (const section of parts.values()) {
      section.title = '会话 ' + (section.session?.number || section.number)
      if (section.session?.qualityStage === 'reviewing') section.title += ' · 复核'
      if (section.session?.qualityStage === 'repairing') section.title += ' · 修复'
    }
  }
  current.events.push(...pending)
  current.summary ||= activity || '等待接续'
  if (activity) current.events.push({ key: `activity:${activity}:${activityDetails?.join('\n') || ''}`,
    render: () => `<div class="activity" role="status">${icon('circle-dot')}<span class="prose">${esc([activity, ...(activityDetails || [])].join('\n'))}</span></div>` })
  return [...parts.values()]
}

export function sessionDirectory(goalId, parts) {
  if (parts.length < 2) return ''
  const open = !localStorage.getItem('hide-sessions:' + goalId)
  const links = parts.map(part => {
    const latest = part === parts.at(-1)
    const at = part.events[0]?.at
    return `<li><button type="button" class="session-link" data-action="jump-session" data-id="${esc(goalId)}"
      data-session="${esc(part.id)}" ${latest ? 'data-latest' : ''} title="${esc(part.summary)}">
      <span>${esc(part.title)}${latest ? '<small>最新</small>' : at ? timestamp(at) : ''}</span>
      <span class="session-excerpt">${esc(part.summary)}</span></button></li>`
  })
  return `<div class="session-directory">
    <button type="button" class="session-index" data-action="session-index" data-id="${esc(goalId)}" aria-expanded="${open}" aria-controls="session-list">
      ${icon('chevron-down')}连续会话<span>${parts.length} 段</span>
    </button><ol id="session-list" ${open ? '' : 'hidden'}>${links.join('')}</ol>
  </div>`
}

function renderEvents(log, events) {
  const keys = new Set(events.map(event => event.key))
  for (const child of [...log.children]) if (!keys.has(child.dataset.event)) child.remove()
  // Existing messages keep their relative order, including when a late report precedes the last message.
  let next = log.firstElementChild
  for (const event of events) {
    if (next?.dataset.event === event.key) { next = next.nextElementSibling; continue }
    const template = document.createElement('template')
    template.innerHTML = event.render()
    const node = template.content.firstElementChild
    node.dataset.event = event.key
    log.insertBefore(node, next)
  }
}

export function expandSession(button, open) {
  const section = button.closest('.session')
  button.setAttribute('aria-expanded', String(open))
  section.querySelector('.session-body').hidden = !open
  if (open) localStorage.removeItem(section.dataset.preference)
  else localStorage.setItem(section.dataset.preference, section.dataset.last)
}

function setProgress(button, open) {
  button.closest('.session').classList.toggle('brief', !open)
  button.setAttribute('aria-expanded', String(open))
  button.querySelector('span').textContent = (open ? '收起 ' : '展开 ') + button.dataset.count + ' 条过程记录'
}

export function expandProgress(button, open) {
  setProgress(button, open)
  localStorage.setItem(button.dataset.preference, open ? 'open' : 'brief')
}

function showProgress(section, goalId, sessionId, initial) {
  const updates = section.querySelectorAll('.session-body > [data-progress]')
  if (updates.length < 6) return
  const button = section.querySelector('.progress-toggle')
  const key = 'progress:' + goalId + ':' + sessionId
  const saved = localStorage.getItem(key)
  // When following an active task, adding another step must not collapse the lines already being read.
  const open = saved ? saved === 'open' : !initial && !section.classList.contains('brief')
  section.querySelector('.last-progress')?.classList.remove('last-progress')
  updates[updates.length - 1].classList.add('last-progress')
  button.dataset.preference = key
  button.dataset.count = updates.length - 1
  setProgress(button, open)
  button.hidden = false
}

const reasons = {
  '验收通过，进入独立复核': '验收通过', '独立复核发现问题，交回修复': '根据反例修复',
  '目标开始': '对话开始', '已达到每会话轮数上限': '上一段达到轮数上限',
  '已达到上下文上限': '上下文接力', '开始子任务': '子会话', '子任务已完成，返回主会话': '汇总',
  '服务要求更换会话': '服务要求切换', '用户已核对中断的请求': '中断核对后继续'
}

function handoffDetails(g, part) {
  const { handoff, lastRealTest, lastCommand } = part.transfer
  const { number, turns, rounds, requests, summary, noteCount, editedFiles, next } = handoff
  const count = requests == null ? '' : ` · ${requests} 次请求`
  const rows = []
  if (summary) rows.push(['上次进度', summary])
  if (noteCount) rows.push(['最近追问', g.notes[noteCount - 1].text])
  if (editedFiles.length) rows.push(['最近编辑', editedFiles.join('、')])
  for (const [label, report, matches] of [['工具命令', lastCommand, handoff.lastCommandMatches], ['上次验收', lastRealTest, handoff.lastTestMatches]]) {
    if (!report) continue
    const result = report.passed ? '通过' : report.reason === 'cancelled' ? '中断' : '失败'
    const match = matches == null ? '' : matches ? ' · 接手时文件一致' : ' · 文件已有变化'
    const issue = report.diagnostic
    const site = issue ? ' · ' + [issue.code, sourceLocation(issue)].filter(Boolean).join(' ') : ''
    rows.push([label, `${commandLabel(report.argv || g.testCmd)} · ${result}${site}${match}`])
  }
  rows.push(['接下来', next])
  return `<details class="handoff" data-detail="handoff-${esc(part.id)}">
    <summary>交接记录<span>${esc(`来自第 ${number} 段 · ${turns} / ${rounds} 轮${count}`)}</span>${icon('chevron-down')}</summary>
    <dl>${rows.map(([key, value]) => `<dt>${key}</dt><dd>${esc(value)}</dd>`).join('')}</dl>
  </details>`
}

export function conversation(log, g, parts) {
  // Keep the same message nodes, text selection and open reports when the first handoff occurs.
  for (const part of parts) {
    let section = log.children[part.number - 1]
    const initial = !section
    if (!section) {
      section = document.createElement('section')
      section.className = 'session'
      section.innerHTML = `<h2 hidden><button type="button" class="session-toggle" data-action="toggle-session" aria-controls="part-${part.number}">
        ${icon('chevron-down')}<span class="segment-number"></span><span class="session-title"></span><span class="session-reason"></span>
        <span class="session-summary"></span><span class="segment-usage"></span><span class="reply-count"></span>
      </button></h2><button type="button" class="progress-toggle" data-action="toggle-progress" aria-controls="part-${part.number}" hidden>${icon('chevron-down')}<span></span></button>
      <div class="session-body" id="part-${part.number}"></div>`
      log.append(section)
    }
    if (parts.length > 1 || g.plan) {
      const button = section.querySelector('.session-toggle')
      const reason = part.session?.reason
      const end = part.events.findLast(event => event.at)
      section.dataset.preference = 'fold:' + g.id + ':' + part.id
      section.dataset.last = end?.key || 'pending'
      const open = localStorage.getItem(section.dataset.preference) !== section.dataset.last
      button.parentElement.hidden = false
      button.dataset.session = part.id
      button.setAttribute('aria-expanded', String(open))
      const number = part.session?.number || part.number
      const title = button.querySelector('.session-title')
      title.textContent = part.title
      title.title = title.textContent
      if (g.plan) {
        section.dataset.stage = part.session?.stage || 'planning'
        section.dataset.task = part.scope
        button.querySelector('.segment-number').textContent = `第 ${number} 段`
      }
      const context = part.usage
      const reasonLabel = reasons[reason] || reason || ''
      const info = button.querySelector('.session-reason')
      const usage = context ? `${context.estimated ? '约 ' : ''}${context.tokens.toLocaleString('zh-CN')} token` : ''
      info.textContent = g.plan && ['目标开始', '开始子任务', '子任务已完成，返回主会话'].includes(reason) ? '' : reasonLabel
      button.title = [title.textContent, reasonLabel, usage].filter(Boolean).join(' · ')
      if (g.plan) button.querySelector('.segment-usage').textContent = usage
      button.querySelector('.session-summary').textContent = part.summary
      const errorOnly = !part.replies && part.events.some(event => event.error)
      const waiting = part.id === g.session?.id && g.inFlight?.answered ? '答复已确认' : '等待回复'
      button.querySelector('.reply-count').textContent = errorOnly ? '执行记录' : part.replies ? part.replies + ' 条回复' : waiting
      section.querySelector('.session-body').hidden = !open
      if (part.transfer && !section.querySelector('.handoff')) {
        section.querySelector('h2').insertAdjacentHTML('afterend', handoffDetails(g, part))
      }
    }
    renderEvents(section.querySelector('.session-body'), part.events)
    if (part.replies >= 6) showProgress(section, g.id, part.id, initial)
  }
  const last = g.lastRealTest
  // A new check changes the label, not the message or its open command output.
  const checking = g.verifying || g.inFlight?.phase === 'check' && g.inFlight.purpose !== 'tool'
  const previous = checking && last && (!last.id || last.id !== g.inFlight?.id)
    ? log.querySelector(`.operation[data-tab="checks"][data-check="${CSS.escape(last.id || '')}"] > span`) : null
  const marker = log.querySelector('.previous-check')
  if (marker?.parentElement !== previous) {
    marker?.remove()
    previous?.insertAdjacentHTML('afterbegin', '<span class="previous-check">上一次验收（非本次） · </span>')
  }
}

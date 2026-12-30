import { closePreview, commandLabel, compilerLocations, conversation, conversationParts, defaultTest, diffLines, duplicateNumbers, esc,
  expandProgress, expandSession, icon, preview, projectLabels, readDiff, sessionDirectory } from './conversation.js'
import { closeFind, moveFind, openFind, updateFind } from './find.js'
import { openFeedback, updateFeedback } from './feedback.js'
import { allowedCommands, parseCommand, toolOptions } from './command-options.js'
import { defaultTokens, guardFields, guardText, hidePlan, renderPlan, toggleBranch, togglePlan } from './plan.js'

const api = window.agent
const $ = id => document.getElementById(id)
const labels = { queued: '排队中', running: '运行中', retry: '等待重试', paused: '已暂停', blocked: '需要处理', review: '等待审查', completed: '已完成', archived: '已归档' }
const time = value => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—'
const button = (action, label, attrs = '', symbol = '') => `<button type="button" data-action="${action}" ${attrs}>${symbol ? icon(symbol) : ''}${esc(label)}</button>`
let state, selectedId = localStorage.getItem('goal') || '', tab = 'overview', busy = '', refreshing = false, revision = 0
let diff, diffVersion = 0, selected = new Set(), formTask, formVersion = 0, toastTimer, lastRender = ''
let checkHistory, checksVersion = 0, reportVersion = 0
const running = goal => goal?.verifying || ['running', 'retry', 'queued'].includes(goal?.state)
function stateLabel(goal) {
  if (goal.verifying) return '正在复验'
  if (goal.state === 'running' && goal.quality?.stage === 'reviewing') return '独立复核中'
  if (goal.state === 'running' && goal.quality?.stage === 'repairing') return '修复中'
  return labels[goal.state]
}
const commit = id => `<code title="${esc(id)}">${esc(id.slice(0, 10))}</code>`
const goalNumber = number => number ? `<span class="sr-only">同名对话</span><span class="goal-number" title="同一项目的同名对话，按创建顺序编号">#${number}</span>` : ''
const goal = () => state?.goal
const drafts = new Map(), projectSettings = new Map()
let project = '', modelName = '', draftId, sending = false, lastPage = '', navigation = 0
const optionsFor = folder => projectSettings.get(folder) || { testCmd: defaultTest, rounds: 100, contextTokens: defaultTokens, qualityReview: true }
const commandError = error => /未知后台命令|不支持的 Magpie 操作/.test(error.message)
  ? '当前后台版本较早。请在设置中停止并用新版重启后台。' : error.message
let planned = false, scope = 'all'
const projectNames = g => projectLabels([...state.goals.map(item => item.project), g?.project, project])
const prompt = $('prompt'), main = $('main'), latest = $('latest'), pageRoot = $('page-root')
const retryStatus = $('retry-status')
const search = $('conversation-search'), findBar = $('find-bar'), findQuery = $('find-query'), foldHistory = $('fold-history')
const conversationControls = [pageRoot, $('tools'), $('dock'), latest, $('find'), findBar, foldHistory, $('plan-strip'), $('plan-panel')]
const positions = new Map()
let reading, searchTerm = '', composing = false
const nearEnd = () => main.scrollHeight - main.clientHeight - main.scrollTop < 24

function rememberDetails() {
  if (!reading) return
  const key = 'details:' + main.dataset.goal
  const open = [...main.querySelectorAll('details[data-detail][open]')].map(el => el.dataset.detail)
  if (open.length) localStorage.setItem(key, open.join(','))
  else localStorage.removeItem(key)
}
main.addEventListener('toggle', event => {
  if (event.target.matches('details[data-detail]')) rememberDetails()
}, true)

function updateLatest(target) {
  latest.hidden = !reading || nearEnd()
  if (!reading) return
  updateReadingPosition(target)
  if (latest.hidden) reading.seen = reading.count
  const unread = reading.count - reading.seen
  latest.classList.toggle('unread', unread > 0)
  latest.querySelector('span').textContent = unread > 0 ? `${unread} 条新回复` : '回到最新'
}

function updateReadingPosition(target) {
  if (!reading || !goal()?.plan && reading.parts < 2) return
  if (target) reading.point = { id: target.querySelector('.session-toggle').dataset.session, top: main.scrollTop }
  if (reading.point?.top !== main.scrollTop) reading.point = null
  let id = reading.point?.id
  if (!id) {
    const line = main.scrollTop + Math.min(92, main.clientHeight / 3)
    const sections = reading.sections
    const section = nearEnd() ? sections.at(-1) : sections.findLast(item => item.offsetTop <= line)
    id = (section || sections[0]).querySelector('.session-toggle').dataset.session
  }
  const container = goal()?.plan ? $('plan-tree') : $('goals')
  const active = container.querySelector('.session-link[aria-current=location]')
  if (active?.dataset.session === id) return
  active?.removeAttribute('aria-current')
  const link = container.querySelector(`.session-link[data-session="${CSS.escape(id)}"]`)
  link?.setAttribute('aria-current', 'location')
  container.querySelector('.is-reading')?.classList.remove('is-reading')
  link?.closest('.plan-item')?.classList.add('is-reading')
  if (target) link?.scrollIntoView({ block: 'nearest' })
}

function updateFoldButton() {
  if (foldHistory.hidden) return
  const collapse = reading.sections.slice(0, -1).some(section => !section.querySelector('.session-body').hidden)
  foldHistory.dataset.collapse = String(collapse)
  const label = collapse ? '收起旧会话' : '展开全部'
  foldHistory.title = label
  foldHistory.setAttribute('aria-label', label)
  foldHistory.innerHTML = icon(collapse ? 'chevrons-down-up' : 'chevrons-up-down') + `<span>${label}</span>`
}

function foldSessions() {
  const sections = reading.sections
  const latestSession = sections.at(-1)
  const collapse = foldHistory.dataset.collapse === 'true'
  // Expanding history keeps the first visible heading or the line below it in place.
  const anchor = collapse ? latestSession : sections.find(section => section.offsetTop + section.offsetHeight > main.scrollTop) || latestSession
  const previous = anchor.offsetTop - main.scrollTop
  for (const section of sections) {
    expandSession(section.querySelector('.session-toggle'), !collapse || section === latestSession)
  }
  main.scrollTop = anchor.offsetTop - (collapse ? Math.min(previous, 14) : previous)
  updateFoldButton()
  updateLatest(anchor)
}

function goLatest() {
  const last = reading?.sections.at(-1)?.querySelector('.session-toggle[aria-expanded=false]')
  if (last) expandSession(last, true)
  if (reading) reading.point = null
  main.scrollTop = main.scrollHeight
  updateLatest()
}
main.addEventListener('scroll', () => updateLatest())
new ResizeObserver(() => updateLatest()).observe(main)
for (const el of document.querySelectorAll('[data-icon]')) el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon))
const compact = matchMedia('(max-width: 680px)')
const sidebarButton = document.querySelector('[data-action=sidebar]')
function showSidebar(show) {
  document.body.classList.toggle('rail-hidden', !show)
  sidebarButton.setAttribute('aria-expanded', String(show))
  document.querySelector('.board').inert = compact.matches && show
  if (compact.matches && show) search.focus()
}
function dismissSidebar() {
  showSidebar(false)
  sidebarButton.focus({ preventScroll: true })
}
compact.addEventListener('change', () => showSidebar(!compact.matches))
showSidebar(!compact.matches)

function toast(text) {
  $('toast').textContent = text; $('toast').hidden = false
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true }, 5500)
}
function notice(text = '') { $('notice').textContent = text; $('notice').hidden = !text }
function remember() { localStorage.setItem('goal', selectedId) }
function invalidateDiff() {
  diff = null; selected.clear(); diffVersion++
  for (const toggle of main.querySelectorAll('.preview-toggle[data-path][aria-expanded=true]')) closePreview(toggle)
}
function focusKey() {
  if (document.activeElement?.id === 'check-choice') return '#check-choice'
  if (document.activeElement?.matches('.task-info summary')) return '.task-info summary'
  if (document.activeElement?.matches('.task-details summary')) {
    const key = document.activeElement.parentElement.dataset.taskDetail
    return `[data-task-detail="${CSS.escape(key)}"] > summary`
  }
  if (document.activeElement?.matches('.rail-heading select')) return '.rail-heading select'
  const data = document.activeElement?.dataset
  if (data?.file) return `[data-file="${CSS.escape(data.file)}"]`
  if (!data?.action) return ''
  const taskDetail = document.activeElement.closest('.task-details')?.dataset.taskDetail
  const parent = taskDetail ? `[data-task-detail="${CSS.escape(taskDetail)}"] ` : ''
  return parent + `[data-action="${CSS.escape(data.action)}"]` + ['id', 'tab', 'check', 'batch', 'session', 'project', 'task', 'scope'].filter(key => data[key])
    .map(key => `[data-${key}="${CSS.escape(data[key])}"]`).join('')
}
function restoreFocus(selector) { if (selector) document.querySelector(selector)?.focus({ preventScroll: true }) }

async function refresh(force = false) {
  if (refreshing && !force) return
  const version = ++revision
  refreshing = true
  try {
    const next = await api.state(selectedId)
    if (version !== revision) return
    const before = goal()
    state = next
    updateFeedback(state)
    for (const part of conversationControls) part.inert = false
    if (state.online) {
      selectedId = state.goal?.id || 'new'; remember()
      if (before?.id !== goal()?.id || before?.state !== goal()?.state || before?.checkpoints.length !== goal()?.checkpoints.length) invalidateDiff()
    }
    render(force)
    if (state.online && tab === 'checks' && goal()?.executor === 'code' && checkHistory?.source !== checksSource()) void loadChecks()
  } catch (error) { if (version === revision) notice(error.message) }
  finally { if (version === revision) refreshing = false }
}

function goalLink(item, projectName, number) {
  const folder = item.project ? `<span class="goal-project" title="${esc(item.project)}">${esc(projectName)}</span>` : ''
  const origin = number ? `<span class="goal-origin">${goalNumber(number)}${item.base ? `<span>起点 ${commit(item.base)}</span>` : ''}</span>` : ''
  return `<button type="button" data-action="select" class="goal-link" data-id="${esc(item.id)}" aria-current="${item.id === selectedId}">
    ${icon(item.stage ? 'network' : item.project ? 'message-square-code' : 'message-square')}<span>
      <span class="goal-title" title="${esc(item.title)}">${esc(item.title)}</span>
      <span class="goal-meta">${folder}<span class="goal-state ${esc(item.state)}">${item.needsAttention ? '归档待核对' : stateLabel(item)}</span></span>
      ${origin}
    </span></button>`
}

function renderList(g, names, parts) {
  const filter = $('filter').value
  const visible = state.goals.filter(item => {
    if (searchTerm && ![item.title, item.project, names.get(item.project)].some(value => value?.toLowerCase().includes(searchTerm))) return false
    if (filter === 'attention') return !item.verifying && (item.needsAttention || ['blocked', 'review', 'paused'].includes(item.state))
    return filter === 'all' || filter === 'active' && running(item) || filter === item.state
  })
  const numbers = duplicateNumbers(state.goals)
  $('clear-search').hidden = !search.value
  $('conversation-count').textContent = searchTerm ? ' · ' + visible.length : ''
  const empty = searchTerm || filter !== 'all' ? '没有匹配的对话' : state.online ? '暂无对话' : '后台未连接'
  $('goals').innerHTML = visible.reverse().map(item => {
    const link = goalLink(item, names.get(item.project), numbers.get(item.id))
    return item.id === g?.id && !g.plan ? link + sessionDirectory(item.id, parts) : link
  }).join('') || `<p class="rail-empty">${empty}</p>`
  return numbers
}

function filterConversations() {
  searchTerm = search.value.trim().toLowerCase()
  if (!state) return
  const g = goal()
  renderList(g, projectNames(g), g ? conversationParts(g) : [])
  updateReadingPosition()
}

// Only the daemon schedules requests. Tick this label without rebuilding the conversation.
function updateRetryTime() {
  if (retryStatus.hidden) return
  const g = goal()
  const seconds = Math.ceil((g.retryAt - Date.now()) / 1000)
  let remaining
  if (seconds <= 0) {
    remaining = g.state === 'paused' ? '等待时间已过，可继续' : g.state === 'queued' ? '等待前面的任务完成' : '等待后台发起请求'
  } else if (seconds >= 3600) {
    remaining = '还需 ' + Math.floor(seconds / 3600) + ' 小时 ' + Math.floor(seconds % 3600 / 60) + ' 分'
  } else {
    const minutes = Math.floor(seconds / 60)
    remaining = '还需 ' + (minutes ? minutes + ' 分 ' : '') + seconds % 60 + ' 秒'
  }
  if ($('retry-time').textContent !== remaining) $('retry-time').textContent = remaining
}

function renderRetry(g, actions) {
  const error = g.errors?.at(-1)
  const reason = error?.status === 429 && error.action === 'retry' ? '模型限流（429）' : ''
  const mode = g.state === 'paused' ? '重试已暂停' : g.state === 'queued' ? '重试排队中' : '自动重试'
  const count = !g.failures ? '' : g.retries === null ? `第 ${g.failures} 次` : `${g.failures} / ${g.retries}`
  const date = new Date(g.retryAt)
  const earliest = date.toDateString() === new Date().toDateString() ? date.toLocaleTimeString('zh-CN', { hour12: false }) : time(g.retryAt)
  const summary = [reason, (mode + ' ' + count).trim(), '最早 ' + earliest].filter(Boolean)
  const label = $('retry-summary')
  if (label.textContent !== summary.join(' ')) {
    label.innerHTML = summary.map(part => '<span>' + esc(part) + '</span>').join(' ')
  }
  $('retry-controls').innerHTML = actions
  updateRetryTime()
}

function render(force = false) {
  if (!state) return
  const signature = JSON.stringify([state, tab, scope, $('filter').value, busy, selectedId])
  if (!force && signature === lastRender) return
  lastRender = signature
  const active = document.activeElement, focus = focusKey()
  $('connection').textContent = state.online ? '后台已连接 · PID ' + state.daemon.pid : '后台未连接'
  $('create').disabled = !state.online || busy
  $('connection').classList.toggle('online', state.online)
  const g = goal(), names = projectNames(g)
  const parts = g ? conversationParts(g) : []
  if (!g?.plan || scope !== 'all' && !parts.some(part => part.scope === scope)) scope = 'all'
  const visible = scope === 'all' ? parts : parts.filter(part => part.scope === scope)
  const numbers = renderList(g, names, parts)
  $('find').hidden = !g || g.executor === 'demo'
  foldHistory.hidden = tab !== 'overview' || visible.length < 2
  // Filtering a plan changes the visible sections, not the conversation or its open reports.
  const top = main.scrollTop, page = `${g?.id}:${tab}`
  const changedPage = lastPage !== page
  if (reading) {
    reading.top = nearEnd() && !findQuery.value ? null : top
    delete reading.sections
  }
  if (changedPage) {
    closeFind()
    rememberDetails()
    reading = null; latest.hidden = true
  }
  lastPage = page
  const searchScope = scope === 'all' ? '当前对话' : scope === 'main' ? '主会话' : '此子任务'
  findQuery.placeholder = '查找' + searchScope
  findQuery.setAttribute('aria-label', '查找' + searchScope + '中的消息、文件或命令')
  renderPlan(g, parts, scope)
  document.querySelector('.board').classList.toggle('start', !g)
  $('heading').innerHTML = g ? `<h1><span title="${esc(g.title)}">${esc(g.title)}</span>${goalNumber(numbers.get(g.id))}</h1><span class="badge ${esc(g.state)}">${stateLabel(g)}</span>` : '<h1>新对话</h1>'
  retryStatus.hidden = !(g?.retryAt && ['retry', 'queued', 'paused'].includes(g.state) && !g.inFlight && !g.reviewTx && !g.archiveTx)
  $('retry-controls').replaceChildren()
  renderComposer(g, names)
  if (!g) {
    $('tools').innerHTML = state.online ? '' : button('connect', '启动后台', busy ? 'disabled' : '', 'play')
    pageRoot.innerHTML = `<section class="empty"><img src="icon.png" alt=""><h2>${!state.online && selectedId && selectedId !== 'new' ? '重新连接对话' : '想一起做点什么？'}</h2></section>`
    restoreFocus(focus)
    return
  }
  const disabled = busy ? 'disabled' : ''
  let actions = ''
  if (!g.verifying) {
    if (running(g)) actions += button('pause', '暂停', disabled, 'pause')
    else if (!['completed', 'archived'].includes(g.state) && !g.reviewTx && !g.archiveTx) actions += button('resume', g.inFlight ? '核对后继续' : '继续执行', disabled, 'play')
    if (g.state === 'review' && !g.inFlight && !g.reviewTx && canDeliver(g)) actions += button('finish', '确认完成', `class="primary" ${disabled}`, 'check')
  }
  if (g.executor === 'code' && g.state === 'completed' && !g.archiveTx && !g.reviewTx && !g.inFlight) actions += button('archive-preview', '归档工作树', disabled, 'archive')
  if (g.state === 'archived' && !g.archiveTx) actions += button('restore', '恢复工作树', `class="primary" ${disabled}`, 'rotate-ccw')
  if (!retryStatus.hidden) {
    renderRetry(g, actions)
    actions = ''
  }
  let attention = ''
  if (g.archiveTx) attention = `<section class="attention"><h2>归档操作需要核对</h2><p>上次归档或恢复没有完成确认。系统会检查备份与工作树，保留尚未匹配的现场。</p><div class="actions">${button('archive-reconcile', '核对归档状态', disabled)}</div></section>`
  else if (g.state === 'archived') attention = `<section class="section result"><h2>工作树已归档</h2><p class="muted">代码、暂存内容和忽略文件已备份；验收与撤销记录保留。恢复后可继续查看文件差异。</p><p class="path">${esc(g.archive.path)}</p><p class="muted">${g.archive.files} 个文件 · ${time(g.archive.at)}</p></section>`
  else if (g.reviewTx) attention = `<section class="attention"><h2>上次文件操作需要核对</h2><p class="prose">${esc(g.reviewTx.batch.files.join('、'))}</p><p>核对原项目文件后，后台会与操作前后的记录比较。未知改动会阻止确认。</p><div class="actions">${button('reconcile', '核对文件状态', disabled)}</div></section>`
  else if (g.inFlight?.phase === 'check' && !running(g)) {
    const issue = g.inFlight.reportError ? `<p class="error-text" role="alert">上次读取时：${esc(g.inFlight.reportError)}</p>` : ''
    const label = g.inFlight.purpose === 'tool' ? '工具命令' : '验收'
    attention = `<section class="attention"><h2>${label}中断，结果待核对</h2>${issue}<p>请核对工作目录和命令报告，确认原进程已退出后再继续。</p><p class="path">本次${label} ID：${esc(g.inFlight.id)}</p></section>`
  }
  else if (g.inFlight && !running(g)) {
    const heading = g.inFlight.answered ? '模型答复已确认，待核对本轮操作' : '执行中断，结果尚未确认'
    attention = `<section class="attention"><h2>${heading}</h2><p>先核对工作目录与最近的验收记录。旧进程退出后，填写核对说明再继续。</p><p class="path">执行阶段：${esc(g.inFlight.phase || '模型请求')}</p></section>`
  }
  else if (g.state === 'blocked') attention = `<section class="attention"><h2>需要处理后继续</h2><p class="prose">${esc(g.errors?.at(-1)?.message || g.checkpoints.at(-1)?.result.next || '请核对最新进度并补充说明。')}</p></section>`
  const mode = (key, label, symbol) => button('tab', label, `data-tab="${key}" aria-current="${tab === key}"`, symbol)
  const hasTools = g.toolCommands?.length || g.lastCommand
  $('tools').innerHTML = g.executor === 'code' ? `<nav class="tabs" aria-label="对话视图">${mode('overview', '对话', 'message-square')}${mode('files', '文件', 'files')}${mode('checks', hasTools ? '命令与验收' : '验收', 'list-checks')}</nav>` : ''
  const info = `<details class="task-info"><summary>任务信息</summary><p class="prose">${esc(g.criteria)}</p>
    ${g.project ? `<p class="path">原项目：${esc(g.project)}</p>` : ''}
    ${g.base ? `<p class="path">起始提交：<code>${esc(g.base)}</code></p>` : ''}
    ${g.workspace ? `<p class="path">${g.project ? '工作树：' : ''}${esc(g.workspace)}</p>` : ''}<p class="path">${esc(g.id)} · ${time(g.createdAt)}</p>
    ${g.quality ? `<p class="muted">交付前独立复核 · ${canDeliver(g) ? '已通过' : '待通过'}</p>` : ''}
    ${g.session ? `<p class="muted">会话 ${g.session.number} · ${guardText(g)} · 重试上限 ${g.retries ?? '持续'}</p>` : ''}
    ${g.executor !== 'demo' && !g.verifying && !['completed', 'archived'].includes(g.state) && !g.archiveTx ? button('note', '仅记录补充', disabled, 'plus') : ''}</details>`
  const open = main.querySelector('.task-info')?.open && main.dataset.goal === g.id
  main.dataset.goal = g.id
  if (changedPage) pageRoot.innerHTML = `<div class="page ${tab === 'overview' ? 'chat' : 'inspector'}"><div id="attention"></div><div id="content"></div><div class="task-actions"></div></div>`
  $('attention').innerHTML = attention
  main.querySelector('.task-actions').innerHTML = `${info}<div class="actions">${actions}</div>`
  if (open) main.querySelector('.task-info').open = true
  if (tab === 'overview') {
    const count = g.executor === 'demo' ? 0 : visible.reduce((total, part) => total + part.replies, 0)
    const key = g.id + ':' + scope
    reading = positions.get(key) || { top: attention || scope !== 'all' ? 0 : null, seen: count }
    reading.count = count
    positions.set(key, reading)
    if (changedPage) $('content').innerHTML = '<div class="overview" role="log" aria-label="对话内容"></div>'
    conversation($('content').firstElementChild, g, parts)
    const sections = [...main.querySelectorAll('.session')]
    for (const section of sections) section.hidden = scope !== 'all' && section.dataset.task !== scope
    reading.sections = sections.filter(section => !section.hidden)
    if (!g.plan && reading.top !== null && reading.parts === 1 && parts.length > 1) {
      // First handoff adds a heading above the line the user is reading.
      reading.top += main.querySelector('.session h2').offsetHeight
    }
    reading.parts = visible.length
    if (changedPage) {
      const open = new Set(localStorage.getItem('details:' + g.id)?.split(','))
      for (const details of main.querySelectorAll('details[data-detail]')) {
        if (open.has(details.dataset.detail)) details.open = true
      }
    }
    main.scrollTop = reading.top ?? (attention ? 0 : main.scrollHeight)
    updateFoldButton()
    if (!composing) updateFind()
    updateLatest()
  } else {
    if (tab === 'files') renderDiff()
    else renderCheck()
    main.scrollTop = changedPage ? 0 : top
  }
  if (!active.isConnected) restoreFocus(focus)
}

function resizePrompt() {
  prompt.style.height = 'auto'
  prompt.style.height = Math.min(prompt.scrollHeight, 160) + 'px'
  $('send').disabled = !prompt.value.trim() || sending || prompt.disabled || Boolean(busy)
}

function renderComposer(g, names = projectNames(g)) {
  const key = g?.id || 'new:' + project
  const offlineThread = !state.online && selectedId && selectedId !== 'new'
  $('dock').hidden = Boolean(offlineThread || g?.executor === 'demo' || g?.state === 'archived' || g?.archiveTx)
  if ($('dock').hidden) return
  if (draftId !== key) {
    draftId = key
    prompt.value = drafts.get(key) || ''
  }
  const path = g ? g.project : project
  $('new-mode').hidden = !!g
  if (!g) {
    for (const button of $('new-mode').querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(planned === (button.dataset.mode === 'plan')))
      button.disabled = sending
    }
    $('mode-description').textContent = planned ? '先分析，再安排子任务，最后汇总' : ''
  }
  const recent = $('recent-projects')
  recent.hidden = !!g || !!path || !state.online || !names.size
  if (recent.hidden) recent.replaceChildren()
  else {
    const projects = [...new Set(state.goals.map(item => item.project).filter(Boolean).reverse())].slice(0, 3)
    recent.innerHTML = '<span>最近项目</span>' + projects.map(folder =>
      `<button type="button" data-action="recent" data-project="${esc(folder)}" title="${esc(folder)}">${icon('folder-open')}<span>${esc(names.get(folder))}</span></button>`
    ).join('')
  }
  const blocked = g && (g.reviewTx || g.inFlight && !running(g))
  prompt.maxLength = g ? 4000 : 3000
  prompt.disabled = Boolean(blocked || g?.verifying)
  prompt.readOnly = sending
  prompt.placeholder = blocked ? '等待核对中断记录' : g?.verifying ? '正在复验…' : g ? '继续追问，或提出新的修改…' : path ? '描述你想对这个项目做的修改…' : '问个问题，或选择项目开始编程…'
  if (g?.plan && !prompt.disabled) prompt.placeholder = '补充整体要求，交给主会话重新规划…'
  if (!g && planned) prompt.placeholder = '描述完整目标、限制和验收要求…'
  if (!retryStatus.hidden) prompt.placeholder = g.state === 'paused' ? '发送追问会继续执行…' : '追问将随下一次请求一起发送…'
  $('project').hidden = Boolean(g && !path)
  $('project').querySelector('span').textContent = names.get(path) || '选择项目'
  $('project').title = g?.workspace ? `原项目：${path}\n打开工作树：${g.workspace}` : path || '选择 Git 项目'
  $('project').disabled = sending
  const options = $('options')
  const commandCount = (g || optionsFor(path)).toolCommands?.length || 0
  options.hidden = Boolean(g && !path)
  options.disabled = sending
  options.title = g ? '管理本对话的终端权限' : '项目与会话设置'
  options.setAttribute('aria-label', options.title)
  options.querySelector('span').textContent = g ? '终端权限' : '会话设置'
  $('model').querySelector('span').textContent = g?.model?.name || state.daemon?.model || modelName || '设置模型'
  const testCmd = g?.testCmd || optionsFor(path).testCmd
  const tools = commandCount ? `已允许 ${commandCount} 条命令<span>·</span>` : ''
  const quality = !g && optionsFor(path).qualityReview ? '独立复核<span>·</span>' : ''
  $('context').innerHTML = path ? `${icon('git-branch')}独立工作树<span>·</span>${quality}${tools}${icon('terminal')}<span title="${esc(JSON.stringify(testCmd))}">${esc(commandLabel(testCmd))}</span>` : ''
  $('send').title = !state.online ? '启动后台并发送' : g && ['paused', 'blocked', 'review', 'completed'].includes(g.state) ? '发送并继续执行' : '发送'
  if (!retryStatus.hidden && g.state !== 'paused') $('send').title = '保存追问，随下一次请求发送'
  $('send').setAttribute('aria-label', $('send').title)
  resizePrompt()
}

function selectConversation(id) {
  // Keep navigation and refresh available while the outgoing page is still visible.
  navigation++
  closeFind()
  for (const part of conversationControls) part.inert = true
  selectedId = id
  scope = 'all'
  tab = 'overview'
  invalidateDiff(); checksVersion++; reportVersion++; checkHistory = null
  remember(); notice()
}

async function sendMessage() {
  if (sending || busy || prompt.disabled || $('dock').hidden || $('dock').inert || !prompt.value.trim()) return
  const g = goal(), text = prompt.value.trim(), key = draftId
  if (g ? g.id !== selectedId : selectedId && selectedId !== 'new') return
  const input = g ? { command: 'message', id: g.id, text } : {
    command: 'submit', title: text, executor: project ? 'code' : 'model',
    rounds: optionsFor(project).rounds, contextTokens: optionsFor(project).contextTokens, plan: planned,
    criteria: project ? '按本次对话要求处理项目，说明实际改动与检查结果。' : '直接回答用户的问题，结合前文和最新追问。',
    ...(project && { project, testCmd: optionsFor(project).testCmd })
  }
  if (!g && project && optionsFor(project).toolCommands?.length) input.toolCommands = optionsFor(project).toolCommands
  if (!g && project && optionsFor(project).qualityReview) input.qualityReview = true
  sending = true; notice(); renderComposer(g)
  try {
    if (!state.online) {
      const settings = await api.settings()
      if (settings.error || settings.transport !== 'magpie' && !settings.hasKey) { await settingsForm(); return }
      await api.connect()
    }
    const sent = await api.invoke(input)
    drafts.delete(key)
    if (!g) {
      if (input.toolCommands) delete projectSettings.get(input.project).toolCommands
      project = ''; planned = false
    }
    if (key === draftId) {
      prompt.value = ''
      selectConversation(sent.id)
      $('filter').value = 'all'
      searchTerm = search.value = ''
    }
    await refresh(true)
    if (selectedId === sent.id) { goLatest(); prompt.focus() }
  } catch (error) {
    notice(commandError(error))
    await refresh(true)
  } finally { sending = false; renderComposer(goal()) }
}

function selectProject(path) {
  // Allow writing the request before picking its first project. Never move it between projects.
  if (!project && path && drafts.has('new:') && !drafts.has('new:' + path)) {
    drafts.set('new:' + path, drafts.get('new:'))
    drafts.delete('new:')
  }
  if (project !== path) notice()
  project = path
  render(true)
}

function codeOptions(saved) {
  return `<label class="check-field quality-option"><input name="qualityReview" type="checkbox" ${saved?.qualityReview === false ? '' : 'checked'}>
    <span>交付前独立复核<small>验收通过后另开只读会话，检查边界和调用方。发现问题会交回修复，增加模型调用。</small></span>
  </label>${toolOptions(saved?.toolCommands)}`
}

function bindProjectOptions(folder, restoreDraft) {
  const input = $('form').elements.project
  const updateOptions = () => {
    const path = input.value.trim()
    if (path === folder) return
    if (!restoreDraft && folder) input.form.elements.test.value = input.form.elements.test.defaultValue
    folder = path
    const saved = restoreDraft ? optionsFor(folder) : null
    $('tool-path').hidden = !folder
    $('tool-path').innerHTML = codeOptions(saved)
    if (!saved) return
    input.form.elements.test.value = JSON.stringify(saved.testCmd)
    input.form.elements.rounds.value = saved.rounds
    input.form.elements.contextTokens.value = saved.contextTokens
  }
  input.addEventListener('input', updateOptions)
  input.addEventListener('change', updateOptions)
}

function projectForm() {
  const saved = optionsFor(project)
  openForm('项目与会话设置', `<label class="field">Git 项目根目录<div class="row"><input name="project" value="${esc(project)}" placeholder="留空为普通对话">${button('pick', '选择目录')}</div></label>
    ${field('验收命令', 'test', JSON.stringify(saved.testCmd), '命令以当前用户权限运行。默认仅检查已跟踪文件的差异格式，不运行项目测试。')}
    <div id="tool-path" ${project ? '' : 'hidden'}>${codeOptions(saved)}</div>
    ${guardFields(saved)}
    <label class="check-field"><input type="checkbox" name="plan" ${planned ? 'checked' : ''}>主会话分析并安排子任务</label>`, '确定', data => {
    const path = data.get('project').trim()
    const testCmd = path ? parseCommand(data.get('test')) : defaultTest
    const toolCommands = path ? allowedCommands(data) : []
    projectSettings.set(path, { testCmd, toolCommands, qualityReview: data.has('qualityReview'),
      rounds: Number(data.get('rounds')), contextTokens: Number(data.get('contextTokens')) })
    planned = data.has('plan')
    selectProject(path)
  })
  bindProjectOptions(project, true)
}

function commandForm(g) {
  openForm('管理终端权限', `<p class="path">${esc(g.project)}</p>${toolOptions(g.toolCommands, true)}
    <p class="guard-help">保存后对新调用生效。要中止正在运行的命令，请暂停对话。</p>`, '保存权限', async data => {
    const toolCommands = allowedCommands(data)
    await api.invoke({ command: 'commands', id: g.id, toolCommands, expectedToolCommands: g.toolCommands || [] })
    toast(toolCommands.length ? `本对话已允许 ${toolCommands.length} 条工具命令。` : '已清空本对话的工具命令。')
  })
}

function guardForm(g) {
  const requests = g.session.requests == null ? '' : ` · 已发起 ${g.session.requests} 次请求`
  openForm('调整会话守护', `<p class="guard-current">第 ${g.session.number} 段 · ${guardText(g)}${requests}</p>
    ${guardFields(g)}
    <p class="guard-help">保存后从下一轮生效。网络重试会增加请求次数。上下文优先采用服务用量，缺少时按文本估算。</p>`, '保存设置', async data => {
    await api.invoke({ command: 'guards', id: g.id, rounds: Number(data.get('rounds')), contextTokens: Number(data.get('contextTokens')) })
    toast('守护设置已保存，从下一轮生效。')
  })
}

function editTaskForm(g, id) {
  const task = g.plan.tasks.find(item => item.id === id)
  const help = task.state === 'running' ? '保存后以新要求继续。未采用的旧回复将丢弃，已开始的文件写入会先记录结果。' : '保存后，子会话会按新要求执行。'
  openForm('修改子任务', `<label class="field">任务名称<input name="title" maxlength="100" required value="${esc(task.title)}"></label>
    <label class="field">任务要求<textarea rows="5" name="description" maxlength="4000" required>${esc(task.description)}</textarea></label>
    <p class="guard-help">${help}</p>`, '保存修改', async data => {
    await api.invoke({ command: 'edit-task', id: g.id, taskId: id, title: data.get('title'), description: data.get('description'), revision: task.revision })
    toast('子任务要求已更新。')
  })
}

const checkPurpose = value => ({ model: '自动验收', finish: '完成前复验', legacy: '旧版记录', tool: '工具命令' })[value] || '验收'
const checkResult = value => value.error ? '报告不可读' : value.reason === 'cancelled' ? '已中断' : value.passed ? '通过' : '未通过'
const checkTime = value => new Date(value).toLocaleString('zh-CN', { hour12: false })
function checksSource() {
  const g = goal()
  return JSON.stringify([g.id, g.lastRealTest?.id, g.lastRealTest?.finishedAt, g.lastCommand?.id, g.inFlight?.id, g.inFlight?.phase, running(g)])
}

function checkOption(item, selected) {
  const name = item.argv ? ' · ' + commandLabel(item.argv) : ''
  const label = item.error ? '不可读记录 · ' + item.id.slice(0, 8) :
    `${checkPurpose(item.purpose)}${name} · ${checkResult(item)} · ${checkTime(item.startedAt)}`
  return `<option value="${esc(item.id)}" ${item.id === selected ? 'selected' : ''}>${esc(label)}</option>`
}

function renderCheck() {
  if (tab !== 'checks' || goal()?.executor !== 'code' || !$('content')) return
  const focus = focusKey(), g = goal(), history = checkHistory?.goalId === g.id ? checkHistory : null
  const items = history?.items || [], check = history?.report
  const valid = items.filter(item => !item.error), warnings = items.length - valid.length
  const tests = valid.filter(item => item.purpose !== 'tool')
  const tools = valid.length - tests.length
  const summary = `${tests.length} 次验收 · ${tests.filter(item => item.passed).length} 次通过` +
    (tools ? ` · ${tools} 次工具命令` : '') + (warnings ? ` · ${warnings} 份报告不可读` : '')
  const reasons = { cancelled: '已中断', timeout: '超时', 'output-limit': '输出超限', 'record-failed': '进程信息保存失败', project: '项目检查失败' }
  const reason = check && (reasons[check.reason] || check.reason || (check.exitCode === null || check.exitCode < 0 ? '未能正常结束' : '正常结束'))
  let body = '<p class="muted" role="status">正在读取记录…</p>'
  if (history?.error) body = `<p class="error-text" role="alert">${esc(history.error)} 请点击“刷新记录”重试。</p>`
  else if (history && !history.loading && !items.length) body = `<p class="muted">${g.lastRealTest || g.lastCommand ? '未找到已保存的报告。对话中保留了最近的执行结果。' : '尚无验收结果。'}</p><p class="path">${esc(JSON.stringify(g.testCmd))}</p>`
  else if (items.length) {
    body = `<p class="muted">${summary}</p><label class="field" for="check-choice">选择记录
      <select id="check-choice">${items.map(item => checkOption(item, history.selectedId)).join('')}</select></label>`
    if (history.loading || history.reportLoading) body += '<p class="muted" role="status">正在读取报告…</p>'
    else if (history.reportError) body += `<p class="error-text" role="alert">${esc(history.reportError)} 其他记录仍可查看，修复文件后点击“刷新记录”。</p>`
    else if (check) body += `<div data-check-detail="${esc(check.id)}"><div class="row between"><h3>${checkPurpose(check.purpose)}</h3>
      <span class="badge ${check.passed ? 'completed' : 'blocked'}">${checkResult(check)}</span></div>
      <p class="path">${esc(JSON.stringify(check.argv))}</p>
      <div class="meta"><span>退出码 <strong>${esc(check.exitCode ?? '未返回')}</strong></span><span>${esc(reason)}</span><span>进程 ${esc(check.pid ?? '未启动')}</span></div>
      <p class="muted">${esc(checkTime(check.startedAt))} → ${esc(checkTime(check.finishedAt))}</p><p class="path">${esc(check.cwd)}</p>
      ${compilerLocations(check)}<pre id="check-output" class="log" tabindex="0">${esc(check.output || '此命令没有输出。')}</pre></div>`
  }
  let inProgress = ''
  if (g.inFlight?.phase === 'check') {
    const label = g.inFlight.purpose === 'tool' ? '工具命令' : '验收'
    if (running(g)) inProgress = `<p class="muted" role="status">正在执行${label}，新结果保存后会出现在列表中。</p>`
    else if (history && !history.loading && !history.error && !items.some(item => item.id === g.inFlight.id)) {
      inProgress = `<p class="muted">列表中没有本次${label}的报告。</p>`
    }
  }
  const title = tools || g.toolCommands?.length ? '命令与验收' : '验收历史'
  $('content').innerHTML = `<section class="section"><div class="row between"><h2>${title}</h2>${button('checks-refresh', '刷新记录', history?.loading ? 'disabled' : '')}</div>
    ${inProgress}${body}<p class="muted">确认完成时会在工作树中重新运行验收命令。应用到原项目后请在原项目运行集成测试。</p></section>`
  restoreFocus(focus)
}

async function loadChecks(requestedId) {
  const g = goal()
  if (g?.executor !== 'code') return
  const version = ++checksVersion, id = g.id
  reportVersion++
  checkHistory = { ...(checkHistory?.goalId === id ? checkHistory : { items: [], selectedId: '', followLatest: true }), goalId: id, source: checksSource(), loading: true, error: '', reportError: '' }
  renderCheck()
  try {
    const value = await api.invoke({ command: 'checks', id })
    if (version !== checksVersion || id !== selectedId) return
    checkHistory.items = value.checks; checkHistory.loading = false
    if (requestedId) {
      if (!value.checks.some(item => item.id === requestedId)) throw new Error('找不到这次执行的报告。')
      checkHistory.selectedId = requestedId
      checkHistory.followLatest = false
    }
    const pending = !running(g) && g.inFlight?.phase === 'check' && value.checks.find(item => item.id === g.inFlight.id)
    const selected = !checkHistory.followLatest && value.checks.some(item => item.id === checkHistory.selectedId) ? checkHistory.selectedId : pending?.id || value.checks[0]?.id || ''
    await loadCheck(selected)
  } catch (error) {
    if (version === checksVersion && id === selectedId) { checkHistory.error = error.message; checkHistory.loading = false; renderCheck() }
  }
}

async function loadCheck(checkId) {
  const history = checkHistory, version = ++reportVersion
  history.selectedId = checkId; history.report = null; history.reportError = ''; history.reportLoading = Boolean(checkId)
  const item = history.items.find(item => item.id === checkId)
  if (item?.error) { history.reportError = item.error; history.reportLoading = false }
  renderCheck()
  if (!checkId || item?.error) return
  try {
    const value = await api.invoke({ command: 'check', id: history.goalId, checkId })
    if (version !== reportVersion || history !== checkHistory || history.goalId !== selectedId) return
    history.report = value
  } catch (error) {
    if (version === reportVersion && history === checkHistory && history.goalId === selectedId) history.reportError = error.message
  } finally {
    if (version === reportVersion && history === checkHistory && history.goalId === selectedId) { history.reportLoading = false; renderCheck() }
  }
}

function reviewConflict(conflict) {
  if (!conflict) return ''
  const disabled = busy ? 'disabled' : ''
  const recheck = button('recheck-files', '重新核对所选文件', disabled, 'refresh-cw')
  if (conflict.kind === 'head-changed') {
    return `<div class="review-conflict" role="status"><strong>原项目的提交已变化，无法应用</strong>
      <div class="review-commits"><span>对话起点 ${commit(conflict.base)}</span><span>原项目当前提交 ${commit(conflict.head)}</span></div>
      <p>下方是旧工作树的差异。新对话会在发送时从原项目的最新提交开始，旧工作树和记录会保留。</p>
      <div class="actions">${button('new-at-head', '基于当前提交新建对话', `class="primary" ${disabled}`, 'square-pen')}${recheck}</div></div>`
  }
  const related = state.goals.find(item => item.id === conflict.goalId)
  const number = related && duplicateNumbers(state.goals).get(related.id)
  const link = related ? button('select', '查看相关对话' + (number ? ` #${number} ` : '') + '「' + related.title.slice(0, 42) + (related.title.length > 42 ? '…' : '') + '」', `data-id="${esc(related.id)}" title="${esc(related.title)}"`) : ''
  return `<div class="review-conflict" role="status"><strong>暂不能应用</strong><span class="path">${esc(conflict.files.join('、'))}</span>
    <p>${esc(conflict.message)}</p><div class="actions">${recheck}${link}</div></div>`
}

function canDeliver(g) {
  if (!g.quality) return true
  return g.quality.stage === 'passed' && ['review', 'completed'].includes(g.state) &&
    g.checkpoints.at(-1)?.review?.verdict === 'pass' && g.notes.length === g.checkpoints.at(-1).input.notesCount
}

function reviewSelection() {
  if (!diff) return `<p class="muted">${button('diff', '读取文件差异', busy ? 'disabled' : '')}</p>`
  if (diff.error) return `<p class="error-text">${esc(diff.error)}</p>`
  if (!diff.files.length) return '<p class="muted">目标工作树与基线没有文件差异。</p>'
  const allowed = canDeliver(goal())
  const disabled = busy || !allowed || diff.loading || !selected.size || !diff.hash || diff.truncated || diff.conflict
  const choices = diff.files.map(file => `<label><input type="checkbox" data-file="${esc(file)}" ${selected.has(file) ? 'checked' : ''} ${busy ? 'disabled' : ''}><span>${esc(file)}</span></label>`).join('')
  const patch = diff.loading ? '正在读取所选差异…' : diffLines(diff.text || '选择文件以预览差异。')
  return `<div class="review-layout"><div class="file-list">${choices}</div><div>
    ${reviewConflict(diff.conflict)}<pre class="diff" tabindex="0">${patch}</pre>
    ${diff.truncated ? '<p class="error-text">差异显示不完整，请减少所选文件或打开工作目录核对。</p>' : ''}
    ${allowed ? '' : '<p class="muted">当前要求通过验收和独立复核后可应用文件。</p>'}
    ${button('apply', '应用所选文件（' + selected.size + '）', `class="primary" ${disabled ? 'disabled' : ''}`)}
  </div></div>`
}

function appliedBatch(batch) {
  const next = batch.supersededBy
  const action = next ? `<small>文件有后续应用（批次 ${esc(next.batchId.slice(0, 8))}），此批次无法再整体撤销。</small>`
    : button('undo', '撤销此批次', `data-batch="${esc(batch.id)}" ${busy ? 'disabled' : ''}`)
  return `<div class="batch"><div><p>${esc(batch.files.join('、'))}</p><small>批次 ${esc(batch.id.slice(0, 8))}</small></div>${action}</div>`
}

function renderDiff() {
  const box = $('content'), g = goal()
  if (!box || tab !== 'files') return
  const focus = focusKey()
  if (g.state === 'archived' || g.archiveTx) {
    box.innerHTML = '<section class="section"><h2>文件保存在归档中</h2><p class="muted">恢复工作树后可预览、应用或撤销文件；验收记录仍可直接查看。</p></section>'
    return
  }
  const blocked = running(g) || g.inFlight || g.reviewTx
  if (blocked) {
    box.innerHTML = `<section class="section"><h2>暂不能审查文件</h2><p class="muted">${g.verifying ? '完成前复验正在进行。' : '请先暂停目标并等待执行退出；存在中断记录时，先完成上方核对与继续操作。'}</p></section>`
    return
  }
  const batches = g.batches.filter(batch => !batch.undone)
  box.innerHTML = `<section class="section"><div class="row between"><h2>选择要应用的文件</h2>${button('diff', '重新读取差异', busy ? 'disabled' : '')}</div>
    <p class="muted">勾选后查看工作树差异。应用时会再次核对原项目，保留暂存区。</p>${reviewSelection()}</section>
    ${batches.length ? `<section class="section"><h2>已应用的批次</h2>${batches.map(appliedBatch).join('')}</section>` : ''}`
  restoreFocus(focus)
}

async function loadDiff(files, rejection = '') {
  const g = goal(), id = g.id, version = ++diffVersion
  const current = () => version === diffVersion && id === selectedId
  if (diff) { diff.hash = ''; diff.conflict = null; diff.loading = true; renderDiff() }
  try {
    const value = await readDiff(g, files, current)
    if (!current()) return
    if (!files) { selected = new Set(); diff = { files: value.files, text: '', hash: '' } }
    else {
      const conflict = value.conflict || (rejection ? { message: rejection, files } : null)
      diff = { ...diff, text: value.text, hash: value.hash, conflict, truncated: value.truncated, loading: false }
    }
  } catch (error) {
    if (!current()) return
    diff = { files: diff?.files || [], error: error.message }
  }
  renderDiff()
}

function openForm(title, fields, submit, task) {
  formVersion++
  $('form-submit').disabled = false
  $('dialog-title').textContent = title; $('fields').innerHTML = fields; $('form-error').textContent = ''; $('form-submit').textContent = submit
  formTask = task; $('dialog').showModal()
  $('fields').querySelector('textarea, input, select')?.focus()
}
const field = (label, name, value = '', help = '', type = 'text') => `<label class="field">${label}<input name="${name}" type="${type}" value="${esc(value)}">${help ? `<small>${help}</small>` : ''}</label>`

async function createForm() {
  openForm('新建目标', `<label class="field">任务类型<select name="executor"><option value="code">代码任务</option><option value="model">文本任务</option><option value="demo">后台演示 · 无需密钥</option></select></label><label class="field">目标<textarea name="title" rows="2" required maxlength="3000" placeholder="具体说明要完成什么"></textarea></label><label class="field">验收条件<textarea name="criteria" rows="2" required maxlength="8000" placeholder="怎样判断这件事已经完成"></textarea></label><div id="code-fields"><label class="field">Git 项目根目录<div class="row"><input name="project" placeholder="选择已有提交的 Git 仓库">${button('pick', '选择目录')}</div></label>${field('验收命令（JSON 参数数组）', 'test', '["npm","test"]', '请仅在可信项目运行。')}<div id="tool-path" hidden>${codeOptions()}</div></div><div id="demo-fields" hidden>${field('每步间隔（毫秒）', 'stepMs', '5000', '演示固定完成两步，方便观察关窗后是否继续。', 'number')}</div><details id="advanced"><summary>会话与重试设置</summary>
    ${guardFields({ rounds: 100 })}
    <label class="check-field"><input type="checkbox" name="plan">主会话分析并安排子任务</label>
    ${field('额外重试次数', 'retries', '5', '填 forever 表示持续重试。')}</details>`, '提交并执行', async data => {
    const input = { command: 'submit', title: data.get('title'), criteria: data.get('criteria'), executor: data.get('executor') }
    if (input.executor === 'demo') input.stepMs = Number(data.get('stepMs'))
    else {
      input.rounds = Number(data.get('rounds'))
      input.contextTokens = Number(data.get('contextTokens'))
      input.plan = data.has('plan')
      input.retries = data.get('retries') === 'forever' ? 'forever' : Number(data.get('retries'))
    }
    if (input.executor === 'code') {
      input.project = data.get('project').trim()
      input.testCmd = parseCommand(data.get('test'))
      if (data.has('qualityReview')) input.qualityReview = true
      const commands = allowedCommands(data)
      if (commands.length) input.toolCommands = commands
    }
    const created = await api.invoke(input)
    selectConversation(created.id)
    toast('目标已提交，关闭窗口后后台仍会继续。')
  })
  bindProjectOptions('', false)
}

async function settingsForm() {
  const settings = await api.settings()
  if ($('dialog').open) return
  const magpie = settings.transport === 'magpie'
  const chat = magpie ? settings.chat : settings
  let preferred = magpie ? settings.name : ''
  let gateway = '', request = 0
  openForm('模型与后台设置', `<p class="muted">模型设置在本机加密保存。更换前先停止后台，正在执行的目标会保留待核对记录。</p>
    ${settings.error ? `<p class="error-text">${esc(settings.error)}</p>` : ''}
    <label class="field">连接方式<select name="transport">
      <option value="chat">Chat Completions</option>
      <option value="magpie" ${magpie ? 'selected' : ''}>Magpie · Codex</option>
    </select></label>
    <div id="chat-fields">
      ${field('API 基址', 'baseUrl', chat?.baseUrl)}
      ${field('模型名称', 'name', chat?.name)}
      ${field('API 密钥', 'key', '', chat?.hasKey ? '已配置。留空保留同一服务的密钥。' : '尚未配置。后台演示无需密钥。', 'password')}
      <label class="check-field"><input name="erase" type="checkbox">清除已保存的密钥</label>
    </div>
    <div id="magpie-fields" hidden>
      <p class="muted">使用本机 Codex CLI，发送时按所选模型申请临时网关密钥。</p>
      <div class="field"><label for="magpie-model">供应商与模型</label><div class="row">
        <select id="magpie-model" name="magpieModel" aria-describedby="magpie-status magpie-name" disabled required></select>
        <button type="button" id="magpie-refresh">刷新列表</button>
      </div></div>
      <p id="magpie-status" class="muted" role="status"></p>
      <p id="magpie-name" class="path"></p>
      <p id="magpie-url" class="path"></p>
    </div>
    <p class="path">数据目录：${esc(settings.home)}</p>
    <div class="actions">${button('stop', '停止后台', 'class="danger"')}${button('connect', '启动后台')}</div>
    <p id="settings-status" class="muted">${state?.online ? '后台正在运行，停止后才能保存新设置。' : '后台未运行。'}</p>
    <details id="diagnostics-panel"><summary>运行诊断</summary><p class="muted">检查本机运行环境和已保存的模型配置。尚未保存的输入不参与检查；不会发起模型请求。</p>${button('diagnostics', '检查本机环境')}<p id="diagnostics-status" class="muted" role="status"></p><div id="diagnostics-result"></div></details>`, '保存设置', async data => {
    const useMagpie = data.get('transport') === 'magpie'
    const name = data.get('magpieModel')
    if (useMagpie && (!gateway || !name)) throw new Error('请先选择 Magpie 模型。')
    transport.disabled = reload.disabled = magpieModel.disabled = true
    try {
      const saved = await api.configure(useMagpie
        ? { transport: 'magpie', baseUrl: gateway, name }
        : { transport: 'chat', baseUrl: data.get('baseUrl'), name: data.get('name'), key: data.get('key'), erase: data.has('erase') })
      if (version !== formVersion || !$('dialog').open) return
      modelName = saved.name
      toast('模型设置已加密保存，启动后台后生效。')
    } finally {
      transport.disabled = reload.disabled = false
      magpieModel.disabled = !useMagpie
    }
  })
  const version = formVersion
  const { transport, magpieModel } = $('form').elements
  const status = $('magpie-status'), reload = $('magpie-refresh')
  const start = $('fields').querySelector('[data-action=connect]')
  function updateStartup() {
    const switching = transport.value !== settings.transport || magpie && (gateway !== settings.baseUrl || magpieModel.value !== settings.name)
    start.disabled = switching
    start.title = switching ? '请先保存模型设置' : ''
    if (!state.online) $('settings-status').textContent = switching ? '先保存设置，再发送消息即可启动后台。' : '后台未运行，可以保存设置。'
  }
  function showModel() {
    $('magpie-name').textContent = magpieModel.value ? '模型全名：' + magpieModel.value : ''
    $('form-submit').disabled = !magpieModel.value
    updateStartup()
  }
  async function loadModels() {
    const sequence = ++request
    const current = () => sequence === request && version === formVersion && $('dialog').open
    gateway = ''
    $('magpie-url').textContent = ''
    $('form-error').textContent = ''
    magpieModel.replaceChildren(new Option('请选择模型', ''))
    magpieModel.disabled = reload.disabled = true
    showModel()
    status.className = 'muted'
    status.textContent = '正在读取本机 Magpie 模型…'
    try {
      const { baseUrl, models } = await api.magpie()
      if (!current()) return
      gateway = baseUrl
      $('magpie-url').textContent = '网关地址：' + baseUrl
      for (const { id, provider } of models) magpieModel.add(new Option(provider + ' · ' + id.slice(id.indexOf('/') + 1), id))
      magpieModel.disabled = !models.length
      if (models.some(model => model.id === preferred)) magpieModel.value = preferred
      status.textContent = ''
      if (!models.length) status.textContent = '请在 Magpie 中配置可用模型，然后刷新列表。'
      else if (preferred && !magpieModel.value) status.textContent = '原模型已不在列表中，请重新选择。'
      showModel()
    } catch (error) {
      if (!current()) return
      status.className = 'error-text prose'
      status.textContent = error.message
    } finally { if (current()) reload.disabled = false }
  }
  function switchTransport() {
    const useMagpie = transport.value === 'magpie'
    $('chat-fields').hidden = useMagpie
    for (const input of $('chat-fields').querySelectorAll('input')) input.disabled = useMagpie
    $('magpie-fields').hidden = !useMagpie
    $('form-error').textContent = ''
    if (useMagpie) return loadModels()
    request++
    magpieModel.disabled = true
    $('form-submit').disabled = false
    updateStartup()
  }
  magpieModel.addEventListener('change', () => {
    preferred = magpieModel.value
    status.textContent = ''
    showModel()
  })
  transport.addEventListener('change', switchTransport)
  reload.addEventListener('click', loadModels)
  switchTransport()
}

function diagnosticRows(checks) {
  const statuses = { ok: '通过', warning: '提示', error: '需处理' }
  return `<ul class="timeline">${checks.map(check => `<li data-diagnostic="${esc(check.id)}" data-status="${esc(check.status)}"><div class="row between"><h3>${esc(check.label)}</h3><span class="badge ${check.status === 'ok' ? 'completed' : 'blocked'}">${statuses[check.status]}</span></div><p>${esc(check.detail)}</p>${check.path ? `<p class="path">${esc(check.path)}</p>` : ''}${check.baseUrl ? `<p class="path">${esc(check.baseUrl)} · ${esc(check.name)}</p>` : ''}${check.action ? `<p class="${check.status === 'error' ? 'error-text' : 'muted'}">${esc(check.action)}</p>` : ''}</li>`).join('')}</ul>`
}

async function runDiagnostics(element) {
  const version = formVersion, result = $('diagnostics-result'), status = $('diagnostics-status')
  if (!result || !status) return
  element.disabled = true; result.replaceChildren(); status.textContent = '正在检查本机环境…'
  const current = () => version === formVersion && $('dialog').open && result === $('diagnostics-result')
  try {
    const report = await api.diagnostics()
    if (!current()) return
    status.textContent = (report.hasErrors ? '检查完成，有问题需要处理。' : report.hasWarnings ? '检查完成，请查看提示。' : '本机检查通过。') + ' 此结果不代表模型服务联网可用。'
    const active = report.daemon
    result.innerHTML = `<p class="muted">检查于 ${esc(new Date(report.checkedAt).toLocaleString('zh-CN', { hour12: false }))}</p><section class="section"><h3>数据与存档</h3>${diagnosticRows(report.checks)}</section><section class="section"><h3>下次从桌面启动</h3>${diagnosticRows(report.startup)}</section><section class="section"><h3>当前后台${active.pid ? ' · PID ' + esc(active.pid) : ''}</h3>${active.checks ? diagnosticRows(active.checks) : `<p class="muted">${esc(active.detail)}</p>${active.action ? `<p>${esc(active.action)}</p>` : ''}`}</section>`
  } catch {
    if (current()) status.textContent = '本机诊断未完成，请重试；若仍失败，可从终端运行 doctor 查看。'
  } finally { if (current()) element.disabled = false }
}

async function act(action, element) {
  clearTimeout(toastTimer); $('toast').hidden = true
  if (action === 'feedback') return openFeedback(state)
  if (action === 'plan-mode') {
    planned = element.dataset.mode === 'plan'
    renderComposer(null)
    prompt.focus()
    return
  }
  if (action === 'plan-panel') return togglePlan()
  if (action === 'close-plan') return hidePlan()
  if (action === 'toggle-branch') return toggleBranch(element)
  if (action === 'guards' || action === 'guard-quick') return guardForm(goal())
  if (action === 'edit-task' || action === 'edit-current') return editTaskForm(goal(), element.dataset.task)
  if (action === 'scope' || action === 'leave-scope') {
    if ($('plan-drawer').open) hidePlan()
    scope = element.dataset.scope || 'all'
    tab = 'overview'
    render(true)
    if (document.activeElement === document.body) $('show-plan').focus({ preventScroll: true })
    return
  }
  if (action === 'cancel') { $('dialog').close(); return }
  if (action === 'sidebar') {
    showSidebar(document.body.classList.contains('rail-hidden'))
    return
  }
  if (action === 'hide-sidebar') return dismissSidebar()
  if (action === 'clear-search') {
    search.value = ''
    filterConversations()
    search.focus()
    return
  }
  if (action === 'find') return findBar.hidden ? startFind() : closeFind(true)
  if (action === 'find-close') return closeFind(true)
  if (action === 'find-next' || action === 'find-prev') return revealHit(moveFind(action === 'find-next' ? 1 : -1))
  if (action === 'fold-history') return foldSessions()
  if (action === 'new' || action === 'new-at-head' || action === 'select') {
    if (sending) return
    let hint = ''
    if (action === 'new-at-head') {
      if (busy || diff?.conflict?.kind !== 'head-changed') return
      // A general chat draft must stay separate, even when this project has no draft yet.
      project = goal().project
      const key = 'new:' + project
      if (drafts.has(key)) hint = '已保留这个项目的新对话草稿。'
      else { drafts.set(key, goal().title); hint = '仅填入了首条需求，请补充后续要求。' }
    }
    if (compact.matches) showSidebar(false)
    selectConversation(action === 'select' ? element.dataset.id : 'new')
    const version = navigation
    await refresh(true)
    if (version === navigation && selectedId === 'new' && !goal()) {
      prompt.focus()
      if (hint) toast(hint + '请核对验收命令后发送。')
    }
    return
  }
  const view = navigation
  if (action === 'project') {
    if (goal()) return api.folder(goal().id)
    const version = formVersion
    const path = await api.pick()
    if (path && view === navigation && version === formVersion && !goal()) { selectProject(path); prompt.focus() }
    return
  }
  if (action === 'recent' && !goal() && !sending) {
    selectProject(element.dataset.project)
    prompt.focus()
    return
  }
  if (action === 'options') return goal() ? commandForm(goal()) : projectForm()
  if (action === 'session-index' || action === 'jump-session') {
    if (element.dataset.id !== selectedId || goal()?.id !== selectedId || pageRoot.inert) return
    if (action === 'session-index') {
      const list = $('session-list')
      list.hidden = !list.hidden
      element.setAttribute('aria-expanded', String(!list.hidden))
      if (list.hidden) localStorage.setItem('hide-sessions:' + selectedId, '1')
      else localStorage.removeItem('hide-sessions:' + selectedId)
      return
    }
    if (compact.matches) showSidebar(false)
    if ($('plan-drawer').open) hidePlan()
    const targetScope = scope === 'all' ? 'all' : element.dataset.scope || 'all'
    if (tab !== 'overview' || scope !== targetScope) {
      tab = 'overview'
      scope = targetScope
      render(true)
    }
    const anchor = main.querySelector(`.session-toggle[data-session="${CSS.escape(element.dataset.session)}"]`)
    if (!anchor) return
    expandSession(anchor, true)
    anchor.scrollIntoView({ block: 'start' })
    anchor.focus({ preventScroll: true })
    updateFoldButton()
    updateLatest(anchor.closest('.session'))
    return
  }
  if (action === 'toggle-progress') {
    const section = element.closest('.session')
    const previous = element.getBoundingClientRect().top
    expandProgress(element, element.getAttribute('aria-expanded') !== 'true')
    main.scrollTop += element.getBoundingClientRect().top - previous
    updateLatest(section)
    return
  }
  if (action === 'toggle-session') {
    expandSession(element, element.getAttribute('aria-expanded') !== 'true')
    updateFoldButton()
    updateLatest(element.closest('.session'))
    return
  }
  if (action === 'latest') { goLatest(); (prompt.disabled || $('dock').hidden ? main : prompt).focus({ preventScroll: true }); return }
  if (action === 'preview') {
    await preview(element, goal())
    if (view === navigation && !composing) updateFind()
    return
  }
  if (action === 'copy') {
    const result = goal().checkpoints[Number(element.dataset.step)].result
    await navigator.clipboard.writeText(result.answer || result.summary)
    if (view === navigation) toast('已复制回复')
    return
  }
  if (action === 'tab') {
    if (element.closest('#plan-drawer')) hidePlan()
    tab = element.dataset.tab; render(true)
    if (tab !== 'overview') $('main').scrollTop = 0
    if (tab === 'checks') await loadChecks(element.dataset.check)
    if (tab === 'files' && !diff && !running(goal()) && !goal().inFlight && !goal().reviewTx && !goal().archiveTx && goal().state !== 'archived') await loadDiff()
    return
  }
  if (action === 'refresh') { notice(); await refresh(true); if (view === navigation && tab === 'checks') await loadChecks(); return }
  if (action === 'checks-refresh') { await loadChecks(); return }
  if (action === 'settings') return settingsForm()
  if (action === 'diagnostics') return runDiagnostics(element)
  if (action === 'create') return createForm()
  if (action === 'pick') {
    const version = formVersion, input = $('form').elements.project
    const path = await api.pick()
    if (path && version === formVersion && $('dialog').open) {
      input.value = path
      input.dispatchEvent(new Event('change'))
    }
    return
  }
  const g = goal()
  if (action === 'note' || action === 'resume' && g.inFlight) {
    const checking = action === 'resume'
    const id = g.id
    openForm(checking ? '核对中断后继续' : '补充要求', `<p class="muted">${checking ? '请记录已核对的文件、结果和可安全继续的步骤。后台不会重放未核对的执行。' : '新要求会进入后续轮次。目标正在等待审查时，补充后需继续执行并重新验收。'}</p><label class="field">${checking ? '核对说明' : '补充内容'}<textarea name="text" rows="5" required maxlength="4000"></textarea></label>`, checking ? '已核对，继续执行' : '添加补充', data => api.invoke(checking ? { command: 'resume', id, checked: data.get('text') } : { command: 'note', id, text: data.get('text') }))
    return
  }
  if (busy) return
  const retryControl = retryStatus.contains(element)
  busy = action; notice(); render(true)
  try {
    if (action === 'connect') { await api.connect(); toast('后台已启动。') }
    else if (action === 'stop') { await api.stop(); toast('后台正在停止，目标记录已保留。') }
    else if (action === 'diff') await loadDiff()
    else if (action === 'recheck-files') await loadDiff([...selected])
    else if (action === 'archive-preview') {
      const version = formVersion
      const preview = await api.invoke({ command: 'archive-preview', id: g.id })
      if (view !== navigation || version !== formVersion || $('dialog').open) return
      const names = preview.ignored.slice(0, 12)
      openForm('归档已完成的工作树', `<p>确认后会先备份，再解除此目标的 Git 工作树引用。原项目、验收报告与撤销备份保留。</p><div class="meta"><span>文件 ${preview.files}</span><span>大小 ${(preview.bytes / 1024 / 1024).toFixed(2)} MiB</span><span>本地提交 ${preview.localCommits}</span></div><p class="path">${esc(preview.workspace)}</p><p class="muted">忽略文件也会保存到本机归档，请核对其中的私有内容。</p>${names.length ? `<pre class="log">${esc(names.join('\n'))}${preview.ignored.length > names.length ? '\n…共 ' + preview.ignored.length + ' 个忽略文件' : ''}</pre>` : '<p class="muted">没有忽略文件。</p>'}`, '备份并归档', async () => {
        await api.invoke({ command: 'archive', id: g.id, hash: preview.hash })
        if (view !== navigation) return
        invalidateDiff(); toast('工作树已归档，备份和验收记录保留。')
      })
    }
    else {
      const input = { command: action, id: g.id }
      if (action === 'apply') { input.files = [...selected]; input.hash = diff?.hash }
      if (action === 'undo') input.batch = element.dataset.batch
      try { await api.invoke(input) }
      catch (error) {
        if (action !== 'apply' || view !== navigation || !diff) throw error
        // Never leave a rejected preview actionable. A fresh read may identify a related conversation.
        await loadDiff(input.files, error.message)
        if (view !== navigation || diff?.conflict) return
        throw error
      }
      if (view !== navigation || retryControl) return
      if (['apply', 'undo', 'reconcile', 'restore', 'archive-reconcile'].includes(action)) invalidateDiff()
      toast(({ pause: '目标已暂停，正在结束当前执行。', resume: '目标已加入执行队列。', apply: '所选文件已应用到原项目。', undo: '此批次已撤销。', finish: '完成确认已执行，请查看目标状态和验收结果。', reconcile: '文件现场核对完成。', restore: '工作树已恢复，原始文件与暂存内容已核对。', 'archive-reconcile': '归档现场核对完成，请查看目标状态。' })[action] || '操作完成。')
    }
  } finally {
    busy = ''; await refresh(true)
    if (retryControl && view === navigation && document.activeElement === document.body) {
      const target = $('retry-controls').querySelector('button') || prompt
      target.focus({ preventScroll: true })
    }
    if ($('settings-status')) $('settings-status').textContent = state.online ? '后台正在运行，停止后才能保存新设置。' : '后台未运行，可以保存设置。'
  }
}

$('composer').addEventListener('submit', event => { event.preventDefault(); void sendMessage().catch(error => notice(error.message)) })
prompt.addEventListener('input', () => {
  if (prompt.value) drafts.set(draftId, prompt.value)
  else drafts.delete(draftId)
  resizePrompt()
})
prompt.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  if (!event.repeat) $('composer').requestSubmit()
})
document.addEventListener('click', event => {
  const element = event.target.closest('[data-action]')
  if (!element || element.disabled || element.closest('[inert]')) return
  // A pending close event from a dismissed dialog must not discard page errors.
  const view = navigation, version = $('dialog').open ? formVersion : null
  void act(element.dataset.action, element).catch(error => {
    if (view !== navigation || version !== ($('dialog').open ? formVersion : null)) return
    if ($('dialog').open) $('form-error').textContent = error.message
    else notice(error.message)
  })
})
function startFind() {
  if ($('find').hidden || pageRoot.inert) return
  if (compact.matches) showSidebar(false)
  if (tab !== 'overview') { tab = 'overview'; render(true) }
  openFind()
}

function revealHit(section) {
  if (!section) return
  updateFoldButton()
  updateLatest(section)
}

$('filter').addEventListener('change', filterConversations)
search.addEventListener('input', event => { if (!event.isComposing) filterConversations() })
search.addEventListener('compositionend', filterConversations)
findQuery.addEventListener('compositionstart', () => { composing = true })
findQuery.addEventListener('compositionend', () => {
  composing = false
  revealHit(updateFind(true))
})
findQuery.addEventListener('input', event => {
  if (!event.isComposing && !composing) revealHit(updateFind(true))
})
document.addEventListener('keydown', event => {
  if (document.querySelector('dialog[open]') || event.isComposing || event.keyCode === 229 || event.altKey) return
  if (event.ctrlKey && !event.shiftKey) {
    if (event.key.toLowerCase() === 'k') {
      event.preventDefault()
      showSidebar(true)
      search.focus()
      search.select()
    } else if (event.key.toLowerCase() === 'f') {
      event.preventDefault()
      startFind()
    }
    return
  }
  if (event.key === 'Escape' && event.target === search && search.value) {
    event.preventDefault()
    search.value = ''
    filterConversations()
    return
  }
  if (event.key === 'Escape' && compact.matches && !document.body.classList.contains('rail-hidden')) {
    event.preventDefault()
    dismissSidebar()
    return
  }
  if (event.target === search) {
    if (event.key === 'Enter') {
      event.preventDefault()
      $('goals').querySelector('.goal-link')?.click()
    }
    return
  }
  if (findBar.hidden || composing || findBar.inert) return
  if (event.key === 'Escape') {
    event.preventDefault()
    closeFind(true)
  } else if (event.target === findQuery && event.key === 'Enter') {
    event.preventDefault()
    revealHit(moveFind(event.shiftKey ? -1 : 1))
  }
})
$('form').addEventListener('change', event => {
  if (event.target.name !== 'executor') return
  const mode = event.target.value
  $('code-fields').hidden = mode !== 'code'; $('demo-fields').hidden = mode !== 'demo'; $('advanced').hidden = mode === 'demo'
  for (const input of $('advanced').querySelectorAll('input')) input.disabled = mode === 'demo'
})
document.addEventListener('change', event => {
  if (event.target.closest('[inert]')) return
  if (event.target.id === 'check-choice') { checkHistory.followLatest = false; void loadCheck(event.target.value); return }
  const file = event.target.dataset.file
  if (!file || busy) return
  event.target.checked ? selected.add(file) : selected.delete(file)
  if (!selected.size) { diffVersion++; diff.text = ''; diff.hash = ''; diff.conflict = null; diff.truncated = false; diff.loading = false; renderDiff() }
  else void loadDiff([...selected])
})
$('form').addEventListener('submit', async event => {
  event.preventDefault()
  if ($('form-submit').disabled) return
  $('form-submit').disabled = true; $('form-error').textContent = ''
  const version = formVersion
  try { await formTask(new FormData($('form'))); if (version === formVersion) $('dialog').close(); await refresh(true) }
  catch (error) {
    if (version === formVersion && $('dialog').open) $('form-error').textContent = commandError(error)
    else notice(commandError(error))
  }
  finally { if (version === formVersion) $('form-submit').disabled = false }
})
$('dialog').addEventListener('close', () => {
  // A queued close event can arrive after the next form has already opened.
  if (!$('dialog').open) { formVersion++; $('fields').replaceChildren(); formTask = null }
})
modelName = (await api.settings()).name
await refresh()
if (!$('dock').hidden) prompt.focus()
setInterval(updateRetryTime, 1000)
setInterval(() => { if (!busy || busy === 'finish') void refresh() }, 1500)

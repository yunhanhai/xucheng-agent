import { esc, icon } from './conversation.js'

const panel = document.getElementById('plan-panel')
const tree = document.getElementById('plan-tree')
const drawer = document.getElementById('plan-drawer')
const strip = document.getElementById('plan-strip')
const toggle = document.getElementById('show-plan')
const docked = matchMedia('(min-width: 1180px)')
const surface = document.querySelector('.surface')
const branchKey = (id, scope) => 'branch:' + id + ':' + scope
const total = value => value.toLocaleString('zh-CN')
const compact = value => value >= 1000 && value % 1000 === 0 ? value / 1000 + 'k' : total(value)
export const defaultTokens = 244000

export function guardFields(options) {
  return `<div class="pair guard-fields">
    <label class="field">每会话轮数<input name="rounds" type="number" required min="1" max="10000" value="${options.rounds}"></label>
    <label class="field">上下文上限（token）<input name="contextTokens" type="number" required min="1" max="10000000" value="${options.contextTokens ?? defaultTokens}"></label>
  </div><p class="guard-help">一次模型答复计一轮。达到上限后，下一轮在新会话段接着做。任务已完成时等你追问。</p>`
}

export function guardText(g) {
  const { tokens, turns, estimated } = g.session
  const used = tokens ? (estimated ? '约 ' : '') + compact(tokens) : '—'
  return `${turns} / ${g.rounds} 轮 · ${used} / ${compact(g.contextTokens ?? defaultTokens)} token`
}

function meters(g) {
  const { tokens, turns, estimated, number } = g.session
  const limit = g.contextTokens ?? defaultTokens
  const context = tokens ? (estimated ? '估算 ' : '') + total(tokens) : '—'
  const settings = g.state === 'archived' || g.archiveTx ? '' :
    `<button type="button" data-action="guards" aria-label="调整会话守护">${icon('sliders-horizontal')}调整</button>`
  return `<div class="meter-heading"><h3>${icon('shield-check')}会话守护</h3>${settings}</div>
    <label>最新 · 第 ${number} 段<span>${turns} / ${g.rounds} 轮</span>
      <progress value="${turns}" max="${g.rounds}"></progress></label>
    <label title="上轮上下文用量，服务未提供时使用本地估算">上下文<span>${context} / ${compact(limit)} token</span>
      <progress value="${tokens || 0}" max="${limit}"></progress></label>`
}

function layout() {
  if (drawer.open) drawer.close()
  const show = !strip.hidden && docked.matches && !localStorage.getItem('hide-plan')
  const parent = docked.matches ? surface : drawer
  if (panel.parentElement !== parent) parent.append(panel)
  surface.classList.toggle('has-panel', show)
  panel.hidden = !show
  toggle.setAttribute('aria-expanded', String(show))
}

// A click can arrive after the viewport changes but before the media query event.
function syncDock() {
  if (panel.parentElement !== (docked.matches ? surface : drawer)) layout()
}
docked.addEventListener('change', syncDock)
drawer.addEventListener('cancel', event => { event.preventDefault(); hidePlan() })
drawer.addEventListener('click', event => { if (event.target === drawer) hidePlan() })

export function hidePlan() {
  if (docked.matches) localStorage.setItem('hide-plan', '1')
  layout()
  toggle.focus({ preventScroll: true })
}

export function togglePlan() {
  syncDock()
  if (toggle.getAttribute('aria-expanded') === 'true') return hidePlan()
  if (docked.matches) {
    localStorage.removeItem('hide-plan')
    layout()
  } else {
    panel.hidden = false
    drawer.showModal()
    toggle.setAttribute('aria-expanded', 'true')
  }
  panel.querySelector('[data-action=close-plan]').focus({ preventScroll: true })
}

export function toggleBranch(button) {
  const list = button.closest('.plan-item').querySelector('.branch')
  const key = branchKey(tree.dataset.id, button.dataset.scope)
  list.hidden = !list.hidden
  button.setAttribute('aria-expanded', String(!list.hidden))
  if (list.hidden) localStorage.removeItem(key)
  else localStorage.setItem(key, '1')
}

// Each task can span many guarded handoffs, with its own fold preference in the outline.
function branch(g, key, parts) {
  const open = !!localStorage.getItem(branchKey(g.id, key))
  const links = parts.map(part => {
    const latest = part.id === g.session.id
    const number = part.session?.number || part.number
    const step = part.session?.qualityStage === 'reviewing' ? '复核' :
      part.session?.stage === 'summarizing' ? '汇总' : part.session?.stage === 'planning' ? '规划' : ''
    return `<li><button type="button" class="session-link" data-action="jump-session" data-id="${esc(g.id)}"
      data-scope="${esc(key)}" data-session="${esc(part.id)}" title="${esc(part.summary)}" ${latest ? 'data-latest' : ''}>
      <span>第 ${number} 段 ${step}${latest ? '<small>最新</small>' : ''}</span><span class="branch-summary">${esc(part.summary)}</span></button></li>`
  }).join('')
  return `<button type="button" data-action="toggle-branch" data-scope="${esc(key)}" aria-expanded="${open}" title="展开或收起各段" aria-label="展开或收起 ${parts.length} 段记录">${parts.length} 段${icon('chevron-down')}</button>
    <ol class="branch" ${open ? '' : 'hidden'}>${links}</ol>`
}

function canEdit(g, task) {
  return task && task.state !== 'done' && !g.archiveTx && !g.reviewTx && !(g.inFlight && g.state !== 'running')
}

function taskItem(g, task, scope, segments, past = false) {
  const { id, title, description, state } = task
  const labels = { done: '已完成', running: '执行中', pending: '待执行' }
  const symbols = { done: 'circle-check', running: 'circle-dot', pending: 'circle' }
  const stopped = { paused: '已暂停', blocked: '待处理', retry: '等待重试', queued: '排队中' }
  const status = state === 'running' && stopped[g.state] || labels[state]
  const editable = !past && canEdit(g, task)
  const edit = editable ? `<button type="button" data-action="edit-task" data-task="${id}" aria-label="修改子任务 ${esc(title)}">${icon('pencil')}修改</button>` : ''
  const heading = `<span class="task-title">${esc(title)}</span>`
  const name = segments.length ? `<button type="button" data-action="scope" data-scope="${id}" aria-pressed="${scope === id}" title="只看此任务 · ${esc(title)}">${heading}</button>` : heading
  return `<li class="task-row plan-item" data-state="${past ? 'past' : state}" data-task="${id}">
    <div class="task-name">${icon(past ? 'circle-dashed' : symbols[state])}${name}</div>
    <p title="${esc(description)}">${esc(description)}</p>
    <div class="task-meta"><span>${past ? '历史记录' : status}${task.revision ? ' · 已修改' : ''}</span>${edit}</div>
    ${segments.length ? branch(g, id, segments) : ''}</li>`
}

function outline(g, parts, scope) {
  const groups = Map.groupBy(parts, part => part.scope)
  const { tasks, stage } = g.plan
  const done = tasks.filter(item => item.state === 'done').length
  const current = tasks.map(item => taskItem(g, item, scope, groups.get(item.id) || [])).join('')
  const previous = [...groups].filter(([key]) => key !== 'main' && !tasks.some(task => task.id === key))
    .map(([, sections]) => {
      const task = sections.at(-1).task
      return task ? taskItem(g, task, scope, sections, true) : ''
    }).join('')
  const empty = g.state === 'blocked' ? '主会话需要你补充信息后才能继续。' : '主会话分析完成后，在这里查看和修改分工。'
  return `<button type="button" class="all-records" data-action="scope" data-scope="all" aria-pressed="${scope === 'all'}">${icon('layers')}全部记录<span>${parts.length} 段</span></button>
    <div class="main-row plan-item">
      <button type="button" data-action="scope" data-scope="main" aria-pressed="${scope === 'main'}">${icon('network')}主会话</button>
      ${branch(g, 'main', groups.get('main') || [])}
    </div>
    <div class="task-heading"><h3>子任务</h3>${tasks.length ? `<span>${done} / ${tasks.length} 已完成</span>` : ''}</div>
    ${stage === 'planning' ? `<p class="plan-empty">${empty}</p>` : `<ol class="task-list">${current}</ol>`}
    ${previous ? `<h3 class="past-heading">此前的子任务</h3><ol class="task-list">${previous}</ol>` : ''}`
}

export function renderPlan(g, parts, scope) {
  const enabled = !!g?.plan
  const changed = tree.dataset.id !== g?.id
  strip.hidden = !enabled
  if (changed) {
    tree.dataset.id = g?.id || ''
    tree.scrollTop = 0
    layout()
  }
  const quick = document.getElementById('guard-quick')
  quick.hidden = !g?.session || g.state === 'archived' || !!g.archiveTx || enabled
  if (!quick.hidden) {
    quick.title = '会话守护 · ' + guardText(g)
    quick.querySelector('span').textContent = guardText(g)
  }
  if (!enabled) {
    tree.replaceChildren()
    return
  }
  const selected = parts.find(part => part.scope === scope)
  const active = g.plan.tasks.find(task => task.state === 'running')
  const edit = document.getElementById('edit-current')
  edit.hidden = !canEdit(g, active) || scope !== 'all' && scope !== active.id
  edit.dataset.task = active?.id || ''
  const stages = { planning: '主会话规划', executing: active?.title, summarizing: '主会话汇总', done: '主会话汇总' }
  const live = g.quality?.stage === 'reviewing' ? '独立复核' : g.plan.needsReplan ? '等待重新规划' : stages[g.plan.stage]
  const mainLabel = g.quality ? '主会话 · 规划、汇总与复核' : '主会话 · 规划与汇总'
  const title = scope === 'main' ? mainLabel : selected ? selected.title : live
  const heading = document.getElementById('scope-title')
  heading.innerHTML = `${icon(scope === 'all' ? 'workflow' : 'message-square')}<strong>${esc(title)}</strong>`
  heading.title = title
  document.getElementById('leave-scope').hidden = scope === 'all'
  const top = tree.scrollTop
  tree.innerHTML = outline(g, parts, scope)
  tree.scrollTop = top
  document.getElementById('guard-status').innerHTML = meters(g)
}

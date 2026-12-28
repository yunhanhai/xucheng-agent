let refreshPanel

// Only an open, opted-in panel reads the aggregate state already available to the desktop.
export function updateFeedback(state) {
  refreshPanel?.(state)
}

export function feedbackSummary(state) {
  if (!state?.online) return null
  const recent = state.goals.slice(-20)
  const paused = recent.filter(item => ['paused', 'blocked'].includes(item.state)).length
  const retry = recent.filter(item => item.state === 'retry').length
  const review = recent.filter(item => item.state === 'review' && !item.verifying).length
  const sessions = state.goal?.session?.number || 0
  const planned = Boolean(state.goal?.plan)
  let topic = 'continuity'
  if (planned) topic = 'tasks'
  else if (sessions < 3) {
    if (paused) topic = 'recovery'
    else if (retry) topic = 'retry'
    else if (review) topic = 'review'
  }
  return { count: recent.length, paused, retry, review, sessions, planned, topic }
}

export async function openFeedback(state) {
  if (document.querySelector('dialog[open]')) return
  const opener = document.querySelector('[data-action=feedback]') || document.activeElement
  const panel = document.createElement('dialog')
  panel.id = 'feedback-dialog'
  panel.setAttribute('aria-labelledby', 'feedback-heading')
  panel.innerHTML = `<form>
    <div class="dialog-head"><h2 id="feedback-heading">改进建议</h2><button type="button" id="feedback-close">关闭</button></div>
    <label class="feedback-consent">
      <input type="checkbox" id="feedback-toggle" aria-describedby="feedback-privacy" disabled>
      同意在本机分析任务状态
    </label>
    <p id="feedback-privacy" class="muted">打开面板时，根据最近 20 条对话的状态、当前会话段数与子任务安排推荐改进方向。只保存开关，取消勾选即可停止。</p>
    <div id="feedback-signals" hidden></div>
    <div id="feedback-choose" hidden>
      <label class="field">改进方向<select id="feedback-topic"></select></label>
    </div>
    <section id="feedback-draft" aria-label="Issue 预览" hidden>
      <h3 id="feedback-title"></h3>
      <p id="feedback-body"></p>
    </section>
    <p class="muted" id="feedback-destination">每次确认后，浏览器仅将预览中的固定标题和正文带到 GitHub。你可以在网页上修改并最终提交。</p>
    <p id="feedback-repository"></p>
    <p id="feedback-status" role="status">正在读取设置…</p>
    <footer hidden>
      <button type="button" id="feedback-preview" class="primary">预览建议</button>
      <button type="button" id="feedback-back" hidden>返回修改</button>
      <button type="button" id="feedback-open" class="primary" aria-describedby="feedback-destination feedback-repository" hidden>同意并打开 GitHub</button>
    </footer>
  </form>`
  const find = name => panel.querySelector('#feedback-' + name)
  const toggle = find('toggle'), topic = find('topic'), signals = find('signals'), status = find('status')
  const preview = find('preview'), draft = find('draft'), back = find('back'), open = find('open')
  let settings, selected, chosen = false

  function close() {
    refreshPanel = null
    panel.close()
    panel.remove()
    opener.focus({ preventScroll: true })
  }
  function showError(error) {
    status.className = 'error-text'
    status.textContent = error.message
  }
  function refresh(next) {
    state = next
    if (!settings?.enabled || !toggle.checked) return
    const summary = feedbackSummary(state)
    if (!chosen && summary) topic.value = summary.topic
    if (!settings.development) return
    const text = summary ? `最近 ${summary.count} 条对话 · 暂停或受阻 ${summary.paused} · 等待重试 ${summary.retry} · 等待审查 ${summary.review}` : '连接后台后可查看汇总。'
    const current = summary?.sessions ? `当前对话共 ${summary.sessions} 段${summary.planned ? '，已安排子任务' : ''}` : ''
    const value = ['本机实时概览', text, current].filter(Boolean).join('\n')
    if (signals.textContent !== value) signals.textContent = value
  }
  function showDraft(show) {
    draft.hidden = back.hidden = open.hidden = !show
    find('choose').hidden = preview.hidden = show || !settings.enabled
    status.textContent = ''
    status.className = ''
  }
  function showSettings() {
    toggle.checked = settings.enabled
    toggle.disabled = false
    signals.hidden = !settings.enabled || !settings.development
    panel.querySelector('footer').hidden = !settings.enabled
    chosen = false
    signals.textContent = ''
    showDraft(false)
    refresh(state)
    toggle.focus()
  }

  panel.addEventListener('keydown', event => event.stopPropagation())
  panel.addEventListener('cancel', event => { event.preventDefault(); close() })
  panel.querySelector('form').addEventListener('submit', event => event.preventDefault())
  find('close').addEventListener('click', close)
  toggle.addEventListener('change', async () => {
    toggle.disabled = topic.disabled = preview.disabled = open.disabled = true
    try {
      const result = await window.agent.feedback({ action: toggle.checked ? 'enable' : 'disable' })
      if (!panel.open) return
      settings.enabled = result.enabled
      showSettings()
    } catch (error) {
      toggle.checked = settings.enabled
      showError(error)
    } finally { toggle.disabled = topic.disabled = preview.disabled = open.disabled = false }
  })
  topic.addEventListener('change', () => { chosen = true })
  preview.addEventListener('click', () => {
    chosen = true
    selected = settings.templates.find(item => item.id === topic.value)
    find('title').textContent = selected.title
    find('body').textContent = selected.body
    showDraft(true)
    back.focus()
  })
  back.addEventListener('click', () => { showDraft(false); topic.focus() })
  open.addEventListener('click', async () => {
    open.disabled = back.disabled = toggle.disabled = true
    status.textContent = ''
    status.className = ''
    try {
      const result = await window.agent.feedback({ action: 'open', templateId: selected.id })
      status.textContent = result.opened ? '请在 GitHub 页面检查并提交。' : '已取消打开。'
    } catch (error) { showError(error) }
    finally {
      open.disabled = back.disabled = toggle.disabled = false
      if (panel.open) open.focus()
    }
  })

  document.body.append(panel)
  panel.showModal()
  refreshPanel = refresh
  try {
    settings = await window.agent.feedback({ action: 'status' })
    if (!panel.open) return
    find('repository').textContent = settings.repository + ' · Issues'
    for (const item of settings.templates) topic.add(new Option(item.title, item.id))
    showSettings()
  } catch (error) { showError(error) }
}

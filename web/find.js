import { expandProgress, expandSession } from './conversation.js'

const bar = document.getElementById('find-bar')
const query = document.getElementById('find-query')
const trigger = document.getElementById('find')
const count = document.getElementById('find-count')
const main = document.getElementById('main')
let hits = [], index = -1, previousFocus

// Match rendered text across inline Markdown without changing the message DOM or the user's selection.
function matches(text) {
  const results = []
  const pattern = new RegExp(RegExp.escape(text), 'giu')
  // Diff rows are adjacent spans without newline text between them.
  const fields = '.reply, .prose, .operation > span, .event > span, .tool-preview .log, .tool-preview .diff > span'
  for (const field of main.querySelectorAll(`.overview .session:not([hidden]) :is(${fields})`)) {
    const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode(), offset = 0
    for (const match of field.textContent.matchAll(pattern)) {
      const end = match.index + match[0].length
      while (offset + node.length <= match.index) {
        offset += node.length
        node = walker.nextNode()
      }
      const range = new Range()
      range.setStart(node, match.index - offset)
      while (offset + node.length < end) {
        offset += node.length
        node = walker.nextNode()
      }
      range.setEnd(node, end - offset)
      results.push({ range, field, start: match.index })
    }
  }
  return results
}

function showHit(reveal) {
  const current = hits[index]
  const label = hits.length ? `${index + 1} / ${hits.length}` : query.value.trim() ? '无匹配' : ''
  if (count.textContent !== label) count.textContent = label
  for (const button of bar.querySelectorAll('[data-action=find-prev],[data-action=find-next]')) {
    button.disabled = !current
  }
  CSS.highlights.delete('active-hit')
  if (!current) return
  const { field, range } = current
  CSS.highlights.set('active-hit', new Highlight(range))
  if (!reveal) return
  const section = field.closest('.session')
  if (section.querySelector('.session-body').hidden) expandSession(section.querySelector('.session-toggle'), true)
  if (field.closest('.brief [data-progress]:not(.last-progress)')) expandProgress(section.querySelector('.progress-toggle'), true)
  const details = field.closest('details')
  if (details) details.open = true
  // A tall reply can contain a wide code block or a separately scrolling command log.
  const box = range.startContainer.parentElement.closest('pre, table')
  if (box) {
    const hit = range.getBoundingClientRect(), bounds = box.getBoundingClientRect()
    if (hit.left < bounds.left || hit.right > bounds.right) box.scrollLeft += hit.left - bounds.left - 16
    if (hit.top < bounds.top || hit.bottom > bounds.bottom) box.scrollTop += hit.top - bounds.top - box.clientHeight / 2
  }
  const hit = range.getBoundingClientRect()
  main.scrollTop += hit.top - main.getBoundingClientRect().top - (main.clientHeight - hit.height) / 2
  return section
}

export function updateFind(reveal = false) {
  if (bar.hidden) return
  const selected = hits[index]
  const text = query.value.trim()
  hits = text ? matches(text) : []
  // Opening a command output can add matches above the current line in the same reply.
  const found = selected && !reveal ? hits.findIndex(hit => hit.field === selected.field && hit.start === selected.start) : 0
  index = found < 0 ? Math.min(index, hits.length - 1) : found
  const highlight = new Highlight()
  for (const hit of hits) highlight.add(hit.range)
  CSS.highlights.set('find-hits', highlight)
  return showHit(reveal)
}

export function moveFind(step) {
  if (!hits.length) return
  index = (index + step + hits.length) % hits.length
  return showHit(true)
}

export function openFind() {
  if (bar.hidden) {
    previousFocus = document.activeElement
    bar.hidden = false
    trigger.setAttribute('aria-expanded', 'true')
    updateFind()
  }
  query.focus({ preventScroll: true })
  query.select()
}

export function closeFind(restore = false) {
  if (bar.hidden) return
  if (restore) {
    const selection = getSelection()
    let target = previousFocus?.checkVisibility() && !previousFocus.disabled ? previousFocus : trigger
    // Clearing the focused search box or focusing a textarea would discard a selection in the reply.
    if (!selection.isCollapsed && main.contains(selection.anchorNode)) target = main
    target.focus({ preventScroll: true })
  }
  bar.hidden = true
  trigger.setAttribute('aria-expanded', 'false')
  query.value = ''
  hits = []
  index = -1
  CSS.highlights.delete('find-hits')
  CSS.highlights.delete('active-hit')
  previousFocus = null
}

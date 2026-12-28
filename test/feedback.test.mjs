import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { createFeedback } from '../src/feedback.cjs'
import { feedbackSummary, updateFeedback } from '../web/feedback.js'

function setup(t) {
  const scratch = join(import.meta.dirname, '..', 'scratch')
  mkdirSync(scratch, { recursive: true })
  const home = mkdtempSync(join(scratch, 'feedback-'))
  t.after(() => rmSync(home, { recursive: true, maxRetries: 3 }))
  const win = { isDestroyed: () => false }
  const prompts = [], opened = []
  const dialog = { showMessageBox: async (parent, options) => {
    assert.equal(parent, win)
    prompts.push(options)
    return { response: options.cancelId }
  } }
  const shell = { openExternal: async url => opened.push(new URL(url)) }
  const service = createFeedback({ home, development: false, dialog, shell })
  return { home, win, dialog, shell, prompts, opened, request: input => service(input, win) }
}

test('建议默认关闭，拒绝无效模板及额外参数，本机只保存开关', async t => {
  const { home, prompts, opened, request } = setup(t)
  const file = join(home, 'feedback.json')
  const issue = { action: 'open', templateId: 'review' }
  assert.equal((await request({ action: 'status' })).enabled, false)
  assert.deepEqual(readdirSync(home), [])
  for (const content of ['{', '{"enabled":"true"}']) {
    writeFileSync(file, content)
    await assert.rejects(request(issue), /先同意/)
  }
  await request({ action: 'enable' })
  assert.equal((await request({ action: 'status' })).enabled, true)
  assert.deepEqual(JSON.parse(readFileSync(file)), { enabled: true })
  await assert.rejects(request({ ...issue, templateId: 'unknown' }), /请选择/)
  await assert.rejects(request({ ...issue, body: '用户内容' }), /参数/)
  await assert.rejects(request({ ...issue, url: 'https://example.invalid/' }), /参数/)
  await request({ action: 'disable' })
  assert.deepEqual(JSON.parse(readFileSync(file)), { enabled: false })
  await assert.rejects(request(issue), /先同意/)
  assert.deepEqual(readdirSync(home), ['feedback.json'])
  assert.deepEqual(prompts, [])
  assert.deepEqual(opened, [])
})

test('每次打开前均须原生确认，模拟浏览器只收到目标仓库和两项固定文案', async t => {
  const { dialog, prompts, opened, request } = setup(t)
  const { templates } = await request({ action: 'status' })
  await request({ action: 'enable' })
  const issue = { action: 'open', templateId: templates[0].id }
  assert.deepEqual(await request(issue), { opened: false })
  assert.equal(prompts[0].defaultId, 0)
  assert.equal(prompts[0].cancelId, 0)
  assert.deepEqual(opened, [])
  const confirm = dialog.showMessageBox
  dialog.showMessageBox = async (...args) => {
    await confirm(...args)
    return { response: 1 }
  }
  for (const { id, title, body } of templates) {
    const result = await request({ action: 'open', templateId: id })
    assert.ok(result.opened)
    assert.ok(prompts.at(-1).detail.includes(title) && prompts.at(-1).detail.includes(body))
    const url = opened.at(-1)
    assert.equal(url.origin + url.pathname, 'https://github.com/yunhanhai/xucheng-agent/issues/new')
    assert.deepEqual([...url.searchParams], [['title', title], ['body', body]])
    assert.equal(url.hash, '')
  }
  assert.equal(prompts.length, templates.length + 1)
  assert.equal(opened.length, templates.length)
})

test('确认期间重复请求、撤销授权或窗口关闭均阻止打开', async t => {
  const { dialog, win, opened, request } = setup(t)
  const issue = { action: 'open', templateId: 'tasks' }
  const confirmation = Promise.withResolvers()
  dialog.showMessageBox = () => confirmation.promise
  await request({ action: 'enable' })
  const pending = request(issue)
  await assert.rejects(request(issue), /当前确认/)
  await request({ action: 'disable' })
  await request({ action: 'enable' })
  confirmation.resolve({ response: 1 })
  assert.deepEqual(await pending, { opened: false })
  win.isDestroyed = () => true
  assert.deepEqual(await request(issue), { opened: false })
  assert.deepEqual(opened, [])
})

test('本机建议只取近期状态、会话段数及子任务标记，关闭面板后停止分析', () => {
  updateFeedback({ get online() { assert.fail('关闭时读取了状态') } })
  assert.equal(feedbackSummary({ online: false }), null)
  const goals = Array.from({ length: 21 }, () => ({ state: 'completed', get title() { assert.fail('读取了对话正文') } }))
  goals[0].state = 'blocked'
  goals[1].state = 'review'
  goals[2] = { state: 'review', verifying: true }
  const state = { online: true, goals, goal: { session: { number: 2 }, get checkpoints() { assert.fail('读取了检查点') } } }
  assert.deepEqual(feedbackSummary(state), { count: 20, paused: 0, retry: 0, review: 1, sessions: 2, planned: false, topic: 'review' })
  goals[3].state = 'retry'
  assert.equal(feedbackSummary(state).topic, 'retry')
  goals[4].state = 'paused'
  assert.equal(feedbackSummary(state).topic, 'recovery')
  state.goal.session.number = 3
  assert.equal(feedbackSummary(state).topic, 'continuity')
  state.goal.plan = { private: '示例私有文本' }
  assert.deepEqual(feedbackSummary(state), { count: 20, paused: 1, retry: 1, review: 1, sessions: 3, planned: true, topic: 'tasks' })
})

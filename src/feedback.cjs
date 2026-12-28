const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { saveJson } = require('./persistence.mjs')

const repository = 'yunhanhai/xucheng-agent'
const templates = [
  {
    id: 'continuity', title: '让长会话的交接摘要更容易核对',
    body: '建议在每次会话接续时列出已经完成的修改、待验证的内容和下一步，并提供回到相关回复或验收记录的入口。'
  },
  {
    id: 'tasks', title: '让子任务的分配和调整更直观',
    body: '建议在主会话中标出各子任务的目标和前置条件。调整分工时，突出受影响的后续步骤，方便核对执行顺序。'
  },
  {
    id: 'recovery', title: '把中断原因和恢复步骤放在一起',
    body: '建议在任务需要处理时列出最后完成的步骤、仍需核对的操作和可选的恢复方式，让用户能判断从哪里继续。'
  },
  {
    id: 'retry', title: '让重试提示说明下一步可以做什么',
    body: '建议按限流、连接中断和验收失败分别说明等待原因，并提示用户在等待时可以如何补充要求或调整任务。'
  },
  {
    id: 'review', title: '让文件改动和验收结果互相定位',
    body: '建议从文件差异直接打开相关验收结果，并能从失败记录返回对应改动，便于检查每次修复。'
  }
]

function createFeedback({ home, development, dialog, shell }) {
  const file = join(home, 'feedback.json')
  let pending = false, revision = 0

  function enabled() {
    try { return JSON.parse(readFileSync(file, 'utf8'))?.enabled === true }
    catch { return false }
  }

  return async (input, win) => {
    const action = input?.action
    if (!input || Object.keys(input).some(key => key !== 'action' && !(action === 'open' && key === 'templateId'))) {
      throw new Error('改进建议参数无效。')
    }
    if (action === 'status') return { enabled: enabled(), development, repository, templates: structuredClone(templates) }
    if (action === 'enable' || action === 'disable') {
      const next = action === 'enable'
      try { saveJson(file, { enabled: next }) }
      catch { throw new Error('保存设置失败，请检查数据目录的写入权限。') }
      revision++
      return { enabled: next }
    }
    const template = templates.find(item => item.id === input.templateId)
    if (action !== 'open' || !template) throw new Error('请选择已有的改进建议。')
    if (!enabled()) throw new Error('请先同意在本机分析任务状态。')
    if (pending) throw new Error('请先处理当前确认窗口。')

    // The preview, native confirmation and GitHub query all use the same fixed text.
    const { title, body } = template
    const consent = revision
    pending = true
    try {
      const { response } = await dialog.showMessageBox(win, {
        type: 'question', title: '确认打开 GitHub', message: '同意将以下标题和正文带到 GitHub 吗？',
        detail: `${repository} · Issues\n\n${title}\n\n${body}\n\n你可以在网页上检查并提交这条建议。`,
        buttons: ['取消', '同意并打开 GitHub'], defaultId: 0, cancelId: 0, noLink: true
      })
      if (response !== 1 || win.isDestroyed() || consent !== revision || !enabled()) return { opened: false }
      const url = new URL(`https://github.com/${repository}/issues/new`)
      url.searchParams.set('title', title)
      url.searchParams.set('body', body)
      await shell.openExternal(url.href)
      return { opened: true }
    } finally { pending = false }
  }
}

module.exports = { createFeedback }

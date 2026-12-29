// Electron isolation and the encrypted local vault follow Xucheng Desk (MIT).
const { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } = require('electron')
const { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } = require('node:fs')
const { join, resolve, dirname } = require('node:path')
const { pathToFileURL } = require('node:url')
const { createFeedback } = require('./feedback.cjs')

app.setName('续程 Agent')
app.setAppUserModelId('org.xucheng.agent')
const root = app.isPackaged ? dirname(process.execPath) : resolve(__dirname, '..')
const home = resolve(process.env.XUCHENG_AGENT_HOME || join(root, 'data'))
const cache = join(home, 'desktop')
for (const folder of [home, cache, join(cache, 'tmp'), join(cache, 'logs'), join(cache, 'crashes')]) mkdirSync(folder, { recursive: true })
process.env.XUCHENG_AGENT_HOME = home
process.env.TEMP = process.env.TMP = process.env.TMPDIR = join(cache, 'tmp')
app.setPath('userData', cache)
app.setPath('sessionData', cache)
app.setPath('crashDumps', join(cache, 'crashes'))
app.setAppLogsPath(join(cache, 'logs'))
const entry = pathToFileURL(join(__dirname, '../web/index.html')).href
const vault = join(home, 'model-settings.bin')
let win, call, isOffline, startBackground, magpieModels, settings, vaultError = ''
let settingsBusy = false

function nodeRuntime() {
  const shipped = join(process.resourcesPath, 'runtime', 'node.exe')
  return existsSync(shipped) ? shipped : (process.env.npm_node_execpath || 'node')
}

function readSettings() {
  if (!existsSync(vault) && process.env.XUCHENG_MODEL_TRANSPORT === 'magpie') {
    return { transport: 'magpie', baseUrl: process.env.XUCHENG_MODEL_BASE_URL?.trim().replace(/\/+$/, ''), name: process.env.XUCHENG_MODEL?.trim() }
  }
  const defaults = {
    baseUrl: process.env.XUCHENG_MODEL_BASE_URL || 'https://api.deepseek.com',
    name: process.env.XUCHENG_MODEL || 'deepseek-v4-flash',
    key: process.env.XUCHENG_MODEL_API_KEY || (!process.env.XUCHENG_MODEL_BASE_URL && process.env.DEEPSEEK_API_KEY) || ''
  }
  if (!existsSync(vault)) return defaults
  try { return JSON.parse(safeStorage.decryptString(readFileSync(vault))) }
  catch { vaultError = '本机无法解密模型设置，请重新填写并保存。'; return defaults }
}

function publicSettings() {
  const summary = ({ baseUrl, name, key }) => ({ baseUrl, name, hasKey: Boolean(key) })
  return { ...summary(settings), transport: settings.transport || 'chat', error: vaultError,
    ...(settings.chat && { chat: summary(settings.chat) }) }
}

function launchEnvironment() {
  const env = { ...process.env, XUCHENG_MODEL_BASE_URL: settings.baseUrl, XUCHENG_MODEL: settings.name,
    XUCHENG_MODEL_TRANSPORT: settings.transport || 'chat', XUCHENG_MODEL_API_KEY: settings.key || '',
    DEEPSEEK_API_KEY: '', ELECTRON_RUN_AS_NODE: '' }
  const runtime = nodeRuntime()
  if (existsSync(runtime)) env.PATH = dirname(runtime) + ';' + (env.PATH || env.Path || '')
  return { node: runtime, env }
}

async function connect() {
  if (settingsBusy) throw new Error('正在保存设置或启动后台，请稍后再试。')
  if (vaultError) throw new Error(vaultError)
  settingsBusy = true
  try { return await startBackground(launchEnvironment()) }
  finally { settingsBusy = false }
}

async function state(id) {
  try {
    const daemon = await call({ command: 'status' })
    const goals = await call({ command: 'list' })
    const selected = id === 'new' ? null : goals.some(goal => goal.id === id) ? id : goals.at(-1)?.id
    return { online: true, daemon, goals, goal: selected ? await call({ command: 'status', id: selected, view: 'desktop' }) : null }
  } catch (error) {
    if (!isOffline(error)) throw error
    return { online: false, goals: [], goal: null }
  }
}

async function configure(input) {
  if (settingsBusy) throw new Error('正在保存设置或启动后台，请稍后再试。')
  settingsBusy = true
  try {
    const next = await serviceSettings(input)
    try {
      await call({ command: 'status' })
      throw new Error('请先在后台设置中停止后台，再保存模型设置。')
    } catch (error) { if (!isOffline(error)) throw error }
    if (!safeStorage.isEncryptionAvailable()) throw new Error('系统加密不可用，模型设置未保存。')
    writeFileSync(vault + '.tmp', safeStorage.encryptString(JSON.stringify(next)), { flush: true })
    renameSync(vault + '.tmp', vault)
    settings = next
    vaultError = ''
    return publicSettings()
  } finally { settingsBusy = false }
}

async function serviceSettings(input) {
  const chat = settings.transport === 'magpie' ? settings.chat : settings
  if (input.transport === 'magpie') {
    const { baseUrl, models } = await magpieModels()
    if (input.baseUrl !== baseUrl || !models.some(model => model.id === input.name)) {
      throw new Error('Magpie 网关或模型列表已变化，请刷新后重新选择。')
    }
    return { transport: 'magpie', baseUrl, name: input.name, chat: existsSync(vault) && !vaultError ? chat : undefined }
  }
  const base = new URL(String(input.baseUrl || '').trim())
  if (!(base.protocol === 'https:' || base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) ||
      base.username || base.password || base.search || base.hash) throw new Error('服务地址须为 HTTPS 或本机 HTTP，且不能包含凭据或查询参数。')
  const name = String(input.name || '').trim()
  if (!name || name.length > 200) throw new Error('请输入有效的模型名称。')
  const baseUrl = base.href.replace(/\/+$/, '')
  const key = input.erase ? '' : String(input.key || '').trim() || (baseUrl === chat?.baseUrl ? chat.key : '')
  return { baseUrl, name, key }
}

async function boot() {
  ;({ call, isOffline } = await import('./ipc.mjs'))
  ;({ startBackground } = await import('./launcher.mjs'))
  ;({ magpieModels } = await import('./magpie.mjs'))
  const { diagnose } = await import('./diagnostics.mjs')
  const feedback = createFeedback({ home, development: !app.isPackaged, dialog, shell })
  settings = readSettings()
  const allowed = new Set(['submit', 'message', 'pause', 'resume', 'note', 'diff', 'apply', 'undo', 'reconcile', 'finish',
    'checks', 'check', 'archive-preview', 'archive', 'restore', 'archive-reconcile', 'guards', 'commands', 'edit-task'])
  const commands = {
    state, connect,
    feedback: input => feedback(input, win),
    invoke: input => {
      if (!allowed.has(input?.command)) throw new Error('不支持的目标操作。')
      if (vaultError && ['submit', 'message', 'resume'].includes(input.command) && input.executor !== 'demo') throw new Error(vaultError)
      return call(input, { model: settings })
    },
    settings: () => ({ ...publicSettings(), home }), configure, magpie: magpieModels,
    diagnostics: () => diagnose({ ...launchEnvironment(), source: 'desktop', settingsError: vaultError }),
    stop: () => call({ command: 'stop' }),
    pick: async () => {
      const result = await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: '选择已有提交的 Git 项目' })
      return result.canceled ? null : result.filePaths[0]
    },
    folder: async id => {
      const goal = await call({ command: 'status', id })
      if (!goal.workspace) throw new Error('此目标没有代码工作目录。')
      if (goal.state === 'archived' || goal.archiveTx) throw new Error('目标已归档或正在核对，请先恢复工作树。')
      const error = await shell.openPath(goal.workspace)
      if (error) throw new Error(error)
    }
  }
  ipcMain.handle('agent:invoke', async (event, name, ...args) => {
    if (!win || event.sender !== win.webContents || event.senderFrame?.url !== entry || !Object.hasOwn(commands, name)) {
      throw new Error('请求来源无效。')
    }
    if (name === 'feedback' && event.senderFrame !== win.webContents.mainFrame) throw new Error('请求来源无效。')
    try { return { ok: true, value: await commands[name](...args) } }
    catch (error) { return { ok: false, error: isOffline(error) ? '后台未连接，请启动后台后重试。' : error.message } }
  })
  win = new BrowserWindow({ width: 1360, height: 920, minWidth: 760, minHeight: 600, show: false,
    title: '续程 Agent', icon: join(__dirname, '../web/icon.png'), backgroundColor: '#f2f6f9', autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false } })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => { if (url !== entry) event.preventDefault() })
  win.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  win.once('ready-to-show', () => win.show())
  await win.loadURL(entry)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus() } })
  app.whenReady().then(boot).catch(error => { dialog.showErrorBox('续程 Agent 启动失败', error.message); app.exit(1) })
  // Closing a client must never stop the daemon.
  app.on('window-all-closed', () => app.quit())
}

import { mkdtemp, open, readFile, rename, rmdir, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { command } from './command.mjs'
import { modelConfig } from './chat-completions.mjs'
import { magpiePath } from './magpie.mjs'
import { GoalStore } from './goals.mjs'
import { call, home, isOffline } from './ipc.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const row = (id, label, status, detail, action = '') => ({ id, label, status, detail, action })
const supportedNode = version => {
  const [major, minor] = String(version).replace(/^v/, '').split('.').map(Number)
  return major > 22 || major === 22 && minor >= 12
}

function modelCheck(env) {
  let model
  try { model = modelConfig(env) }
  catch (error) { return row('model', '模型配置', 'error', error.message, '修正 API 基址和模型名称，再启动后台。') }
  if (model.transport === 'magpie') {
    try {
      const path = magpiePath(env)
      return { ...row('model', 'Magpie · Codex', 'ok', '已找到本机客户端，发送时核对网关并申请该模型的临时密钥。'), ...model, path }
    } catch (error) {
      return { ...row('model', 'Magpie · Codex', 'error', error.message, '核对 Magpie 客户端位置后重新启动。'), ...model }
    }
  }
  const hasKey = Boolean(env.XUCHENG_MODEL_API_KEY ||
    new URL(model.baseUrl).origin === 'https://api.deepseek.com' && env.DEEPSEEK_API_KEY)
  return { ...row('model', '模型配置', hasKey ? 'ok' : 'warning',
    hasKey ? '地址格式有效，已配置密钥；未验证联网、鉴权或余额。' : '地址格式有效，但未配置此服务的密钥。',
    hasKey ? '' : '配置密钥后可运行文本或代码目标；后台演示无需密钥。'), ...model, hasKey }
}

export async function environmentChecks({ node = process.execPath, env = process.env } = {}) {
  const probe = "const fs=require('node:fs'),path=require('node:path');const npm=path.join(path.dirname(process.execPath),'node_modules','npm');let npmVersion=null;try{if(fs.existsSync(path.join(npm,'bin','npm-cli.js')))npmVersion=JSON.parse(fs.readFileSync(path.join(npm,'package.json'),'utf8')).version}catch{};console.log(JSON.stringify({version:process.version,executable:process.execPath,platform:process.platform,npmVersion}))"
  const [nodeRun, gitRun] = await Promise.allSettled([
    command(node, ['-e', probe], root, { env, timeout: 5000, limit: 16384 }),
    command('git', ['--version'], root, { env, timeout: 5000, limit: 16384 })
  ])
  const checks = []
  try {
    if (nodeRun.status !== 'fulfilled' || nodeRun.value.code !== 0 || nodeRun.value.reason) throw new Error()
    const runtime = JSON.parse(nodeRun.value.stdout.toString())
    if (!runtime.version || !runtime.executable) throw new Error()
    checks.push({ ...row('node', 'Node 运行时', supportedNode(runtime.version) && runtime.platform === 'win32' ? 'ok' : 'error',
      runtime.version + ' · ' + runtime.platform, '需要 Windows 上的 Node.js 22.12 或更高版本；便携版请保留 resources/runtime。'),
      path: runtime.executable })
    if (checks.at(-1).status === 'ok') checks.at(-1).action = ''
    checks.push(row('npm', 'npm 运行时', runtime.npmVersion ? 'ok' : 'warning',
      runtime.npmVersion ? 'Node 同目录的 npm ' + runtime.npmVersion : 'Node 同目录未找到完整 npm。',
      runtime.npmVersion ? '' : '若验收使用 npm，请安装附带 npm 的 Node 或恢复便携包运行时；其他验收命令不受此项限制。'))
  } catch {
    checks.push(row('node', 'Node 运行时', 'error', '无法运行所选 Node，或未取得有效版本信息。',
      '源码版检查 Node 安装和 npm_node_execpath；便携版检查 resources/runtime/node.exe。'))
    checks.push(row('npm', 'npm 运行时', 'warning', 'Node 不可用，无法检查附带的 npm。', '先修复 Node 运行时。'))
  }
  const gitVersion = gitRun.status === 'fulfilled' && gitRun.value.code === 0 && !gitRun.value.reason &&
    /^git version [\d.]+[\w.-]*$/.test(gitRun.value.stdout.toString().trim()) ? gitRun.value.stdout.toString().trim() : ''
  checks.push(row('git', 'Git', gitVersion ? 'ok' : 'error', gitVersion || '未能运行 Git 或读取版本。',
    gitVersion ? '' : '安装 Git for Windows 并加入 PATH，然后重新打开客户端；演示和文本目标不依赖 Git。'))
  checks.push(modelCheck(env))
  return checks
}

async function dataChecks() {
  const checks = []
  let exists = false
  try {
    if (!(await stat(home)).isDirectory()) throw new Error('NOT_DIRECTORY')
    exists = true
  } catch (error) {
    checks.push({ ...row('data', '数据目录', error.code === 'ENOENT' ? 'warning' : 'error',
      error.code === 'ENOENT' ? '目录尚未创建。' : '目录不存在、不可访问或被普通文件占用。',
      error.code === 'ENOENT' ? '启动后台时会创建；如创建失败，请选择可写的数据目录。' : '核对 XUCHENG_AGENT_HOME 或便携目录的访问权限。'), path: home })
  }
  if (exists) {
    let dir, handle, cleanupFailed = false
    try {
      dir = await mkdtemp(join(home, '.diagnostic-'))
      handle = await open(join(dir, 'probe.tmp'), 'wx')
      await handle.writeFile('xucheng diagnostic'); await handle.sync(); await handle.close(); handle = null
      await rename(join(dir, 'probe.tmp'), join(dir, 'probe.saved'))
      if (await readFile(join(dir, 'probe.saved'), 'utf8') !== 'xucheng diagnostic') throw new Error()
      checks.push({ ...row('data', '数据目录', 'ok', '临时文件写入、刷新、重命名及读取通过。'), path: home })
    } catch {
      checks.push({ ...row('data', '数据目录', 'error', '无法完成临时文件写入与重命名。', '检查目录权限、剩余空间及文件占用；已有目标存档未被修改。'), path: home })
    } finally {
      if (handle) { try { await handle.close() } catch { cleanupFailed = true } }
      if (dir) {
        for (const name of ['probe.tmp', 'probe.saved']) {
          try { await unlink(join(dir, name)) } catch (error) { if (error.code !== 'ENOENT') cleanupFailed = true }
        }
        try { await rmdir(dir) } catch { cleanupFailed = true }
        if (cleanupFailed) checks.push({ ...row('probe-cleanup', '诊断临时文件', 'warning', '诊断临时目录未能移除。', '解除文件占用后可清理此诊断目录。'), path: dir })
      }
    }
  }
  if (!exists) return checks
  try {
    const store = new GoalStore(home)
    checks.push(row('state', '目标存档', 'ok', '存档格式可读取，当前记录 ' + store.goals.length + ' 个目标；未恢复或修改目标。'))
  } catch {
    checks.push(row('state', '目标存档', 'error', 'goals.json 无法读取、JSON 损坏或版本不受支持。', '先保留原文件并检查备份或应用版本，不要删除存档来绕过错误。'))
  }
  try {
    if (!(await stat(join(home, 'goals.json.tmp'))).isFile()) {
      checks.push(row('state-temp', '存档临时路径', 'error', 'goals.json.tmp 被目录或特殊文件占用。', '核对该路径内容后解除占用；诊断不会移动或删除它。'))
    }
  } catch (error) {
    if (error.code !== 'ENOENT') checks.push(row('state-temp', '存档临时路径', 'error', '无法检查 goals.json.tmp。', '检查数据目录的读取权限。'))
  }
  return checks
}

export async function diagnose({ node = process.execPath, env = process.env, source = 'cli', settingsError = '' } = {}) {
  const [checks, startup, daemon] = await Promise.all([
    dataChecks(), environmentChecks({ node, env }),
    (async () => {
      try {
        const info = await call({ command: 'status' }, { timeoutMs: 2000 })
        if (!Number.isSafeInteger(info?.pid) || info.pid <= 0) throw new Error('无效后台状态。')
        try {
          const active = await call({ command: 'diagnostics' }, { timeoutMs: 12000 })
          if (!Array.isArray(active?.checks) || !active.checks.length || !active.checks.every(check =>
            check && ['ok', 'warning', 'error'].includes(check.status) &&
            ['id', 'label', 'detail'].every(key => typeof check[key] === 'string'))) throw new Error('无效后台诊断。')
          return { status: 'online', pid: info.pid, checks: active.checks }
        } catch {
          return { status: 'unavailable', pid: info.pid, detail: '后台已连接，但无法取得其运行环境；可能是旧版本、响应异常或检查超时。', action: '稍后重试；如持续失败，方便时停止后台并用当前版本重新启动。' }
        }
      } catch (error) {
        return isOffline(error) ? { status: 'offline', detail: '后台未启动。诊断没有启动或停止后台。' } :
          { status: 'unavailable', detail: '未能取得后台响应。', action: '检查后台进程与数据目录，确认客户端指向同一目录后重试。' }
      }
    })()
  ])
  if (settingsError) startup.push(row('settings', '加密模型设置', 'error', '保存的模型设置无法解密。', '在当前 Windows 用户下重新填写并保存模型设置。'))
  const all = [...checks, ...startup, ...(daemon.checks || [])]
  return { checkedAt: new Date().toISOString(), home, source, checks, startup, daemon, networkTested: false,
    hasErrors: all.some(check => check.status === 'error'), hasWarnings: daemon.status === 'unavailable' || all.some(check => check.status === 'warning') }
}

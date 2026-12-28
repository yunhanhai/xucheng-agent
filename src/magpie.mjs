import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { delimiter, isAbsolute, join } from 'node:path'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'
import appInfo from '../package.json' with { type: 'json' }
import { home } from './ipc.mjs'
import { retryAfterAt } from './model-policy.mjs'

const exec = promisify(execFile)

function executable(name, preferred) {
  const folders = (process.env.PATH || '').split(delimiter).filter(isAbsolute)
  const found = [preferred, ...folders.map(folder => join(folder, name))].find(path => path && existsSync(path))
  if (!found) throw new Error('找不到 ' + name + '，请先安装并重新启动续程。')
  return found
}

function codexPath() {
  const npm = process.env.APPDATA && join(process.env.APPDATA, 'npm', 'node_modules', '@openai', 'codex',
    'node_modules', '@openai', 'codex-win32-x64', 'vendor', 'x86_64-pc-windows-msvc', 'bin', 'codex.exe')
  return executable('codex.exe', npm)
}

async function magpie(args) {
  const installed = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', 'magpie', 'magpie.com')
  const file = executable('magpie.com', installed)
  try {
    const { stdout } = await exec(file, args, { windowsHide: true, timeout: 10000 })
    return args.includes('--json') ? JSON.parse(stdout) : stdout
  } catch {
    // CLI errors may contain output from a key operation.
    throw new Error('Magpie 操作失败，请检查本机网关与客户端版本。')
  }
}

// A gateway key accepts comma-separated patterns. Only allow a single concrete model.
export function directModel(name) {
  return typeof name === 'string' && /^(?!group\/)\w[\w.-]*\/[^\s,*?\[\]\\]+$/iu.test(name)
}

async function gateway() {
  const status = await magpie(['status', '--json'])
  if (!status.running) throw new Error('请启动本机 Magpie，然后刷新模型列表。')
  const url = new URL(status.url)
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.origin !== status.url ||
      !['http:', 'https:'].includes(url.protocol)) throw new Error('请使用 Magpie 的本机网关地址。')
  return url.origin + '/v1'
}

export async function magpieModels() {
  codexPath()
  const baseUrl = await gateway()
  const models = []
  let provider = ''
  for (const line of (await magpie(['models'])).split(/\r?\n/)) {
    if (!/^  \S/.test(line)) continue
    const id = line.trim().split(/\s+/, 1)[0]
    if (!id.includes('/')) provider = line.trim()
    else if (directModel(id)) models.push({ id, provider: provider || id.split('/')[0] })
  }
  return { baseUrl, models }
}

export function codexError(error, key) {
  const message = String(error?.message || 'Codex 请求失败。').replaceAll(key, '[已隐藏]')
    .replace(/(Bearer\s+|\bsk-)[\w.-]{8,}/gi, '$1••••').slice(0, 1600)
  const info = error?.codexErrorInfo
  const status = info?.responseStreamConnectionFailed?.httpStatusCode ?? info?.httpConnectionFailed?.httpStatusCode ??
    info?.responseStreamDisconnected?.httpStatusCode ?? Number(message.match(/(?:\bHTTP\s+|status:?\s+|\()([45]\d\d)\b/i)?.[1])
  let code
  if (info === 'contextWindowExceeded') code = 'context_length_exceeded'
  else if (!status && /stream disconnected|unexpected EOF|error sending request/i.test(message)) code = 'TRANSPORT'
  const after = message.match(/Retry-After:\s*(\d+(?:\.\d+)?|[^\r\n]+?GMT)/i)?.[1]
  return Object.assign(new Error(message), { code, status: status || undefined, notBefore: retryAfterAt(after) })
}

// Each request runs one turn on a fresh ephemeral thread. Prefer the latest context size.
export function codexTokenCount(usage) {
  const counts = [usage?.last?.totalTokens, usage?.total?.totalTokens]
  return counts.find(value => Number.isSafeInteger(value) && value > 0)
}

// The official client supplies one answer. The daemon retains the conversation, Git and command lifecycle.
async function codexTurn({ baseUrl, name }, key, messages, signal, onUsage) {
  const clientHome = join(home, 'codex')
  const cwd = join(clientHome, 'input')
  await mkdir(cwd, { recursive: true })
  const env = Object.fromEntries(Object.entries(process.env).filter(([variable]) =>
    /^(Path|SystemRoot|ProgramFiles|ProgramData|SystemDrive|APPDATA|LOCALAPPDATA|USERPROFILE|TEMP|TMP|ComSpec|username|windir|PATHEXT|HOMEDRIVE|HOMEPATH)$/i.test(variable)))
  const config = ['model_provider="magpie"', 'model_providers.magpie={name="magpie",base_url=' + JSON.stringify(baseUrl) +
    ',wire_api="responses",env_key="XUCHENG_MODEL_API_KEY",request_max_retries=0,stream_max_retries=0}',
    'model=' + JSON.stringify(name), 'analytics.enabled=false', 'features.shell_tool=false', 'features.multi_agent=false',
    'features.plugins=false', 'web_search="disabled"', 'project_doc_max_bytes=0', 'check_for_update_on_startup=false']
  signal.throwIfAborted()
  const child = spawn(codexPath(), ['app-server', '--stdio', ...config.flatMap(item => ['-c', item])], {
    env: { ...env, CODEX_HOME: clientHome, XUCHENG_MODEL_API_KEY: key }, cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore']
  })
  const send = (method, params, id) => child.stdin.write(JSON.stringify({ method, params, id }) + '\n')
  const deadline = AbortSignal.timeout(120000)
  const cancelled = AbortSignal.any([signal, deadline])
  const stop = () => child.kill()
  cancelled.addEventListener('abort', stop, { once: true })
  const lines = createInterface({ input: child.stdout })
  child.on('error', () => lines.close())
  child.stdin.on('error', stop)
  let answer = '', threadId, tokens
  try {
    send('initialize', { clientInfo: { name: '{{PATIENT_NAME_dwg35gc2}}', title: '续程 Agent', version: appInfo.version } }, 1)
    for await (const line of lines) {
      let packet
      try { packet = JSON.parse(line) } catch { throw new Error('无法读取 Codex 客户端响应。') }
      const { id, method, params, result, error } = packet
      if (error) throw codexError(error, key)
      if (id != null && method) throw new Error('Codex 请求了额外操作，请核对本轮进度。')
      if (id === 1) {
        send('initialized', {})
        send('thread/start', { model: name, modelProvider: 'magpie', cwd, ephemeral: true, approvalPolicy: 'never',
          sandbox: 'read-only', developerInstructions: messages[0].content +
            '客户端负责执行文件操作与命令。只根据传入的数据作答，不使用工具。前面的记录是本会话历史，最后一条为本轮输入。只输出单个 JSON 对象，不要代码围栏。' }, 2)
      } else if (id === 2) {
        if (result.modelProvider !== 'magpie' || result.model !== name || !result.thread?.ephemeral) {
          throw new Error('Codex 返回的网关、模型或会话模式与所选配置不符。')
        }
        const text = messages.slice(1).map(({ role, content }) => role + '\n' + content).join('\n\n')
        threadId = result.thread.id
        send('turn/start', { threadId, effort: 'low', input: [{ type: 'text', text }] }, 3)
      } else if (method === 'thread/tokenUsage/updated' && threadId && params?.threadId === threadId) {
        tokens = codexTokenCount(params.tokenUsage) ?? tokens
      } else if (method === 'item/completed' && params.item.type === 'agentMessage' && params.item.phase !== 'commentary') {
        answer = params.item.text
      } else if (method === 'turn/completed') {
        if (params.turn.status !== 'completed') throw codexError(params.turn.error, key)
        if (tokens) onUsage?.(tokens)
        return answer
      }
    }
    signal.throwIfAborted()
    if (deadline.aborted) throw Object.assign(new Error('Codex 请求超时。'), { code: 'TIMEOUT' })
    throw new Error('Codex 客户端提前退出，请检查安装和模型配置。')
  } finally {
    cancelled.removeEventListener('abort', stop)
    child.stdin.end()
    stop()
  }
}

export async function magpieCompletion(connection, messages, signal, onUsage) {
  const { name, baseUrl } = connection
  if (!directModel(name) || await gateway() !== baseUrl) throw new Error('Magpie 地址或模型有变化，请核对当前设置。')
  signal.throwIfAborted()
  const access = await magpie(['gateway-key', 'issue', '--ttl', '4m', '--name', 'Xucheng Agent', '--models', name, '--json'])
  try {
    if (!access.key || access.models?.length !== 1 || access.models[0] !== name) throw new Error('Magpie 未能限定到所选模型。')
    return await codexTurn(connection, access.key, messages, signal, onUsage)
  } finally {
    // Issued keys also expire if the daemon is interrupted before cleanup.
    if (access.id) await magpie(['gateway-key', 'remove', access.id]).catch(() => {})
  }
}

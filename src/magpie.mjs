import { execFile, spawn } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { basename, delimiter, dirname, isAbsolute, join, normalize, parse } from 'node:path'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'
import appInfo from '../package.json' with { type: 'json' }
import { home } from './ipc.mjs'
import { retryAfterAt } from './model-policy.mjs'

const exec = promisify(execFile)

function executable(name, preferred, env = process.env) {
  const folders = (env.PATH || env.Path || '').split(delimiter).filter(isAbsolute)
  const found = [preferred, ...folders.map(folder => join(folder, name))].find(path => path && existsSync(path))
  if (!found) throw new Error('找不到 ' + name + '，请先安装并重新启动续程。')
  return found
}

function codexPath() {
  const npm = process.env.APPDATA && join(process.env.APPDATA, 'npm', 'node_modules', '@openai', 'codex',
    'node_modules', '@openai', 'codex-win32-x64', 'vendor', 'x86_64-pc-windows-msvc', 'bin', 'codex.exe')
  return executable('codex.exe', npm)
}

export function magpiePath(env = process.env) {
  const path = env.XUCHENG_MAGPIE_CLI
  if (!path) {
    const installed = env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs', 'magpie', 'magpie.com')
    return executable('magpie.com', installed, env)
  }
  // A rooted path without a drive would depend on the working directory of the client.
  if (isAbsolute(path) && (process.platform !== 'win32' || parse(path).root.length > 1) && basename(path).toLowerCase() === 'magpie.com') {
    try { if (statSync(path).isFile()) return normalize(path) } catch { /* Report an unusable selection below. */ }
  }
  throw new Error('请将 XUCHENG_MAGPIE_CLI 设为可用的 magpie.com 文件绝对路径。')
}

async function magpie(file, args) {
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

async function gateway(file) {
  const status = await magpie(file, ['status', '--json'])
  if (!status.running) throw new Error('请启动本机 Magpie，然后刷新模型列表。')
  const url = new URL(status.url)
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.origin !== status.url ||
      !['http:', 'https:'].includes(url.protocol)) throw new Error('请使用 Magpie 的本机网关地址。')
  // An offline portable CLI can discover another running installation on the default port.
  const data = join(dirname(file), 'data')
  if (process.env.XUCHENG_MAGPIE_CLI && existsSync(data)) {
    let own
    try { own = JSON.parse(await readFile(join(data, 'gateway.json'), 'utf8')) } catch { /* Missing or stale instance. */ }
    if (!own?.pid || own.pid !== status.pid || own.addr !== status.addr) {
      throw new Error('当前网关与指定的便携版 Magpie 不匹配。请启动该实例并核对 MAGPIE_ADDR。')
    }
  }
  return url.origin + '/v1'
}

export async function magpieModels() {
  codexPath()
  const file = magpiePath()
  const baseUrl = await gateway(file)
  const models = []
  let provider = ''
  for (const line of (await magpie(file, ['models'])).split(/\r?\n/)) {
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
  return Object.assign(new Error(message), { fromProvider: true, code, status: status || undefined, notBefore: retryAfterAt(after) })
}

// A native thread can contain many turns. Only the latest usage describes its active context.
export function codexTokenCount(usage, resumed = false, previousTotal) {
  const total = usage?.total?.totalTokens
  // A resumed turn without provider usage republishes the prior last count under the new turn ID.
  if (resumed && Number.isSafeInteger(previousTotal) && previousTotal >= 0 &&
      Number.isSafeInteger(total) && total >= 0 && total <= previousTotal) return
  const counts = [usage?.last?.totalTokens]
  if (!resumed) counts.push(total)
  return counts.find(value => Number.isSafeInteger(value) && value > 0)
}

// The official client supplies one answer. The daemon retains the conversation, Git and command lifecycle.
export async function codexTurn({ baseUrl, name }, key, messages, signal, onUsage, { previous, onDispatch, coding } = {}) {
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
  const settings = { model: name, modelProvider: 'magpie', cwd, approvalPolicy: 'never', sandbox: 'read-only',
    developerInstructions: messages[0].content +
      '通过约定的 JSON 字段调用续程后台提供的能力。仅依据最新输入和已确认的执行结果作答。只输出单个 JSON 对象，不要代码围栏。' }
  const start = () => send('thread/start', { ...settings, ephemeral: false }, 2)
  let answer = '', threadId, turnId, mode, tokens, previousTotal, rebuildReason
  try {
    send('initialize', { clientInfo: { name: '{{PATIENT_NAME_dwg35gc2}}', title: '续程 Agent', version: appInfo.version } }, 1)
    for await (const line of lines) {
      let packet
      try { packet = JSON.parse(line) } catch { throw new Error('无法读取 Codex 客户端响应。') }
      const { id, method, params, result, error } = packet
      // A missing or diverged local transcript can be rebuilt from committed inputs and replies.
      // Fallback is only allowed before submission, never after a turn/start of unknown outcome.
      if (id === 4 && !threadId && error && /no rollout found|thread not found|not find thread|unknown thread/i.test(error.message)) {
        rebuildReason = '本机原生会话记录缺失'
        start()
        continue
      }
      if (error) throw codexError(error, key)
      if (id != null && method) throw new Error('Codex 请求了额外操作，请核对本轮进度。')
      if (method === 'thread/tokenUsage/updated' && previous?.turnId &&
          params?.threadId === previous.threadId && (params.turnId ?? params.turn?.id) === previous.turnId) {
        const total = params.tokenUsage?.total?.totalTokens
        if (Number.isSafeInteger(total) && total >= 0) previousTotal ??= total
      }
      if (id === 1) {
        send('initialized', {})
        if (previous?.threadId && previous.turnId) send('thread/resume', { ...settings, threadId: previous.threadId }, 4)
        else start()
      } else if (id === 2 || id === 4) {
        if (threadId) throw new Error('该请求已经派发，请核对本轮结果。')
        if (result.modelProvider !== 'magpie' || result.model !== name || !result.thread?.id || result.thread.ephemeral !== false) {
          throw new Error('Codex 返回的网关、模型或会话模式与所选配置不符。')
        }
        const last = result.thread.turns?.at(-1)
        if (id === 4 && (result.thread.id !== previous.threadId || last?.id !== previous.turnId || last.status !== 'completed')) {
          rebuildReason = '原生会话末轮与已保存的检查点不一致'
          start()
          continue
        }
        mode = id === 4 ? 'resumed' : messages.length > 2 ? 'rebuilt' : 'started'
        const text = mode === 'rebuilt'
          ? messages.slice(1).map(({ role, content }) => role + '\n' + content).join('\n\n')
          : messages.at(-1).content
        threadId = result.thread.id
        cancelled.throwIfAborted()
        onDispatch?.({ threadId, mode })
        send('turn/start', { threadId, effort: coding ? 'medium' : 'low', input: [{ type: 'text', text }] }, 3)
      } else if (id === 3) {
        turnId = result.turn.id
      } else if (!turnId || params?.threadId !== threadId || (params.turnId ?? params.turn?.id) !== turnId) {
        continue
      } else if (method === 'thread/tokenUsage/updated') {
        tokens = codexTokenCount(params.tokenUsage, mode === 'resumed', previousTotal) ?? tokens
      } else if (method === 'item/completed' && params.item.type === 'agentMessage' && params.item.phase !== 'commentary') {
        answer = params.item.text
      } else if (method === 'turn/completed') {
        if (params.turn.status !== 'completed') throw codexError(params.turn.error, key)
        if (typeof answer !== 'string' || !answer.trim()) {
          throw Object.assign(new Error('Codex 本轮已结束，但未返回非空最终答复。'), { code: 'INVALID_PROGRESS', answered: false })
        }
        onUsage?.(tokens, { threadId, turnId, mode, rebuildReason }, answer)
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

export async function magpieCompletion(connection, messages, signal, onUsage, options) {
  const { name, baseUrl } = connection
  const file = magpiePath()
  if (!directModel(name) || await gateway(file) !== baseUrl) throw new Error('Magpie 地址或模型有变化，请核对当前设置。')
  signal.throwIfAborted()
  const access = await magpie(file, ['gateway-key', 'issue', '--ttl', '4m', '--name', 'Xucheng Agent', '--models', name, '--json'])
  try {
    if (!access.key || access.models?.length !== 1 || access.models[0] !== name) throw new Error('Magpie 未能限定到所选模型。')
    return await codexTurn(connection, access.key, messages, signal, onUsage, options)
  } finally {
    // Issued keys also expire if the daemon is interrupted before cleanup.
    if (access.id) await magpie(file, ['gateway-key', 'remove', access.id]).catch(() => {})
  }
}

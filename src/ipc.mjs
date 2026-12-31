import { createHash } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { request } from 'node:http'
import { normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const home = resolve(process.env.XUCHENG_AGENT_HOME || fileURLToPath(new URL('../data', import.meta.url)))

export function pipeName() {
  if (process.platform !== 'win32') throw new Error('当前后台使用 Windows 命名管道。')
  const canonical = realpathSync.native(home).toLowerCase()
  const key = createHash('sha256').update(canonical).digest('hex')
  return '\\\\.\\pipe\\xucheng-agent-' + key
}

export function isOffline(error) {
  return error.code === 'ENOENT' || error.code === 'ECONNREFUSED'
}

export async function call(command, { timeoutMs, model } = {}) {
  // Older daemons would silently ignore new options on a regular submit.
  if (command.command === 'submit' && command.qualityReview) {
    command = { ...command, command: 'submit-quality' }
  } else if (command.command === 'submit' && command.toolCommands !== undefined) {
    command = { ...command, command: 'submit-tools' }
  } else if (command.command === 'submit' && (command.plan || command.contextTokens !== undefined)) {
    command = { ...command, command: 'submit-guarded' }
  }
  // Older daemons must reject a model-bound request instead of running it with their own provider.
  if (model?.transport === 'magpie' && (command.command === 'message' || command.command === 'resume' ||
      ['submit', 'submit-guarded', 'submit-tools', 'submit-quality'].includes(command.command) && ['model', 'code'].includes(command.executor))) {
    const { transport, baseUrl, name } = model
    const cli = process.env.XUCHENG_MAGPIE_CLI
    command = { ...command, command: 'magpie', operation: command.command,
      model: { transport, baseUrl, name, ...(cli && { magpieCli: normalize(cli) }) } }
  }
  const socketPath = pipeName()
  let deadline
  return new Promise((resolve, reject) => {
    const req = request({ socketPath, path: '/', method: 'POST', agent: false }, res => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', chunk => { body += chunk })
      res.on('error', reject)
      res.on('end', () => {
        try {
          const value = JSON.parse(body)
          if (res.statusCode !== 200) throw new Error(value.error)
          resolve(value)
        } catch (error) {
          reject(error)
        }
      })
    })
    const expire = () => req.destroy(new Error('等待后台响应超时。'))
    if (timeoutMs === undefined) {
      req.setTimeout(['finish', 'archive-preview', 'archive', 'restore', 'archive-reconcile'].includes(command.command) ? 0 : 60000, expire)
    } else if (timeoutMs > 0) {
      // An explicit deadline bounds the whole response, even while bytes keep arriving.
      deadline = setTimeout(expire, timeoutMs)
    }
    req.on('error', reject)
    req.end(JSON.stringify(command))
  }).finally(() => clearTimeout(deadline))
}

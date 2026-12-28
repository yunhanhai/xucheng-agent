import { spawn } from 'node:child_process'
import { closeSync, mkdirSync, openSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { call, home, isOffline } from './ipc.mjs'

// CLI and desktop attach to the same daemon; neither client owns its lifetime.
export async function startBackground({ node = process.execPath, env = process.env } = {}) {
  mkdirSync(home, { recursive: true })
  try {
    return await call({ command: 'status' })
  } catch (error) {
    if (!isOffline(error)) throw error
  }
  const log = openSync(join(home, 'daemon.log'), 'a')
  let child
  try {
    child = spawn(node, [fileURLToPath(new URL('daemon.mjs', import.meta.url))], {
      env, detached: true, windowsHide: true, stdio: ['ignore', log, log, 'ipc']
    })
  } finally {
    closeSync(log)
  }
  const message = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', code => reject(new Error(`后台启动中退出（${code}），请查看 ${join(home, 'daemon.log')}。`)))
    child.once('message', resolve)
  })
  child.unref()
  if (message.code === 'EADDRINUSE') return call({ command: 'status' })
  if (message.error) throw new Error(message.error)
  return message.ready
}

import { existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { command, outputText } from './command.mjs'
import { saveJson } from './persistence.mjs'

const controller = new AbortController()
process.on('disconnect', () => controller.abort())
process.on('message', async message => {
  if (message.cancel) return controller.abort()
  const { report, id, purpose, cwd, argv, timeoutMs } = message
  let [exe, ...args] = argv
  if (/^node(?:\.exe)?$/i.test(exe)) exe = process.execPath
  if (/^npm(?:\.cmd)?$/i.test(exe)) {
    const npm = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
    if (existsSync(npm)) { exe = process.execPath; args = [npm, ...args] }
  }
  const env = { ...process.env }
  for (const key of Object.keys(env)) if (/API_KEY|PASSWORD|SECRET|TOKEN|AUTHORIZATION/i.test(key)) delete env[key]
  const runtime = dirname(report)
  for (const name of ['tmp', 'npm-cache']) mkdirSync(join(runtime, name), { recursive: true })
  Object.assign(env, { TEMP: join(runtime, 'tmp'), TMP: join(runtime, 'tmp'), TMPDIR: join(runtime, 'tmp'), npm_config_cache: join(runtime, 'npm-cache') })
  const startedAt = new Date().toISOString()
  let result
  try {
    result = await command(exe, args, cwd, { env, timeout: timeoutMs, limit: 3 * 1024 * 1024, signal: controller.signal })
  } catch (error) {
    result = { code: null, pid: null, reason: 'cancelled', error: error.message, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) }
  }
  const value = {
    id, purpose, argv, cwd, startedAt, finishedAt: new Date().toISOString(), workerPid: process.pid, pid: result.pid,
    exitCode: result.code, reason: result.reason, passed: result.code === 0 && !result.reason,
    output: outputText(result)
  }
  saveJson(report, value)
  if (process.connected) process.send({ finished: true }, () => process.disconnect())
})

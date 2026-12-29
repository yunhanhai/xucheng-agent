import { existsSync, mkdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { command, outputText } from './command.mjs'
import { git, regularPath } from './code-workspace.mjs'
import { compilerDiagnostics } from './compiler-diagnostics.mjs'
import { saveJson } from './persistence.mjs'

const controller = new AbortController()

async function checkNpmInstall(cwd, signal) {
  // ci replaces node_modules; protect tracked files and keep dependencies out of the review patch.
  if (!existsSync(await regularPath(cwd, 'package.json'))) throw new Error('工作树根目录缺少 package.json。')
  const modules = await regularPath(cwd, 'node_modules', { allowDirectory: true })
  if (existsSync(modules) && !statSync(modules).isDirectory()) throw new Error('工作树的 node_modules 须为普通目录。')
  const tracked = await git(cwd, ['ls-files', '--cached', '-z', '--', 'node_modules'], { signal })
  if (tracked.length) throw new Error('npm ci 会清空 node_modules，其中有已跟踪的文件。')
  const ignored = await git(cwd, ['check-ignore', '--', 'node_modules/'], { signal })
  if (!ignored.length) throw new Error('请先在工作树的 .gitignore 中排除 node_modules/，避免依赖进入代码差异。')
}

process.on('disconnect', () => controller.abort())
process.on('message', async message => {
  if (message.cancel) return controller.abort()
  const { report, id, purpose, cwd, argv, timeoutMs } = message
  let [exe, ...args] = argv
  if (/^node(?:\.exe)?$/i.test(exe)) exe = process.execPath
  const isNpm = /^npm(?:\.cmd)?$/i.test(exe)
  let install = false
  if (isNpm) {
    const npm = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
    const options = args.includes('--') ? args.slice(0, args.indexOf('--')) : args
    install = options.find(arg => !arg.startsWith('-')) === 'ci'
    // Pin npm's local prefix. Automatic discovery can select a parent workspace in the original checkout.
    if (!options.some(arg => arg === '--prefix' || arg.startsWith('--prefix='))) args.unshift('--prefix', cwd)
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
    if (install) await checkNpmInstall(cwd, controller.signal)
    result = await command(exe, args, cwd, { env, timeout: timeoutMs, limit: 3 * 1024 * 1024, signal: controller.signal })
  } catch (error) {
    result = { code: null, pid: null, reason: controller.signal.aborted ? 'cancelled' : 'project',
      error: error.message, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) }
  }
  const finishedAt = new Date().toISOString()
  const diagnostics = await compilerDiagnostics(cwd, result)
  const value = {
    id, purpose, argv, cwd, startedAt, finishedAt, workerPid: process.pid, pid: result.pid,
    exitCode: result.code, reason: result.reason, passed: result.code === 0 && !result.reason,
    output: outputText(result), ...(diagnostics.length && { diagnostics })
  }
  saveJson(report, value)
  if (process.connected) process.send({ finished: true }, () => process.disconnect())
})

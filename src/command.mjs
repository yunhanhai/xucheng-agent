import { spawn } from 'node:child_process'
import { StringDecoder } from 'node:string_decoder'

// Argument arrays and bounded output follow Xucheng Desk's command runner (MIT).
export function command(file, args, cwd, { env = process.env, input, signal, timeout = 120000, limit = 8 * 1024 * 1024, onSpawn } = {}) {
  signal?.throwIfAborted()
  return new Promise(resolve => {
    const child = spawn(file, args, { cwd, env, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] })
    const output = { stdout: [], stderr: [] }
    let bytes = 0, reason = null, errorText = '', timer
    function terminate(why) {
      if (reason) return
      reason = why
      if (process.platform === 'win32' && child.pid) {
        const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
        killer.on('error', () => child.kill())
      } else child.kill('SIGKILL')
    }
    const abort = () => terminate('cancelled')
    signal?.addEventListener('abort', abort, { once: true })
    child.once('spawn', () => {
      try { onSpawn?.(child.pid) } catch (error) { errorText = error.message; terminate('record-failed') }
      timer = setTimeout(() => terminate('timeout'), timeout)
      if (signal?.aborted) abort()
    })
    for (const stream of ['stdout', 'stderr']) {
      child[stream].on('data', data => {
        const remaining = Math.max(0, limit - bytes)
        output[stream].push(data.subarray(0, remaining))
        bytes += data.length
        if (bytes > limit) terminate('output-limit')
      })
    }
    child.stdin.on('error', () => {})
    child.stdin.end(input)
    child.once('error', error => { errorText = error.message })
    child.once('close', (code, exitSignal) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      resolve({
        code, signal: exitSignal, reason, error: errorText, pid: child.pid ?? null,
        stdout: Buffer.concat(output.stdout), stderr: Buffer.concat(output.stderr)
      })
    })
  })
}

export function outputText(result, limit = 14000) {
  const decoder = new StringDecoder('utf8')
  const text = decoder.end(Buffer.concat([result.stdout, Buffer.from('\n'), result.stderr])).trim()
  return (result.error || text || '退出码 ' + result.code).slice(-limit)
}

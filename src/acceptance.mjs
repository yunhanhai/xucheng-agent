import { fork } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readCheck } from './check-history.mjs'

export async function verifyCode(goal, attemptId, signal, onStarted = () => {}, purpose = 'model', argv = goal.testCmd) {
  const dir = join(goal.runtime, 'checks')
  await mkdir(dir, { recursive: true })
  const report = join(dir, attemptId + '.json')
  const child = fork(fileURLToPath(new URL('check-worker.mjs', import.meta.url)), [], {
    detached: true, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc']
  })
  const cancel = () => { if (child.connected) child.send({ cancel: true }) }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    await new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('exit', code => code === 0 ? resolve() : reject(new Error('命令工作进程退出码 ' + code)))
      child.once('spawn', () => {
        try {
          onStarted(child.pid, report)
          child.send({ report, id: attemptId, purpose, cwd: goal.workspace, argv, timeoutMs: goal.testTimeoutMs })
        } catch (error) {
          child.kill()
          reject(error)
        }
      })
      if (signal.aborted) cancel()
    })
    return await readCheck(goal, attemptId, { workerPid: child.pid, purpose, argv })
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

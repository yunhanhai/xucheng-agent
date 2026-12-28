import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const root = fileURLToPath(new URL('../', import.meta.url))
const scratch = join(root, 'scratch')
const cli = join(root, 'src', 'cli.mjs')

export async function until(description, check) {
  const deadline = Date.now() + 30000
  do {
    const result = check()
    if (result) return result
    await sleep(40)
  } while (Date.now() < deadline)
  assert.fail('等待超时：' + description)
}

export async function waitForExit(pid) {
  await until(`PID ${pid} 退出`, () => {
    try {
      process.kill(pid, 0)
      return false
    } catch (error) {
      if (error.code !== 'ESRCH') throw error
      return true
    }
  })
}

export function fixture(t, environment = {}) {
  mkdirSync(scratch, { recursive: true })
  const home = mkdtempSync(join(scratch, 'daemon-test-'))
  const file = join(home, 'goals.json')
  const options = { cwd: root, env: { ...process.env, XUCHENG_MODEL_TRANSPORT: 'chat', XUCHENG_MODEL_API_KEY: '',
    DEEPSEEK_API_KEY: '', XUCHENG_MODEL_BASE_URL: '', XUCHENG_MODEL: '', ...environment, XUCHENG_AGENT_HOME: home }, windowsHide: true, timeout: 60000 }
  async function run(...args) {
    const { stdout } = await exec(process.execPath, [cli, ...args], options)
    return JSON.parse(stdout)
  }
  async function stop() {
    const { pid } = await run('stop')
    await waitForExit(pid)
  }
  t.after(async () => {
    try {
      await stop()
    } catch (error) {
      if (!error.stderr?.includes('后台未启动')) throw error
    }
    assert.equal(dirname(realpathSync(home)), realpathSync(scratch))
    let saved
    try { saved = JSON.parse(readFileSync(file, 'utf8')) } catch { saved = { goals: [] } }
    for (const goal of saved.goals) {
      if (goal.executor !== 'code') continue
      assert.ok(goal.workspace.startsWith(home + '\\') && goal.project.startsWith(home + '\\'))
      const listed = await exec('git', ['worktree', 'list', '--porcelain'], { cwd: goal.project, windowsHide: true })
      if (listed.stdout.includes(goal.workspace.replaceAll('\\', '/'))) {
        await exec('git', ['worktree', 'remove', '--force', goal.workspace], { cwd: goal.project, windowsHide: true })
      }
    }
    rmSync(home, { recursive: true, maxRetries: 3 })
  })
  function onDisk(id) {
    return JSON.parse(readFileSync(file, 'utf8')).goals.find(goal => goal.id === id)
  }
  async function waitForSteps(id, count) {
    return until(`目标 ${id} 的第 ${count} 个检查点`, () => {
      const goal = onDisk(id)
      return goal?.checkpoints.length === count && goal
    })
  }
  return { home, file, run, stop, onDisk, waitForSteps }
}

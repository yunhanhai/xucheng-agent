import { lstatSync, readFileSync } from 'node:fs'
import { lstat, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

const reportId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const maxSize = 512 * 1024

class ReportError extends Error {}

function codeGoal(goal) {
  if (goal.executor !== 'code') throw new Error('验收记录需要代码目标。')
}

function reportPath(goal, id) {
  codeGoal(goal)
  if (typeof id !== 'string' || !reportId.test(id)) throw new ReportError('验收记录 ID 无效。')
  return join(goal.runtime, 'checks', id + '.json')
}

function checkDirectory(stat) {
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new ReportError('验收报告目录不是普通目录。')
}

function checkFile(stat) {
  if (!stat.isFile() || stat.isSymbolicLink()) throw new ReportError('验收报告不是普通文件。')
  if (stat.size > maxSize) throw new ReportError('验收报告过大，请在数据目录中核对。')
}

function reportError(error) {
  if (error instanceof ReportError) return error
  if (error.code === 'ENOENT') return new ReportError('验收报告不存在，可能尚未写入或已被移动。')
  return new ReportError('无法读取验收报告，请核对文件和访问权限。')
}

function parseCheck(bytes, goal, id, expected) {
  if (bytes.length > maxSize) throw new ReportError('验收报告过大，请在数据目录中核对。')
  let check
  try { check = JSON.parse(bytes) } catch { throw new ReportError('验收报告 JSON 已损坏。') }
  const legacy = check?.id === undefined && check?.purpose === undefined
  if (!check || !Array.isArray(check.argv) || !isDeepStrictEqual(check.argv, goal.testCmd) || check.cwd !== goal.workspace ||
      typeof check.startedAt !== 'string' || !Number.isFinite(Date.parse(check.startedAt)) ||
      typeof check.finishedAt !== 'string' || !Number.isFinite(Date.parse(check.finishedAt)) ||
      !Number.isSafeInteger(check.workerPid) || check.workerPid <= 0 || typeof check.output !== 'string' ||
      !(check.exitCode === null || Number.isInteger(check.exitCode)) ||
      !(check.reason === null || typeof check.reason === 'string' && check.reason.length) ||
      check.passed !== (check.exitCode === 0 && check.reason === null) ||
      !legacy && (check.id !== id || !['model', 'finish'].includes(check.purpose)) ||
      expected && (check.workerPid !== expected.workerPid || !legacy && check.purpose !== expected.purpose)) {
    throw new ReportError('验收报告与目标、执行记录或结果不匹配。')
  }
  return { ...check, id, purpose: check.purpose ?? 'legacy' }
}

function pendingCheck(goal, id) {
  const pending = goal.inFlight
  if (!pending || pending.id !== id || pending.phase !== 'check') return
  // Automatic checks belong to a model turn; finish creates a separate attempt.
  return { workerPid: pending.workerPid, purpose: pending.sessionId ? 'model' : 'finish' }
}

export async function readCheck(goal, id, expected = pendingCheck(goal, id)) {
  const file = reportPath(goal, id)
  try {
    checkDirectory(await lstat(join(goal.runtime, 'checks')))
    checkFile(await lstat(file))
    return parseCheck(await readFile(file), goal, id, expected)
  } catch (error) { throw reportError(error) }
}

// Store recovery and control are synchronous transactions. Never follow a saved report path.
export function recoverCheck(goal) {
  const pending = goal.inFlight
  if (pending?.phase !== 'check') return false
  try {
    const file = reportPath(goal, pending.id)
    if (!pending.report) throw new ReportError('中断前未记录验收报告路径。')
    if (pending.report !== file) throw new ReportError('验收报告路径与执行记录不匹配。')
    checkDirectory(lstatSync(join(goal.runtime, 'checks')))
    checkFile(lstatSync(file))
    const result = parseCheck(readFileSync(file), goal, pending.id, pendingCheck(goal, pending.id))
    if (!pending.reportError && isDeepStrictEqual(result, goal.lastRealTest)) return false
    delete pending.reportError
    goal.lastRealTest = result
  } catch (error) {
    const message = reportError(error).message
    if (pending.reportError === message) return false
    pending.reportError = message
  }
  return true
}

export async function listChecks(goal) {
  codeGoal(goal)
  const dir = join(goal.runtime, 'checks')
  let entries
  try {
    checkDirectory(await lstat(dir))
    entries = await readdir(dir)
  } catch (error) {
    if (error.code === 'ENOENT') return { checks: [] }
    throw error
  }
  const checks = []
  for (const name of entries) {
    if (!name.endsWith('.json') || !reportId.test(name.slice(0, -5))) continue
    const id = name.slice(0, -5)
    try {
      const { startedAt, finishedAt, passed, exitCode, reason, purpose } = await readCheck(goal, id)
      checks.push({ id, startedAt, finishedAt, passed, exitCode, reason, purpose })
    } catch (error) { checks.push({ id, error: error.message }) }
  }
  checks.sort((a, b) => (Date.parse(b.startedAt) || 0) - (Date.parse(a.startedAt) || 0) || a.id.localeCompare(b.id))
  return { checks }
}

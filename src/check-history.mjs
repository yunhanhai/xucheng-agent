import { lstatSync, readFileSync } from 'node:fs'
import { lstat, readdir, readFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { isCompilerDiagnostic, maxDiagnostics } from './compiler-diagnostics.mjs'
import { checkExecution } from './plan.mjs'

export const reportId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const maxSize = 512 * 1024

class ReportError extends Error {}

function codeGoal(goal) {
  if (goal.executor !== 'code') throw new Error('命令记录需要代码目标。')
}

function reportPath(goal, id) {
  codeGoal(goal)
  if (typeof id !== 'string' || !reportId.test(id)) throw new ReportError('命令记录 ID 无效。')
  return join(goal.runtime, 'checks', id + '.json')
}

function checkDirectory(stat) {
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new ReportError('命令报告目录不是普通目录。')
}

function checkFile(stat) {
  if (!stat.isFile() || stat.isSymbolicLink()) throw new ReportError('命令报告不是普通文件。')
  if (stat.size > maxSize) throw new ReportError('命令报告过大，请在数据目录中核对。')
}

function reportError(error) {
  if (error instanceof ReportError) return error
  if (error.code === 'ENOENT') return new ReportError('命令报告不存在，可能尚未写入或已被移动。')
  return new ReportError('无法读取命令报告，请核对文件和访问权限。')
}

function parseCheck(bytes, goal, id, expected) {
  if (bytes.length > maxSize) throw new ReportError('命令报告过大，请在数据目录中核对。')
  let check
  try { check = JSON.parse(bytes) } catch { throw new ReportError('命令报告 JSON 已损坏。') }
  const legacy = check?.id === undefined && check?.purpose === undefined
  const tool = expected?.purpose === 'tool'
  if (!check || legacy && goal.quality || !Array.isArray(check.argv) || !isDeepStrictEqual(check.argv, tool ? expected.argv : goal.testCmd) || check.cwd !== goal.workspace ||
      check.diagnostics !== undefined && (!Array.isArray(check.diagnostics) || check.diagnostics.length > maxDiagnostics || !check.diagnostics.every(isCompilerDiagnostic)) ||
      typeof check.startedAt !== 'string' || !Number.isFinite(Date.parse(check.startedAt)) ||
      typeof check.finishedAt !== 'string' || !Number.isFinite(Date.parse(check.finishedAt)) ||
      !Number.isSafeInteger(check.workerPid) || check.workerPid <= 0 || typeof check.output !== 'string' ||
      !(check.exitCode === null || Number.isInteger(check.exitCode)) ||
      !(check.reason === null || typeof check.reason === 'string' && check.reason.length) ||
      check.passed !== (check.exitCode === 0 && check.reason === null) ||
      expected?.passed != null && (check.passed !== expected.passed || check.exitCode !== expected.exitCode || check.reason !== expected.reason) ||
      tool !== (check.purpose === 'tool') || !legacy && (check.id !== id || !['model', 'finish', 'tool'].includes(check.purpose)) ||
      expected && (Object.hasOwn(expected, 'workerPid') && check.workerPid !== expected.workerPid || !legacy && check.purpose !== expected.purpose)) {
    throw new ReportError('命令报告与目标、执行记录或结果不匹配。')
  }
  return { ...check, id, purpose: check.purpose ?? 'legacy' }
}

function expectedCheck(goal, id) {
  const pending = goal.inFlight
  if (pending?.id === id && pending.phase === 'check') {
    if (pending.purpose === 'tool') return pending
    return { workerPid: pending.workerPid, purpose: pending.sessionId ? 'model' : 'finish' }
  }
  // Bind a tool report to the actual launch, even after the user changes permissions.
  const check = goal.checkpoints?.find(step => step.check?.id === id)?.check
  if (check?.purpose === 'tool') return check
  // Reopen the outcome already received by the model, including an earlier failed finish.
  if (goal.lastRealTest?.id === id) return goal.lastRealTest
  const prior = goal.checkpoints?.find(step => step.input?.lastRealTest?.id === id)
  if (prior) return prior.input.lastRealTest
  const recorded = goal.errors?.find(error => error.action === 'reconciled' && error.attemptId === id && error.check?.id === id)?.check ||
    goal.errors?.find(error => error.attemptId === id && error.purpose === 'tool') ||
    check && { ...check, purpose: check.purpose || 'model' }
  if (recorded) return recorded
  // Bind outcomes preserved in report bodies and directory pages received by the model.
  for (const step of goal.checkpoints || []) {
    const reports = [...(step.input?.code?.checks || []), ...(step.input?.code?.checkHistory?.checks || [])]
    const received = reports.find(report => report.id === id && typeof report.passed === 'boolean' && !Object.hasOwn(report, 'error'))
    if (received) return received
  }
}

export async function readCheck(goal, id, expected = expectedCheck(goal, id)) {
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
    if (!pending.report) throw new ReportError('中断前未记录命令报告路径。')
    if (pending.report !== file) throw new ReportError('命令报告路径与执行记录不匹配。')
    checkDirectory(lstatSync(join(goal.runtime, 'checks')))
    checkFile(lstatSync(file))
    const result = parseCheck(readFileSync(file), goal, pending.id, expectedCheck(goal, pending.id))
    const key = result.purpose === 'tool' ? 'lastCommand' : 'lastRealTest'
    if (!pending.reportError && isDeepStrictEqual(result, goal[key])) return false
    delete pending.reportError
    goal[key] = result
  } catch (error) {
    const message = reportError(error).message
    if (pending.reportError === message) return false
    pending.reportError = message
  }
  return true
}

export async function listChecks(goal, page) {
  codeGoal(goal)
  const dir = join(goal.runtime, 'checks')
  let entries
  try {
    checkDirectory(await lstat(dir))
    entries = await readdir(dir)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    if (page) {
      let parent = goal.runtime
      while (true) {
        try {
          if (!(await stat(parent)).isDirectory()) throw new ReportError('命令报告目录所在路径不是目录。')
          break
        } catch (parentError) {
          if (parentError.code !== 'ENOENT') throw parentError
          const ancestor = dirname(parent)
          if (ancestor === parent) throw parentError
          parent = ancestor
        }
      }
    }
    entries = []
  }
  entries = entries.filter(name => name.endsWith('.json') && reportId.test(name.slice(0, -5)))
  const totalChecks = entries.length
  let start = 0
  if (page) {
    // The report ID keeps its place when a transcript is damaged, repaired or rewritten.
    entries.sort((a, b) => b.toLowerCase().localeCompare(a.toLowerCase()))
    if (page.before) {
      const cursor = entries.findIndex(name => name.slice(0, -5).toLowerCase() === page.before.toLowerCase())
      if (cursor < 0) throw new ReportError('命令报告目录游标不存在，请用 listChecks:true 重新查询。')
      start = cursor + 1
    }
    entries = entries.slice(start, start + 20)
  }
  const checks = []
  for (const name of entries) {
    const id = page ? name.slice(0, -5).toLowerCase() : name.slice(0, -5)
    try {
      const { startedAt, finishedAt, passed, exitCode, reason, purpose, argv } = await readCheck(goal, id)
      checks.push({ id, startedAt, finishedAt, passed, exitCode, reason, purpose, ...(purpose === 'tool' && { argv }) })
    } catch (error) { checks.push({ id, error: error.message }) }
    const execution = page && checkExecution(goal, id)
    if (execution) {
      if (execution.task) delete execution.task.description
      checks.at(-1).execution = execution
    }
  }
  if (page) return { checks, totalChecks, ...(page.before && { before: page.before.toLowerCase() }),
    ...(start + checks.length < totalChecks && { nextBefore: checks.at(-1).id, truncated: true }) }
  checks.sort((a, b) => (Date.parse(b.startedAt) || 0) - (Date.parse(a.startedAt) || 0) || a.id.localeCompare(b.id))
  return { checks }
}

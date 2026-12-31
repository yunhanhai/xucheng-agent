import { existsSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { git, regularPath, validPath } from './code-workspace.mjs'
import { patchSections } from './quality-evidence.mjs'

export const reviewInstructions = '你正在新会话里做独立的只读代码复核。依据首问、用户补充、验收要求、实际代码与命令报告自行判断。' +
  'quality.changes 是相对起点的 Git 差异。references 是可能受影响的调用、导出和测试位置。' +
  '有 plan 时逐项核对 tasks.description 和当前修订，execution 是后台采集的编辑路径与命令结果，报告 ID 对应实际执行。' +
  '先检查实现、调用方、缺失的测试和已有测试是否被削弱。truncated 或 referencesTruncated 表示预览不全，请按需补查。每次 working 都要用 search、readFiles、readChecks 或 listChecks。' +
  '禁止编辑、运行命令或重新规划。主动构造有区分力的边界输入，独立推导期望，按代码核对实际行为。' +
  '考虑空值、临界值、顺序、重复、整数中间结果溢出、失败恢复和兼容性中与需求有关的情形。复审需重新检验 quality.issue。' +
  'quality.failedTest 是退回修复后实际失败的验收记录。核对其输出、原反例、相关测试和重新验收结果。缺少失败记录时说明验证范围。' +
  'missingFiles 和 restoredFiles 分别是失败时新增和修改过、复验时已离开差异的路径。请读取相关测试和失败报告，核实原反例是否仍有等效覆盖。' +
  'removedLines 是同一文件复验差异中减少的新增行，行号和原文来自失败时。linesTruncated 表示取样不全。请核对当前源码、改写或迁移后的用例和实际执行范围，按证据判断覆盖。' +
  '有明确缺陷用 revise，证据足够且符合需求才用 pass。无法判断时继续读取，确需用户帮助用 blocked。' +
  'done 时除 summary、answer、非空字符串 evidence，还必须提供顶层 review 对象，含 verdict（pass 或 revise）、scenario（具体输入或步骤）、' +
  'expected（期望）、actual（实际行为或代码推导）、impact（受影响的调用方或接口）、paths（本次复核看到的项目相对路径数组，' +
  '有变更时至少一条路径要有差异内容或读到原文，预览不足时先补读）。' +
  '场景、期望、实际和影响均为 1 到 2000 字符的字符串，最多 16 个路径。区分代码推断和实测结果。差异格式检查只验证格式。' +
  'pass 的 answer 直接面向用户交付，说明修改、验证结果和局限，revise 的 answer 写修复建议。'

export const repairInstructions = '根据 quality.issue 的具体反例，先核对相关调用，再补一个能暴露问题的回归用例，' +
  '用已授权的验收命令复现失败，修正实现并复测。保留已有测试和接口。缺少可执行的测试入口时，说明检查依据和未测范围。'

const pathKey = path => process.platform === 'win32' ? path.toLowerCase() : path

// A failing test can run several sessions after the edit that introduced it.
// Freeze only confirmed writes from this repair that still differ at test launch.
export function repairFiles(goal, files) {
  const start = goal.checkpoints.findLastIndex(step => step.review?.verdict === 'revise') + 1
  const edited = new Set(goal.checkpoints.slice(start).flatMap(step => step.editedFiles || []).map(pathKey))
  for (const error of goal.errors) {
    if (error.action === 'reconciled' && error.afterStep >= start && error.session?.qualityStage === 'repairing') {
      for (const path of error.editedFiles || []) edited.add(pathKey(path))
    }
  }
  for (const path of goal.inFlight.writtenFiles || []) edited.add(pathKey(path))
  const added = new Set((goal.quality.addedFiles || []).map(pathKey))
  const addedFiles = [], modifiedFiles = []
  for (const path of files) {
    const key = pathKey(path)
    if (!edited.has(key)) continue
    if (added.has(key)) addedFiles.push(path)
    else modifiedFiles.push(path)
  }
  return { addedFiles, modifiedFiles }
}

export function removedRepairChanges(failedTest, files) {
  const current = new Set(files.map(pathKey))
  const absent = path => !current.has(pathKey(path))
  const missingFiles = failedTest.addedFiles?.filter(absent)
  const restoredFiles = failedTest.modifiedFiles?.filter(absent)
  return { ...(missingFiles?.length && { missingFiles }), ...(restoredFiles?.length && { restoredFiles }) }
}

// Only a hunk advances the new-file line number. A source line can itself start with +++.
function* additions(change) {
  let line = 0
  for (const row of change.toString('utf8').split(/\r?\n/)) {
    if (row.startsWith('@@ ')) {
      const header = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(row)
      line = header ? Number(header[1]) : 0
      continue
    }
    if (!line || row.startsWith('-') || row.startsWith('\\')) continue
    if (row.startsWith('+') && row.slice(1).trim()) yield { line, text: row.slice(1) }
    line++
  }
}

// Retain whole lines only. Leave space for short assertions after a long generated line.
export function captureRepairLines(view, { addedFiles, modifiedFiles }) {
  const paths = new Set([...addedFiles, ...modifiedFiles])
  const lines = []
  let bytes = 2, truncated = false
  for (const { path, change, omit } of patchSections(view)) {
    if (!paths.has(path)) continue
    if (omit) { truncated = true; continue }
    for (const addition of additions(change)) {
      if (lines.length === 64) return { lines, truncated: true }
      if (Buffer.byteLength(addition.text) > 1024) { truncated = true; continue }
      const item = { path, ...addition }
      const cost = Buffer.byteLength(JSON.stringify(item)) + 1
      if (bytes + cost > 8192) return { lines, truncated: true }
      lines.push(item)
      bytes += cost
    }
  }
  return { lines, truncated }
}

// Compare against the full verified patch, independent of preview and context limits.
// Files that left the patch entirely are already covered by missingFiles and restoredFiles.
export function removedRepairLines(sample, view) {
  if (!sample) return {}
  const byPath = Map.groupBy(sample.lines, item => pathKey(item.path))
  const removedLines = []
  let linesTruncated = sample.truncated
  for (const { path, change, omit } of patchSections(view)) {
    const prior = byPath.get(pathKey(path))
    if (!prior) continue
    if (omit) { linesTruncated = true; continue }
    const counts = new Map(prior.map(item => [item.text, 0]))
    for (const { text } of additions(change)) {
      if (counts.has(text)) counts.set(text, counts.get(text) + 1)
    }
    for (const item of prior) {
      const count = counts.get(item.text)
      if (count) counts.set(item.text, count - 1)
      else removedLines.push(item)
    }
  }
  return { ...(removedLines.length && { removedLines }), ...(linesTruncated && { linesTruncated }) }
}

// Only count sources delivered to this reviewer, after context compaction and across handoffs.
function checkSources(paths, changedFiles, inputs) {
  const known = new Set(), inspected = new Set()
  for (const { code, quality } of inputs) {
    const { changes } = quality
    for (const path of code.files) known.add(path)
    for (const path of changes.files) known.add(path)
    for (const hit of changes.references) known.add(hit.path)
    for (const hit of code.search?.matches || []) {
      known.add(hit.path)
      if (hit.text) inspected.add(hit.path)
    }
    for (const file of code.contents) {
      if (file.text !== null && (!file.startLine || file.startLine <= file.endLine)) inspected.add(file.path)
    }
    if (!changes.truncated) {
      for (const path of changes.files) inspected.add(path)
    } else {
      // Patch order follows the name-only diff. A binary or clipped header alone shows no source.
      const patches = changes.diff.split(/^diff --git /m).slice(1)
      for (const [index, patch] of patches.entries()) {
        const hunk = patch.indexOf('\n@@ ')
        if (hunk >= 0 && /^[+-]./m.test(patch.slice(hunk))) inspected.add(changes.files[index])
      }
    }
  }
  for (const path of paths) {
    validPath(path)
    if (!known.has(path) && !inspected.has(path)) throw new Error('复核引用了未查到的路径，请先检索或读取：' + path)
  }
  if (changedFiles.length && !paths.some(path => changedFiles.includes(path) && inspected.has(path))) {
    throw new Error('请先核对变更原文，再在复核 paths 中列出相应变更文件。')
  }
}

export function readVerdict(raw, progress, changedFiles, goal, handoff) {
  const data = JSON.parse(raw)
  if (data.edits?.length || data.runTest || data.runCommand != null || data.tasks != null) {
    throw new Error('独立复核只允许读取和检索。发现问题请用 revise 交给修复会话。')
  }
  if (progress.status === 'working' && !data.readFiles?.length && !data.readChecks?.length && !data.listChecks && data.search == null) {
    throw new Error('复核期间请用 readFiles、readChecks、listChecks 或 search 补查证据，确认结论后提交复核报告。')
  }
  if (progress.status !== 'done') return
  if (!progress.evidence) throw new Error('复核需要非空 evidence，请用字符串或纯字符串数组写明核对依据。')
  const { verdict, paths, scenario, expected, actual, impact } = data.review || {}
  const fields = [scenario, expected, actual, impact]
  if (!['pass', 'revise'].includes(verdict) ||
      fields.some(text => typeof text !== 'string' || !text.trim() || text.length > 2000)) {
    throw new Error('review 中需提供 verdict（pass 或 revise）、scenario、expected、actual、impact 和 paths。')
  }
  if (!Array.isArray(paths) || paths.length > 16 || new Set(paths).size !== paths.length) {
    throw new Error('复核 paths 须为最多 16 个不同项目相对路径。')
  }
  const inputs = goal.checkpoints.slice(goal.quality.candidateStep).map(step => step.input)
  checkSources(paths, changedFiles, [...inputs, handoff])
  return { verdict, paths, scenario, expected, actual, impact }
}

// A later .gitignore edit can hide a new file that was present during testing.
export async function hiddenEdits(goal, view, editedFiles, signal) {
  const written = new Set([...goal.checkpoints.flatMap(step => step.editedFiles || []), ...editedFiles])
  for (const error of goal.errors) {
    for (const path of error.editedFiles || []) written.add(path)
  }
  for (const path of view.files) written.delete(path)
  if (!written.size) return []
  // Windows edits can use different casing from the restored base file.
  const caseInsensitive = process.platform === 'win32'
  const paths = caseInsensitive ? [] : ['--', ...written]
  const baseline = await git(goal.workspace, ['ls-tree', '-r', '-z', '--format=%(objecttype)%x09%(path)', goal.base, ...paths], { signal })
  const baselineFiles = new Set()
  for (const entry of baseline.toString().split('\0')) {
    const [type, path] = entry.split('\t')
    if (type === 'blob') baselineFiles.add(caseInsensitive ? path.toLowerCase() : path)
  }
  for (const path of written) {
    if (baselineFiles.has(caseInsensitive ? path.toLowerCase() : path)) written.delete(path)
  }
  if (!written.size) return []
  const result = await git(goal.workspace, ['check-ignore', '--no-index', '-z', '--stdin'], { input: [...written].join('\0') + '\0', signal })
  const hidden = []
  for (const path of result.toString().split('\0').filter(Boolean)) {
    if (existsSync(await regularPath(goal.workspace, path))) hidden.push(path)
  }
  return hidden
}

// Both the independent decision and the user's approval concern the exact tested revision.
export function checkCandidate(goal, hash) {
  const test = goal.lastRealTest
  const candidate = goal.checkpoints[goal.quality.candidateStep - 1]
  if (!test?.passed || !test.workspaceHash || hash !== test.workspaceHash || candidate?.check?.id !== test.id ||
      !isDeepStrictEqual(goal.notes, candidate.input.notes)) {
    throw Object.assign(new Error('独立复核期间工作树或要求已变化，请继续执行并重新验收。'), { code: 'STALE_REVIEW' })
  }
}

export function requireApproval(goal, hash) {
  if (!goal.quality) return
  const step = goal.checkpoints.at(-1)
  const reviewed = step?.input.lastRealTest
  if (!['review', 'completed'].includes(goal.state) || goal.quality.stage !== 'passed' || step?.review?.verdict !== 'pass' ||
      !reviewed?.passed || reviewed.workspaceHash !== hash || !isDeepStrictEqual(goal.notes, step.input.notes)) {
    throw new Error('请先对当前工作树和最新要求完成验收与独立复核。')
  }
}

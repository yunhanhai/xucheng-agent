import { closeSync, fstatSync, lstatSync, openSync, readSync } from 'node:fs'
import { mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { digest, git, regularPath, regularPathSync, validPath } from './code-workspace.mjs'
import { listChecks, readCheck, reportId } from './check-history.mjs'
import { checkExecution } from './plan.mjs'

const maxFile = 128 * 1024
const maxSource = 2 * 1024 * 1024
const pageSize = 20
const bom = Buffer.from('\uFEFF')

async function readSource(root, name, limit) {
  const path = await regularPath(root, name)
  const tooLarge = limit === maxFile ? '文件超过 128 KiB，请按行读取并使用局部替换：' : '文件超过 2 MiB：'
  try {
    if ((await stat(path)).size > limit) throw new Error(tooLarge + name)
    const bytes = await readFile(path)
    if (bytes.length > limit) throw new Error(tooLarge + name)
    if (bytes.includes(0)) throw new Error('文件含二进制内容：' + name)
    const text = new TextDecoder('utf8', { fatal: true }).decode(bytes)
    return { sha256: digest(bytes), text, hasBom: bytes.subarray(0, bom.length).equals(bom) }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return { sha256: null, text: null }
  }
}

function checkRange(request) {
  if (typeof request === 'string') return validPath(request)
  const { path, startLine, endLine } = request ?? {}
  if (!Number.isSafeInteger(startLine) || !Number.isSafeInteger(endLine) ||
      startLine < 1 || endLine < startLine || endLine - startLine >= 400) {
    throw new Error('分段读取需要 path、startLine、endLine，行号从 1 开始，含末行，最多 400 行。')
  }
  return validPath(path)
}

async function fileValue(root, request) {
  const path = checkRange(request)
  const whole = typeof request === 'string'
  const { text, sha256 } = await readSource(root, path, whole ? maxFile : maxSource)
  if (whole || text === null) return { path, sha256, text }

  // Split on LF only so an excerpt can be quoted verbatim, including CRLF and the final newline.
  const lines = text.split('\n')
  if (lines.at(-1) === '') lines.pop()
  const totalLines = lines.length
  const startLine = request.startLine
  const endLine = Math.min(request.endLine, totalLines)
  let excerpt = lines.slice(startLine - 1, endLine).join('\n')
  if (startLine <= endLine && (endLine < totalLines || text.endsWith('\n'))) excerpt += '\n'
  if (Buffer.byteLength(excerpt) > maxFile) throw new Error('读取片段超过 128 KiB，请缩小行范围：' + path)
  return { path, sha256, text: excerpt, startLine, endLine, totalLines }
}

function searchOptions(search) {
  const { query, path, offset = 0, mode = 'content' } = typeof search === 'string' ? { query: search } : search ?? {}
  if (typeof query !== 'string' || !query.trim() || query.length > 200 || /[\r\n\0]/.test(query) ||
      !Number.isSafeInteger(offset) || offset < 0 || !['content', 'files'].includes(mode)) {
    throw new Error('检索需要 1 至 200 字符的单行 query，offset 为非负整数，mode 为 content 或 files。')
  }
  if (path !== undefined) validPath(path)
  return { query, path, offset, mode }
}

async function listFiles(root, paths = [], signal) {
  const names = await git(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', ...paths], { signal })
  return names.toString().split('\0').filter(Boolean)
}

// A page counts usable matching lines. Ignore overlong generated lines without hiding adjacent code.
async function searchContents(root, scope, result, signal) {
  const { query, offset, matches } = result
  const names = await git(root, ['grep', '--untracked', '--no-textconv', '-Ilz', '-F', '-e', query, '--', ...scope], { signal })
  let seen = 0
  for (const path of names.toString().split('\0').filter(Boolean)) {
    signal?.throwIfAborted()
    let source
    try { source = await readSource(root, path, maxSource) }
    catch { result.skipped++; continue }
    if (source.text === null) continue
    let skipped = false
    for (const [index, line] of source.text.split(/\r?\n/).entries()) {
      const at = line.indexOf(query)
      if (at < 0) continue
      if (Buffer.byteLength(line) > maxFile) {
        if (!skipped) result.skipped++
        skipped = true
        continue
      }
      if (seen++ < offset) continue
      if (matches.length === pageSize) {
        result.truncated = true
        return
      }
      const start = Math.max(0, at - 60)
      matches.push({ path, line: index + 1, text: line.slice(start, start + 300).toWellFormed() })
    }
  }
}

export async function searchCode(root, search, signal) {
  const { query, path, offset, mode } = searchOptions(search)
  const result = { query, offset, mode, matches: [], skipped: 0, truncated: false }
  const scope = []
  if (path) {
    result.path = path
    // Git uses case-sensitive literal pathspecs even on a case-insensitive Windows volume.
    const target = await regularPath(root, path, { allowDirectory: true })
    try { scope.push(await realpath(target)) }
    catch (error) {
      if (error.code === 'ENOENT') return result
      throw error
    }
  }
  if (mode === 'files') {
    const needle = query.toLowerCase()
    const files = (await listFiles(root, scope, signal)).filter(name => name.toLowerCase().includes(needle))
    result.matches = files.slice(offset, offset + pageSize).map(path => ({ path }))
    result.truncated = files.length > offset + pageSize
  } else await searchContents(root, scope, result, signal)
  if (result.truncated) result.nextOffset = offset + pageSize
  return result
}

export async function codeContext(goal, { tolerateReadErrors = false } = {}) {
  const files = await listFiles(goal.workspace)
  const requested = goal.readFiles ?? []
  const contents = []
  for (const item of requested) {
    const path = checkRange(item)
    try { contents.push(await fileValue(goal.workspace, item)) }
    catch (error) {
      if (!tolerateReadErrors || path === 'AGENTS.md') throw error
      contents.push({ path, sha256: null, text: null, error: error.message })
    }
  }
  const checks = []
  for (const id of goal.readChecks || []) {
    const execution = checkExecution(goal, id)
    try {
      const report = await readCheck(goal, id)
      delete report.workspaceHash
      delete report.execution
      if (execution) report.execution = execution
      checks.push(report)
    } catch (error) { checks.push({ id, error: error.message, ...(execution && { execution }) }) }
  }
  const history = checks.length ? { checks } : {}
  if (goal.listChecks) {
    try { history.checkHistory = await listChecks(goal, goal.listChecks) }
    catch (error) { history.checkHistory = { ...(goal.listChecks.before && { before: goal.listChecks.before }), error: error.message } }
  }
  // Repository instructions are part of the code task's context.
  if (files.includes('AGENTS.md') && !requested.includes('AGENTS.md')) contents.push(await fileValue(goal.workspace, 'AGENTS.md'))
  if (files.length <= 1000) return { files, totalFiles: files.length, contents, ...history }
  const roots = ['AGENTS.md', 'package.json', 'README.md'].filter(name => files.includes(name))
  const important = files.filter(name => !name.includes('/') || /\/(AGENTS\.md|package\.json)$/.test(name))
  const preview = [...new Set([...roots, ...important.slice(0, 200), ...files.slice(0, 200)])].slice(0, 200)
  return { files: preview, totalFiles: files.length, contents, ...history }
}

function checkEdit(edit) {
  validPath(edit?.path)
  const { beforeSha256, text, replacements } = edit
  const hashed = typeof beforeSha256 === 'string' && /^[a-f0-9]{64}$/.test(beforeSha256)
  if (replacements !== undefined) {
    if (!hashed || text !== undefined || !Array.isArray(replacements) || !replacements.length || replacements.length > 32 ||
        replacements.some(item => !item || typeof item.before !== 'string' || !item.before || typeof item.after !== 'string' ||
          item.before.includes('\0') || item.after.includes('\0') || !item.before.isWellFormed() || !item.after.isWellFormed())) {
      throw new Error('局部替换需要整文件 beforeSha256 和 1 至 32 个 {before, after}，before 为非空原文，不能同时提供 text。')
    }
  } else if (!(beforeSha256 === null || hashed) ||
      !(text === null || typeof text === 'string' && Buffer.byteLength(text) <= maxFile && !text.includes('\0'))) {
    throw new Error('修改需要 path、beforeSha256 和 UTF-8 text，新增文件的 beforeSha256 为 null，删除的 text 为 null。')
  }
  if (text === null && beforeSha256 === null) throw new Error('删除文件必须提供已有内容的 SHA-256。')
}

export function codeActions(raw) {
  const data = JSON.parse(raw)
  const reads = data.readFiles ?? []
  let listChecks
  if (data.listChecks != null && data.listChecks !== false) {
    const request = data.listChecks === true ? {} : data.listChecks
    const before = request?.before
    if (!request || typeof request !== 'object' || Array.isArray(request) ||
        Object.keys(request).some(key => key !== 'before') ||
        before !== undefined && (typeof before !== 'string' || !reportId.test(before)) || data.status !== 'working') {
      throw new Error('请用 working 和 listChecks:true 查询报告目录，续页使用 {before:报告UUID}。')
    }
    listChecks = before === undefined ? {} : { before: before.toLowerCase() }
  }
  const checks = data.readChecks ?? []
  if (!Array.isArray(checks) || checks.length > 4 ||
      checks.some(id => typeof id !== 'string' || !reportId.test(id)) ||
      new Set(checks.map(id => id.toLowerCase())).size !== checks.length || checks.length && data.status !== 'working') {
    throw new Error('请用 working 和 readChecks 读取最多 4 份不同的命令报告，ID 须为报告 UUID。')
  }
  const edits = data.edits ?? []
  const search = data.search
  if (search != null) {
    if (data.status !== 'working') throw new Error('请用 working 状态检索。')
    searchOptions(search)
    if (edits.length) throw new Error('请先搜索并查看当前代码，再提交修改。')
  }
  if (!Array.isArray(reads) || reads.length > 16 || !Array.isArray(edits) || edits.length > 16) {
    throw new Error('每轮最多读取或修改 16 个不同文件。')
  }
  for (const item of reads) checkRange(item)
  const paths = []
  for (const edit of edits) {
    checkEdit(edit)
    const key = process.platform === 'win32' ? edit.path.toLowerCase() : edit.path
    if (paths.some(name => name === key || name.startsWith(key + '/') || key.startsWith(name + '/'))) {
      throw new Error('同一批修改的文件路径重复或相互包含：' + edit.path)
    }
    paths.push(key)
  }
  if (data.status === 'done' && reads.length) throw new Error('请先读取所需文件，再报告完成。')
  return { reads, edits, search, ...(checks.length && { checks: checks.map(id => id.toLowerCase()) }), ...(listChecks && { listChecks }),
    runTest: data.status === 'working' && data.runTest === true, runCommand: data.runCommand }
}

function replaceFragments(source, edit) {
  const { text, hasBom } = source
  const crlf = text.includes('\r\n')
  const mixed = crlf && /(?<!\r)\n/.test(text)
  const eol = value => mixed ? value : value.replace(/\r?\n/g, crlf ? '\r\n' : '\n')
  const matches = edit.replacements.map(({ before, after }) => {
    const original = eol(before)
    const start = text.indexOf(original)
    if (start < 0) throw new Error('找不到替换原文，请重新读取：' + edit.path)
    if (text.indexOf(original, start + 1) >= 0) throw new Error('替换原文不唯一，请增加上下文：' + edit.path)
    return { start, end: start + original.length, text: eol(after) }
  }).sort((a, b) => a.start - b.start)

  // All positions refer to the same source, so an earlier replacement cannot create a later match.
  let cursor = 0
  let result = hasBom ? '\uFEFF' : ''
  for (const match of matches) {
    if (match.start < cursor) throw new Error('替换范围重叠：' + edit.path)
    result += text.slice(cursor, match.start) + match.text
    cursor = match.end
  }
  result += text.slice(cursor)
  if (Buffer.byteLength(result) > maxSource) throw new Error('局部替换后文件超过 2 MiB：' + edit.path)
  return result
}

// A digest identifies the whole file even when the model saw only its prefix.
// Keep that restriction across handoffs until the same revision is delivered in full.
function needsFullRead(checkpoints = [], contents, path, sha256) {
  const key = name => process.platform === 'win32' ? name.toLowerCase() : name
  for (let index = checkpoints.length; index >= 0; index--) {
    const files = index === checkpoints.length ? contents : checkpoints[index].input?.code?.contents
    let partial = false
    for (const file of files || []) {
      if (file.sha256 !== sha256 || key(file.path) !== key(path)) continue
      if (file.truncated) partial = true
      else if (!file.startLine || file.startLine === 1 && file.endLine === file.totalLines) return false
    }
    if (partial) return true
  }
  return false
}

export async function validateEdits(goal, edits, contents) {
  const prepared = []
  let changed = false
  for (const edit of edits) {
    const { path, beforeSha256 } = edit
    const current = await readSource(goal.workspace, path, edit.replacements ? maxSource : maxFile)
    if (current.sha256 !== beforeSha256) throw new Error('文件内容已变化，请重新读取：' + path)
    if (beforeSha256 && !edit.replacements && needsFullRead(goal.checkpoints, contents, path, beforeSha256)) {
      throw new Error('上下文仅提供了部分源码，请用局部替换，整写或删除前需完整读取：' + path)
    }
    const text = edit.replacements ? replaceFragments(current, edit) : edit.text
    if ((text === null ? null : digest(text)) !== beforeSha256) changed = true
    const ignored = await git(goal.workspace, ['check-ignore', '--', path])
    if (ignored.length) throw new Error('文件处于 Git 忽略范围：' + path)
    prepared.push({ path, beforeSha256, text })
  }
  return { edits: prepared, changed }
}

export function editHashes(edits) {
  return edits.map(({ path, beforeSha256, text }) => ({
    path, beforeSha256, afterSha256: text === null ? null : digest(text)
  }))
}

function sameSource(before, after) {
  return before.dev === after.dev && before.ino === after.ino && before.size === after.size &&
    before.mtimeNs === after.mtimeNs && before.ctimeNs === after.ctimeNs
}

function sourceHashSync(root, name) {
  const path = regularPathSync(root, name)
  let before
  try { before = lstatSync(path, { bigint: true }) }
  catch (error) {
    if (error.code !== 'ENOENT') throw error
    regularPathSync(root, name)
    return null
  }
  if (!before.isFile() || before.isSymbolicLink()) throw new Error('编辑文件不是普通文件：' + name)
  const file = openSync(path, 'r')
  try {
    const opened = fstatSync(file, { bigint: true })
    if (!opened.isFile() || !sameSource(before, opened)) throw new Error('核对期间文件已变化：' + name)
    if (opened.size > BigInt(maxSource)) throw new Error('核对文件超过 2 MiB：' + name)
    regularPathSync(root, name)
    const bytes = Buffer.alloc(maxSource + 1)
    let size = 0
    while (size < bytes.length) {
      const count = readSync(file, bytes, size, bytes.length - size, null)
      if (!count) break
      size += count
    }
    if (size > maxSource) throw new Error('核对文件超过 2 MiB：' + name)
    const after = fstatSync(file, { bigint: true })
    const current = lstatSync(regularPathSync(root, name), { bigint: true })
    if (after.size !== BigInt(size) || !sameSource(opened, after) || !sameSource(opened, current)) {
      throw new Error('核对期间文件已变化：' + name)
    }
    return digest(bytes.subarray(0, size))
  } finally { closeSync(file) }
}

export function inspectEdits(goal) {
  const pending = goal.inFlight
  if (!Array.isArray(pending?.editHashes) || !pending.editHashes.length || pending.editHashes.length > 16) {
    if (pending?.phase !== 'editing' || !Array.isArray(pending.edits) || !pending.edits.length || pending.edits.length > 16) return
    return { files: [], states: pending.edits.map(path => ({ path, state: 'unknown', written: false, applied: false })) }
  }
  const written = new Set(Array.isArray(pending.writtenFiles) ? pending.writtenFiles : [])
  const firstUnknown = pending.editHashes.findIndex(edit => !written.has(edit?.path))
  const files = []
  const states = pending.editHashes.map((edit, index) => {
    let applied = false
    let state, error
    try {
      validPath(edit?.path)
      const validHash = value => value === null || typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
      if (!validHash(edit.beforeSha256) || !validHash(edit.afterSha256)) throw new Error('编辑摘要无效，请核对原始执行记录。')
      applied = written.has(edit.path)
      const actual = sourceHashSync(goal.workspace, edit.path)
      state = actual === edit.afterSha256 ? 'after' : actual === edit.beforeSha256 ? 'before' : 'changed'
      if (index === firstUnknown && state === 'after' && edit.afterSha256 !== edit.beforeSha256) applied = true
    } catch (cause) { state = 'unavailable'; error = cause.message }
    if (applied) files.push(edit.path)
    return { path: edit?.path, state, written: written.has(edit?.path), applied, ...(error && { error }) }
  })
  return { files: [...new Set(files)], states }
}

async function verifySource(root, edit) {
  const current = await readSource(root, edit.path, maxSource)
  if (current.sha256 !== edit.beforeSha256) throw new Error('写入前发现文件变化，请核对：' + edit.path)
}

export async function writeEdits(goal, edits, attemptId, onWritten, signal) {
  signal?.throwIfAborted()
  const temporary = join(goal.runtime, 'edits', attemptId)
  await mkdir(temporary, { recursive: true })
  signal?.throwIfAborted()
  // Prepare all files and recheck the entire batch before touching the worktree.
  for (const [index, edit] of edits.entries()) {
    signal?.throwIfAborted()
    if (edit.text !== null) await writeFile(join(temporary, String(index)), edit.text, { encoding: 'utf8', flush: true })
    signal?.throwIfAborted()
  }
  if (edits.length > 1) {
    for (const edit of edits) {
      await verifySource(goal.workspace, edit)
      signal?.throwIfAborted()
    }
  }
  for (const [index, edit] of edits.entries()) {
    signal?.throwIfAborted()
    await verifySource(goal.workspace, edit)
    signal?.throwIfAborted()
    const target = await regularPath(goal.workspace, edit.path)
    signal?.throwIfAborted()
    if (edit.text === null) {
      await rm(target)
    } else {
      await mkdir(dirname(target), { recursive: true })
      signal?.throwIfAborted()
      await rename(join(temporary, String(index)), target)
    }
    if (onWritten) await onWritten(edit.path)
    signal?.throwIfAborted()
  }
}

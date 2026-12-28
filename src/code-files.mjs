import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { digest, git, regularPath } from './code-workspace.mjs'

const maxFile = 128 * 1024

async function fileValue(root, name) {
  const path = await regularPath(root, name)
  try {
    if ((await stat(path)).size > maxFile) throw new Error('文件超过 128 KiB：' + name)
    const bytes = await readFile(path)
    if (bytes.length > maxFile || bytes.includes(0)) throw new Error('文件超过 128 KiB 或含二进制内容：' + name)
    const text = new TextDecoder('utf8', { fatal: true }).decode(bytes)
    return { path: name, sha256: digest(bytes), text }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return { path: name, sha256: null, text: null }
  }
}

// Ask Git for names only. Apply the same file checks as readFiles before returning any text.
export async function searchCode(root, query, signal) {
  const found = await git(root, ['grep', '--untracked', '--no-textconv', '-Ilz', '-F', '-e', query, '--'], { signal })
  const paths = found.toString().split('\0').filter(Boolean)
  const result = { query, matches: [], skipped: 0, truncated: paths.length > 32 }
  for (const path of paths.slice(0, 32)) {
    signal.throwIfAborted()
    let file
    try { file = await fileValue(root, path) }
    catch { result.skipped++; continue }
    if (file.text === null) continue
    for (const [index, line] of file.text.split(/\r?\n/).entries()) {
      const at = line.indexOf(query)
      if (at < 0) continue
      if (result.matches.length === 20) {
        result.truncated = true
        return result
      }
      const start = Math.max(0, at - 60)
      result.matches.push({ path, line: index + 1, text: line.slice(start, start + 300).toWellFormed() })
    }
  }
  return result
}

export async function codeContext(goal) {
  const files = (await git(goal.workspace, ['ls-files', '--cached', '--others', '--exclude-standard', '-z']))
    .toString().split('\0').filter(Boolean)
  const requested = goal.readFiles ?? []
  const contents = []
  for (const name of requested) contents.push(await fileValue(goal.workspace, name))
  // Repository instructions are part of the code task's context.
  if (files.includes('AGENTS.md') && !requested.includes('AGENTS.md')) contents.push(await fileValue(goal.workspace, 'AGENTS.md'))
  return { files: files.slice(0, 1000), totalFiles: files.length, contents }
}

export function codeActions(raw) {
  const data = JSON.parse(raw)
  const reads = data.readFiles ?? []
  const edits = data.edits ?? []
  const search = data.search
  if (search != null && (data.status !== 'working' || typeof search !== 'string' || !search.trim() ||
      search.length > 200 || /[\r\n\0]/.test(search))) {
    throw new Error('请用 working 和 search 提供 1 至 200 个字符的单行检索文本。')
  }
  if (search && edits.length) throw new Error('请先搜索并查看当前代码，再提交修改。')
  if (!Array.isArray(reads) || reads.length > 16 || reads.some(x => typeof x !== 'string') ||
      !Array.isArray(edits) || edits.length > 16 || new Set(edits.map(x => x?.path)).size !== edits.length) {
    throw new Error('每轮最多读取或修改 16 个不同文件。')
  }
  for (const edit of edits) {
    if (!edit || typeof edit.path !== 'string' ||
        !(edit.beforeSha256 === null || /^[a-f0-9]{64}$/.test(edit.beforeSha256)) ||
        !(edit.text === null || typeof edit.text === 'string') ||
        (typeof edit.text === 'string' && (Buffer.byteLength(edit.text) > maxFile || edit.text.includes('\0')))) {
      throw new Error('修改需要 path、beforeSha256 和 UTF-8 text，新增文件的 beforeSha256 为 null，删除的 text 为 null。')
    }
    if (edit.text === null && edit.beforeSha256 === null) throw new Error('删除文件必须提供已有内容的 SHA-256。')
  }
  if (data.status === 'done' && reads.length) throw new Error('请先读取所需文件，再报告完成。')
  return { reads, edits, search, runTest: data.status === 'working' && data.runTest === true }
}

export async function validateEdits(goal, edits) {
  let changed = false
  for (const edit of edits) {
    const current = await fileValue(goal.workspace, edit.path)
    if (current.sha256 !== edit.beforeSha256) throw new Error('文件内容已变化，请重新读取：' + edit.path)
    if (current.text !== edit.text) changed = true
    const ignored = await git(goal.workspace, ['ls-files', '--others', '--ignored', '--exclude-standard', '-z', '--', edit.path])
    if (ignored.length) throw new Error('文件处于 Git 忽略范围：' + edit.path)
  }
  return changed
}

export async function writeEdits(goal, edits, attemptId) {
  const temporary = join(goal.runtime, 'edits', attemptId)
  await mkdir(temporary, { recursive: true })
  for (const [index, edit] of edits.entries()) {
    const current = await fileValue(goal.workspace, edit.path)
    if (current.sha256 !== edit.beforeSha256) throw new Error('写入前发现文件变化，请核对：' + edit.path)
    const target = await regularPath(goal.workspace, edit.path)
    if (edit.text === null) {
      await rm(target)
    } else {
      await mkdir(dirname(target), { recursive: true })
      const staging = join(temporary, String(index))
      await writeFile(staging, edit.text, { encoding: 'utf8', flush: true })
      await rename(staging, target)
    }
  }
}

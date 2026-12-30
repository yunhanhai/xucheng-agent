// Git worktrees, temporary indexes and guarded patch application adapted from Xucheng Desk (MIT).
import { createHash } from 'node:crypto'
import { lstatSync, realpathSync } from 'node:fs'
import { appendFile, mkdir, mkdtemp, readFile, realpath, rm, lstat, readlink, access } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { command, outputText } from './command.mjs'

export const digest = bytes => createHash('sha256').update(bytes).digest('hex')

export async function git(cwd, args, options = {}) {
  // check-ignore already takes literal paths and rejects Git's --literal-pathspecs option.
  const checkIgnore = args[0] === 'check-ignore'
  const result = await command('git', [
    '--no-pager', ...(checkIgnore ? [] : ['--literal-pathspecs']), '-c', 'color.ui=false', '-c', 'core.quotePath=false', ...args
  ], cwd, options)
  options.signal?.throwIfAborted()
  // Both commands use exit 1 for a successful search with no matches.
  if ((checkIgnore || args[0] === 'grep') && result.code === 1 && !result.reason && !result.stderr.length) return result.stdout
  if (result.code !== 0 || result.reason) throw new Error(outputText(result))
  return result.stdout
}

export async function repository(folder) {
  const root = await realpath((await git(folder, ['rev-parse', '--show-toplevel'])).toString().trim())
  const head = (await git(root, ['rev-parse', '--verify', 'HEAD'])).toString().trim()
  const common = await realpath((await git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).toString().trim())
  const main = (await git(root, ['worktree', 'list', '--porcelain', '-z'])).toString().split('\0')[0].slice('worktree '.length)
  return { root, head, common, main: await realpath(main) }
}

export async function prepareCodeGoal(project, home, id) {
  const repo = await repository(project)
  const parent = join(repo.main, 'worktrees')
  const workspace = join(parent, id)
  return { project: repo.root, base: repo.head, workspace, runtime: join(home, 'code-runtime', id), batches: [], reviewTx: null }
}

export async function ensureWorktree(goal) {
  try {
    await access(goal.workspace)
    const current = await repository(goal.workspace)
    const source = await repository(goal.project)
    if (current.root !== goal.workspace || current.common !== source.common || current.head !== goal.base) {
      throw new Error('目标工作树的路径、所属仓库或 HEAD 已改变，请核对。')
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    const repo = await repository(goal.project)
    const excluded = join(repo.common, 'info', 'exclude')
    await mkdir(dirname(excluded), { recursive: true })
    const rule = '/worktrees/' + goal.id + '/'
    let existing = ''
    try { existing = await readFile(excluded, 'utf8') } catch (readError) { if (readError.code !== 'ENOENT') throw readError }
    if (!existing.split(/\r?\n/).includes(rule)) await appendFile(excluded, '\n' + rule + '\n')
    await mkdir(dirname(goal.workspace), { recursive: true })
    await git(goal.project, ['worktree', 'add', '--detach', goal.workspace, goal.base])
  }
}

export function validPath(name) {
  if (typeof name !== 'string' || !name || name.length > 1000 || name.includes('\\') || isAbsolute(name) ||
      name.split('/').some(part => !part || part === '.' || part === '..' || /^\.git$/i.test(part) ||
        /[<>:"|?*\x00-\x1f]/.test(part) || /[ .]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) {
    throw new Error('不支持的文件路径：' + String(name))
  }
  return name
}

function checkPathEntry(stat, name, last, allowDirectory) {
  const directory = stat.isDirectory() && (allowDirectory || !last)
  const file = stat.isFile() && last
  if (stat.isSymbolicLink() || !(directory || file)) {
    throw new Error('文件路径含链接或特殊文件：' + name)
  }
}

export async function regularPath(root, name, { allowDirectory = false } = {}) {
  validPath(name)
  let cursor = root
  const parts = name.split('/')
  for (const [index, part] of parts.entries()) {
    cursor = join(cursor, part)
    try {
      const stat = await lstat(cursor)
      checkPathEntry(stat, name, index === parts.length - 1, allowDirectory)
    } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  return cursor
}

export function regularPathSync(root, name) {
  validPath(name)
  checkPathEntry(lstatSync(root), name, false, true)
  if (realpathSync.native(root) !== resolve(root)) throw new Error('工作树路径已改变，请先核对。')
  let cursor = root
  const parts = name.split('/')
  for (const [index, part] of parts.entries()) {
    cursor = join(cursor, part)
    try { checkPathEntry(lstatSync(cursor), name, index === parts.length - 1, false) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  return cursor
}

export async function fingerprints(root, files) {
  const values = []
  for (const name of files) {
    const path = resolve(root, validPath(name))
    const rel = relative(root, path)
    if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) throw new Error('文件路径越界。')
    try {
      const stat = await lstat(path)
      const data = stat.isSymbolicLink() ? await readlink(path) : await readFile(path)
      values.push([name, stat.mode, digest(data)])
    } catch (error) { if (error.code !== 'ENOENT') throw error; values.push([name, null]) }
  }
  return values
}

export async function snapshot(goal, selected) {
  await ensureWorktree(goal)
  const parent = join(goal.runtime, 'indexes')
  await mkdir(parent, { recursive: true })
  const temp = await mkdtemp(join(parent, 'review-'))
  const env = { ...process.env, GIT_INDEX_FILE: join(temp, 'index') }
  try {
    await git(goal.workspace, ['read-tree', goal.base], { env })
    await git(goal.workspace, ['add', '-A', '--', '.'], { env })
    const args = ['diff', '--cached', '--no-renames', '--no-ext-diff', '--no-textconv']
    const files = (await git(goal.workspace, [...args, '--name-only', '-z', goal.base], { env })).toString().split('\0').filter(Boolean)
    const selection = selected ?? files
    if (!Array.isArray(selection) || !selection.length || new Set(selection).size !== selection.length ||
        selection.some(name => !files.includes(name))) {
      if (selected || files.length) throw new Error('所选文件已变化，请重新预览。')
    }
    for (const name of selection) await regularPath(goal.workspace, name)
    const diff = [...args, '--binary', '--full-index', goal.base, '--']
    const patch = await git(goal.workspace, [...diff, ...(selected || [])], { env })
    if (selected && goal.quality) {
      // Bind the selected patch and the full approved revision to one immutable temporary index.
      const full = files.length === selected.length ? patch : await git(goal.workspace, diff, { env })
      return { files: selection, patch, hash: digest(patch), workspaceHash: digest(full) }
    }
    return { files: selection, patch, hash: digest(patch) }
  } finally {
    if (dirname(temp) !== parent) throw new Error('临时索引目录越界。')
    await rm(temp, { recursive: true, force: true })
  }
}

export async function targetConflict(goal, files) {
  const { head } = await repository(goal.project)
  if (head !== goal.base) {
    return { kind: 'head-changed', base: goal.base, head, files,
      message: '原项目 HEAD 已改变，无法应用旧差异。请基于当前提交新建对话，重新提出要求。' }
  }
  for (const name of files) await regularPath(goal.project, name)
  // One NUL-delimited path per entry, including both sides of a staged rename.
  const dirty = await git(goal.project, ['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', '--ignored', '--', ...files])
  if (!dirty.length) return null
  const paths = dirty.toString().split('\0').filter(Boolean).map(entry => entry.slice(3))
  return { message: '原项目已有修改、未跟踪或忽略的文件。请保留现有改动，取消勾选冲突文件，或核对原项目后再试。', files: paths }
}

export async function expectedAfterPatch(goal, files, patch) {
  const parent = join(goal.runtime, 'indexes')
  await mkdir(parent, { recursive: true })
  const temp = await mkdtemp(join(parent, 'conversion-'))
  const output = join(temp, 'files')
  const env = { ...process.env, GIT_INDEX_FILE: join(temp, 'index') }
  try {
    await mkdir(output)
    await git(goal.project, ['read-tree', goal.base], { env })
    await git(goal.project, ['apply', '--cached', '--binary', '--whitespace=nowarn', '-'], { env, input: patch })
    const remaining = (await git(goal.project, ['ls-files', '-z', '--', ...files], { env })).toString().split('\0').filter(Boolean)
    if (remaining.length) {
      await git(goal.project, ['checkout-index', '--force', '--prefix=' + output.replaceAll('\\', '/') + '/', '--', ...remaining], { env })
    }
    return await fingerprints(output, files)
  } finally {
    if (dirname(temp) !== parent) throw new Error('临时转换目录越界。')
    await rm(temp, { recursive: true, force: true })
  }
}

export async function applyPatch(root, patch, { reverse = false, check = false } = {}) {
  await git(root, ['apply', ...(check ? ['--check'] : []), ...(reverse ? ['--reverse'] : []),
    '--binary', '--whitespace=nowarn', '-'], { input: patch })
}

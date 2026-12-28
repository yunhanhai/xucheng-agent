import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { chmod, copyFile, lstat, mkdir, open, readFile, readdir, realpath, rm, rmdir, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { digest, git, regularPath, repository, validPath } from './code-workspace.mjs'

const samePath = (a, b) => resolve(a).toLowerCase() === resolve(b).toLowerCase()
const parts = bytes => bytes.toString().split('\0').filter(Boolean)
const patchArgs = ['diff', '--cached', '--binary', '--full-index', '--no-ext-diff', '--no-textconv', '--no-renames']

async function present(path) {
  try { await lstat(path); return true } catch (error) { if (error.code !== 'ENOENT') throw error; return false }
}

async function plainDirectory(path) {
  const stat = await lstat(path)
  if (!stat.isDirectory() || stat.isSymbolicLink() || !samePath(await realpath(path), path)) {
    throw new Error('归档路径含链接或不是普通目录：' + path)
  }
}

async function fileHash(path, signal) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path, { signal })) hash.update(chunk)
  return hash.digest('hex')
}

async function scan(root, signal, skipGit = false) {
  await plainDirectory(root)
  const entries = []
  async function visit(folder) {
    for (const name of (await readdir(join(root, folder))).sort()) {
      signal?.throwIfAborted()
      if (skipGit && !folder && name === '.git') continue
      const path = folder ? folder + '/' + name : name
      if (name.toLowerCase() === '.git') throw new Error('工作树含嵌套仓库，请单独保留后再归档：' + path)
      validPath(path)
      const stat = await lstat(join(root, path))
      if (stat.isSymbolicLink() || !(stat.isFile() || stat.isDirectory())) {
        throw new Error('归档不支持链接或特殊文件，请先核对：' + path)
      }
      const entry = { path, kind: stat.isDirectory() ? 'directory' : 'file', mode: stat.mode & 0o777 }
      if (stat.isFile()) Object.assign(entry, { size: stat.size, sha256: await fileHash(join(root, path), signal) })
      entries.push(entry)
      if (stat.isDirectory()) await visit(path)
    }
  }
  await visit('')
  return entries
}

async function registered(project, workspace) {
  const records = (await git(project, ['worktree', 'list', '--porcelain', '-z'])).toString().split('\0\0')
  return records.map(record => record.split('\0')).find(fields => fields[0]?.startsWith('worktree ') && samePath(fields[0].slice(9), workspace))
}

async function source(goal) {
  const repo = await repository(goal.project)
  if (!samePath(repo.root, goal.project) || !samePath(goal.workspace, join(repo.main, 'worktrees', goal.id))) {
    throw new Error('目标工作树不是此项目管理的独立目录，归档已停止。')
  }
  await plainDirectory(repo.root)
  await plainDirectory(dirname(goal.workspace))
  return repo
}

async function capture(goal, signal) {
  const repo = await source(goal)
  await plainDirectory(goal.workspace)
  const current = await repository(goal.workspace)
  const registration = await registered(goal.project, goal.workspace)
  if (!samePath(current.root, goal.workspace) || current.common !== repo.common || !registration?.includes('detached') ||
      registration.some(line => line.startsWith('locked') || line.startsWith('prunable'))) {
    throw new Error('工作树所属仓库、分支或锁状态已改变；仅支持未锁定的独立 detached 工作树。')
  }
  await git(goal.workspace, ['merge-base', '--is-ancestor', goal.base, 'HEAD'])
  const gitDir = (await git(goal.workspace, ['rev-parse', '--absolute-git-dir'])).toString().trim()
  for (const name of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'BISECT_LOG', 'rebase-merge', 'rebase-apply', 'sequencer', 'config.worktree']) {
    if (await present(join(gitDir, name))) throw new Error('工作树含未完成的 Git 操作或专用配置，请先核对：' + name)
  }
  if ((await git(goal.workspace, ['for-each-ref', '--format=%(refname)', 'refs/worktree', 'refs/bisect', 'refs/rewritten'])).length) {
    throw new Error('工作树存在专用 Git 引用，请先保留并整理后再归档。')
  }
  const previous = [...new Set((await git(goal.workspace, ['reflog', 'show', '--format=%H', 'HEAD'])).toString().trim().split('\n').filter(Boolean))]
  for (const commit of previous) {
    try { await git(goal.workspace, ['merge-base', '--is-ancestor', commit, 'HEAD']) }
    catch { throw new Error('工作树历史中存在未保留在当前 HEAD 的提交，请先建立分支或导出后人工整理，归档已停止。') }
  }
  const index = (await git(goal.workspace, ['ls-files', '--stage', '-z'])).toString()
  const flags = (await git(goal.workspace, ['ls-files', '-v', '-z'])).toString()
  if (parts(Buffer.from(index)).some(line => !/^\d+ [a-f0-9]+ 0\t/.test(line) || line.startsWith('160000 ')) ||
      parts(Buffer.from(flags)).some(line => !line.startsWith('H '))) {
    throw new Error('暂存区含冲突、子模块或特殊索引标志，请先核对后再归档。')
  }
  const patch = await git(goal.workspace, [...patchArgs, '--ita-invisible-in-index', 'HEAD', '--'])
  const visible = await git(goal.workspace, [...patchArgs, '--ita-visible-in-index', 'HEAD', '--'])
  if (!patch.equals(visible)) throw new Error('暂存区含 intent-to-add 项，请先完成暂存后再归档。')
  const entries = await scan(goal.workspace, signal, true)
  const ignored = parts(await git(goal.workspace, ['ls-files', '--others', '--ignored', '--exclude-standard', '-z']))
  const untracked = parts(await git(goal.workspace, ['ls-files', '--others', '--exclude-standard', '-z']))
  const localCommits = Number((await git(goal.workspace, ['rev-list', '--count', 'HEAD', '--not', '--remotes'])).toString().trim())
  const data = { goalId: goal.id, project: goal.project, workspace: goal.workspace, common: repo.common,
    base: goal.base, head: current.head, index, flags, stagedSha256: digest(patch), entries, ignored, untracked, localCommits }
  return { data, patch, hash: digest(JSON.stringify(data)) }
}

function summary(view) {
  const files = view.data.entries.filter(entry => entry.kind === 'file')
  return { hash: view.hash, files: files.length, bytes: files.reduce((sum, file) => sum + file.size, 0),
    ignored: view.data.ignored, untracked: view.data.untracked, localCommits: view.data.localCommits,
    head: view.data.head, workspace: view.data.workspace }
}

async function copyFiles(from, to, entries, signal) {
  await mkdir(to, { recursive: true })
  for (const entry of entries) {
    signal?.throwIfAborted()
    const path = join(to, entry.path)
    if (entry.kind === 'directory') await mkdir(path, { recursive: true })
    else {
      await regularPath(from, entry.path)
      await regularPath(to, entry.path)
      await mkdir(dirname(path), { recursive: true })
      await copyFile(join(from, entry.path), path)
      const file = await open(path, 'r+')
      try { await file.sync() } finally { await file.close() }
      await chmod(path, entry.mode)
    }
  }
}

export class CodeArchive {
  constructor(store, signal) { this.store = store; this.signal = signal }

  checkStorage(goal) {
    const location = relative(goal.workspace, this.store.home)
    if (!location || !(location === '..' || location.startsWith('..' + sep) || isAbsolute(location))) {
      throw new Error('数据目录位于待归档工作树内部，请先迁移数据目录后再归档。')
    }
  }

  async preview(goal) {
    this.checkStorage(goal)
    if (goal.state !== 'completed') throw new Error('请先完成验收与人工审查，再归档代码目标。')
    return summary(await capture(goal, this.signal))
  }

  async verified(goal, receipt) {
    if (!receipt || !samePath(receipt.path, join(this.store.home, 'archives', goal.id, receipt.id))) throw new Error('归档目录记录无效。')
    await plainDirectory(receipt.path)
    const bytes = await readFile(await regularPath(receipt.path, 'manifest.json'))
    if (digest(bytes) !== receipt.manifestHash) throw new Error('归档清单摘要不匹配，请保留现场并核对备份。')
    const manifest = JSON.parse(bytes)
    if (manifest.schema !== 1 || manifest.goalId !== goal.id || manifest.workspace !== goal.workspace || manifest.base !== goal.base) {
      throw new Error('归档与目标记录不匹配。')
    }
    for (const [name, expected] of Object.entries(manifest.payload)) {
      if (!['history.bundle', 'staged.patch', 'goal.json'].includes(name) ||
          await fileHash(await regularPath(receipt.path, name), this.signal) !== expected) throw new Error('归档文件摘要不匹配：' + name)
    }
    if (!isDeepStrictEqual(await scan(join(receipt.path, 'files'), this.signal), manifest.entries)) throw new Error('归档文件内容已变化，请保留现场并核对备份。')
    return manifest
  }

  async archive(goal, hash) {
    this.checkStorage(goal)
    if (goal.state !== 'completed') throw new Error('请先完成验收与人工审查，再归档代码目标。')
    const view = await capture(goal, this.signal)
    if (!hash || hash !== view.hash) throw new Error('归档预览已变化，请重新预览。')
    const id = randomUUID(), path = join(this.store.home, 'archives', goal.id, id)
    await mkdir(path, { recursive: true })
    await plainDirectory(path)
    const tx = { action: 'archive', phase: 'copying', id, path, beforeHash: hash, at: new Date().toISOString() }
    this.store.change(goal.id, current => { current.archiveTx = tx })
    await copyFiles(goal.workspace, join(path, 'files'), view.data.entries, this.signal)
    await git(goal.workspace, ['bundle', 'create', join(path, 'history.bundle'), 'HEAD'], { signal: this.signal })
    const bundle = await open(join(path, 'history.bundle'), 'r+')
    try { await bundle.sync() } finally { await bundle.close() }
    await git(goal.workspace, ['bundle', 'verify', join(path, 'history.bundle')], { signal: this.signal })
    await writeFile(join(path, 'staged.patch'), view.patch, { flush: true })
    await writeFile(join(path, 'goal.json'), JSON.stringify(goal), { flush: true })
    const payload = {}
    for (const name of ['history.bundle', 'staged.patch', 'goal.json']) payload[name] = await fileHash(join(path, name), this.signal)
    const manifest = { schema: 1, ...view.data, payload }
    const bytes = Buffer.from(JSON.stringify(manifest))
    await writeFile(join(path, 'manifest.json'), bytes, { flush: true })
    const receipt = { id, path, manifestHash: digest(bytes), at: tx.at, ...summary(view) }
    this.store.change(goal.id, current => { current.archiveTx = { ...tx, phase: 'ready', receipt } })
    await this.verified(goal, receipt)
    if ((await capture(goal, this.signal)).hash !== view.hash) throw new Error('备份期间工作树已变化，原目录保留；请运行 archive-reconcile 后重新预览。')
    this.signal?.throwIfAborted()
    this.store.change(goal.id, current => { current.archiveTx.phase = 'removing' })
    // The backup is durable and verified before Git removes its own registered worktree.
    await git(goal.project, ['worktree', 'remove', '--force', goal.workspace])
    return this.completeArchive(goal, receipt)
  }

  completeArchive(goal, receipt) {
    return this.store.change(goal.id, current => {
      current.archive = receipt; current.archiveTx = null; current.state = 'archived'
    })
  }

  async restore(goal) {
    this.checkStorage(goal)
    if (goal.state !== 'archived') throw new Error('此目标没有待恢复的归档。')
    const receipt = goal.archive, manifest = await this.verified(goal, receipt)
    const repo = await source(goal)
    if (repo.common !== manifest.common) throw new Error('原项目的 Git 仓库已改变，请先核对。')
    if (await present(goal.workspace) || await registered(goal.project, goal.workspace)) throw new Error('原工作树路径已被占用，恢复已停止。')
    this.signal?.throwIfAborted()
    this.store.change(goal.id, current => { current.archiveTx = { action: 'restore', phase: 'creating', receipt, at: new Date().toISOString() } })
    await git(goal.project, ['fetch', '--no-write-fetch-head', '--no-tags', join(receipt.path, 'history.bundle'), 'HEAD'], { signal: this.signal })
    await git(goal.project, ['worktree', 'add', '--detach', goal.workspace, manifest.head], { signal: this.signal })
    const expected = new Map(manifest.entries.map(entry => [entry.path, entry.kind]))
    const initial = await scan(goal.workspace, this.signal, true)
    for (const entry of initial) {
      if (entry.kind === 'file' && expected.get(entry.path) !== 'file') await rm(await regularPath(goal.workspace, entry.path))
    }
    for (const entry of initial.reverse()) {
      if (entry.kind === 'directory' && expected.get(entry.path) !== 'directory') await rmdir(join(goal.workspace, entry.path))
    }
    await copyFiles(join(receipt.path, 'files'), goal.workspace, manifest.entries, this.signal)
    const patch = await readFile(join(receipt.path, 'staged.patch'))
    if (patch.length) await git(goal.workspace, ['apply', '--cached', '--binary', '--whitespace=nowarn', '-'], { input: patch, signal: this.signal })
    await this.verifyRestored(goal, manifest)
    return this.completeRestore(goal)
  }

  async verifyRestored(goal, manifest) {
    const restored = await capture(goal, this.signal)
    for (const key of ['head', 'index', 'flags', 'entries']) {
      if (!isDeepStrictEqual(restored.data[key], manifest[key])) throw new Error('恢复现场尚未完整匹配归档，请保留工作树并运行 archive-reconcile 核对。')
    }
  }

  completeRestore(goal) {
    return this.store.change(goal.id, current => {
      current.archiveHistory ??= []
      current.archiveHistory.push({ ...current.archive, restoredAt: new Date().toISOString() })
      current.archive = null; current.archiveTx = null; current.state = 'completed'
    })
  }

  async reconcile(goal) {
    const tx = goal.archiveTx
    if (!tx) throw new Error('没有待核对的归档操作。')
    const exists = await present(goal.workspace), listed = await registered(goal.project, goal.workspace)
    if (tx.action === 'archive') {
      if (exists) {
        // No automatic removal on recovery: any surviving workspace stays with the user.
        if (!listed) throw new Error('原目录存在但 Git 引用不匹配，请保留现场并核对。')
        if (tx.phase === 'removing' && (await capture(goal, this.signal)).hash !== tx.beforeHash) {
          throw new Error('移除中断后的工作树不完整或已有变化，请依据归档核对并恢复原始现场。')
        }
        this.store.change(goal.id, current => {
          current.archiveHistory ??= []
          current.archiveHistory.push({ id: tx.id, path: tx.path, at: tx.at, cancelledAt: new Date().toISOString() })
          current.archiveTx = null
        })
        return { reconciled: 'unchanged', retainedBackup: tx.path }
      }
      if (tx.phase !== 'removing') throw new Error('备份完成前原工作树已消失，请保留现场并核对。')
      await this.verified(goal, tx.receipt)
      if (listed) {
        if (!listed.includes('HEAD ' + tx.receipt.head) || !listed.includes('detached') || listed.some(item => item.startsWith('locked'))) {
          throw new Error('残留工作树引用已变化，请先核对。')
        }
        await source(goal)
        await git(goal.project, ['worktree', 'remove', '--force', goal.workspace])
      }
      return this.completeArchive(goal, tx.receipt)
    }
    if (tx.action !== 'restore') throw new Error('无法识别归档操作。')
    if (!exists && !listed) return this.store.change(goal.id, current => { current.archiveTx = null })
    const manifest = await this.verified(goal, tx.receipt)
    await this.verifyRestored(goal, manifest)
    return this.completeRestore(goal)
  }
}

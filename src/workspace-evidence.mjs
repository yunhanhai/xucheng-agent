import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { relative } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)

// Only the paths, status and diff digests leave the machine. Git reads run before each model turn.
export async function inspectWorkspace(folder, signal) {
  if (!folder) return null
  const options = { cwd: folder, windowsHide: true, signal, encoding: 'buffer', maxBuffer: 8 * 1024 * 1024 }
  async function git(args) {
    const { stdout } = await exec('git', ['--no-optional-locks', ...args], options)
    return stdout
  }
  try {
    const root = (await git(['rev-parse', '--show-toplevel'])).toString('utf8').trimEnd()
    if (relative(folder, realpathSync.native(root)) !== '') throw new Error('需要 Git 工作树根目录')
    const diffArgs = ['--no-ext-diff', '--no-textconv', '--no-renames', '--binary', '--']
    const [status, staged, unstaged] = await Promise.all([
      git(['status', '--porcelain=v1', '--no-renames', '--untracked-files=all', '-z']),
      git(['diff', '--cached', ...diffArgs]), git(['diff', ...diffArgs])
    ])
    const paths = status.toString('utf8').split('\0').filter(Boolean)
    const digest = patch => createHash('sha256').update(patch).digest('hex')
    return {
      path: folder, changedCount: paths.length,
      files: paths.slice(0, 120).map(entry => ({ status: entry.slice(0, 2), path: entry.slice(3) })),
      stagedSha256: digest(staged), unstagedSha256: digest(unstaged)
    }
  } catch (error) {
    signal.throwIfAborted()
    const detail = error.stderr?.toString('utf8').trim() || error.code || error.message
    throw Object.assign(new Error('无法核对 Git 工作区 ' + folder + '：' + String(detail).slice(0, 500)), { code: 'WORKSPACE' })
  }
}

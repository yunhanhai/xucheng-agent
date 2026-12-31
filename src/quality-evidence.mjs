import { isUtf8 } from 'node:buffer'
import { stat } from 'node:fs/promises'
import { regularPath } from './code-workspace.mjs'
import { command } from './command.mjs'

const maxBytes = 24 * 1024
const maxSymbols = 12
const maxReferences = 24
const linesPerFile = 8
const extensions = ['js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'mts', 'cts', 'vue', 'svelte', 'py', 'go', 'rs', 'java', 'cs', 'c', 'h', 'cpp']
const excluded = ['node_modules', 'vendor', 'dist', 'build', 'coverage', '.venv', 'target']
const keywords = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'throw', 'function', 'typeof'])

// Use the same ordering as snapshot's name-only diff. Names with spaces need no patch-header parsing.
export function* patchSections({ files, patch }) {
  let start = 0
  for (const path of files) {
    const next = patch.indexOf('\ndiff --git ', start)
    const change = patch.subarray(start, next === -1 ? patch.length : next + 1)
    start += change.length
    const binary = change.includes('\nGIT binary patch\n') || change.includes(0) || !isUtf8(change)
    const omit = binary || path.split('/').some(part => excluded.includes(part))
    yield { path, change, omit }
  }
}

function preview({ files, patch }) {
  const paths = files.slice(0, 80)
  let diff = '', truncated = paths.length < files.length
  for (const { change, omit } of patchSections({ files: paths, patch })) {
    if (omit) truncated = true
    const bytes = omit ? change.subarray(0, change.indexOf(10) + 1) : change
    const remaining = maxBytes - Buffer.byteLength(diff)
    if (bytes.length > remaining) {
      // A streaming decode leaves an incomplete final UTF-8 character out of the preview.
      diff += new TextDecoder().decode(bytes.subarray(0, remaining), { stream: true })
      truncated = true
      break
    }
    diff += bytes.toString('utf8')
  }
  return { files: paths, totalFiles: files.length, diff, truncated }
}

function codeOnly(text) {
  return text.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\/\/.*|\/\*.*|^\s*(?:\*|#).*/g, ' ')
}

function changedSymbols({ diff, files }) {
  const declarations = new Map(), locals = new Map(), calls = new Map()
  let index = -1
  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git ')) index++
    const path = files[index]
    if (!path || !extensions.includes(path.split('.').at(-1)) || line.length > 4096) continue
    if (!/^(?:@@|[ +-])/.test(line) || /^(?:---|\+\+\+) /.test(line)) continue
    // An edit inside a function may leave its declaration in the hunk header or context.
    const text = codeOnly(line.slice(1))
    const declaration = /\b(function\*?|class|interface|type|enum|def|fn|func|const|let|var)\s+([$_\p{ID_Start}][$\p{ID_Continue}]*)/u.exec(text)
    if (declaration) {
      const local = ['const', 'let', 'var'].includes(declaration[1]) && !/\bexport\b/.test(text)
      const target = local ? locals : declarations
      target.set(declaration[2], path)
    }
    if (!/^[+-]/.test(line)) continue
    const exports = /\bexport\s+(?:type\s+)?\{([^}]*)\}/.exec(text)
    if (exports) {
      for (const item of exports[1].split(',')) {
        const name = item.trim().match(/[$_\p{ID_Start}][$\p{ID_Continue}]*$/u)?.[0]
        if (name && !declarations.has(name)) declarations.set(name, path)
      }
    }
    for (const [, name] of text.matchAll(/(?<![.$\p{ID_Continue}])([$_\p{ID_Start}][$\p{ID_Continue}]*)\s*\(/gu)) {
      if (!keywords.has(name)) calls.set(name, path)
    }
  }
  // Prefer the public API over helpers and local variables when the diff has many names.
  for (const [name, path] of [...calls, ...locals]) {
    if (!declarations.has(name)) declarations.set(name, path)
  }
  return declarations
}

async function readable(root, path) {
  try {
    const file = await stat(await regularPath(root, path))
    return file.isFile() && file.size <= 2 * 1024 * 1024
  } catch { return false }
}

// Look for likely uses with a single literal multi-pattern search.
export async function qualityEvidence(goal, view, signal) {
  signal?.throwIfAborted()
  const result = { ...preview(view), references: [], referencesTruncated: false }
  const symbols = changedSymbols(result)
  const names = [...symbols.keys()].filter(name => name.length <= 100).slice(0, maxSymbols)
  result.referencesTruncated = names.length < symbols.size
  if (!names.length) return result
  // The shared git() wrapper forces literal pathspecs. Only the fixed paths here use globs.
  const args = ['--no-pager', 'grep', '--untracked', '--exclude-standard', '--no-textconv',
    '--no-color', '--no-column', '--no-heading', '--no-break', '-IHnzFw', '-m', String(linesPerFile + 1),
    ...names.flatMap(name => ['-e', name]), '--', ...extensions.map(ext => '*.' + ext),
    ...excluded.map(dir => ':(exclude,glob)**/' + dir + '/**')]
  const grep = await command('git', args, goal.workspace, { signal, limit: 512 * 1024, timeout: 5000 })
  signal?.throwIfAborted()
  if (grep.reason || grep.stderr.length || ![0, 1].includes(grep.code)) result.referencesTruncated = true
  const checked = new Map()
  for (const [, path, number, text] of grep.stdout.toString().matchAll(/^([^\n\0]+)\0(\d+)\0([^\n\0]*)\n/gm)) {
    if (!checked.has(path)) {
      if (checked.size >= 64) {
        result.referencesTruncated = true
        break
      }
      checked.set(path, { valid: await readable(goal.workspace, path), lines: 0 })
      signal?.throwIfAborted()
    }
    const file = checked.get(path)
    file.lines++
    if (!file.valid || file.lines > linesPerFile || text.length > 4096) {
      result.referencesTruncated = true
      continue
    }
    const words = codeOnly(text).match(/[$_\p{ID_Start}][$\p{ID_Continue}]*/gu)
    for (const symbol of new Set(words)) {
      if (!names.includes(symbol) || symbols.get(symbol) === path) continue
      if (result.references.length >= maxReferences) {
        result.referencesTruncated = true
        return result
      }
      result.references.push({ symbol, path, line: Number(number) })
    }
  }
  return result
}

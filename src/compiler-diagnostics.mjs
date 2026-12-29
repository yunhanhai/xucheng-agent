import { lstat } from 'node:fs/promises'
import { isAbsolute, relative } from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { regularPath, validPath } from './code-workspace.mjs'

export const maxDiagnostics = 20
const fields = new Set(['path', 'line', 'column', 'severity', 'code', 'message'])
const positive = value => Number.isSafeInteger(value) && value > 0

// Validate saved data independently of the workspace, which may have since been moved.
export function isCompilerDiagnostic(item) {
  if (!item || typeof item !== 'object' || Object.keys(item).some(key => !fields.has(key))) return false
  try { validPath(item.path) } catch { return false }
  return positive(item.line) && (item.column === undefined || positive(item.column)) &&
    (item.severity === 'error' || item.severity === 'warning') &&
    (item.code === undefined || typeof item.code === 'string' && /^[A-Za-z][\w-]{0,39}$/.test(item.code)) &&
    typeof item.message === 'string' && item.message.length <= 500 && item.message.trim().length > 0 &&
    !/[\r\n\0]/.test(item.message)
}

const esbuild = /^(?:[✘X▲!]\s*)?\[(?<severity>ERROR|WARNING)\]\s+(?<message>.+)$/
const inline = /^(?<source>.+?)(?::\s*| - )(?:fatal )?(?<severity>error|warning)(?:\s+(?<code>[A-Za-z][\w-]{0,39}))?:\s*(?<message>.+)$/i

function* parse(stream, cwd) {
  let headline
  for (const [raw] of stream.toString('utf8').matchAll(/[^\r\n]+/g)) {
    const text = stripVTControlCharacters(raw.slice(0, 4096)).trim()
    if (!text) continue
    // esbuild prints a headline and a separate file:line:column: with a zero-based column.
    const location = headline && /^(.+?):(\d+):(\d+):$/.exec(text)
    const diagnostic = location ? headline : inline.exec(text)?.groups
    headline = esbuild.exec(text)?.groups
    if (!diagnostic) continue
    const { source, severity, code, message } = diagnostic
    // TypeScript and MSVC use file(line,column), pretty tsc, clang and gcc use file:line:column.
    const site = location || /^(.+?)\((\d+)(?:,\s*(\d+))?\)$/.exec(source) || /^(.+?):(\d+)(?::(\d+))?$/.exec(source)
    if (!site) continue
    const [, file, line, column] = site
    const path = (isAbsolute(file) ? relative(cwd, file) : file).replaceAll('\\', '/').replace(/^\.\//, '')
    yield {
      path, line: Number(line), ...(column && { column: Number(column) + (location ? 1 : 0) }),
      severity: severity.toLowerCase(), ...(code && { code }), message: message.trim().slice(0, 500).toWellFormed()
    }
  }
}

export async function compilerDiagnostics(cwd, result) {
  const files = new Map(), seen = new Set()
  const errors = [], warnings = []
  for (const stream of [result.stdout, result.stderr]) {
    for (const item of parse(stream, cwd)) {
      const target = item.severity === 'error' ? errors : warnings
      if (target.length >= maxDiagnostics || !isCompilerDiagnostic(item)) continue
      // Cap metadata lookups even when a command prints many nonexistent paths. Never open source files.
      if (!files.has(item.path)) {
        if (files.size >= 64) continue
        try {
          const path = await regularPath(cwd, item.path)
          files.set(item.path, (await lstat(path)).isFile())
        } catch { files.set(item.path, false) }
      }
      if (!files.get(item.path)) continue
      const key = JSON.stringify(item)
      if (seen.has(key)) continue
      seen.add(key)
      target.push(item)
      if (errors.length === maxDiagnostics) return errors
    }
  }
  return errors.concat(warnings).slice(0, maxDiagnostics)
}

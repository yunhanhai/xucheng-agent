import { renameSync, writeFileSync } from 'node:fs'

export function saveJson(file, value) {
  const temporary = file + '.tmp'
  writeFileSync(temporary, JSON.stringify(value), { encoding: 'utf8', flush: true })
  // Windows scanners and concurrent readers can briefly hold a file without delete sharing.
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(temporary, file)
      return
    } catch (error) {
      if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt >= 24) throw error
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)
    }
  }
}

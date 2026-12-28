import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
process.env.ELECTRON_CACHE = join(root, 'scratch', 'electron-cache')
process.env.electron_config_cache = process.env.ELECTRON_CACHE
await import('../node_modules/electron/install.js')

import { esc } from './conversation.js'

const presets = [
  { name: 'installDeps', label: '按锁文件安装依赖', argv: ['npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund'] },
  { name: 'buildProject', label: '构建项目', argv: ['npm', 'run', 'build'] }
]

export function parseCommand(value) {
  const raw = value.trim()
  let argv
  try { argv = raw.startsWith('[') ? JSON.parse(raw) : raw.split(/\s+/) }
  catch { throw new Error('命令格式有误，参数含空格时请用 JSON 数组。') }
  if (!Array.isArray(argv) || !argv.length || argv.some(arg => typeof arg !== 'string' || arg.includes('\0')) || !argv[0].trim()) {
    throw new Error('命令格式有误，请填写程序及参数，例如 ["npm","test"]。')
  }
  return argv
}

export function toolOptions(commands = [], expanded = false) {
  const custom = new Set(commands.map(argv => JSON.stringify(argv)))
  const choices = presets.map(({ name, label, argv }) => {
    const checked = custom.delete(JSON.stringify(argv))
    return `<label class="check-field"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}>
      <span>${label}<code>${argv.join(' ')}</code></span></label>`
  })
  return `<details id="tool-options" ${expanded || commands.length ? 'open' : ''}>
    <summary>终端权限 · 安装依赖、构建与自定义命令</summary>
    <p class="guard-help">仅限本对话，允许 Agent 在工作树中以当前用户权限运行所选命令。命令和输出会发给模型。</p>
    ${choices.join('')}
    <label class="field">自定义命令<textarea name="toolCommands" rows="2" spellcheck="false" placeholder="npm run lint">${esc([...custom].join('\n'))}</textarea>
    <small>每行一条。参数含空格时使用 JSON 数组，例如 ["node","检查 订单.mjs"]。</small></label>
  </details>`
}

export function allowedCommands(data) {
  const selected = presets.filter(preset => data.has(preset.name)).map(preset => preset.argv)
  const custom = data.get('toolCommands').split(/\r?\n/).filter(line => line.trim()).map(parseCommand)
  const commands = [...selected, ...custom]
  if (commands.length > 16) throw new Error('最多允许 16 条工具命令。')
  if (new Set(commands.map(argv => JSON.stringify(argv))).size !== commands.length) throw new Error('请移除重复的工具命令。')
  return commands
}

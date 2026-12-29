// Portable layout adapted from Xucheng Desk (MIT).
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, resolve, dirname, relative, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { rcedit } from 'rcedit'

const root = fileURLToPath(new URL('../', import.meta.url))
if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('请在 Windows x64 构建便携版。')
const info = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const artifacts = join(root, 'artifacts')
const dest = resolve(process.argv[2] || join(artifacts, 'Xucheng-Agent-' + info.version + '-win-x64'))
const inside = relative(artifacts, dest)
if (!inside || inside.startsWith('..') || isAbsolute(inside)) throw new Error('输出目录必须位于本项目 artifacts 内。')
if (existsSync(dest) || existsSync(dest + '.zip')) throw new Error('输出已存在，请指定新的 artifacts 子目录。')
const electron = join(root, 'node_modules', 'electron', 'dist')
if (!existsSync(join(electron, 'electron.exe'))) throw new Error('请先执行 npm run setup:desktop。')
const app = join(dest, 'resources', 'app'), runtime = join(dest, 'resources', 'runtime')
await mkdir(dirname(dest), { recursive: true })
await cp(electron, dest, { recursive: true })
const executable = join(dest, 'Xucheng Agent.exe')
await rename(join(dest, 'electron.exe'), executable)
await rcedit(executable, { icon: join(root, 'web', 'icon.ico'), 'file-version': info.version, 'product-version': info.version,
  'version-string': { ProductName: info.productName, FileDescription: info.description, InternalName: 'Xucheng Agent',
    OriginalFilename: 'Xucheng Agent.exe', CompanyName: 'Xucheng Agent contributors', LegalCopyright: 'Copyright 2026 Xucheng Agent contributors (MIT)' } })
await mkdir(runtime, { recursive: true })
for (const name of ['node.exe', 'LICENSE', 'npm.cmd', 'npx.cmd']) await cp(name === 'node.exe' ? process.execPath : join(dirname(process.execPath), name), join(runtime, name))
await cp(join(dirname(process.execPath), 'node_modules', 'npm'), join(runtime, 'node_modules', 'npm'), { recursive: true })
await mkdir(app, { recursive: true })
const entries = ['src', 'web', 'LICENSE', 'LICENSES', 'README.md', 'HANDOFF.md', 'AGENTS.md', 'package.json', 'package-lock.json']
for (const name of entries) await cp(join(root, name), join(app, name), { recursive: true })
const defaultArchive = join(dest, 'resources', 'default_app.asar')
if (existsSync(defaultArchive)) await rm(defaultArchive)
await writeFile(join(dest, 'agent.cmd'), '@echo off\r\nsetlocal\r\nif not defined XUCHENG_AGENT_HOME set "XUCHENG_AGENT_HOME=%~dp0data"\r\nif not exist "%XUCHENG_AGENT_HOME%\\tmp" mkdir "%XUCHENG_AGENT_HOME%\\tmp"\r\nset "TEMP=%XUCHENG_AGENT_HOME%\\tmp"\r\nset "TMP=%TEMP%"\r\nset "TMPDIR=%TEMP%"\r\nset "npm_config_cache=%XUCHENG_AGENT_HOME%\\npm-cache"\r\nset "PATH=%~dp0resources\\runtime;%PATH%"\r\n"%~dp0resources\\runtime\\node.exe" "%~dp0resources\\app\\src\\cli.mjs" %*\r\nexit /b %errorlevel%\r\n')
await writeFile(join(dest, '开始使用.txt'), '续程 Agent ' + info.version + ' · Windows x64 便携版\r\n\r\n解压到可写目录，双击 Xucheng Agent.exe，在“模型与后台设置”选择连接方式和模型。使用 Magpie 时，先启动本机 Magpie 并安装官方 Codex CLI。新对话可直接提问，Enter 发送，Shift+Enter 换行。\r\n\r\n编程时先选有提交记录的 Git 项目，再发消息。点“会话设置”可调整验收命令与会话守护。默认检查差异格式，每段 100 轮、244,000 token。需要项目测试时请指定实际命令。Agent 可按文件名、目录或内容检索，分段读取并局部修改多个文件。新段展开“交接记录”可核对进度、上段轮数和命令结果。Ctrl+K 搜索项目与对话，Ctrl+F 在当前查看范围内查找。代码在独立工作树中修改，从“文件”审查并应用到原项目。需要 Git for Windows。\r\n\r\n需要安装依赖或构建时，在“会话设置”中展开“终端权限”，按需勾选 npm ci 和 npm run build，也可逐行添加命令。npm ci 需要锁文件和忽略 node_modules/ 的 Git 规则。已有编程对话可在输入框下方修改终端权限。命令只对这条对话生效，在“命令与验收”可查看输出和编译错误位置。\r\n\r\n新的代码对话默认启用“交付前独立复核”，可在发送前取消勾选。验收通过后，同一模型会另开只读会话，核对边界、测试和调用方。发现反例会交回修复，再验收和复核，消耗额外模型用量。在复核卡中可打开对应的验收报告及修复阶段的失败记录。复核通过后请审查文件，点“确认完成”会重跑验收。CLI 提交代码任务时用 --quality-review 开启。\r\n\r\n长任务可在新对话选择“主会话规划”。主会话分析完成后依次派发子任务，最后汇总。点“任务计划”查看分段、修改子任务或调整守护。展开任务的“要求与执行记录”可核对完整要求、编辑路径和当次命令报告，在“执行详情”中可查本轮收到的任务要求、项目规则与命令权限。在输入框追问可更新整体要求。侧栏“改进建议”需先同意，预览并确认后才会打开 GitHub。\r\n\r\n关闭窗口不会停止后台。需要停止时使用“模型与后台设置”的“停止后台”，或在此目录运行 agent.cmd stop。对话和加密模型设置保存在 data。CLI agent.cmd 与桌面使用同一目录；已有开发数据可通过 XUCHENG_AGENT_HOME 指定。\r\n\r\n工具和验收命令以当前用户权限执行，只在可信项目使用。命令和输出会发给所选模型。源码、许可及详细说明位于 resources/app。该预览包未签名。实测范围见 resources/app/HANDOFF.md。\r\n', 'utf8')
const versions = { app: info.version, electron: JSON.parse(await readFile(join(root, 'node_modules/electron/package.json'))).version,
  node: process.version, npm: JSON.parse(await readFile(join(runtime, 'node_modules/npm/package.json'))).version, builtAt: new Date().toISOString() }
await writeFile(join(dest, 'versions.json'), JSON.stringify(versions, null, 2))
const sourceParent = join(root, 'scratch', 'package-' + Date.now())
const source = join(sourceParent, 'Xucheng-Agent-' + info.version + '-source')
await mkdir(source, { recursive: true })
for (const name of [...entries, 'test', 'scripts', 'PROMPTS.md', '.gitignore', '.node-version', 'PRODUCT.md', 'DESIGN.md', '.impeccable/design.json']) {
  if (existsSync(join(root, name))) await cp(join(root, name), join(source, name), { recursive: true })
}
const sourceZip = dest.replace(/-win-x64$/, '') + '-source.zip'
if (existsSync(sourceZip)) throw new Error('源码包已存在，请使用新的输出目录。')
const ps = "$ErrorActionPreference='Stop'; Compress-Archive -LiteralPath $env:XUCHENG_ZIP_INPUT -DestinationPath $env:XUCHENG_ZIP_OUTPUT -CompressionLevel Optimal"
execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, env: { ...process.env, XUCHENG_ZIP_INPUT: dest, XUCHENG_ZIP_OUTPUT: dest + '.zip' } })
execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, env: { ...process.env, XUCHENG_ZIP_INPUT: source, XUCHENG_ZIP_OUTPUT: sourceZip } })
const hashes = []
for (const path of [dest + '.zip', sourceZip]) hashes.push(createHash('sha256').update(await readFile(path)).digest('hex') + '  ' + relative(artifacts, path))
await writeFile(dest + '-SHA256SUMS.txt', hashes.join('\n') + '\n')
if (dirname(sourceParent) !== join(root, 'scratch')) throw new Error('源码打包临时目录越界。')
await rm(sourceParent, { recursive: true })
console.log(JSON.stringify({ directory: dest, windowsZip: dest + '.zip', sourceZip, versions }, null, 2))

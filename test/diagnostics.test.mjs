import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import test from 'node:test'
import { environmentChecks } from '../src/diagnostics.mjs'
import { fixture } from './support.mjs'

const exec = promisify(execFile)
const root = resolve(import.meta.dirname, '..')
const cleanModel = { XUCHENG_MODEL_TRANSPORT: 'chat', XUCHENG_MODEL_API_KEY: '', DEEPSEEK_API_KEY: '', XUCHENG_MODEL_BASE_URL: '', XUCHENG_MODEL: '' }
const find = (rows, id) => rows.find(row => row.id === id)

async function doctor(home, env = {}) {
  let output, exitCode = 0
  try {
    output = await exec(process.execPath, ['src/cli.mjs', 'doctor'], {
      cwd: root, env: { ...process.env, ...cleanModel, ...env, XUCHENG_AGENT_HOME: home }, windowsHide: true, timeout: 20000
    })
  } catch (error) {
    if (typeof error.code !== 'number') throw error
    output = error; exitCode = error.code
  }
  return { ...JSON.parse(output.stdout), exitCode, text: output.stdout + output.stderr }
}

async function pipeFixture(t) {
  const cleanup = [], requests = []
  const f = fixture({ after: action => cleanup.push(action) }, cleanModel)
  let respond = (input, res) => res.end(JSON.stringify(input.command === 'status' ? { pid: process.pid } : { checks: [] }))
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const input = JSON.parse(body)
    requests.push(input.command)
    respond(input, res)
  })
  t.after(async () => {
    server.closeAllConnections()
    if (server.listening) await new Promise(resolve => server.close(resolve))
    for (const action of cleanup) await action()
  })
  const { stdout } = await exec(process.execPath, ['--input-type=module', '-e',
    "import { pipeName } from './src/ipc.mjs'; console.log(pipeName())"], {
    cwd: root, env: { ...process.env, XUCHENG_AGENT_HOME: f.home }, windowsHide: true
  })
  server.listen(stdout.trim()); await once(server, 'listening')
  return { ...f, requests, respond: handler => { respond = handler } }
}

function trickle(res) {
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.write('{')
  const timer = setInterval(() => res.write(' '), 40)
  res.once('close', () => clearInterval(timer))
}

test('未启动后台也能诊断，未创建数据目录不被初始化，写入探针不留文件', async t => {
  const f = fixture(t, cleanModel)
  const emptyHome = join(f.home, 'new-data')
  const before = await doctor(emptyHome)
  assert.equal(before.exitCode, 0)
  assert.equal(before.daemon.status, 'offline')
  assert.equal(find(before.checks, 'data').status, 'warning')
  assert.equal(existsSync(emptyHome), false)
  const report = await doctor(f.home)
  assert.equal(report.exitCode, 0)
  assert.equal(report.daemon.status, 'offline')
  assert.equal(find(report.startup, 'node').path, process.execPath)
  assert.equal(find(report.startup, 'git').status, 'ok')
  assert.equal(find(report.startup, 'model').hasKey, false)
  assert.equal(report.networkTested, false)
  assert.deepEqual(readdirSync(f.home), [])
  await assert.rejects(f.run('status'), { code: 1, stderr: /后台未启动/ })
})

test('Magpie 诊断区分便携版和安装版，显式路径失效时提示核对', async t => {
  const f = fixture(t, cleanModel)
  const env = { XUCHENG_MODEL_TRANSPORT: 'magpie', XUCHENG_MODEL: 'fixture/code',
    XUCHENG_MODEL_BASE_URL: 'http://127.0.0.1:12345/v1', LOCALAPPDATA: f.home, XUCHENG_MAGPIE_CLI: '' }
  const installed = join(f.home, 'Programs', 'magpie')
  const portable = join(f.home, '便携 Magpie')
  mkdirSync(installed, { recursive: true })
  mkdirSync(portable)
  const client = join(portable, 'magpie.com')
  writeFileSync(client, '')
  writeFileSync(join(installed, 'magpie.com'), '')
  const normal = await doctor(f.home, env)
  assert.equal(find(normal.startup, 'model').path, join(installed, 'magpie.com'))
  const pinned = await doctor(f.home, { ...env, XUCHENG_MAGPIE_CLI: client })
  assert.equal(find(pinned.startup, 'model').path, client)
  assert.equal(pinned.networkTested, false)
  for (const invalid of ['magpie.com', portable, join(f.home, 'missing', 'magpie.com'), process.execPath]) {
    const result = await doctor(f.home, { ...env, XUCHENG_MAGPIE_CLI: invalid })
    assert.equal(result.exitCode, 1)
    assert.match(find(result.startup, 'model').detail, /XUCHENG_MAGPIE_CLI/)
  }
})

test('损坏存档与临时路径占用给出诊断，保留原始字节和未知文件', async t => {
  const f = fixture(t, cleanModel)
  const bytes = '{"schema":1,"private":"do-not-print-this",'
  writeFileSync(f.file, bytes)
  mkdirSync(f.file + '.tmp')
  writeFileSync(join(f.file + '.tmp', 'keep.txt'), 'user-owned')
  const report = await doctor(f.home)
  assert.equal(report.exitCode, 1)
  assert.equal(find(report.checks, 'state').status, 'error')
  assert.equal(find(report.checks, 'state-temp').status, 'error')
  assert.equal(report.text.includes('do-not-print-this'), false)
  assert.equal(readFileSync(f.file, 'utf8'), bytes)
  assert.equal(readFileSync(join(f.file + '.tmp', 'keep.txt'), 'utf8'), 'user-owned')
  assert.equal(readdirSync(f.home).some(name => name.startsWith('.diagnostic-')), false)
  const fileHome = join(f.home, 'occupied')
  writeFileSync(fileHome, 'keep occupied')
  const occupied = await doctor(fileHome)
  assert.equal(occupied.exitCode, 1)
  assert.equal(find(occupied.checks, 'data').status, 'error')
  assert.equal(readFileSync(fileHome, 'utf8'), 'keep occupied')
})

test('诊断区分当前后台与下次启动配置，不发送模型请求或返回密钥', async t => {
  let requests = 0
  const server = createServer((_req, res) => { requests++; res.end('{}') })
  server.listen(0, '127.0.0.1'); await once(server, 'listening')
  t.after(() => new Promise(resolve => server.close(resolve)))
  const baseUrl = 'http://127.0.0.1:' + server.address().port + '/v1'
  const key = 'local-private-diagnostic-key'
  const f = fixture(t, { ...cleanModel, XUCHENG_MODEL_BASE_URL: baseUrl, XUCHENG_MODEL_API_KEY: key, XUCHENG_MODEL: 'active-model' })
  const daemon = await f.run('start')
  const goal = await f.run('submit', '诊断时不变更暂停目标', '--criteria', '存档保持一致', '--step-ms', '60000')
  await f.run('pause', goal.id)
  const saved = readFileSync(f.file)
  const report = await doctor(f.home, { XUCHENG_MODEL: 'next-model' })
  assert.equal(report.daemon.status, 'online')
  assert.equal(report.daemon.pid, daemon.pid)
  assert.equal(find(report.daemon.checks, 'model').name, 'active-model')
  assert.equal(find(report.daemon.checks, 'model').hasKey, true)
  assert.equal(find(report.startup, 'model').name, 'next-model')
  assert.equal(find(report.startup, 'model').hasKey, false)
  assert.equal(report.text.includes(key), false)
  assert.equal(requests, 0)
  assert.deepEqual(readFileSync(f.file), saved)
  assert.equal((await f.run('status')).pid, daemon.pid)
})

test('Git 缺失、Node 无效及非法服务地址各自报告，第三方地址不借用 DeepSeek 密钥', async t => {
  const f = fixture(t, cleanModel)
  const env = { ...process.env, ...cleanModel, DEEPSEEK_API_KEY: 'private-do-not-return',
    XUCHENG_MODEL_BASE_URL: 'https://user:private-do-not-return@example.invalid?token=private-do-not-return' }
  for (const name of Object.keys(env)) if (name.toLowerCase() === 'path') delete env[name]
  env.PATH = f.home
  const checks = await environmentChecks({ node: join(f.home, 'missing-node.exe'), env })
  assert.equal(find(checks, 'node').status, 'error')
  assert.equal(find(checks, 'git').status, 'error')
  assert.equal(find(checks, 'model').status, 'error')
  assert.equal(JSON.stringify(checks).includes('private-do-not-return'), false)
  const custom = await doctor(f.home, { XUCHENG_MODEL_BASE_URL: 'https://example.invalid', DEEPSEEK_API_KEY: 'private-do-not-return' })
  assert.equal(find(custom.startup, 'model').hasKey, false)
  assert.equal(custom.text.includes('private-do-not-return'), false)
})

test('旧后台不支持诊断时保留本机结果，不发送控制命令或改变存档', async t => {
  const f = await pipeFixture(t)
  const saved = '{"schema":1,"goals":[]}'
  writeFileSync(f.file, saved)
  f.respond((input, res) => {
    if (input.command === 'status') return res.end(JSON.stringify({ pid: process.pid }))
    res.writeHead(400); res.end(JSON.stringify({ error: '未知后台命令。' }))
  })
  const report = await doctor(f.home)
  assert.equal(report.exitCode, 0)
  assert.equal(report.daemon.status, 'unavailable')
  assert.equal(report.daemon.pid, process.pid)
  assert.equal(report.hasWarnings, true)
  assert.equal(find(report.startup, 'node').status, 'ok')
  assert.equal(find(report.checks, 'state').status, 'ok')
  assert.equal(readFileSync(f.file, 'utf8'), saved)
  assert.deepEqual(f.requests, ['status', 'diagnostics'])
})

test('异常后台响应仍返回完整本机诊断，修复响应后可重新检查', async t => {
  const f = await pipeFixture(t)
  for (const value of [{}, { checks: {} }, { checks: [] }, { checks: [null] }, { checks: [{ status: 'ok' }] }, { checks: [{ id: 'node', label: 'Node', detail: 'unknown', status: 'unknown' }] }]) {
    f.respond((input, res) => res.end(JSON.stringify(input.command === 'status' ? { pid: process.pid } : value)))
    const report = await doctor(f.home)
    assert.equal(report.exitCode, 0)
    assert.equal(report.daemon.status, 'unavailable', JSON.stringify(value))
    assert.equal(report.hasWarnings, true)
    assert.equal(find(report.startup, 'node').status, 'ok')
  }
  f.respond((_input, res) => res.end('{}'))
  const invalidStatus = await doctor(f.home)
  assert.equal(invalidStatus.daemon.status, 'unavailable')
  const checks = [{ id: 'node', label: 'Node', status: 'ok', detail: 'fixture recovered' }]
  f.respond((input, res) => res.end(JSON.stringify(input.command === 'status' ? { pid: process.pid } : { checks })))
  const recovered = await doctor(f.home)
  assert.equal(recovered.daemon.status, 'online')
  assert.deepEqual(recovered.daemon.checks, checks)
  assert.deepEqual(readdirSync(f.home), [])
})

test('IPC 显式总时限终止持续发送但不结束的响应，并释放连接', async t => {
  const f = await pipeFixture(t)
  let closed = 0
  f.respond((_input, res) => { res.once('close', () => closed++); trickle(res) })
  const { stdout } = await exec(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict'
    import { call } from './src/ipc.mjs'
    const started = Date.now()
    await assert.rejects(call({ command: 'status' }, { timeoutMs: 300 }), /等待后台响应超时/)
    console.log(JSON.stringify({ elapsed: Date.now() - started }))
  `], { cwd: root, env: { ...process.env, XUCHENG_AGENT_HOME: f.home }, windowsHide: true, timeout: 3000 })
  assert.ok(JSON.parse(stdout).elapsed < 1500)
  assert.equal(closed, 1)
  f.respond((_input, res) => res.end('invalid json'))
  await exec(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict'
    import { call } from './src/ipc.mjs'
    await assert.rejects(call({ command: 'status' }, { timeoutMs: 10000 }), SyntaxError)
  `], { cwd: root, env: { ...process.env, XUCHENG_AGENT_HOME: f.home }, windowsHide: true, timeout: 3000 })
})

test('后台无响应或持续发送未完成诊断时，CLI 在时限内返回并可恢复', async t => {
  const f = await pipeFixture(t)
  const saved = '{"schema":1,"goals":[]}'
  writeFileSync(f.file, saved)
  f.respond(() => {})
  let started = Date.now()
  const silent = await doctor(f.home)
  assert.equal(silent.daemon.status, 'unavailable')
  assert.equal(silent.exitCode, 0)
  assert.ok(Date.now() - started < 6000)
  f.respond((input, res) => input.command === 'status' ? res.end(JSON.stringify({ pid: process.pid })) : trickle(res))
  started = Date.now()
  const streaming = await doctor(f.home)
  assert.equal(streaming.exitCode, 0)
  assert.equal(streaming.daemon.status, 'unavailable')
  assert.equal(streaming.daemon.pid, process.pid)
  assert.ok(Date.now() - started < 18000)
  assert.equal(find(streaming.checks, 'state').status, 'ok')
  assert.equal(readFileSync(f.file, 'utf8'), saved)
  assert.deepEqual(f.requests, ['status', 'status', 'diagnostics'])
  const checks = [{ id: 'node', label: 'Node', status: 'ok', detail: 'fixture recovered' }]
  f.respond((input, res) => res.end(JSON.stringify(input.command === 'status' ? { pid: process.pid } : { checks })))
  assert.equal((await doctor(f.home)).daemon.status, 'online')
  assert.deepEqual(readdirSync(f.home), ['goals.json'])
})

test('Windows ACL 拒绝目录写入或存档读取时给出错误，恢复权限后通过且字节不变', async t => {
  const cleanup = []
  const f = fixture({ after: action => cleanup.push(action) }, cleanModel)
  const saved = '{"schema":1,"goals":[],"private":"acl-private-do-not-print"}'
  writeFileSync(f.file, saved)
  writeFileSync(join(f.home, 'keep.txt'), 'user-owned')
  let restore
  t.after(async () => {
    if (restore) await restore()
    for (const action of cleanup) await action()
  })
  for (const [path, rights, failed] of [[f.home, 'WriteData, AppendData', 'data'], [f.file, 'ReadData', 'state']]) {
    const options = { cwd: root, env: { ...process.env, XUCHENG_TEST_ACL_PATH: path, XUCHENG_TEST_ACL_RIGHTS: rights }, windowsHide: true, timeout: 15000 }
    const aclType = path === f.home ? '[System.IO.Directory]' : '[System.IO.File]'
    const readAcl = `$acl = ${aclType}::GetAccessControl($env:XUCHENG_TEST_ACL_PATH)`
    const writeAcl = `${aclType}::SetAccessControl($env:XUCHENG_TEST_ACL_PATH, $acl)`
    const { stdout } = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `$ErrorActionPreference='Stop'; ${readAcl}; $acl.GetSecurityDescriptorSddlForm([System.Security.AccessControl.AccessControlSections]::Access)`], options)
    const sddl = stdout.trim()
    restore = () => exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `
      $ErrorActionPreference = 'Stop'
      ${readAcl}
      $acl.SetSecurityDescriptorSddlForm($env:XUCHENG_TEST_ACL_SDDL, [System.Security.AccessControl.AccessControlSections]::Access)
      ${writeAcl}
    `], { ...options, env: { ...options.env, XUCHENG_TEST_ACL_SDDL: sddl } })
    try {
      await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `
        $ErrorActionPreference = 'Stop'
        ${readAcl}
        $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
        $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($sid, [System.Security.AccessControl.FileSystemRights]$env:XUCHENG_TEST_ACL_RIGHTS, [System.Security.AccessControl.AccessControlType]::Deny)
        $acl.AddAccessRule($rule)
        ${writeAcl}
      `], options)
      assert.throws(() => failed === 'data' ? mkdirSync(join(f.home, 'must-fail')) : readFileSync(f.file),
        error => ['EPERM', 'EACCES'].includes(error.code))
      const denied = await doctor(f.home)
      assert.equal(denied.exitCode, 1)
      assert.equal(find(denied.checks, failed).status, 'error')
      assert.equal(find(denied.checks, failed === 'data' ? 'state' : 'data').status, 'ok')
      assert.equal(denied.text.includes('acl-private-do-not-print'), false)
    } finally { await restore(); restore = null }
    assert.equal(readFileSync(f.file, 'utf8'), saved)
    assert.equal(readFileSync(join(f.home, 'keep.txt'), 'utf8'), 'user-owned')
    const recovered = await doctor(f.home)
    assert.equal(recovered.exitCode, 0)
    assert.equal(find(recovered.checks, 'data').status, 'ok')
    assert.equal(find(recovered.checks, 'state').status, 'ok')
    assert.deepEqual(readdirSync(f.home).sort(), ['goals.json', 'keep.txt'])
    t.diagnostic(rights + '：真实访问被拒绝，诊断报告错误；恢复原 ACL 后诊断通过，存档原始字节保留。')
  }
})

// Real Electron, IPC, daemon and Git with a local model fixture. A test pipe injects late and faulty responses at the end.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import test from 'node:test'
import { fixture, waitForExit } from '../test/support.mjs'
import { problem, progress, reply } from '../test/model-support.mjs'
import { GoalStore } from '../src/goals.mjs'
import { CodeArchive } from '../src/code-archive.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = join(root, 'artifacts', 'desktop-' + JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version)
const executable = process.argv[2] ? resolve(process.argv[2]) : join(root, 'node_modules/electron/dist/electron.exe')
const packaged = Boolean(process.argv[2])

test('桌面对话、代码追问、关闭后续跑、文件审查、归档恢复和中断核对', { timeout: 480000 }, async t => {
  mkdirSync(output, { recursive: true })
  const cleanup = []
  const f = fixture({ after: action => cleanup.push(action) })
  const repo = join(f.home, '零售', '示例项目'), bulkRepo = join(f.home, '批发', '示例项目')
  function commitProject(cwd) {
    const git = (...args) => execFileSync('git', args, { cwd, windowsHide: true })
    git('init', '-q'); git('config', 'core.autocrlf', 'false')
    git('add', '.'); git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'initial')
  }
  mkdirSync(repo, { recursive: true })
  writeFileSync(join(repo, 'check.mjs'), "import { existsSync, readFileSync } from 'node:fs'; if(!existsSync('接力记录.txt')) { console.error('接力记录尚未生成'); process.exit(3) } if(readFileSync('接力记录.txt','utf8').trim()!=='后台继续执行') process.exit(3); console.log('代码验收通过'); console.log(process.execPath)\n")
  writeFileSync(join(repo, 'AGENTS.md'), '保留验收命令。\n')
  const original = 'export const total = (price, count) => price + count\n'
  const fixed = 'export const total = (price, count) => price * count\n'
  const testSource = "import assert from 'node:assert/strict'\nimport { total } from './cart.mjs'\nassert.equal(total(25, 3), 75)\nconsole.log('通过：3 件商品合计 75 元')\n"
  writeFileSync(join(repo, 'cart.mjs'), original)
  writeFileSync(join(repo, 'cart.test.mjs'), testSource)
  const toolTask = '检查购物车中的类型错误，记录出错位置'
  const qualityTask = '补上运费计算。首重 1000 克收 600 分，超出后每开始 500 克加收 200 分。'
  const qualityRequests = []
  const evidenceTask = '修正商品单价并补上零件数回归，按两项任务执行和独立复核。'
  const evidenceRequests = []
  const typeCommand = ['node', '类型 检查.mjs']
  writeFileSync(join(repo, typeCommand[1]), "console.error('cart.mjs(1,14): error TS2322: 应提供数字类型')\nprocess.exitCode = 2\n")
  const question = '怎么排查购物车的金额计算？'
  const task = '修复购物车总价计算错误'
  const followUp = '再补一个购买数量为 0 的测试。'
  const quickTask = '给购物车工具补上文件说明'
  writeFileSync(join(repo, '价格示例.txt'), '购买 3 件，每件 25 元，合计 75 元。\n'.repeat(1200))
  writeFileSync(join(repo, '订单明细.txt'), '历史订单\n'.repeat(12000))
  writeFileSync(join(repo, 'verify.mjs'), "import {existsSync,writeFileSync} from 'node:fs'; if(existsSync('hold.flag')) { writeFileSync('child.pid',String(process.pid)); setInterval(()=>{},1000) } else console.log('复验测试命令通过')\n")
  writeFileSync(join(repo, '.gitignore'), 'hold.flag\nchild.pid\n')
  commitProject(repo)
  mkdirSync(bulkRepo, { recursive: true })
  const bulkBefore = 'export const total = (price, boxes) => price * boxes\n'
  const bulkAfter = 'export const total = (price, boxes) => price * boxes * 12\n'
  const updatedTask = '按每箱 12 件修复批发总价，保留新提交的取整规则'
  const rounded = 'export const total = (price, boxes) => Math.round(price * boxes)\n'
  const currentCart = '// 按元取整\n' + rounded
  const updatedCart = currentCart.replace('price * boxes', 'price * boxes * 12')
  writeFileSync(join(bulkRepo, 'cart.mjs'), bulkBefore)
  writeFileSync(join(bulkRepo, 'bulk.test.mjs'), "import assert from 'node:assert/strict'\nimport { total } from './cart.mjs'\nassert.equal(total(5, 2), 120)\nconsole.log('批发：2 箱合计 120 元')\n")
  commitProject(bulkRepo)
  const requests = [], errors = [], retryCalls = []
  const planQuestion = '三件商品各 25 元，打八折后省了多少钱？'
  const planEdits = [
    { title: '核对三件商品小计', description: '按每件 25 元、共 3 件计算小计。' },
    { title: '计算八折实付', description: '按小计的八折算出实付金额和节省金额。' }
  ]
  const planRequests = []
  let originalTask, discountTask
  function respondToPlan(res, input) {
    planRequests.push(input)
    switch (planRequests.length) {
      case 1: return reply(res, progress('working', '核对单价、数量和折扣规则。'))
      case 2: return reply(res, {
        ...progress('done', '分成两步核算', '先确认原价，再算折扣。'),
        tasks: [{ title: '核对原价', description: '计算商品原价。' }, { title: '计算折后金额', description: '计算应付金额。' }]
      })
      case 3: originalTask = res; return
      case 4: return reply(res, progress('working', '已确认单价为 25 元，数量为 3 件。'))
      case 5: return reply(res, progress('done', '原价小计 75 元', '三件商品的小计为 **75 元**。'))
      case 6: discountTask = res; return
      case 7: return reply(res, progress('done', '实付 60 元', '八折后实付 **60 元**，节省 **15 元**。'))
      case 8: return reply(res, progress('done', '结算结果', '三件共 **75 元**，打八折后支付 **60 元**，节省 **15 元**。'))
      default: assert.fail('计划产生额外的模型请求')
    }
  }
  let held, heldCode, heldReply, heldRetail, protocolError
  const server = createServer(async (req, res) => {
    try {
      assert.equal(req.url, '/v1/chat/completions')
      assert.equal(req.headers.authorization, 'Bearer local-desktop-key')
      let body = ''
      for await (const chunk of req) body += chunk
      const data = JSON.parse(body), input = JSON.parse(data.messages.at(-1).content)
      requests.push(input)
      if (input.title === evidenceTask) {
        evidenceRequests.push({ res, input, messages: data.messages })
        return
      }
      // Hold each reply until the window has rendered the matching review or repair phase.
      if (input.title === qualityTask) {
        qualityRequests.push({ res, input })
        return
      }
      if (input.title === toolTask) {
        assert.deepEqual(input.testCmd, ['node', 'verify.mjs'])
        assert.deepEqual(input.code.toolCommands, [
          ['npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund'], ['npm', 'run', 'build'], typeCommand
        ])
        if (!input.completedTurns) return reply(res, { ...progress('working', '检查商品类型'), runCommand: typeCommand })
        assert.equal(input.completedTurns, 1)
        assert.equal(input.lastCommand.exitCode, 2)
        assert.deepEqual(input.lastCommand.diagnostics, [
          { path: 'cart.mjs', line: 1, column: 14, severity: 'error', code: 'TS2322', message: '应提供数字类型' }
        ])
        assert.equal(input.lastRealTest, null)
        return reply(res, progress('done', '已定位类型错误', '在 cart.mjs 第 1 行第 14 列发现 TS2322。'))
      }
      if (input.title === planQuestion) return respondToPlan(res, input)
      if (input.title === updatedTask) {
        assert.equal(input.workspace.path, join(bulkRepo, 'worktrees', input.goalId))
        assert.deepEqual(input.testCmd, ['node', 'bulk.test.mjs'])
        assert.deepEqual(input.notes, [])
        for (const message of data.messages.filter(item => item.role === 'user')) assert.equal(JSON.parse(message.content).goalId, input.goalId)
        if (!input.completedTurns) return reply(res, { ...progress('working', '读取最新提交的计价代码'), readFiles: ['cart.mjs'] })
        const cart = input.code.contents.find(file => file.path === 'cart.mjs')
        assert.equal(cart.text, currentCart)
        return reply(res, { ...progress('done', '已保留取整规则', '总价按每箱 12 件计算，再按元取整。'),
          edits: [{ path: cart.path, beforeSha256: cart.sha256, text: updatedCart }] })
      }
      if (input.title === quickTask) {
        assert.deepEqual(input.testCmd, ['git', 'diff', '--check', 'HEAD'])
        if (!input.completedTurns) return reply(res, { ...progress('working', '查看文件'), search: 'function-not-present',
          readFiles: ['cart.mjs', '价格示例.txt', '订单明细.txt'] })
        assert.equal(input.code.contents[1].truncated, true)
        assert.match(input.code.contents[2].error, /128 KiB/)
        if (input.session.number === 2) return problem(res, 400, 'context_length_exceeded', '需要开启新会话')
        assert.equal(input.session.number, 3)
        assert.equal(input.recentErrors.at(-1).action, 'rotate')
        assert.deepEqual(input.code.search.matches, [])
        assert.equal(input.handoff.number, 2)
        assert.equal(input.handoff.requests, 1)
        assert.equal(input.handoff.turns, 0)
        const cart = input.code.contents.find(file => file.path === 'cart.mjs')
        return reply(res, { ...progress('done', '补充注释', '已添加文件说明。'),
          edits: [{ path: cart.path, beforeSha256: cart.sha256, text: '// Cart utilities\n' + cart.text }] })
      }
      if (input.title === question) {
        if (input.notes.length === 2) { heldReply = res; return }
        if (input.notes.length >= 3) {
          retryCalls.push({ at: Date.now(), input })
          if (retryCalls.length === 1) { heldReply = res; return }
          if (retryCalls.length === 2) return problem(res, 429, 'rate_limit', 'Too many requests', '5')
          if (retryCalls.length === 3) return reply(res, progress('done', '补充折扣算例', '3 件单价 25 元的商品打八折后共 **60 元**。'))
          return problem(res, 429, 'insufficient_quota', '账户配额已用尽', '60')
        }
        const cases = Array.from({ length: 32 }, (_, n) => `| ${n} | ${25 * n} 元 |`).join('\n')
        return reply(res, progress('done', '检查单价和数量', input.notes.length
          ? '先用单价 25、数量 3 验证结果是否为 75。\n\n| 数量 | 预期总价 |\n| --- | --- |\n' + cases
          : '检查 `total` 是否用乘法计算总价。<b>纯文本</b>'))
      }
      if (input.title === task) {
        for (const message of data.messages.filter(item => item.role === 'user')) {
          assert.equal(JSON.parse(message.content).goalId, input.goalId)
        }
        if (input.workspace.path === join(bulkRepo, 'worktrees', input.goalId)) {
          assert.deepEqual(input.testCmd, ['node', 'bulk.test.mjs'])
          assert.deepEqual(input.notes, [])
          assert.ok(!input.code.files.includes('cart.test.mjs'))
          if (!input.completedTurns) return reply(res, { ...progress('working', '我先核对每箱数量和批发测试。'), readFiles: ['cart.mjs', 'bulk.test.mjs'] })
          const cart = input.code.contents.find(file => file.path === 'cart.mjs')
          if (cart.text === currentCart) return reply(res, { ...progress('done', '核对批发计价', '每箱按 **12 件** 计算，保留按元取整的规则。2 箱单价 5 元的商品合计 **120 元**。'),
            edits: [{ path: cart.path, beforeSha256: cart.sha256, text: updatedCart }] })
          assert.equal(cart.text, bulkBefore)
          return reply(res, { ...progress('done', '已修正整箱计价', '批发按箱计价。每箱 12 件，单价 5 元，买 2 箱合计 **120 元**。'),
            edits: [{ path: cart.path, beforeSha256: cart.sha256, text: bulkAfter }] })
        }
        assert.equal(input.workspace.path, join(repo, 'worktrees', input.goalId))
        assert.deepEqual(input.testCmd, ['node', 'cart.test.mjs'])
        if (input.notes.length === 2) {
          assert.equal(input.notes.at(-1).text, '再核对一次零售总价。')
          heldRetail = res; return
        }
        if (!input.completedTurns) return reply(res, { ...progress('working', '我先看一下计算函数和现有测试。'), readFiles: ['cart.mjs', 'cart.test.mjs'] })
        if (!input.notes.length) {
          const cart = input.code.contents.find(file => file.path === 'cart.mjs')
          assert.equal(cart.text, original)
          return reply(res, { ...progress('done', '已修正总价公式', '问题在 `cart.mjs`：原来把单价和数量加在了一起。现在按乘法计算，3 件单价 25 元的商品合计 **75 元**。'),
            edits: [{ path: cart.path, beforeSha256: cart.sha256, text: fixed }] })
        }
        assert.equal(input.notes.at(-1).text, followUp)
        assert.ok(input.lastRealTest.passed)
        const previous = JSON.parse(data.messages.find(message => message.role === 'user' && JSON.parse(message.content).code.contents.some(file => file.path === 'cart.test.mjs')).content)
        const testFile = previous.code.contents.find(file => file.path === 'cart.test.mjs')
        return reply(res, { ...progress('done', '已补充零数量用例', '补上了数量为零的测试，单价不变，预期总价为 0。\n\n```js\nassert.equal(total(25, 0), 0)\n```'),
          edits: [{ path: testFile.path, beforeSha256: testFile.sha256, text: testSource + "assert.equal(total(25, 0), 0)\nconsole.log('通过：0 件商品合计 0 元')\n" }] })
      }
      if (input.title === '核对中断后继续' && !input.recentErrors.some(error => error.action === 'reconciled')) { held = res; return }
      if (input.title === '核对中断后继续') return reply(res, progress('done', '中断已核对', '核对后继续成功'))
      if (input.title === '核对中断的完成前复验') return reply(res, progress('done', '等待实际验收', '测试命令已就绪'))
      if (input.title === '让代码目标完成一次交付' && input.completedTurns === 0) { heldCode = res; return }
      reply(res, { ...progress('done', '已生成接力记录，真实验收通过后请审查', '新增接力记录，原项目改动由你确认。'),
        edits: input.completedTurns === 1 ? [{ path: '接力记录.txt', beforeSha256: null, text: '后台继续执行\n' }] : [] })
    } catch (error) { protocolError = error; res.destroy() }
  })
  server.listen(0, '127.0.0.1'); await once(server, 'listening')
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/v1'
  let child, socket, sequence = 0, stderr = ''
  const pending = new Map()
  async function until(description, fn, timeout = 45000) {
    const deadline = Date.now() + timeout
    do {
      if (protocolError) throw protocolError
      const value = await fn()
      if (value) return value
      await sleep(120)
    } while (Date.now() < deadline)
    throw new Error('等待超时：' + description + '；' + stderr.slice(-1800))
  }
  function cdp(method, params = {}) {
    const id = ++sequence
    return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })) })
  }
  async function evaluate(expression) {
    const result = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
    return result.result.value
  }
  async function click(action, suffix = '') {
    return evaluate(`(()=>{const el=document.querySelector('[data-action="${action}"]${suffix}');if(!el||el.disabled)throw new Error('Unavailable control: ${action}');el.click();return true})()`)
  }
  async function fill(values) {
    await evaluate(`(()=>{for(const [key,value] of Object.entries(${JSON.stringify(values)})){const el=document.querySelector('#form').elements[key];el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))}return true})()`)
  }
  async function skipQualityReview() {
    await evaluate("document.querySelector('[name=qualityReview]:checked')?.click();true")
  }
  async function compose(text) {
    await evaluate(`(()=>{const input=document.getElementById('prompt');input.focus();input.value=${JSON.stringify(text)};input.dispatchEvent(new Event('input'));return true})()`)
  }
  async function press(key, modifiers = 0) {
    const code = key.length === 1 ? 'Key' + key.toUpperCase() : key
    const windowsVirtualKeyCode = { Enter: 13, Escape: 27 }[key] || key.toUpperCase().charCodeAt(0)
    const event = { key, code, modifiers, windowsVirtualKeyCode }
    // Native buttons also need the character event to activate on Enter.
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...event, text: key === 'Enter' ? '\r' : '' })
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...event })
  }
  const enter = () => press('Enter')
  const ctrl = 2, shift = 8
  async function findText(text) {
    await evaluate("document.getElementById('find-query').select();true")
    await cdp('Input.insertText', { text })
    return evaluate("document.getElementById('find-count').textContent")
  }
  function currentHit() {
    return evaluate(`(()=>{
      const range = [...CSS.highlights.get('active-hit')][0]
      const hit = range.getBoundingClientRect(), view = main.getBoundingClientRect()
      const part = range.startContainer.parentElement.closest('.session-body')
      return [range.toString(), part.id, hit.height > 0 && hit.top >= view.top && hit.bottom <= view.bottom]
    })()`)
  }
  async function submit() {
    await evaluate("document.getElementById('form').requestSubmit();true")
    await until('表单完成', async () => {
      const error = await evaluate("document.getElementById('form-error').textContent")
      if (error) throw new Error(error)
      return evaluate("!document.getElementById('dialog').open")
    })
  }
  async function capture(name) {
    await evaluate('window.scrollTo(0,0);true')
    const image = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
    await writeFile(join(output, name + '.png'), Buffer.from(image.data, 'base64'))
  }
  async function scrollMessages(top) {
    // Chromium defers native scroll events until a covered test window can paint again.
    await evaluate(`main.scrollTop=${top}; if (document.hidden) main.dispatchEvent(new Event('scroll')); true`)
  }
  async function checkReadingButton() {
    const bounds = await evaluate(`(()=>{
      const button = document.getElementById('latest').getBoundingClientRect()
      return {
        visible: button.height > 0,
        belowMessages: document.getElementById('main').getBoundingClientRect().bottom <= button.top,
        aboveComposer: button.bottom <= document.getElementById('composer').getBoundingClientRect().top
      }
    })()`)
    assert.deepEqual(bounds, { visible: true, belowMessages: true, aboveComposer: true })
  }
  async function launch() {
    const portServer = createServer()
    portServer.listen(0, '127.0.0.1'); await once(portServer, 'listening')
    const port = portServer.address().port; await new Promise(resolve => portServer.close(resolve))
    const env = { ...process.env, XUCHENG_AGENT_HOME: f.home, npm_node_execpath: process.execPath,
      XUCHENG_MODEL_TRANSPORT: 'chat', XUCHENG_MODEL_BASE_URL: '', XUCHENG_MODEL: '', XUCHENG_MODEL_API_KEY: '', DEEPSEEK_API_KEY: '' }
    if (packaged) delete env.npm_node_execpath
    delete env.ELECTRON_RUN_AS_NODE
    child = spawn(executable, [...(packaged ? [] : [root]), '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=' + port], {
      env, cwd: root, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe']
    })
    child.on('error', error => { stderr += error.message })
    child.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-8000) })
    const url = await until('桌面窗口', async () => {
      if (child.exitCode !== null) throw new Error('桌面退出 ' + child.exitCode + ': ' + stderr)
      try { return (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find(page => page.url.startsWith('file:'))?.webSocketDebuggerUrl } catch {}
    })
    socket = new WebSocket(url)
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data)
      if (message.id) {
        const task = pending.get(message.id); pending.delete(message.id)
        if (task) message.error ? task.reject(new Error(message.error.message)) : task.resolve(message.result)
      } else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text)
    }
    await cdp('Runtime.enable'); await cdp('Page.enable')
    await until('页面就绪', () => evaluate("Boolean(window.agent) && document.readyState!=='loading' && document.getElementById('connection').textContent!=='正在连接…'"))
  }
  async function closeWindow() {
    const pid = child.pid
    await evaluate('setTimeout(()=>window.close(),30);true')
    await waitForExit(pid)
    socket.close(); socket = null; child = null
    return pid
  }
  t.after(async () => {
    socket?.close()
    if (child?.exitCode === null) { child.kill(); await waitForExit(child.pid) }
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve))
    for (const action of cleanup) await action()
  })

  await launch()
  assert.equal(await evaluate('typeof window.require'), 'undefined')
  assert.equal(await evaluate('typeof window.process'), 'undefined')
  await capture('m4-welcome')
  await compose('还未配置模型的草稿'); await enter()
  await until('首次发送进入模型配置', () => evaluate("document.getElementById('dialog').open && !!document.getElementById('form').elements.key"))
  assert.equal(await evaluate("document.getElementById('prompt').value"), '还未配置模型的草稿')
  assert.equal(requests.length, 0)
  await capture('m4-settings')
  await evaluate("document.getElementById('diagnostics-panel').open=true;true")
  await fill({ name: '尚未保存的模型草稿' })
  await click('diagnostics')
  await until('离线诊断完成', () => evaluate("document.getElementById('diagnostics-result').textContent.includes('后台未启动')"))
  assert.equal(await evaluate("document.querySelector('#diagnostics-result [data-diagnostic=model]').dataset.status"), 'warning')
  assert.equal(await evaluate("document.getElementById('form').elements.name.value"), '尚未保存的模型草稿')
  assert.equal(requests.length, 0)
  await evaluate("document.getElementById('diagnostics-panel').scrollIntoView();true")
  await capture('diagnostics-offline')
  await click('diagnostics')
  await click('cancel')
  await click('settings')
  await until('新设置表单就绪', () => evaluate("document.getElementById('dialog').open && document.getElementById('form').elements.name.value==='deepseek-v4-flash'"))
  await sleep(800)
  assert.equal(await evaluate("document.getElementById('diagnostics-result').textContent"), '')
  await fill({ baseUrl: endpoint, name: 'fixture-chat', key: 'local-desktop-key' })
  await submit()
  assert.ok(!readFileSync(join(f.home, 'model-settings.bin')).includes(Buffer.from('local-desktop-key')))
  await click('connect')
  await until('后台连接', () => evaluate("document.getElementById('connection').textContent.includes('后台已连接')"))
  let daemon = await f.run('status')
  await click('settings')
  await evaluate("document.getElementById('diagnostics-panel').open=true;true")
  await click('diagnostics')
  await until('在线诊断完成', () => evaluate("document.getElementById('diagnostics-result').textContent.includes('当前后台 · PID')"))
  assert.ok(await evaluate("[...document.querySelectorAll('#diagnostics-result [data-diagnostic=model]')].every(el=>el.dataset.status==='ok')"))
  assert.equal(await evaluate("document.getElementById('diagnostics-result').textContent.includes('local-desktop-key')"), false)
  assert.equal(requests.length, 0)
  await evaluate("document.getElementById('diagnostics-result').scrollIntoView();true")
  await capture('diagnostics-online')
  if (packaged) assert.ok((await evaluate("document.getElementById('diagnostics-result').textContent")).toLowerCase().includes(join(resolve(executable, '..'), 'resources', 'runtime', 'node.exe').toLowerCase()))
  await cdp('Emulation.setDeviceMetricsOverride', { width: 780, height: 820, deviceScaleFactor: 1, mobile: false })
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth && document.getElementById('dialog').scrollWidth<=document.getElementById('dialog').clientWidth"))
  await capture('diagnostics-narrow')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 820, deviceScaleFactor: 1, mobile: false })
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth && document.getElementById('dialog').scrollWidth<=document.getElementById('dialog').clientWidth"))
  await capture('diagnostics-mobile')
  await cdp('Emulation.clearDeviceMetricsOverride')
  await click('cancel')
  if (packaged) {
    const status = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '& $env:XUCHENG_PACKAGE_CLI status'], {
      windowsHide: true, encoding: 'utf8', env: { ...process.env, XUCHENG_AGENT_HOME: f.home,
        XUCHENG_PACKAGE_CLI: join(resolve(executable, '..'), 'agent.cmd') }
    })
    assert.equal(JSON.parse(status).pid, daemon.pid)
    const doctor = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '& $env:XUCHENG_PACKAGE_CLI doctor'], {
      windowsHide: true, encoding: 'utf8', env: { ...process.env, XUCHENG_AGENT_HOME: f.home,
        XUCHENG_PACKAGE_CLI: join(resolve(executable, '..'), 'agent.cmd') }
    })
    const report = JSON.parse(doctor)
    assert.equal(report.daemon.pid, daemon.pid)
    assert.equal(report.startup.find(check => check.id === 'node').path.toLowerCase(), join(resolve(executable, '..'), 'resources', 'runtime', 'node.exe').toLowerCase())
    assert.equal(report.daemon.checks.find(check => check.id === 'model').hasKey, true)
    assert.equal(doctor.includes('local-desktop-key'), false)
    assert.equal(requests.length, 0)
  }
  await click('new')
  await until('新对话输入框', () => evaluate("document.activeElement.id==='prompt' && !document.getElementById('dock').hidden"))
  await compose(question)
  await evaluate("document.getElementById('prompt').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}));true")
  assert.equal(requests.length, 0)
  await enter()
  await until('直接发送并收到回答', () => evaluate("document.querySelector('.reply')?.textContent.includes('乘法')"))
  assert.ok(await evaluate("!document.querySelector('.reply b') && !!document.querySelector('.reply code')"))
  await compose('可以给个具体例子吗？')
  await evaluate("document.getElementById('send').click();true")
  await until('已完成的对话可接着问', () => evaluate("document.querySelectorAll('.reply').length===2 && document.querySelector('.overview').textContent.includes('75')"))
  const textGoal = (await f.run('list')).find(item => item.title === question)
  await press('f', ctrl)
  assert.equal(await evaluate('document.activeElement.id'), 'find-query')
  assert.equal(await findText('检查 total 是否'), '1 / 1')
  assert.deepEqual(await currentHit(), ['检查 total 是否', 'part-1', true], '跨行内代码定位整段文字')
  assert.equal(await findText('775 元'), '1 / 1')
  assert.deepEqual(await currentHit(), ['775 元', 'part-1', true], '定位长表格末行')
  await press('Escape')
  assert.ok(await evaluate("document.getElementById('find-bar').hidden && !CSS.highlights.has('active-hit')"))
  await compose('数量为零时怎么验证？'); await enter()
  await until('等待第三次回答', async () => heldReply && await evaluate("document.querySelector('.activity')?.textContent.includes('模型')"))
  assert.ok(await evaluate("main.scrollHeight - main.clientHeight > 300 && main.scrollHeight - main.scrollTop - main.clientHeight < 2"))
  await press('f', ctrl)
  assert.equal(await findText('0 元'), '1 / 16')
  await evaluate(`(()=>{
    document.querySelector('.message-controls details').open=true
    const code=document.querySelector('.reply code')
    getSelection().selectAllChildren(code)
    main.scrollTop=64
    return true
  })()`)
  reply(heldReply, progress('done', '零数量的预期值', '数量为 0 时，购物车总价应当为 **0 元**。')); heldReply = null
  await until('上翻期间收到新回复', () => evaluate("document.querySelectorAll('.reply').length===3"))
  assert.equal(await evaluate("document.getElementById('find-count').textContent"), '1 / 17', '新回复更新匹配数并保留已有匹配项')
  assert.equal(await evaluate('document.activeElement.id'), 'find-query')
  const reading = await evaluate(`({top:main.scrollTop, expanded:document.querySelector('.message-controls details').open, selection:getSelection().toString()})`)
  assert.deepEqual(reading, { top: 64, expanded: true, selection: 'total' })
  await press('Escape')
  assert.equal(await evaluate('getSelection().toString()'), 'total', '退出查找后仍可复制选中的代码')
  await until('上翻时显示新回复提示', () => evaluate("!document.getElementById('latest').hidden && document.getElementById('latest').textContent.includes('新回复')"))
  await checkReadingButton()
  await capture('chat-reading')
  await compose('留在这个对话里的草稿')
  await click('new')
  await until('新对话不混入旧草稿', () => evaluate("document.querySelector('h1')?.textContent==='新对话' && !document.getElementById('prompt').value"))
  await compose(task)
  await setProject(join(repo, 'missing'), 'node cart.test.mjs')
  assert.equal(await evaluate("document.getElementById('prompt').value"), task, '先写需求再选项目保留输入')
  await evaluate("document.getElementById('send').click();true")
  await until('项目错误保留消息', () => evaluate("!document.getElementById('notice').hidden && !document.getElementById('send').disabled"))
  assert.equal(await evaluate("document.getElementById('prompt').value"), task)
  await setProject(repo, 'node cart.test.mjs')
  assert.equal(await evaluate("document.getElementById('prompt').value"), '', '不同路径不自动带入发送失败的草稿')
  await compose(task)
  await capture('chat-compose')
  await enter()
  await until('代码对话执行真实测试', () => evaluate("document.querySelector('.badge')?.textContent==='等待审查' && document.querySelector('.overview').textContent.includes('75 元')"))
  const chat = (await f.run('list')).find(item => item.title === task)
  const work = f.onDisk(chat.id).workspace
  assert.equal(readFileSync(join(work, 'cart.mjs'), 'utf8'), fixed)
  assert.equal(readFileSync(join(repo, 'cart.mjs'), 'utf8'), original)
  assert.equal(f.onDisk(chat.id).lastRealTest.exitCode, 0)
  await compose(followUp); await enter()
  await until('追问留在同一对话与工作树', () => evaluate("document.querySelector('.badge')?.textContent==='等待审查' && document.querySelector('.reply pre code')?.textContent.includes('total(25, 0)')"))
  assert.equal(f.onDisk(chat.id).workspace, work)
  assert.match(readFileSync(join(work, 'cart.test.mjs'), 'utf8'), /total\(25, 0\)/)
  assert.equal(readFileSync(join(repo, 'cart.test.mjs'), 'utf8'), testSource)
  assert.equal((await f.run('checks', chat.id)).checks.filter(check => check.passed).length, 2)
  assert.ok(await evaluate("document.querySelectorAll('.user-message').length===2 && document.querySelectorAll('.assistant-message').length===3 && document.querySelectorAll('.operation.success').length===2"))
  await click('select', `[data-id="${textGoal.id}"]`)
  await until('原对话草稿保留', () => evaluate("document.getElementById('prompt').value==='留在这个对话里的草稿'"))
  assert.ok(await evaluate("main.scrollTop===64 && document.querySelector('.message-controls details').open && document.getElementById('latest').textContent.includes('新回复')"))
  await click('latest')
  await until('回到最新并清除提示', () => evaluate("main.scrollHeight-main.scrollTop-main.clientHeight<2 && document.getElementById('latest').hidden"))
  await scrollMessages(80)
  await until('上翻已读内容', () => evaluate("!document.getElementById('latest').hidden && document.getElementById('latest').textContent.trim()==='回到最新'"))
  t.diagnostic('长对话自动跟随至底部，上翻后新回复未打断选中文本与展开详情，跨对话保留位置和草稿，回到最新后提示清除')
  await compose('打折时怎么算？'); await enter()
  await until('等待折扣示例', () => heldReply && evaluate("!document.getElementById('prompt').readOnly && !!document.querySelector('.activity')"))
  await evaluate("main.scrollTop=80;getSelection().selectAllChildren(document.querySelector('.reply code'));true")
  problem(heldReply, 429, 'rate_limit', 'Too many requests', '16'); heldReply = null
  await until('长对话遇到 429', () => evaluate("!!document.querySelector('.badge.retry')"))
  assert.equal(await evaluate("document.querySelectorAll('.session-link').length"), 0, '同一会话内重试沿用现有记录')
  const waiting = f.onDisk(textGoal.id)
  assert.ok(waiting.retryAt >= retryCalls[0].at + 16000)
  await capture('retry-reading')
  assert.ok(await evaluate("document.querySelector('#retry-status:not([hidden])')?.textContent.includes('限流')"), '上翻时仍能看到限流原因和重试时间')
  const countdown = () => evaluate("document.querySelector('#retry-status [role=timer]').textContent")
  const initial = await countdown()
  await until('倒计时更新', async () => (await countdown()) !== initial)
  assert.deepEqual(await evaluate("[main.scrollTop,getSelection().toString(),document.querySelector('.message-controls details').open]"), [80, 'total', true])
  await checkReadingButton()
  await compose('按八折计算。'); await enter()
  await until('等待时保存追问', () => evaluate("document.querySelector('.overview').textContent.includes('按八折计算。') && !document.getElementById('prompt').readOnly"))
  await switchChat(chat.id)
  assert.ok(await evaluate("document.getElementById('retry-status').hidden"))
  await switchChat(textGoal.id)
  assert.ok(await evaluate("document.getElementById('retry-status').textContent.includes('1 / 5')"))
  await evaluate("document.querySelector('#retry-status [data-action=pause]').focus();true")
  await enter()
  await until('键盘暂停重试', () => evaluate("!!document.querySelector('.badge.paused') && !!document.querySelector('#retry-status [data-action=resume]:enabled')"))
  assert.equal(retryCalls.length, 1)
  const beforeRestart = daemon.pid
  await closeWindow(); await f.stop(); await launch()
  await click('connect')
  await until('重开恢复已暂停的对话', () => evaluate("!!document.querySelector('.badge.paused') && document.querySelector('.overview').textContent.includes('按八折计算。')"))
  daemon = await f.run('status')
  assert.equal(f.onDisk(textGoal.id).retryAt, waiting.retryAt)
  await cdp('Emulation.setDeviceMetricsOverride', { width: 760, height: 600, deviceScaleFactor: 1, mobile: false })
  await until('等待期限已过仍需手动继续', () => evaluate("document.getElementById('retry-status').textContent.includes('可继续')"))
  assert.ok(Date.now() >= waiting.retryAt)
  assert.equal(retryCalls.length, 1)
  await capture('retry-paused')
  await click('resume')
  await until('再次限流保留重试次数', () => evaluate("!!document.querySelector('.badge.retry') && document.getElementById('retry-status').textContent.includes('2 / 5')"))
  const second = f.onDisk(textGoal.id)
  assert.ok(second.retryAt >= retryCalls[1].at + 5000)
  await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: false })
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth && document.getElementById('retry-status').scrollWidth<=document.getElementById('dock').clientWidth && document.querySelector('#retry-status button').getBoundingClientRect().right<=innerWidth"))
  await capture('retry-narrow')
  await cdp('Emulation.clearDeviceMetricsOverride')
  await until('按时自动重试并合并追问', () => evaluate("!!document.querySelector('.badge.completed') && document.querySelector('.overview').textContent.includes('60 元') && document.getElementById('retry-status').hidden"))
  assert.equal(retryCalls.length, 3)
  assert.ok(retryCalls[1].at >= waiting.retryAt && retryCalls[2].at >= second.retryAt)
  for (const { input } of retryCalls.slice(1)) {
    assert.equal(input.goalId, textGoal.id)
    assert.equal(input.session.id, waiting.session.id)
    assert.equal(input.completedTurns, 3)
    assert.deepEqual(input.notes.map(note => note.text), ['可以给个具体例子吗？', '数量为零时怎么验证？', '打折时怎么算？', '按八折计算。'])
  }
  assert.equal(f.onDisk(textGoal.id).checkpoints.length, 4)
  t.diagnostic(`同一对话 ${textGoal.id}，会话 ${waiting.session.id}，后台 ${beforeRestart} → ${daemon.pid}。429 后暂停跨重启，3 次请求间隔 ${retryCalls[1].at - retryCalls[0].at} / ${retryCalls[2].at - retryCalls[1].at} ms，追问各一份`)
  await compose('再算一下九折。'); await enter()
  await until('账户配额错误等待处理', () => evaluate("!!document.querySelector('.badge.blocked') && document.querySelector('.attention')?.textContent.includes('账户配额')"))
  assert.ok(await evaluate("document.getElementById('retry-status').hidden && !document.querySelector('.activity')"))
  assert.equal(retryCalls.length, 4)
  await click('select', `[data-id="${chat.id}"]`)
  await until('回到代码对话', () => evaluate("document.querySelectorAll('.reply').length===3 && !document.getElementById('prompt').value"))
  assert.equal(await evaluate("document.querySelectorAll('details[data-detail][open]').length"), 0)
  await evaluate("document.querySelector('details[data-detail=\"1\"] summary').click();true")
  await compose('仅在关窗前保留的草稿')
  await closeWindow(); await launch()
  await until('重开找回对话历史', () => evaluate("document.querySelectorAll('.reply').length===3 && document.querySelectorAll('.user-message').length===2"))
  assert.deepEqual(await evaluate("[...document.querySelectorAll('details[data-detail][open]')].map(el=>el.dataset.detail)"), ['1'])
  assert.equal(await evaluate("document.getElementById('prompt').value"), '')
  await evaluate("document.querySelector('details[data-detail][open] summary').click();true")
  assert.ok(await evaluate("!document.getElementById('prompt').disabled && document.getElementById('prompt').getBoundingClientRect().bottom<innerHeight"))
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1320, height: 1150, deviceScaleFactor: 1, mobile: false })
  await evaluate("document.getElementById('main').scrollTop=0;true")
  await capture('chat-code')
  const firstCheckId = f.onDisk(chat.id).checkpoints.find(step => step.check).check.id
  const firstOutput = `[data-check="${firstCheckId}"]`
  await click('find')
  assert.equal(await findText('75 元'), '1 / 1')
  await click('preview', firstOutput)
  await until('第一轮输出', () => evaluate("document.querySelector('.tool-preview .log')?.textContent.includes('3 件商品')"))
  assert.equal(await evaluate("document.getElementById('find-count').textContent"), '2 / 2')
  assert.ok(await evaluate("!![...CSS.highlights.get('active-hit')][0].startContainer.parentElement.closest('.reply')"), '同一回复的命令输出含相同文字，保留原选中项')
  assert.ok(!await evaluate("document.querySelector('.tool-preview .log').textContent.includes('0 件商品')"))
  await click('preview', '[data-path="cart.mjs"]')
  await until('对话内显示指定文件的实际差异', () => evaluate("document.querySelector('.tool-preview .add')?.textContent.includes('price * count')"))
  assert.equal(await findText('count+export'), '无匹配', '不能把两行差异拼成一个匹配项')
  assert.equal(await findText('price * count'), '1 / 1')
  assert.deepEqual(await currentHit(), ['price * count', 'part-1', true])
  await click('find-close')
  assert.ok(await evaluate("document.querySelector('.tool-preview .minus').textContent.includes('price + count') && !document.querySelector('.tool-preview .diff').textContent.includes('assert.equal') && !document.querySelector('[data-action=apply]')"))
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1240, height: 1310, deviceScaleFactor: 1, mobile: false })
  await evaluate('main.scrollTop=0;true')
  await capture('chat-inline')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 760, height: 800, deviceScaleFactor: 1, mobile: false })
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth && document.getElementById('main').scrollWidth<=document.getElementById('main').clientWidth"))
  await scrollMessages(90)
  await until('窄窗口显示阅读按钮', () => evaluate("!document.getElementById('latest').hidden"))
  await checkReadingButton()
  await capture('chat-narrow')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 820, deviceScaleFactor: 1, mobile: false })
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth && document.getElementById('main').scrollWidth<=document.getElementById('main').clientWidth && document.querySelector('.tool-preview').getBoundingClientRect().right<=innerWidth"))
  await checkReadingButton()
  await capture('chat-reading-mobile')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 760, height: 800, deviceScaleFactor: 1, mobile: false })
  await click('preview', '[data-path="cart.mjs"]')
  await click('preview', firstOutput)
  const reportPath = join(f.onDisk(chat.id).runtime, 'checks', firstCheckId + '.json')
  const saved = readFileSync(reportPath)
  try {
    writeFileSync(reportPath, '{ broken')
    await click('preview', firstOutput)
    await until('当次报告损坏时说明原因', () => evaluate("document.querySelector('.tool-preview .error-text')?.textContent.includes('JSON 已损坏')"))
    assert.ok(!await evaluate("document.querySelector('.tool-preview .log')"))
  } finally { writeFileSync(reportPath, saved) }
  await click('preview', firstOutput)
  await click('preview', firstOutput)
  await until('修复后重新展开读取', () => evaluate("document.querySelector('.tool-preview .log')?.textContent.includes('3 件商品')"))
  await click('preview', firstOutput)
  await evaluate('main.scrollTop=90;document.querySelectorAll(".message-controls details")[1].open=true;true')
  t.diagnostic('内联预览读取 cart.mjs 当前 Git 差异与首轮实际命令输出，未混入后续测试或选中应用文件；报告损坏与重新读取通过')
  await evaluate("document.querySelector('.operation[data-tab=checks]').click();true")
  await until('对话跳转到首轮验收而非最近验收', () => evaluate(`document.querySelector('[data-check-detail]')?.dataset.checkDetail==='${firstCheckId}'`))
  await click('tab', '[data-tab="overview"]')
  assert.ok(await evaluate("main.scrollTop===90 && document.querySelectorAll('.message-controls details')[1].open"))
  await cdp('Emulation.clearDeviceMetricsOverride')
  await evaluate("document.querySelector('.operation[data-tab=files]').click();true")
  await until('从对话打开两个已修改文件', () => evaluate("document.querySelectorAll('[data-file]').length===2"))
  assert.ok(await evaluate("!document.querySelector('[data-file]:checked') && document.querySelector('[data-action=apply]').disabled"))
  await evaluate("document.querySelector('[data-file]').click();true")
  await until('读取实际文件差异', () => evaluate("document.querySelector('.diff')?.textContent.includes('price * count')"))
  await capture('chat-diff')
  await click('tab', '[data-tab="overview"]')
  t.diagnostic(`对话 ${chat.id}：首问和追问在同一工作树修改 cart.mjs、cart.test.mjs，2 次 node 验收通过，原项目未变，关窗重开恢复消息`)

  async function setProject(project, test) {
    await click('options')
    await fill({ project, ...(test && { test }) })
    if (project) await skipQualityReview()
    await submit()
    await until('应用新项目路径', () => evaluate(`document.getElementById('project').title===${JSON.stringify(project || '选择 Git 项目')}`))
  }
  const composerState = () => evaluate("[document.getElementById('prompt').value, document.querySelector('#context span:last-child')?.textContent || '']")
  const draftReady = () => evaluate("!!document.querySelector('.board.start') && !document.getElementById('dock').inert && !document.getElementById('options').hidden")
  await click('new')
  await until('新建项目草稿', draftReady)
  await setProject(repo, 'node cart.test.mjs')
  await compose('仅零售项目的新草稿')
  await setProject(bulkRepo)
  assert.deepEqual(await composerState(), ['', '差异格式检查'], '同名目录切换不携带另一个项目的草稿或验收命令')
  await setProject(bulkRepo, 'node bulk.test.mjs')
  await compose(task)
  await setProject(repo)
  assert.deepEqual(await composerState(), ['仅零售项目的新草稿', 'node cart.test.mjs'])
  await setProject(bulkRepo)
  assert.deepEqual(await composerState(), [task, 'node bulk.test.mjs'])
  await click('options'); await fill({ project: repo, test: '[invalid' })
  await evaluate("document.getElementById('form').requestSubmit();true")
  await until('命令有误时留在表单内', () => evaluate("document.getElementById('form-error').textContent.includes('命令格式')"))
  await click('cancel')
  assert.deepEqual(await composerState(), [task, 'node bulk.test.mjs'])
  await evaluate("document.getElementById('send').click();true")
  await until('同名项目执行不同测试', () => evaluate("document.querySelector('.operation.success')?.textContent.includes('node bulk.test.mjs')"))
  const bulk = (await f.run('list')).find(item => item.project === bulkRepo)
  const whole = f.onDisk(bulk.id)
  assert.equal(whole.title, task)
  assert.equal(whole.lastRealTest.cwd, whole.workspace)
  assert.equal(readFileSync(join(whole.workspace, 'cart.mjs'), 'utf8'), bulkAfter)
  assert.equal(readFileSync(join(bulkRepo, 'cart.mjs'), 'utf8'), bulkBefore)
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.goal-project')].map(el=>[el.textContent,el.title])"),
    [['批发/示例项目', bulkRepo], ['零售/示例项目', repo]])
  assert.equal(await evaluate("document.querySelectorAll('.goal-origin').length"), 0, '不同项目的同名对话不编号')
  async function switchChat(id) {
    await click('select', `[data-id="${id}"]`)
    await until('切换至对话 ' + id, () => evaluate(`main.dataset.goal==='${id}' && !!document.querySelector('.overview')`))
  }
  await compose('批发项目的追问草稿')
  await switchChat(chat.id)
  assert.deepEqual(await composerState(), ['', 'node cart.test.mjs'])
  await compose('再核对一次零售总价。'); await enter()
  await until('零售追问等待回复', () => heldRetail && evaluate("!!document.querySelector('.activity') && !document.getElementById('prompt').readOnly"))
  await compose('零售对话的追问草稿')
  await switchChat(bulk.id)
  assert.deepEqual(await composerState(), ['批发项目的追问草稿', 'node bulk.test.mjs'])
  await click('tab', '[data-tab="checks"]')
  await until('批发验收已选中', () => evaluate(`document.querySelector('[data-check-detail]')?.dataset.checkDetail==='${whole.lastRealTest.id}'`))
  reply(heldRetail, progress('done', '已核对零售总价', '零售按件计算，3 件合计 75 元。')); heldRetail = null
  await until('另一项目完成验收', () => {
    const retail = f.onDisk(chat.id)
    return retail.state === 'review' && retail.checkpoints.length === 4
  })
  await until('后台结果已刷新到侧栏', () => evaluate(`document.querySelector('[data-id="${chat.id}"] .goal-state')?.textContent==='等待审查'`))
  assert.equal(await evaluate("document.getElementById('check-output').textContent.trim()"), '批发：2 箱合计 120 元')
  assert.equal(await evaluate("document.getElementById('check-choice').options.length"), 1)
  await click('tab', '[data-tab="files"]')
  await until('只列出批发改动', () => evaluate("document.querySelectorAll('[data-file]').length===1"))
  assert.equal(await evaluate("document.querySelector('[data-file]').checked"), false)
  await evaluate(`document.querySelector('[data-file="cart.mjs"]').click();true`)
  await until('同名文件按箱计价', () => evaluate("document.querySelector('.diff')?.textContent.includes('price * boxes * 12')"))
  await click('apply')
  await until('只写入批发项目', () => evaluate("!!document.querySelector('[data-action=undo]:not(:disabled)')"))
  assert.equal(readFileSync(join(bulkRepo, 'cart.mjs'), 'utf8'), bulkAfter)
  assert.equal(readFileSync(join(repo, 'cart.mjs'), 'utf8'), original)
  await click('undo')
  await until('撤销批发应用', () => f.onDisk(bulk.id).batches[0].undone && evaluate("!document.getElementById('send').disabled"))
  assert.equal(readFileSync(join(bulkRepo, 'cart.mjs'), 'utf8'), bulkBefore)
  assert.equal(readFileSync(join(work, 'cart.mjs'), 'utf8'), fixed)
  await click('tab', '[data-tab="overview"]')
  await click('preview', '[data-path="cart.mjs"]')
  await until('显示批发差异', () => evaluate("document.querySelector('.tool-preview .diff')?.textContent.includes('boxes * 12')"))
  assert.deepEqual(await composerState(), ['批发项目的追问草稿', 'node bulk.test.mjs'])
  await capture('projects-chat')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 760, height: 800, deviceScaleFactor: 1, mobile: false })
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth && document.getElementById('goals').scrollWidth<=document.getElementById('goals').clientWidth"))
  assert.ok(await evaluate("[...document.querySelectorAll('.goal-project')].every(el=>el.scrollWidth<=el.clientWidth)"), '窄窗口显示两个同名项目的父目录与名称')
  await capture('projects-narrow')
  await cdp('Emulation.clearDeviceMetricsOverride')
  // A second click on the outgoing page must not route a tab or an action to the next project.
  await evaluate(`document.querySelector('[data-id="${chat.id}"]').click();document.querySelector('[data-tab=files]').click();true`)
  await until('切换完成', () => evaluate(`main.dataset.goal==='${chat.id}'`))
  assert.ok(await evaluate("document.querySelector('.overview')?.textContent.includes('零售按件计算')"), '切换期间旧页面操作不得改变新项目视图')
  assert.deepEqual(await composerState(), ['零售对话的追问草稿', 'node cart.test.mjs'])
  await click('tab', '[data-tab="checks"]')
  await until('零售对话可查看独立的三份报告', () => evaluate("document.getElementById('check-choice')?.options.length===3 && document.getElementById('check-output')?.textContent.includes('0 件商品')"))
  await evaluate("document.querySelector('[data-action=new]').click();document.getElementById('check-choice').dispatchEvent(new Event('change',{bubbles:true}));true")
  await until('已回到新对话', draftReady)
  assert.deepEqual(await evaluate("[...document.querySelectorAll('#recent-projects button')].map(el=>el.textContent.trim())"), ['批发/示例项目', '零售/示例项目'])
  await capture('projects-recent')
  await evaluate("document.querySelectorAll('#recent-projects button')[1].focus();true")
  await enter()
  assert.equal(await evaluate("document.getElementById('project').title"), repo)
  assert.deepEqual(await composerState(), ['仅零售项目的新草稿', 'node cart.test.mjs'])
  await setProject('')
  await compose('普通对话草稿')
  await setProject(repo)
  assert.deepEqual(await composerState(), ['仅零售项目的新草稿', 'node cart.test.mjs'])
  await setProject('')
  assert.deepEqual(await composerState(), ['普通对话草稿', ''])
  const beforeSearch = requests.length
  await click('sidebar')
  await press('k', ctrl)
  assert.equal(await evaluate('document.activeElement.id'), 'conversation-search')
  await cdp('Input.insertText', { text: '批发' })
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.goal-link')].map(item=>item.dataset.id)"), [bulk.id])
  await evaluate("document.getElementById('filter').value='completed';document.getElementById('filter').dispatchEvent(new Event('change'));true")
  assert.equal(await evaluate("document.getElementById('goals').textContent"), '没有匹配的对话')
  await evaluate("document.getElementById('filter').value='all';document.getElementById('filter').dispatchEvent(new Event('change'));true")
  await enter()
  await until('搜索后回车进入批发对话', () => evaluate(`main.dataset.goal==='${bulk.id}' && !!document.querySelector('.overview')`))
  await click('clear-search')
  assert.deepEqual(await composerState(), ['批发项目的追问草稿', 'node bulk.test.mjs'])
  assert.equal(requests.length, beforeSearch)
  t.diagnostic('最近项目区分同名目录并恢复草稿和命令，Ctrl+K 组合项目与状态筛选，回车打开原对话')
  await closeWindow(); await launch()
  await until('重开仍在批发项目', () => evaluate(`main.dataset.goal==='${bulk.id}' && document.getElementById('project').textContent.includes('批发/示例项目')`))
  assert.deepEqual(await composerState(), ['', 'node bulk.test.mjs'])
  t.diagnostic(`双项目同名对话 ${chat.id}、${bulk.id}：草稿、命令、上下文、同名文件和 3/1 份验收隔离，零售追问完成时批发报告未被替换，批发应用及撤销未改零售原件，关窗后重连通过`)

  await click('new')
  await until('新对话未沿用上个项目的命令', () => evaluate("!document.querySelector('#context').textContent && document.getElementById('project').textContent.includes('选择项目')"))
  await click('options'); await fill({ project: repo, rounds: '1', contextTokens: '6000' })
  await skipQualityReview()
  await capture('session-options')
  await submit()
  await click('options')
  await fill({ project: bulkRepo })
  assert.equal(await evaluate("document.getElementById('form').elements.rounds.value"), '100')
  assert.equal(await evaluate("document.getElementById('form').elements.qualityReview.checked"), true)
  await fill({ project: repo })
  assert.equal(await evaluate("document.getElementById('form').elements.rounds.value"), '1')
  assert.equal(await evaluate("document.getElementById('form').elements.qualityReview.checked"), false)
  await click('cancel')
  await until('只指定项目的默认检查', () => evaluate("document.getElementById('context').textContent.includes('差异格式检查')"))
  assert.deepEqual(await composerState(), ['', '差异格式检查'])
  await compose(quickTask); await enter()
  await until('差异格式检查单独显示', () => evaluate("document.querySelector('.operation.success')?.textContent.includes('差异格式检查 · 通过')"))
  const quick = (await f.run('list')).find(item => item.title === quickTask)
  const result = f.onDisk(quick.id)
  assert.ok(!result.quality)
  assert.deepEqual(result.lastRealTest.argv, ['git', 'diff', '--check', 'HEAD'])
  assert.equal(result.lastRealTest.exitCode, 0)
  assert.equal(readFileSync(join(result.workspace, 'cart.mjs'), 'utf8'), '// Cart utilities\n' + original)
  assert.equal(readFileSync(join(repo, 'cart.mjs'), 'utf8'), original)
  t.diagnostic('仅选择项目的代码对话已写入工作树，默认 git diff --check HEAD 退出码 0，界面标明差异格式检查。')

  const sessionIds = requests.filter(item => item.goalId === quick.id).map(item => item.session.id)
  assert.equal(new Set(sessionIds).size, 3)
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.session-link')].map(link=>link.dataset.session)"), sessionIds)
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.session-body')].map(body=>body.querySelectorAll('.reply').length)"), [1, 0, 1])
  assert.equal(await evaluate("document.querySelectorAll('.user-message').length"), 1)
  assert.ok(await evaluate("document.getElementById('part-2').textContent.includes('需要开启新会话')"))
  assert.ok(await evaluate("document.getElementById('part-1').innerText.includes('搜索「function-not-present」 · 0 处')"))
  assert.ok(await evaluate("document.querySelector('#part-3 .round-count').textContent.includes('1 / 1 轮')"))
  const excerpt = result.checkpoints.at(-1).input.code.contents[1]
  assert.ok(excerpt.endLine > 0 && excerpt.endLine < 1200)
  await evaluate("document.querySelector('#part-3 .message-controls summary').click();true")
  const details = await evaluate("document.getElementById('part-3').innerText")
  assert.ok(details.includes(`价格示例.txt:1–${excerpt.endLine}（部分，共 1200 行）`))
  assert.ok(details.includes(`省略 价格示例.txt 第 ${excerpt.nextStartLine}–1200 行`))
  assert.match(details, /读取失败 · 订单明细\.txt/)
  await evaluate("document.querySelector('#part-3 .message-controls details').scrollIntoView({block:'center'});true")
  await capture('source-ranges')
  await evaluate("document.querySelector('#part-3 .message-controls summary').click();true")
  await evaluate("document.querySelector('.handoff summary').focus();true")
  await enter()
  await until('按回车读取交接内容', () => evaluate("document.querySelector('.handoff[open]')?.innerText.includes('查看文件')"))
  assert.ok(await evaluate("document.querySelector('.handoff summary').innerText.includes('来自第 2 段 · 0 / 1 轮 · 1 次请求')"))
  await click('refresh')
  await until('刷新保留已展开的交接记录', () => evaluate("!!document.querySelector('.handoff[open]')"))
  await enter()
  await until('按回车收起交接记录', () => evaluate("!document.querySelector('.handoff[open]')"))
  await click('preview', `[data-check="${result.lastRealTest.id}"]`)
  await until('接力段内可读报告', () => evaluate("!!document.querySelector('#part-3 .tool-preview .log')"))
  await click('toggle-session', `[data-session="${sessionIds[2]}"]`)
  await click('refresh')
  await until('按段收起', () => evaluate("document.getElementById('part-3').hidden"))
  await click('jump-session', `[data-session="${sessionIds[2]}"]`)
  assert.ok(await evaluate("!document.getElementById('part-3').hidden && !!document.querySelector('#part-3 .tool-preview .log')"))
  await click('toggle-session', `[data-session="${sessionIds[0]}"]`)
  await click('session-index')
  await switchChat(chat.id)
  assert.equal(await evaluate("document.querySelectorAll('.session-link').length"), 0)
  await switchChat(quick.id)
  assert.ok(await evaluate("document.getElementById('session-list').hidden && document.getElementById('part-1').hidden"))
  await closeWindow(); await launch()
  await until('重开保留目录和正文折叠', () => evaluate("document.getElementById('session-list')?.hidden && document.getElementById('part-1')?.hidden"))
  await click('session-index')
  await compose('保留选段时的草稿')
  await click('tab', '[data-tab="checks"]')
  await until('接力后的真实验收', () => evaluate("document.getElementById('check-choice')?.options.length===1"))
  await evaluate("document.querySelector('.session-link').focus();true")
  await enter()
  await until('键盘跳转到收起的首段', () => evaluate("document.activeElement.getAttribute('aria-controls')==='part-1' && !document.getElementById('part-1').hidden"))
  assert.equal(await evaluate("document.getElementById('prompt').value"), '保留选段时的草稿')
  await capture('session-history')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 760, height: 600, deviceScaleFactor: 1, mobile: false })
  assert.ok(await evaluate("main.scrollWidth<=main.clientWidth && document.getElementById('goals').scrollWidth<=document.getElementById('goals').clientWidth"))
  assert.ok(await evaluate(`[...document.querySelectorAll('.goal-link')].every(link =>
    link.getBoundingClientRect().bottom >= link.querySelector('.goal-meta').getBoundingClientRect().bottom)`), '展开目录后侧栏不能挤压相邻对话')
  await capture('session-compact')
  const folded = () => evaluate("[...document.querySelectorAll('.session-body')].map(body=>body.hidden)")
  await click('fold-history')
  assert.deepEqual(await folded(), [true, true, false])
  await evaluate('main.scrollTop=0;true')
  await click('fold-history')
  assert.deepEqual(await folded(), [false, false, false])
  assert.equal(await evaluate('main.scrollTop'), 0, '从顶部展开旧段，保留第一行')
  await click('fold-history')
  await click('tab', '[data-tab="checks"]')
  await until('从验收页发起对话查找', () => evaluate("!!document.getElementById('check-choice')"))
  await press('f', ctrl)
  assert.equal(await evaluate('document.activeElement.id'), 'find-query')
  assert.equal(await findText('需要开启新会话'), '1 / 1')
  assert.deepEqual(await currentHit(), ['需要开启新会话', 'part-2', true])
  assert.deepEqual(await folded(), [true, false, false])
  assert.deepEqual(await evaluate("['[aria-current=location]','[data-latest]'].map(key=>document.querySelector('.session-link'+key).dataset.session)"), sessionIds.slice(1))
  await capture('session-find')
  assert.equal(await findText('本轮文本'), '1 / 2')
  assert.ok(await evaluate("document.querySelector('#part-1 details').open"))
  await evaluate("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}));true")
  assert.deepEqual(await currentHit(), ['本轮文本', 'part-1', true])
  await enter()
  assert.deepEqual(await currentHit(), ['本轮文本', 'part-3', true])
  await click('refresh')
  await until('查找期间刷新', () => evaluate("window.agent.state('new').then(()=>document.getElementById('find-count').textContent==='2 / 2')"))
  assert.equal(await evaluate('document.activeElement.id'), 'find-query')
  await press('Enter', shift)
  assert.deepEqual(await currentHit(), ['本轮文本', 'part-1', true])
  assert.equal(await findText('CART.MJS'), '1 / 2')
  assert.deepEqual(await currentHit(), ['cart.mjs', 'part-3', true])
  assert.equal(await findText('不存在的内容.*'), '无匹配')
  assert.ok(await evaluate("document.querySelector('[data-action=find-next]').disabled && !CSS.highlights.has('active-hit')"))
  await press('Escape')
  assert.equal(await evaluate("document.getElementById('prompt').value"), '保留选段时的草稿')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 760, deviceScaleFactor: 1, mobile: false })
  await until('窄屏折叠侧栏', () => evaluate("document.body.classList.contains('rail-hidden')"))
  await evaluate("document.querySelector('#part-3 .message-controls details').open=true;document.querySelector('#part-3 .message-controls details').scrollIntoView({block:'center'});true")
  assert.ok(await evaluate("main.scrollWidth <= main.clientWidth && document.getElementById('part-3').innerText.includes('读取失败 · 订单明细.txt')"))
  await capture('source-ranges-narrow')
  t.diagnostic(`跨段源码交接显示价格示例 1–${excerpt.endLine} 行、后续省略范围和订单明细读取错误，重开后窄屏可查`)
  await press('k', ctrl)
  assert.ok(await evaluate("document.querySelector('.board').inert && document.activeElement.id==='conversation-search'"))
  await cdp('Input.insertText', { text: '文件说明' })
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.goal-link')].map(item=>item.dataset.id)"), [quick.id])
  await press('Escape')
  assert.equal(await evaluate("document.getElementById('conversation-search').value"), '')
  await press('Escape')
  assert.ok(await evaluate("!document.querySelector('.board').inert && document.activeElement.dataset.action==='sidebar'"))
  await cdp('Emulation.clearDeviceMetricsOverride')
  assert.equal(requests.filter(item => item.goalId === quick.id).length, 3)
  t.diagnostic('Ctrl+F 跨 Markdown 和长表格定位，展开命令输出保持原匹配。收起旧段、展开全部、查找错误和执行详情、前后切换、刷新、输入法与窄屏退出通过')
  t.diagnostic('普通对话入口设置每会话 1 轮，自动接力、仅有错误的中间段、跨标签键盘定位、两种折叠、重开与命令输出保留均通过')

  // Both conversations edit cart.mjs in the same project. The CLI may write between preview and click.
  const cartPath = join(repo, 'cart.mjs')
  const cartText = () => readFileSync(cartPath, 'utf8')
  const selectCart = async () => {
    await click('tab', '[data-tab="files"]')
    await until('同一原项目的购物车文件', () => evaluate(`!!document.querySelector('[data-file="cart.mjs"]:not(:disabled)')`))
    await evaluate(`document.querySelector('[data-file="cart.mjs"]').click();true`)
    await until('已显示所选代码', () => evaluate("!!document.querySelector('.diff .add')"))
  }
  const applyEnabled = () => evaluate("!!document.querySelector('[data-action=apply]:not(:disabled)')")
  await compose('保留这条文件说明草稿')
  await selectCart()
  assert.ok(await applyEnabled())
  const cartDiff = await f.run('diff', chat.id, 'cart.mjs')
  const cartBatch = await f.run('apply', chat.id, '--hash', cartDiff.hash, '--file', 'cart.mjs')
  await click('apply')
  await until('过期的应用请求被拒绝', () => evaluate("!document.getElementById('notice').hidden || !!document.querySelector('.review-conflict')"))
  assert.equal(cartText(), fixed)
  assert.equal(f.onDisk(quick.id).batches.length, 0)
  assert.equal(await applyEnabled(), false, '冲突后必须重新核对，不能重复提交过期的预览')
  await until('提示另一条对话的应用记录', () => evaluate(`!!document.querySelector('.review-conflict [data-id="${chat.id}"]')`))
  assert.ok(await evaluate("document.querySelector('.diff').textContent.includes('Cart utilities') && document.querySelector('.review-conflict').textContent.includes('cart.mjs') && document.querySelector('[data-file]:checked')!==null"))
  await capture('review-conflict')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 820, deviceScaleFactor: 1, mobile: false })
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth && main.scrollWidth<=main.clientWidth && document.querySelector('.review-conflict button').getBoundingClientRect().right<=innerWidth"))
  await capture('review-conflict-mobile')
  await cdp('Emulation.clearDeviceMetricsOverride')
  await evaluate("document.querySelector('.review-conflict [data-action=select]').click();true")
  await until('从冲突提示进入正确的对话', () => evaluate(`main.dataset.goal==='${chat.id}' && !!document.querySelector('.overview')`))
  await click('tab', '[data-tab="files"]')
  await until('查到另一条对话的应用批次', () => evaluate(`!!document.querySelector('[data-batch="${cartBatch.id}"]:not(:disabled)') && !!document.querySelector('[data-file]')`))
  // Rapid clicks should produce a preview for the final selection, not race the project review lock.
  await evaluate(`document.querySelector('[data-file="cart.mjs"]').click();document.querySelector('[data-file="cart.test.mjs"]').click();true`)
  await until('读完多选预览', () => evaluate("!!document.querySelector('#content .error-text, .review-conflict')"))
  assert.equal(await evaluate("document.querySelector('#content .error-text')?.textContent || ''"), '')
  assert.equal(await evaluate("document.querySelector('.review-conflict .path').textContent"), 'cart.mjs')
  assert.ok(await evaluate("document.querySelectorAll('[data-file]:checked').length===2 && document.querySelector('.diff').textContent.includes('total(25, 0)')"))
  assert.equal(await applyEnabled(), false)
  await capture('review-multiple')
  await evaluate(`document.querySelector('[data-file="cart.mjs"]').click();true`)
  await until('取消冲突项后只保留测试文件', applyEnabled)
  assert.equal(await evaluate("document.querySelector('[data-file]:checked').dataset.file"), 'cart.test.mjs')
  await click('apply')
  await until('单独应用测试文件', () => evaluate("document.querySelectorAll('[data-action=undo]:not(:disabled)').length===2"))
  const testBatch = f.onDisk(chat.id).batches[1]
  assert.deepEqual(testBatch.files, ['cart.test.mjs'])
  assert.equal(readFileSync(join(repo, 'cart.test.mjs'), 'utf8'), readFileSync(join(work, 'cart.test.mjs'), 'utf8'))
  assert.equal(cartText(), fixed)
  await click('undo', `[data-batch="${testBatch.id}"]`)
  await until('只撤销测试文件', () => f.onDisk(chat.id).batches[1].undone && evaluate("document.querySelectorAll('[data-action=undo]:not(:disabled)').length===1"))
  assert.equal(readFileSync(join(repo, 'cart.test.mjs'), 'utf8'), testSource)
  assert.equal(cartText(), fixed)
  t.diagnostic('连续勾选两个文件，只有 cart.mjs 冲突。取消勾选后独立应用和撤销 cart.test.mjs，保留 cart.mjs 的已有改动')
  await click('undo', `[data-batch="${cartBatch.id}"]`)
  await until('只撤销第一次应用', () => f.onDisk(chat.id).batches[0].undone && evaluate("!document.querySelector('[data-action=undo]')"))
  assert.equal(cartText(), original)
  const userEdit = '// 用户保留的改动\n' + original
  writeFileSync(cartPath, userEdit)
  await switchChat(quick.id)
  await selectCart()
  assert.equal(await applyEnabled(), false)
  assert.ok(await evaluate("document.querySelector('.review-conflict').textContent.includes('已有修改') && !document.querySelector('.review-conflict [data-action=select]')"))
  assert.equal(cartText(), userEdit)
  assert.deepEqual(await composerState(), ['保留这条文件说明草稿', '差异格式检查'])
  writeFileSync(cartPath, original)
  await click('recheck-files')
  await until('核对原项目后仍保留原选择', applyEnabled)
  assert.ok(await evaluate("!!document.querySelector('[data-file]:checked') && !document.querySelector('.review-conflict') && document.querySelector('.diff').textContent.includes('Cart utilities')"))
  const revised = '// Reviewed cart utilities\n' + original
  const reviewedFile = join(result.workspace, 'cart.mjs')
  const reviewedBytes = readFileSync(reviewedFile)
  writeFileSync(reviewedFile, revised)
  await click('apply')
  await until('变化的工作树差异已读出', () => evaluate("document.querySelector('.diff')?.textContent.includes('Reviewed cart utilities') && !!document.querySelector('[data-file]:checked:not(:disabled)')"))
  assert.equal(await applyEnabled(), false, '重读后的新差异必须经用户核对才能再次应用')
  assert.ok(await evaluate("!!document.querySelector('[data-action=recheck-files]:not(:disabled)') && document.querySelector('.review-conflict').textContent.includes('差异已变化')"))
  await capture('review-stale')
  assert.equal(cartText(), original)
  assert.equal(f.onDisk(quick.id).batches.length, 0)
  await click('recheck-files')
  await until('用户显式重读新的差异', applyEnabled)
  await click('apply')
  await until('核对后应用第二个版本', () => evaluate("!!document.querySelector('[data-action=undo]:not(:disabled)')"))
  assert.equal(cartText(), revised)
  await click('undo')
  await until('第二个版本单独撤销', () => f.onDisk(quick.id).batches[0].undone && evaluate("!document.querySelector('[data-action=undo]')"))
  assert.equal(cartText(), original)
  await selectCart()
  await until('所选文件仍有差异', applyEnabled)
  writeFileSync(reviewedFile, original)
  await click('apply')
  await until('文件已不在差异中', () => evaluate("document.querySelector('#content .error-text')?.textContent.includes('所选文件已变化') && !!document.querySelector('[data-action=diff]:not(:disabled)')"))
  assert.equal(await applyEnabled(), false)
  await click('diff')
  await until('重新读取后列表为空', () => evaluate("document.getElementById('content').textContent.includes('没有文件差异') && !document.querySelector('[data-file]')"))
  assert.equal(f.onDisk(quick.id).batches.length, 1)
  assert.equal(cartText(), original)
  writeFileSync(reviewedFile, reviewedBytes)
  assert.equal(readFileSync(join(work, 'cart.mjs'), 'utf8'), fixed)
  t.diagnostic('同仓库两条对话在预览与应用间改动 cart.mjs，拒绝过期写入并保留所选差异、草稿和相关对话入口。用户修改阻止应用，工作树变化后需手动核对新差异，重新应用及撤销通过')

  // The project can move both after preview and while the next request is still a draft.
  const bulkFile = join(bulkRepo, 'cart.mjs')
  function commitCart(text) {
    const git = (...args) => execFileSync('git', args, { cwd: bulkRepo, windowsHide: true })
    writeFileSync(bulkFile, text)
    git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'update rounding', '--', 'cart.mjs')
    return git('rev-parse', 'HEAD').toString().trim()
  }
  const oldBulk = f.onDisk(bulk.id), beforeDraft = requests.length
  await click('new')
  await until('普通新对话已打开', () => evaluate("document.activeElement.id==='prompt' && !document.getElementById('options').hidden"))
  await compose('留给普通对话的草稿')
  await switchChat(bulk.id)
  await compose('保留旧工作树的追问')
  await selectCart()
  assert.ok(await applyEnabled())
  const firstHead = commitCart(rounded)
  await click('apply')
  await until('提示原项目提交已变化', () => evaluate("!!document.querySelector('[data-action=new-at-head]:not(:disabled)')"))
  assert.equal(await applyEnabled(), false)
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.review-commits code')].map(el=>[el.textContent,el.title])"),
    [oldBulk.base, firstHead].map(id => [id.slice(0, 10), id]))
  assert.ok(await evaluate("!!document.querySelector('[data-file]:checked') && document.querySelector('.diff').textContent.includes('boxes * 12') && !document.querySelector('.review-conflict [data-id]')"))
  assert.equal(readFileSync(bulkFile, 'utf8'), rounded)
  await capture('head-changed')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 820, deviceScaleFactor: 1, mobile: false })
  await evaluate("document.querySelector('[data-action=new-at-head]').focus();true")
  assert.ok(await evaluate("main.scrollWidth<=main.clientWidth && [...document.querySelectorAll('.review-conflict button')].every(el=>el.getBoundingClientRect().right<=innerWidth && el.getBoundingClientRect().bottom<=main.getBoundingClientRect().bottom)"))
  await capture('head-changed-mobile')
  await enter()
  await until('键盘进入同一项目的新对话', () => evaluate(`document.activeElement.id==='prompt' && document.getElementById('project').title===${JSON.stringify(bulkRepo)}`))
  assert.deepEqual(await composerState(), [task, '差异格式检查'])
  await cdp('Emulation.clearDeviceMetricsOverride')
  await setProject('')
  assert.deepEqual(await composerState(), ['留给普通对话的草稿', ''])
  await setProject(bulkRepo, 'node bulk.test.mjs')
  await compose(updatedTask)
  await setProject(repo)
  await compose('零售项目独立草稿')
  await switchChat(bulk.id)
  assert.deepEqual(await composerState(), ['保留旧工作树的追问', 'node bulk.test.mjs'])
  await selectCart()
  await click('new-at-head')
  await until('项目已有草稿优先', () => evaluate(`document.activeElement.id==='prompt' && document.getElementById('prompt').value===${JSON.stringify(updatedTask)}`))
  assert.deepEqual(await composerState(), [updatedTask, 'node bulk.test.mjs'])
  assert.equal(requests.length, beforeDraft)
  assert.equal((await f.run('list')).filter(item => item.project === bulkRepo).length, 1)
  await capture('head-draft')
  const latestHead = commitCart(currentCart)
  await enter()
  await until('新工作树验收通过', () => evaluate(`document.querySelector('h1')?.textContent===${JSON.stringify(updatedTask)} && document.querySelector('.operation.success')?.textContent.includes('node bulk.test.mjs')`))
  const latestBulk = f.onDisk((await f.run('list')).find(item => item.title === updatedTask).id)
  assert.equal(latestBulk.base, latestHead)
  assert.notEqual(latestBulk.workspace, whole.workspace)
  assert.equal(latestBulk.lastRealTest.exitCode, 0)
  assert.equal(readFileSync(join(latestBulk.workspace, 'cart.mjs'), 'utf8'), updatedCart)
  assert.equal(readFileSync(bulkFile, 'utf8'), currentCart)
  assert.equal(readFileSync(join(whole.workspace, 'cart.mjs'), 'utf8'), bulkAfter)
  assert.deepEqual(f.onDisk(bulk.id), oldBulk)
  await selectCart()
  assert.ok(await applyEnabled())
  assert.ok(await evaluate("[...document.querySelectorAll('.diff .add')].some(el=>el.textContent.includes('Math.round(price * boxes * 12)'))"))
  await capture('head-new-review')
  await switchChat(bulk.id)
  await click('tab', '[data-tab="checks"]')
  await until('旧对话报告仍可查', () => evaluate(`document.querySelector('[data-check-detail]')?.dataset.checkDetail==='${whole.lastRealTest.id}'`))
  await click('new')
  await until('回到新对话', draftReady)
  await setProject(repo)
  assert.deepEqual(await composerState(), ['零售项目独立草稿', '差异格式检查'])
  t.diagnostic(`原项目 ${oldBulk.base} → ${firstHead} → ${latestHead}。拒绝旧预览，键盘进入项目草稿，无自动提交。发送后读取最新取整规则并通过真实测试，旧工作树、原项目、旧报告与各自草稿保留`)

  // Reuse the exact request twice. The last two copies even share a starting commit.
  const copies = [oldBulk]
  for (let i = 0; i < 2; i++) {
    await switchChat(bulk.id)
    await selectCart()
    await click('new-at-head')
    await until('沿用首问', () => evaluate(`document.activeElement.id==='prompt' && document.activeElement.value===${JSON.stringify(task)}`))
    assert.deepEqual(await composerState(), [task, 'node bulk.test.mjs'])
    await enter()
    await until('同名新对话验收通过', () => evaluate("document.querySelector('.operation.success')?.textContent.includes('node bulk.test.mjs')"))
    const copy = f.onDisk(await evaluate('main.dataset.goal'))
    assert.equal(copy.base, latestHead)
    assert.equal(copy.title, task)
    assert.equal(readFileSync(join(copy.workspace, 'cart.mjs'), 'utf8'), updatedCart)
    copies.push(copy)
  }
  assert.equal(new Set(copies.map(item => item.workspace)).size, 3)
  const origins = () => evaluate(`[...document.querySelectorAll('#goals .goal-origin')].map(el =>
    [el.closest('button').dataset.id, el.querySelector('.goal-number').textContent, el.querySelector('code').textContent, el.querySelector('code').title])`)
  const expectedOrigins = copies.map(({ id, base }, i) => [id, '#' + (i + 1), base.slice(0, 10), base]).reverse()
  await capture('duplicate-chat')
  assert.deepEqual(await origins(), expectedOrigins)
  await compose('只给第三条的追问')
  await switchChat(copies[1].id)
  assert.deepEqual(await composerState(), ['', 'node bulk.test.mjs'])
  await click('finish')
  await until('第二条同名对话完成', () => evaluate("document.querySelector('.badge')?.textContent==='已完成' && !!document.querySelector('[data-action=archive-preview]:not(:disabled)')"))
  await evaluate("document.getElementById('filter').value='attention';document.getElementById('filter').dispatchEvent(new Event('change'));true")
  assert.deepEqual(await origins(), [expectedOrigins[0], expectedOrigins[2]], '过滤已完成对话后编号不变')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 760, height: 850, deviceScaleFactor: 1, mobile: false })
  await evaluate("document.querySelector('.goal-origin').closest('button').focus();true")
  await enter()
  await until('键盘找回第三条对话', () => evaluate(`main.dataset.goal==='${copies[2].id}' && document.querySelector('#heading .goal-number')?.textContent==='#3'`))
  assert.deepEqual(await composerState(), ['只给第三条的追问', 'node bulk.test.mjs'])
  const { nodes } = await cdp('Accessibility.getFullAXTree')
  assert.ok(nodes.some(node => node.role.value === 'heading' && node.name.value.includes(task) && node.name.value.includes('#3')))
  assert.ok(await evaluate("main.scrollWidth<=main.clientWidth && [...document.querySelectorAll('.goal-origin')].every(el=>el.scrollWidth<=el.clientWidth && el.querySelector('code').getBoundingClientRect().right<=el.closest('button').getBoundingClientRect().right)"))
  await capture('duplicate-narrow')
  await cdp('Emulation.clearDeviceMetricsOverride')
  await closeWindow(); await launch()
  await until('重开后仍选中第三条同名对话', () => evaluate(`main.dataset.goal==='${copies[2].id}' && document.querySelector('#heading .goal-number')?.textContent==='#3'`))
  assert.deepEqual(await origins(), expectedOrigins)
  for (const [index, copy] of copies.entries()) {
    await switchChat(copy.id)
    assert.equal(await evaluate("document.querySelector('#heading .goal-number').textContent"), '#' + (index + 1))
    const info = await evaluate("document.querySelector('.task-info summary').click();document.querySelector('.task-info').textContent")
    assert.ok(info.includes(copy.base) && info.includes(copy.workspace))
    if (index === 1) {
      await evaluate("document.querySelector('.task-info').scrollIntoView({block:'nearest'});true")
      await capture('duplicate-info')
    }
    await click('tab', '[data-tab="checks"]')
    const report = f.onDisk(copy.id).lastRealTest
    await until('验收报告属于选中的工作树', () => evaluate(`document.querySelector('[data-check-detail="${report.id}"]')?.textContent.includes(${JSON.stringify(copy.workspace)})`))
  }
  await selectCart()
  await click('apply')
  await until('第三条同名对话已应用', () => evaluate("!!document.querySelector('[data-action=undo]:not(:disabled)')"))
  assert.equal(readFileSync(bulkFile, 'utf8'), updatedCart)
  await switchChat(copies[1].id)
  await selectCart()
  assert.equal(await applyEnabled(), false)
  const related = await evaluate("document.querySelector('.review-conflict [data-action=select]')?.textContent")
  assert.equal(related, '查看相关对话 #3 「' + task + '」')
  await capture('duplicate-conflict')
  await evaluate("document.querySelector('.review-conflict [data-action=select]').click();true")
  await until('同名冲突指向第三条对话', () => evaluate(`main.dataset.goal==='${copies[2].id}' && !!document.querySelector('.overview')`))
  await click('tab', '[data-tab="files"]')
  await until('第三条同名对话可以撤销', () => evaluate("!!document.querySelector('[data-action=undo]:not(:disabled)') && !!document.querySelector('[data-file]')"))
  await click('undo')
  await until('撤销第三条同名对话的应用', () => f.onDisk(copies[2].id).batches[0].undone && evaluate("!document.querySelector('[data-action=undo]')"))
  assert.equal(readFileSync(bulkFile, 'utf8'), currentCart)
  assert.deepEqual(f.onDisk(bulk.id), oldBulk)
  t.diagnostic(`同项目同名对话 ${copies.map(item => item.id).join('、')}，两个起点、三个工作树，筛选和重开后编号稳定，键盘选择、草稿隔离、任务信息和验收 ID 均匹配。#2 冲突时跳转至 #3，撤销后原项目文件内容恢复`)

  await click('create')
  await capture('m4-create')
  await fill({ executor: 'demo', title: '关闭窗口后继续推进', criteria: '重开桌面能看到同一目标的两步结果', stepMs: '1600' })
  await submit()
  const demo = (await f.run('list')).find(item => item.title === '关闭窗口后继续推进')
  assert.ok(demo)
  const closedPid = await closeWindow()
  await f.waitForSteps(demo.id, 2)
  assert.equal((await f.run('status')).pid, daemon.pid)
  await launch()
  await until('重开同一目标', () => evaluate("document.querySelector('h1')?.textContent==='关闭窗口后继续推进' && document.querySelector('.badge')?.textContent==='已完成'"))
  assert.equal((await f.run('status', demo.id)).state, 'completed')
  t.diagnostic('关闭桌面 PID ' + closedPid + ' 后后台 PID ' + daemon.pid + ' 完成目标 ' + demo.id + '；重开桌面仍连接同一 PID')

  // Submit and replace the form in one renderer task, before IPC can resolve.
  await click('create')
  await fill({ executor: 'demo', title: '表单请求时序回归', criteria: '旧请求不能关闭新草稿', stepMs: '60000' })
  await evaluate("document.getElementById('form').requestSubmit();document.querySelector('[data-action=cancel]').click();document.getElementById('create').click();document.getElementById('form').elements.title.value='仍在编辑的新草稿';true")
  await until('原表单请求结束', () => evaluate("document.getElementById('toast').textContent.includes('目标已提交')"))
  await until('原目标已显示', () => evaluate("document.querySelector('h1')?.textContent==='表单请求时序回归'"))
  assert.equal(await evaluate("document.getElementById('dialog').open && document.getElementById('form').elements.title.value"), '仍在编辑的新草稿')
  await click('cancel')
  await click('pause')
  await until('新演示暂停', () => evaluate("document.querySelector('.badge')?.textContent==='已暂停'"))
  const focusId = await evaluate("(()=>{const button=document.querySelector('#goals button');button.focus();document.querySelector('[data-action=refresh]').click();return button.dataset.id})()")
  await until('导航焦点保留', () => evaluate(`document.activeElement?.dataset.id===${JSON.stringify(focusId)}`))
  await capture('m4-focus')

  await click('create')
  await fill({ title: '让代码目标完成一次交付', criteria: '生成接力记录，通过真实命令并逐文件审查', project: repo, test: '["node","check.mjs"]' })
  assert.equal(await evaluate("document.getElementById('form').elements.qualityReview.checked"), true)
  await skipQualityReview()
  await submit()
  const codeItem = (await f.run('list')).find(item => item.title === '让代码目标完成一次交付')
  const code = await f.run('status', codeItem.id)
  await until('首次代码请求等待', () => heldCode)
  await click('tab', '[data-tab="checks"]')
  await until('空验收记录', () => evaluate("document.getElementById('content').textContent.includes('尚无验收结果')"))
  await capture('history-empty')
  reply(heldCode, { ...progress('done', '先检查项目当前状态', '运行命令'), edits: [] }); heldCode = null
  await until('代码审查就绪', () => f.onDisk(code.id)?.state === 'review')
  const expectedNode = packaged ? join(resolve(executable, '..'), 'resources', 'runtime', 'node.exe') : process.execPath
  assert.ok(f.onDisk(code.id).lastRealTest.output.toLowerCase().includes(expectedNode.toLowerCase()))
  await click('refresh')
  await until('桌面显示审查状态', () => evaluate("document.querySelector('.badge')?.textContent==='等待审查'"))
  await click('tab', '[data-tab="checks"]')
  await until('成功与失败历史已加载', () => evaluate("document.getElementById('check-choice')?.options.length===2 && document.getElementById('check-output')?.textContent.includes('代码验收通过')"))
  const initialChecks = (await f.run('checks', code.id)).checks
  const failedCheckId = initialChecks.find(check => check.exitCode === 3).id
  await click('tab', '[data-tab="overview"]')
  await click('preview', `[data-check="${failedCheckId}"]`)
  await until('失败轮次展示真实退出码和输出', () => evaluate("document.querySelector('.tool-preview .log')?.textContent.includes('接力记录尚未生成') && document.querySelector('.tool-preview:not([hidden])').textContent.includes('退出码 3')"))
  await click('tab', '[data-tab="checks"]')
  await until('回到历史列表', () => evaluate("document.getElementById('check-output')?.textContent.includes('代码验收通过')"))
  async function chooseCheck(id) {
    await evaluate(`(()=>{const el=document.getElementById('check-choice');el.value=${JSON.stringify(id)};el.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
    await until('选中验收报告', () => evaluate(`Boolean(document.querySelector('[data-check-detail="${id}"]'))`))
  }
  await evaluate("document.getElementById('check-choice').focus();true")
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 })
  await until('键盘选择失败记录', () => evaluate("document.getElementById('check-output')?.textContent.includes('接力记录尚未生成')"))
  assert.equal(await evaluate("document.activeElement?.id"), 'check-choice')
  await click('refresh')
  await until('刷新仍保留所选历史', () => evaluate(`document.getElementById('check-choice')?.value===${JSON.stringify(failedCheckId)} && document.getElementById('check-output')?.textContent.includes('接力记录尚未生成')`))
  await capture('history-failed')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 780, height: 820, deviceScaleFactor: 1, mobile: false })
  assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'))
  await capture('history-narrow')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 1100, deviceScaleFactor: 1, mobile: false })
  assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'))
  await capture('history-mobile')
  await cdp('Emulation.clearDeviceMetricsOverride')
  await chooseCheck(initialChecks[0].id)
  await capture('history-passed')
  await capture('m4-checks')
  await click('tab', '[data-tab="files"]')
  await until('文件选择', () => evaluate("Boolean(document.querySelector('[data-file]'))"))
  await evaluate("document.querySelector('[data-file]').focus();true")
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 })
  await until('可应用预览', () => evaluate("!document.querySelector('[data-action=apply]').disabled"))
  assert.equal(await evaluate("document.activeElement?.dataset.file"), '接力记录.txt')
  await capture('m4-review')
  await click('apply')
  await until('文件应用', () => existsSync(join(repo, '接力记录.txt')) && f.onDisk(code.id).batches.length === 1)
  assert.equal(readFileSync(join(repo, '接力记录.txt'), 'utf8'), '后台继续执行\n')
  await until('撤销按钮', () => evaluate("Boolean(document.querySelector('[data-action=undo]:not(:disabled)'))"))
  writeFileSync(join(repo, '接力记录.txt'), '用户后续编辑\n')
  await click('undo')
  await until('撤销保护提示', () => evaluate("document.getElementById('notice').textContent.includes('已有变化')"))
  assert.equal(readFileSync(join(repo, '接力记录.txt'), 'utf8'), '用户后续编辑\n')
  await capture('m4-protection')
  writeFileSync(join(repo, '接力记录.txt'), '后台继续执行\n')
  await click('undo')
  await until('撤销完成', () => !existsSync(join(repo, '接力记录.txt')) && f.onDisk(code.id).batches[0].undone)
  await until('空闲', () => evaluate("!document.querySelector('[data-action=finish]').disabled"))
  await evaluate("document.querySelector('.task-info').open=true;true")
  await click('note')
  // A hidden Electron window may defer 'close'. Click after open is removed, before dialog cleanup.
  await evaluate(`(()=>{
    const observer = new MutationObserver(() => {
      observer.disconnect()
      document.querySelector('[data-action=finish]').click()
    })
    observer.observe(document.getElementById('dialog'), { attributeFilter: ['open'] })
  })()`)
  await fill({ text: '请再次核对接力记录的内容。' }); await submit()
  await until('补充要求阻止完成', () => evaluate("document.getElementById('notice').textContent.includes('用户补充')"))
  await click('resume')
  await until('补充要求已进入下一轮', () => requests.some(input => input.notes.some(note => note.text === '请再次核对接力记录的内容。')) && f.onDisk(code.id).state === 'review')
  await click('refresh')
  await until('完成按钮', () => evaluate("Boolean(document.querySelector('[data-action=finish]:not(:disabled)'))"))
  await click('finish')
  await until('确认完成', () => f.onDisk(code.id).state === 'completed')
  await click('tab', '[data-tab="checks"]')
  await until('完成前复验已保存', () => evaluate("document.getElementById('check-choice')?.options.length===4 && document.getElementById('check-choice').options[0].textContent.includes('完成前复验')"))
  const completedChecks = (await f.run('checks', code.id)).checks
  await chooseCheck(completedChecks[0].id)
  await capture('history-finish')
  await until('归档按钮', () => evaluate("Boolean(document.querySelector('[data-action=archive-preview]:not(:disabled)'))"))
  await click('archive-preview')
  await until('归档预览', () => evaluate("document.getElementById('dialog').open && document.getElementById('dialog-title').textContent==='归档已完成的工作树'"))
  await capture('archive-preview-desktop')
  await submit()
  assert.equal(f.onDisk(code.id).state, 'archived')
  assert.equal(existsSync(code.workspace), false)
  await until('已归档显示', () => evaluate("document.querySelector('.badge')?.textContent==='已归档'"))
  await capture('archive-desktop')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 780, height: 700, deviceScaleFactor: 1, mobile: false })
  assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'))
  await capture('archive-narrow')
  await cdp('Emulation.clearDeviceMetricsOverride')
  await closeWindow(); await launch()
  await until('重开已归档目标', () => evaluate("document.querySelector('.badge')?.textContent==='已归档'"))
  await click('tab', '[data-tab="checks"]')
  await until('归档后历史可读', () => evaluate("document.getElementById('check-choice')?.options.length===4 && document.getElementById('check-output')?.textContent.includes('代码验收通过')"))
  await chooseCheck(failedCheckId)
  assert.ok(await evaluate("document.getElementById('check-output').textContent.includes('接力记录尚未生成')"))
  assert.equal(existsSync(code.workspace), false)
  await capture('history-archived')
  await click('restore')
  await until('桌面恢复工作树', () => f.onDisk(code.id).state === 'completed' && existsSync(code.workspace))
  assert.equal(readFileSync(join(code.workspace, '接力记录.txt'), 'utf8'), '后台继续执行\n')
  t.diagnostic('桌面归档并关闭窗口后重开，仍能读到验收记录；恢复目标 ' + code.id + ' 的原始文件成功')

  await f.stop()
  const store = new GoalStore(f.home), archiver = new CodeArchive(store, new AbortController().signal)
  const archivePreview = await archiver.preview(store.get(code.id))
  archiver.verified = async () => { throw new Error('模拟备份落盘后的归档中断') }
  await assert.rejects(archiver.archive(store.get(code.id), archivePreview.hash), /模拟备份落盘/)
  await click('refresh')
  await until('旧后台退出', () => evaluate("document.getElementById('connection').textContent==='后台未连接'"))
  await click('connect')
  await until('归档中断已显示', () => evaluate("Boolean(document.querySelector('[data-action=archive-reconcile]'))"))
  daemon = await f.run('status')
  await click('tab', '[data-tab="checks"]')
  await until('后台重启后历史列表', () => evaluate("document.getElementById('check-choice')?.options.length===4"))
  await chooseCheck(failedCheckId)
  assert.ok(await evaluate("document.getElementById('check-output').textContent.includes('接力记录尚未生成')"))
  assert.deepEqual(await f.run('checks', code.id), { checks: completedChecks })
  t.diagnostic('验收历史退出码 3 → 0；完成复验共 4 份，键盘切换、刷新保留、关窗、后台重启、归档后读取均通过')
  const failedReportPath = join(code.runtime, 'checks', failedCheckId + '.json')
  const reportBytes = readFileSync(failedReportPath)
  writeFileSync(failedReportPath, '{ broken')
  await click('checks-refresh')
  await until('损坏历史单独提示', () => evaluate("document.getElementById('content').textContent.includes('报告 JSON 已损坏')"))
  await capture('history-error')
  await chooseCheck(completedChecks[0].id)
  assert.ok(await evaluate("document.getElementById('check-output').textContent.includes('代码验收通过')"))
  writeFileSync(failedReportPath, reportBytes)
  await click('checks-refresh')
  await until('恢复损坏报告', () => evaluate("document.getElementById('check-choice')?.options.length===4 && !document.getElementById('content').textContent.includes('报告不可读')"))
  await evaluate("document.getElementById('filter').value='attention';document.getElementById('filter').dispatchEvent(new Event('change'));true")
  assert.ok(await evaluate(`Boolean(document.querySelector('#goals [data-id="${code.id}"]')) && document.querySelector('#goals [data-id="${code.id}"]').textContent.includes('归档待核对')`))
  await capture('archive-attention-desktop')
  await click('archive-reconcile')
  await until('归档核对完成', () => f.onDisk(code.id).archiveTx === null)
  assert.ok(existsSync(code.workspace))
  await click('refresh')
  await until('待处理列表清除归档目标', () => evaluate(`!document.querySelector('#goals [data-id="${code.id}"]')`))
  await evaluate("document.getElementById('filter').value='all';document.getElementById('filter').dispatchEvent(new Event('change'));true")

  await click('create')
  await fill({ title: '核对中断的完成前复验', criteria: '保留可信结果，核对后再验收', project: repo, test: '["node","verify.mjs"]' })
  await skipQualityReview()
  await submit()
  const target = (await f.run('list')).find(item => item.title === '核对中断的完成前复验')
  const verified = await until('复验目标已通过首次验收', () => {
    const item = f.onDisk(target.id)
    return item.state === 'review' && item
  })
  const flag = join(verified.workspace, 'hold.flag'), childFile = join(verified.workspace, 'child.pid')
  const priorId = verified.lastRealTest.id
  const reviewState = () => evaluate(`({
    previous: document.querySelector('.operation[data-check="${priorId}"]')?.textContent.includes('非本次'),
    expanded: document.querySelector('.message-controls details')?.open
  })`)
  writeFileSync(flag, 'hold')
  await until('可确认完成', () => evaluate("Boolean(document.querySelector('[data-action=finish]:not(:disabled)'))"))
  assert.deepEqual(await reviewState(), { previous: false, expanded: false })
  await click('preview', `[data-check="${priorId}"]`)
  await until('复验前已展开上一轮命令输出', () => evaluate("document.querySelector('.tool-preview .log')?.textContent.includes('复验测试命令通过')"))
  await evaluate("document.querySelector('.message-controls summary').click();true")
  await click('finish')
  const childPid = await until('复验命令启动', () => existsSync(childFile) && Number(readFileSync(childFile, 'utf8')))
  const recheck = f.onDisk(target.id).inFlight
  await until('发起窗口自动显示正在复验', () => evaluate("document.querySelector('.badge')?.textContent==='正在复验'"))
  await click('tab', '[data-tab="overview"]')
  assert.ok(await evaluate("document.querySelector('.tool-preview .log')?.textContent.includes('复验测试命令通过')"))
  await evaluate("document.querySelector('.operation.success').scrollIntoView({block:'center'});true")
  const preservedTop = await evaluate('main.scrollTop')
  const expectedReview = { previous: true, expanded: true }
  assert.deepEqual(await reviewState(), expectedReview, '复验开始后区分上一轮验收，保持详情展开')
  await sleep(1800)
  assert.equal(await evaluate('main.scrollTop'), preservedTop)
  assert.deepEqual(await reviewState(), expectedReview, '轮询后保留标记与详情')
  await click('tab', '[data-tab="checks"]')
  await until('复验进行中未标记中断', () => evaluate("document.getElementById('content').textContent.includes('正在执行验收') && !document.querySelector('.attention')"))
  await closeWindow()
  assert.equal((await f.run('status', target.id)).verifying, true)
  assert.equal((await f.run('list')).find(item => item.id === target.id).verifying, true)
  assert.equal(f.onDisk(target.id).verifying, undefined)
  await launch()
  await until('重开窗口显示正在复验', () => evaluate("document.querySelector('.badge')?.textContent==='正在复验'"))
  assert.deepEqual(await reviewState(), expectedReview, '从验收页关窗重连后恢复标记与详情')
  assert.equal(await evaluate("document.querySelectorAll('.tool-preview:not([hidden])').length"), 0)
  assert.ok(await evaluate("!document.querySelector('.attention,[data-action=resume],[data-action=pause],[data-action=finish]')"))
  await evaluate("document.getElementById('filter').value='active';document.getElementById('filter').dispatchEvent(new Event('change'));true")
  assert.ok(await evaluate(`document.querySelector('#goals [data-id="${target.id}"]')?.textContent.includes('正在复验')`))
  await capture('check-verifying')
  const requestCount = requests.length
  process.kill(daemon.pid, 'SIGKILL')
  await waitForExit(daemon.pid)
  await waitForExit(recheck.workerPid)
  await waitForExit(childPid)
  assert.equal(JSON.parse(readFileSync(recheck.report, 'utf8')).reason, 'cancelled')
  writeFileSync(recheck.report, '{ broken')
  await click('refresh')
  await until('复验中断后离线', () => evaluate("document.getElementById('connection').textContent==='后台未连接'"))
  await click('connect')
  await until('复验报告不可读', () => evaluate("document.querySelector('.attention [role=alert]')?.textContent.includes('JSON 已损坏')"))
  daemon = await f.run('status')
  assert.equal(f.onDisk(target.id).state, 'blocked')
  assert.deepEqual(f.onDisk(target.id).lastRealTest, verified.lastRealTest)
  assert.ok(await evaluate(`document.querySelector('.attention').textContent.includes('${recheck.id}')`))
  assert.deepEqual(await reviewState(), expectedReview, '复验报告损坏时旧结果不能代替本次结果')
  await evaluate("document.getElementById('filter').value='attention';document.getElementById('filter').dispatchEvent(new Event('change'));true")
  assert.ok(await evaluate(`document.querySelector('#goals [data-id="${target.id}"]')?.textContent.includes('需要处理')`))
  await capture('check-recovery')
  await click('tab', '[data-tab="checks"]')
  await until('自动定位本次不可读记录', () => evaluate(`document.getElementById('check-choice')?.value==='${recheck.id}' && document.querySelector('#content [role=alert]')?.textContent.includes('已损坏')`))
  await cdp('Emulation.setDeviceMetricsOverride', { width: 760, height: 850, deviceScaleFactor: 1, mobile: false })
  assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'))
  await capture('check-recovery-narrow')
  await cdp('Emulation.clearDeviceMetricsOverride')
  await chooseCheck(verified.lastRealTest.id)
  assert.ok(await evaluate("document.getElementById('check-output').textContent.includes('复验测试命令通过')"))
  assert.equal(requests.length, requestCount)
  unlinkSync(flag)
  await click('resume')
  await fill({ text: '已核对原进程已退出，工作目录无变化，可以重新验收。' }); await submit()
  await until('核对后已重新验收', () => f.onDisk(target.id).state === 'review')
  assert.equal(requests.length, requestCount + 1)
  assert.ok(requests.at(-1).recentErrors.some(item => item.code === 'CHECK_REPORT_UNAVAILABLE'))
  assert.equal(readFileSync(recheck.report, 'utf8'), '{ broken')
  await until('核对后可确认完成', () => evaluate("Boolean(document.querySelector('[data-action=finish]:not(:disabled)'))"))
  await click('finish')
  await until('新复验通过且完成', () => f.onDisk(target.id).state === 'completed' && evaluate("!document.getElementById('create').disabled"))
  const finalId = f.onDisk(target.id).lastRealTest.id
  await click('tab', '[data-tab="overview"]')
  assert.ok(await evaluate(`document.querySelector('.operation.success[data-check="${finalId}"]')?.textContent.includes('完成前复验')`))
  assert.ok(await evaluate("!document.querySelector('.overview').textContent.includes('非本次')"))
  t.diagnostic('按验收 ID 区分复验与旧报告，复验时已展开输出不被刷新打断，关窗仅恢复执行详情的展开选择，复验通过后显示本次结果')
  await evaluate("document.getElementById('filter').value='all';document.getElementById('filter').dispatchEvent(new Event('change'));true")
  t.diagnostic(`复验 ${recheck.id} 关窗重开仍在运行，强杀后台后重连 PID ${daemon.pid}；坏报告独立显示，核对后复测并完成 ${target.id}`)

  await click('create')
  await fill({ executor: 'model', title: '核对中断后继续', criteria: '中断后提供核对记录再继续' }); await submit()
  await until('模型请求保持中', () => held)
  const interrupted = (await f.run('list')).find(item => item.title === '核对中断后继续')
  await click('pause')
  await until('暂停显示', () => evaluate("document.querySelector('.badge')?.textContent==='已暂停'"))
  await click('resume')
  await until('核对表单', () => evaluate("document.getElementById('dialog').open && document.getElementById('dialog-title').textContent==='核对中断后继续' && Boolean(document.getElementById('form').elements.text)"))
  await capture('m4-recovery')
  await fill({ text: '已核对请求未产生文件修改，可以继续生成正文。' }); await submit()
  await until('核对后完成', () => f.onDisk(interrupted.id).state === 'completed')
  assert.ok(requests.at(-1).recentErrors.some(error => error.action === 'reconciled'))

  await cdp('Emulation.setDeviceMetricsOverride', { width: 780, height: 700, deviceScaleFactor: 1, mobile: false })
  await click('refresh')
  assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'), '桌面窄窗口出现横向溢出')
  await capture('m4-narrow')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 760, deviceScaleFactor: 1, mobile: false })
  assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'), '390px 布局横向溢出')
  await capture('m4-mobile')
  await cdp('Emulation.clearDeviceMetricsOverride')

  async function checkPlan() {
    async function panelClick(action, suffix) {
      const selector = '#plan-panel [data-action="' + action + '"]' + suffix
      await evaluate(`(() => {
        const button = document.querySelector(${JSON.stringify(selector)})
        if (!button?.checkVisibility() || button.disabled) throw new Error('计划面板按钮不可用：' + ${JSON.stringify(selector)})
        button.click()
        return true
      })()`)
    }
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1360, height: 880, deviceScaleFactor: 1, mobile: false })
    await click('new')
    await until('新对话的计划入口', () => evaluate("document.activeElement.id==='prompt' && !!document.querySelector('[data-action=plan-mode][data-mode=plan]')"))
    await click('plan-mode', '[data-mode="plan"]')
    await click('options')
    await fill({ rounds: '1', contextTokens: '244000' })
    assert.equal(await evaluate("document.getElementById('form').elements.project.value"), '')
    await capture('plan-options')
    await submit()
    await compose(planQuestion); await enter()
    await until('第一项等待中，第二项尚未执行', () => originalTask && evaluate(
      "document.getElementById('plan-panel')?.checkVisibility() && document.querySelectorAll('#plan-panel .task-row[data-state=running]').length===1 && !!document.querySelector('#plan-panel .task-row[data-state=pending]')"))
    const id = planRequests[0].goalId
    const started = f.onDisk(id)
    assert.equal(started.executor, 'model')
    assert.equal(started.rounds, 1)
    assert.equal(started.contextTokens, 244000)
    assert.deepEqual(planRequests.map(input => input.plan.stage), ['planning', 'planning', 'executing'])
    assert.notEqual(planRequests[0].session.id, planRequests[1].session.id)
    const [first, second] = started.plan.tasks
    assert.equal(planRequests[2].plan.task.id, first.id)
    await capture('plan-running')
    // Keep the first response pending while editing both the queued and the running task.
    for (const index of [1, 0]) {
      const task = started.plan.tasks[index]
      if (index === 1) await panelClick('edit-task', '[data-task="' + task.id + '"]')
      else {
        await cdp('Emulation.setDeviceMetricsOverride', { width: 760, height: 600, deviceScaleFactor: 1, mobile: false })
        await until('计划收起后可以直接修改当前任务', () => evaluate('document.getElementById("edit-current").checkVisibility() && !document.getElementById("plan-panel").checkVisibility()'))
        await capture('plan-active-compact')
        await click('edit-current')
      }
      assert.equal(await evaluate("document.getElementById('form').elements.title.value"), task.title)
      await fill(planEdits[index])
      if (index === 0) await capture('plan-edit')
      await submit()
      if (index === 0) await cdp('Emulation.setDeviceMetricsOverride', { width: 1360, height: 880, deviceScaleFactor: 1, mobile: false })
      await until('任务修改写入面板', () => evaluate(`document.querySelector('#plan-panel .task-row[data-task="${task.id}"]')?.textContent.includes(${JSON.stringify(planEdits[index].title)})`))
    }
    await until('新要求生效并进入第二个子任务', () => discountTask && evaluate(
      `!!document.querySelector('#plan-panel .task-row[data-task="${second.id}"][data-state=running]')`))
    reply(originalTask, progress('done', '过期结果', '过期小计 99 元'))
    assert.equal(planRequests[3].plan.task.description, planEdits[0].description)
    assert.equal(planRequests[5].plan.task.description, planEdits[1].description)
    assert.equal(planRequests[5].plan.tasks[0].result, '三件商品的小计为 **75 元**。')
    assert.notEqual(planRequests[3].session.id, planRequests[4].session.id)
    await click('guards')
    await fill({ rounds: '2', contextTokens: '120000' })
    await capture('plan-guards')
    await submit()
    const guarded = f.onDisk(id)
    assert.equal(guarded.rounds, 2)
    assert.equal(guarded.contextTokens, 120000)
    reply(discountTask, progress('working', '按 75 元的八折计算实付。'))
    await until('主会话汇总两个子任务', () => evaluate(
      "!!document.querySelector('.badge.completed') && document.querySelectorAll('#plan-panel .task-row[data-state=done]').length===2 && main.textContent.includes('打八折后支付')"))
    const done = f.onDisk(id)
    assert.equal(done.plan.stage, 'done')
    assert.deepEqual(done.plan.tasks.map(task => task.title), planEdits.map(edit => edit.title))
    assert.equal(planRequests.length, 8)
    assert.equal(planRequests[5].session.id, planRequests[6].session.id, '修改轮数后第二个子任务在同段完成两轮')
    assert.equal(planRequests[7].plan.stage, 'summarizing')
    assert.deepEqual(planRequests[7].plan.tasks.map(task => task.description), planEdits.map(edit => edit.description))
    assert.doesNotMatch(JSON.stringify(done.checkpoints), /过期小计/)
    await compose('保留这条结算追问')
    const visibleStages = () => evaluate("[...main.querySelectorAll('.session:not([hidden])')].map(section=>section.dataset.stage)")
    await panelClick('scope', '[data-scope="' + second.id + '"]')
    assert.deepEqual(await visibleStages(), ['executing'])
    assert.equal(await evaluate("main.querySelector('.session:not([hidden])').dataset.task"), second.id)
    await capture('plan-child')
    await press('f', ctrl)
    assert.equal(await findText('打八折后支付'), '无匹配')
    await panelClick('scope', '[data-scope="main"]')
    assert.deepEqual(await visibleStages(), ['planning', 'planning', 'summarizing'])
    assert.equal(await evaluate("document.getElementById('find-count').textContent"), '1 / 1')
    await click('find-close')
    await capture('plan-main')
    await panelClick('scope', '[data-scope="all"]')
    assert.deepEqual(await visibleStages(), ['planning', 'planning', 'executing', 'executing', 'executing', 'summarizing'])
    const branch = '[data-scope="' + first.id + '"]'
    const session = '[data-session="' + planRequests[4].session.id + '"]'
    const visibleLink = () => evaluate(`!!document.querySelector('#plan-panel .session-link${session}')?.checkVisibility()`)
    assert.equal(await visibleLink(), false)
    await click('toggle-session', session)
    assert.ok(await evaluate(`main.querySelector('.session-toggle${session}').getAttribute('aria-expanded')==='false'`))
    await panelClick('toggle-branch', branch)
    assert.equal(await visibleLink(), true)
    await panelClick('jump-session', session)
    await until('从计划目录展开并定位对应正文', () => evaluate(`(() => {
      const anchor = main.querySelector('.session-toggle${session}')
      const bounds = anchor.getBoundingClientRect(), viewport = main.getBoundingClientRect()
      return anchor.getAttribute('aria-expanded')==='true' && bounds.top>=viewport.top && bounds.bottom<=viewport.bottom &&
        anchor.closest('.session').innerText.includes('三件商品的小计')
    })()`))
    assert.equal(await evaluate("document.getElementById('prompt').value"), '保留这条结算追问')
    assert.equal(await evaluate("document.querySelectorAll('.handoff').length"), 5)
    await capture('plan-history')
    await panelClick('toggle-branch', branch)
    assert.equal(await visibleLink(), false)
    // Shrink and open immediately, before Chromium necessarily delivers the media query event.
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1179, height: 760, deviceScaleFactor: 1, mobile: false })
    await click('plan-panel')
    await until('跨过停靠宽度即可打开抽屉', () => evaluate("document.querySelector('#plan-drawer[open] #plan-panel')?.checkVisibility()"))
    await press('Escape')
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1180, height: 760, deviceScaleFactor: 1, mobile: false })
    await until('回到宽屏后任务计划恢复停靠', () => evaluate("document.querySelector('.surface.has-panel #plan-panel')?.checkVisibility()"))
    await cdp('Emulation.setDeviceMetricsOverride', { width: 760, height: 600, deviceScaleFactor: 1, mobile: false })
    await until('窄屏可展开计划', () => evaluate("document.querySelector('[data-action=plan-panel]')?.checkVisibility()"))
    await click('plan-panel')
    await until('窄屏计划抽屉可用', () => evaluate("document.querySelector('#plan-drawer[open] #plan-panel')?.checkVisibility()"))
    assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth && document.getElementById('plan-drawer').scrollWidth<=document.getElementById('plan-drawer').clientWidth"))
    await capture('plan-compact')
    await press('Escape')
    await until('Esc 关闭计划抽屉', () => evaluate("!document.querySelector('#plan-drawer[open]')"))
    assert.equal(await evaluate("document.getElementById('prompt').value"), '保留这条结算追问')
    await cdp('Emulation.clearDeviceMetricsOverride')
    assert.equal(planRequests.length, 8, '切换计划、折叠和跳转仅浏览历史')
    t.diagnostic('计划对话 ' + id + ' 主会话跨段规划，两项顺序执行；修改当前和待执行要求、调整在线守护、主子单独查看、跳转与窄窗口通过')
  }

  async function checkFeedback() {
    const before = requests.length
    const file = join(f.home, 'feedback.json')
    await click('feedback')
    await until('反馈设置就绪', () => evaluate("!!document.querySelector('#feedback-dialog[open] #feedback-toggle:enabled')"))
    assert.ok(await evaluate("!document.getElementById('feedback-toggle').checked && document.getElementById('feedback-signals').hidden && !document.getElementById('feedback-preview').checkVisibility()"))
    assert.equal(existsSync(file), false)
    await evaluate("document.getElementById('feedback-toggle').click();true")
    await until('本机分析开关生效', () => evaluate("document.getElementById('feedback-preview').checkVisibility() && !document.getElementById('feedback-toggle').disabled"))
    assert.equal(await evaluate("document.getElementById('feedback-topic').value"), 'tasks')
    assert.equal(await evaluate("document.getElementById('feedback-signals').checkVisibility()"), !packaged)
    const signals = await evaluate("document.getElementById('feedback-signals').textContent")
    if (packaged) assert.equal(signals, '')
    else assert.match(signals, /已安排子任务/)
    await evaluate("document.getElementById('feedback-preview').click();true")
    const draft = await evaluate("[...document.querySelectorAll('#feedback-draft:not([hidden]) #feedback-title, #feedback-draft:not([hidden]) #feedback-body')].map(el=>el.textContent)")
    assert.deepEqual(draft, ['让子任务的分配和调整更直观', '建议在主会话中标出各子任务的目标和前置条件。调整分工时，突出受影响的后续步骤，方便核对执行顺序。'])
    await capture(packaged ? 'feedback-portable' : 'feedback-dev')
    await evaluate("document.getElementById('feedback-back').click();true")
    assert.ok(await evaluate("document.getElementById('feedback-draft').hidden && document.activeElement.id==='feedback-topic'"))
    await evaluate("document.getElementById('feedback-toggle').click();true")
    await until('撤销本机状态分析', () => evaluate("!!document.querySelector('#feedback-toggle:enabled:not(:checked)') && document.getElementById('feedback-signals').hidden && !document.getElementById('feedback-preview').checkVisibility()"))
    await evaluate("document.getElementById('feedback-close').click();true")
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { enabled: false })
    assert.equal(requests.length, before)
    t.diagnostic('改进建议默认关闭，本机开关、固定子任务模板预览、返回后取消通过。' + (packaged ? '便携版隐藏状态概览' : '开发版显示本机状态概览'))
  }

  async function checkToolCommands() {
    const selectedCommands = () => evaluate(
      "[document.querySelector('[name=installDeps]').checked, document.querySelector('[name=buildProject]').checked, document.querySelector('[name=toolCommands]').value]")
    const openDraft = async () => {
      await click('new')
      await until('新对话可配置工具', draftReady)
      await click('options')
      await fill({ project: repo })
      assert.deepEqual(await selectedCommands(), [false, false, ''])
    }
    const togglePresets = () => evaluate("document.querySelector('[name=installDeps]').click();document.querySelector('[name=buildProject]').click();true")
    await click('create')
    await fill({ project: repo, test: JSON.stringify(typeCommand), toolCommands: 'node verify.mjs' })
    await togglePresets()
    await fill({ project: bulkRepo })
    assert.deepEqual(await selectedCommands(), [false, false, ''])
    assert.deepEqual(JSON.parse(await evaluate("document.getElementById('form').elements.test.value")), ['npm', 'test'])
    await click('cancel')
    await openDraft()
    await skipQualityReview()
    await evaluate("document.querySelector('#tool-options summary').click();true")
    await togglePresets()
    await fill({ test: 'node verify.mjs', rounds: '1', toolCommands: JSON.stringify(typeCommand) })
    await evaluate("document.getElementById('tool-options').scrollIntoView({block:'center'});true")
    await capture('tool-options')
    await submit()
    await compose(toolTask); await enter()
    await until('工具命令失败后通过独立验收', () => evaluate("!!document.querySelector('.badge.review') && main.innerText.includes('TS2322')"))
    const id = requests.find(input => input.title === toolTask).goalId
    const saved = f.onDisk(id)
    assert.equal(saved.session.number, 2)
    assert.equal(saved.lastRealTest.exitCode, 0)
    assert.ok(await evaluate('main.querySelector(".handoff").textContent.includes("TS2322 cart.mjs:1:14")'))
    await openDraft()
    await click('cancel')
    await switchChat(id)
    await click('options')
    assert.ok(await evaluate("document.getElementById('tool-options').open"))
    assert.deepEqual(await selectedCommands(), [true, true, JSON.stringify(typeCommand)])
    await togglePresets()
    await fill({ toolCommands: '' })
    await submit()
    assert.deepEqual(f.onDisk(id).toolCommands, [])
    await click('options')
    await togglePresets()
    await f.run('commands', id, '--allow-command', JSON.stringify(typeCommand))
    await evaluate("document.getElementById('form').requestSubmit();true")
    await until('保护来自 CLI 的新授权', () => evaluate("document.getElementById('form-error').textContent.includes('终端权限已变化')"))
    assert.deepEqual(f.onDisk(id).toolCommands, [typeCommand])
    await click('cancel')
    await f.run('commands', id, '--clear')
    await click('tab', '[data-tab="checks"]')
    await until('工具命令和自动验收分列', () => evaluate("document.getElementById('check-choice')?.options.length===2 && document.getElementById('check-output')?.textContent.includes('复验测试命令通过')"))
    const { checks } = await f.run('checks', id)
    assert.equal(checks.find(item => item.purpose === 'model').id, saved.lastRealTest.id)
    assert.ok(await evaluate("document.querySelector('[data-check-detail]').textContent.includes('自动验收')"))
    await chooseCheck(checks.find(item => item.purpose === 'tool').id)
    await cdp('Emulation.setDeviceMetricsOverride', { width: 760, height: 700, deviceScaleFactor: 1, mobile: false })
    const detail = await evaluate("document.querySelector('[data-check-detail]').innerText")
    for (const text of ['工具命令', '类型 检查.mjs', 'cart.mjs:1:14', 'TS2322']) assert.ok(detail.includes(text), detail)
    assert.ok(await evaluate('main.scrollWidth<=main.clientWidth'))
    await capture('tool-diagnostics')
    await cdp('Emulation.clearDeviceMetricsOverride')
    assert.equal(requests.filter(input => input.goalId === id).length, 2)
    t.diagnostic('工具命令输出模拟编译错误，跨段收到诊断。独立验收成功，后续草稿无额外权限，撤回后仍可查看工具报告和错误行列')
  }

  async function checkQualityReview() {
    const project = join(f.home, '运费核算')
    const path = 'src/shipping/standard-warehouse-shipping-cost-in-cents.mjs'
    const source = 'export function shippingCents(grams) { return 600 + Math.floor(Math.max(0, grams - 1000) / 500) * 200 }\n'
    const issue = { verdict: 'revise', scenario: '一个包裹重 1001 克', expected: '800 分', actual: '600 分',
      impact: '结算入口 checkout.mjs 会少收首段续重的 200 分。', paths: [path] }
    const passed = { ...issue, verdict: 'pass', actual: '800 分', impact: '结算金额已计入首段续重。' }
    const review = finding => ({ ...progress('done', '复核续重边界', finding.impact), review: finding,
      evidence: '核对了共享计价函数、结算入口和订单测试。' })
    mkdirSync(project)
    writeFileSync(join(project, 'checkout.mjs'), `import { shippingCents } from './${path}'\nexport const total = grams => 100 + shippingCents(grams)\n`)
    writeFileSync(join(project, 'check.mjs'), [
      "import { existsSync } from 'node:fs'",
      "import { total } from './checkout.mjs'",
      'if (total(1500) !== 900) process.exit(1)',
      "if (existsSync('boundary.mjs')) await import('./boundary.mjs')",
      "console.log('订单运费验收通过')", ''
    ].join('\n'))
    commitProject(project)

    await click('new')
    await until('新对话可设置交付前复核', draftReady)
    await click('options')
    await fill({ project, test: 'node check.mjs', rounds: '1' })
    assert.ok(await evaluate("document.querySelector('[name=qualityReview]:checked')?.checkVisibility()"))
    await capture('quality-options')
    await submit()
    await compose(qualityTask); await enter()
    const coding = await until('新代码对话进入实现阶段', () => qualityRequests[0])
    assert.equal(coding.input.quality.stage, 'coding')
    reply(coding.res, { ...progress('done', '新增共享运费函数', '已接入订单结算。'),
      edits: [{ path, beforeSha256: null, text: source }] })

    const first = await until('初验通过后开始独立复核', () => qualityRequests[1])
    assert.equal(first.input.quality.stage, 'reviewing')
    assert.equal(first.input.lastRealTest.passed, true)
    assert.equal(first.input.lastProgress, null)
    assert.deepEqual(first.input.recentProgress, [])
    const changes = first.input.quality.changes
    assert.deepEqual(changes.files, [path])
    assert.match(changes.diff, /Math\.floor/)
    assert.ok(changes.references.some(hit => hit.path === 'checkout.mjs' && hit.line === 2))
    await until('等待独立复核时尚不可确认完成', () => evaluate(
      "document.body.innerText.includes('独立复核中') && !document.querySelector('[data-action=finish]')"))
    reply(first.res, review(issue))
    const repair = await until('反例交回修复', () => qualityRequests[2])
    assert.equal(repair.input.quality.stage, 'repairing')
    assert.deepEqual(repair.input.quality.issue, issue)
    await until('修复时保留反例报告', () => evaluate(
      "document.body.innerText.includes('修复中') && !!main.querySelector('.quality-report[data-verdict=revise]')"))
    const report = await evaluate(`(() => {
      const el = main.querySelector('.quality-report[data-verdict=revise]')
      el.scrollIntoView({block:'center'})
      return { visible: el.innerText, full: el.textContent }
    })()`)
    for (const text of [issue.scenario, issue.expected, issue.actual]) assert.ok(report.visible.includes(text), report.visible)
    assert.ok(report.full.includes(path))
    await capture('quality-revise')
    await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 830, deviceScaleFactor: 1, mobile: false })
    assert.ok(await evaluate(`(() => {
      const el = main.querySelector('.quality-report[data-verdict=revise]')
      el.scrollIntoView({block:'center'})
      return el.scrollWidth <= el.clientWidth && main.scrollWidth <= main.clientWidth && document.documentElement.scrollWidth <= innerWidth
    })()`))
    await capture('quality-narrow')
    await cdp('Emulation.clearDeviceMetricsOverride')

    const checkSource = readFileSync(join(project, 'check.mjs'), 'utf8')
    const imports = "import { total } from './checkout.mjs'\nimport assert from 'node:assert/strict'\n"
    const regression = 'assert.equal(total(1001), 900) // 1000 < 1001 && 1001 <= 1500'
    const firstWeight = 'if (total(1000) !== 700) process.exit(1)\n'
    reply(repair.res, { ...progress('working', '补首重和续重边界，复现 1001 克少收运费'), runTest: true,
      readFiles: [path, 'check.mjs', 'boundary.mjs'], edits: [
        { path: 'check.mjs', beforeSha256: createHash('sha256').update(checkSource).digest('hex'), text: checkSource + firstWeight },
        { path: 'boundary.mjs', beforeSha256: null, text: imports + regression + '\n' }
      ] })
    const failing = await until('补测复现少收 200 分', () => qualityRequests[3])
    assert.equal(failing.input.lastRealTest.exitCode, 1)
    assert.match(failing.input.lastRealTest.output, /700 !== 900/)
    const file = failing.input.code.contents.find(item => item.path === path)
    const checkFile = failing.input.code.contents.find(item => item.path === 'check.mjs')
    const boundaryFile = failing.input.code.contents.find(item => item.path === 'boundary.mjs')
    const cases = 'for (const [grams, amount] of [[1000, 700], [1001, 900]]) assert.equal(total(grams), amount)\n'
    reply(failing.res, { ...progress('done', '修正续重取整，边界用例移入单独文件', '已按每开始 500 克收费。'),
      edits: [{ path, beforeSha256: file.sha256, replacements: [{ before: 'Math.floor', after: 'Math.ceil' }] },
        { path: 'check.mjs', beforeSha256: checkFile.sha256, text: checkSource },
        { path: 'boundary.mjs', beforeSha256: boundaryFile.sha256, text: imports + cases }] })
    const second = await until('修复后启动新一轮独立复核', () => qualityRequests[4])
    assert.equal(second.input.quality.stage, 'reviewing')
    assert.equal(second.input.lastRealTest.passed, true)
    assert.equal(second.input.quality.failedTest.id, failing.input.lastRealTest.id)
    assert.deepEqual(second.input.quality.failedTest.restoredFiles, ['check.mjs'])
    assert.deepEqual(second.input.quality.failedTest.removedLines, [{ path: 'boundary.mjs', line: 3, text: regression }])
    assert.ok(second.input.quality.changes.diff.includes(cases.trim()))
    assert.notEqual(second.input.lastRealTest.id, first.input.lastRealTest.id)
    assert.match(second.input.quality.changes.diff, /Math\.ceil/)
    reply(second.res, review({ ...passed, paths: [path, 'boundary.mjs'], impact: '结算金额已计入首段续重，boundary.mjs 保留了 1001 克用例。' }))
    await until('复核通过后等待人工审查', () => evaluate(
      "!!main.querySelector('.quality-report[data-verdict=pass]') && !!document.querySelector('.badge.review') && !!document.querySelector('[data-action=finish]:enabled')"))
    assert.equal(new Set(qualityRequests.map(item => item.input.session.id)).size, 5)
    assert.equal(await evaluate('main.querySelectorAll(".quality-report").length'), 2)
    assert.deepEqual(await evaluate("[...main.querySelectorAll('.session-title')].map(title => title.textContent)"),
      ['会话 1', '会话 2 · 复核', '会话 3 · 修复', '会话 4 · 修复', '会话 5 · 复核'])
    const card = "main.querySelector('.quality-report[data-verdict=pass]')"
    const removed = card + ".querySelector('.missing-files')"
    assert.match(await evaluate(removed + '.innerText'), /修复时修改的文件.*check\.mjs/)
    const withdrawn = card + ".querySelector('[data-detail^=removed-]')"
    const expected = 'boundary.mjs:3　' + regression
    assert.equal(await evaluate(withdrawn + '.open'), false)
    await evaluate(withdrawn + ".querySelector('summary').click();true")
    assert.equal(await evaluate(withdrawn + ".querySelector('.prose').textContent"), expected)
    await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 830, deviceScaleFactor: 1, mobile: false })
    await evaluate(withdrawn + ".scrollIntoView({block:'center'});true")
    assert.ok(await evaluate(withdrawn + '.scrollWidth <= ' + withdrawn + '.clientWidth'))
    assert.ok(await evaluate(removed + '.scrollWidth <= ' + removed + '.clientWidth && main.scrollWidth <= main.clientWidth'))
    await capture('quality-restored-narrow')
    await cdp('Emulation.clearDeviceMetricsOverride')
    await evaluate(`${card}.querySelector('[data-detail^=refs-] summary').click(); ${card}.scrollIntoView({block:'center'}); true`)
    assert.match(await evaluate(`${card}.innerText`), /checkout.mjs:2/)
    await capture('quality-pass')
    const history = [[failing.input.lastRealTest.id, '700 !== 900'], [second.input.lastRealTest.id, '订单运费验收通过']]
    for (const [checkId, expected] of history) {
      await evaluate(`${card}.querySelector('[data-check="${checkId}"]').click(); true`)
      await until('从复核结论查看对应验收输出', () => evaluate(
        `document.querySelector('[data-check-detail]')?.dataset.checkDetail === '${checkId}' && document.getElementById('check-output').textContent.includes('${expected}')`))
      await click('tab', '[data-tab="overview"]')
    }
    await click('finish')
    const id = coding.input.goalId
    await until('独立复核完成前复验', () => f.onDisk(id).state === 'completed' && evaluate("!document.getElementById('create').disabled"))
    assert.equal(f.onDisk(id).lastRealTest.purpose, 'finish')
    assert.deepEqual((await f.run('checks', id)).checks.map(check => check.exitCode), [0, 0, 1, 0])
    assert.equal(existsSync(join(project, path)), false)
    await closeWindow()
    await launch()
    await until('重开窗口可查看已完成的复核', () => evaluate(`main.dataset.goal === '${id}' && !!${card}`))
    assert.match(await evaluate(removed + '.innerText'), /修复时修改的文件.*check\.mjs/)
    assert.equal(await evaluate(withdrawn + ".querySelector('.prose').textContent"), expected)
    assert.deepEqual(await evaluate(`[...${card}.querySelectorAll('[data-check]')].map(link => link.dataset.check)`), history.map(([id]) => id))
    assert.equal(qualityRequests.length, 5)
    t.diagnostic('独立复核跨段查到运费反例，补测失败后修复、再验收、再审和完成前复验通过。重开保留失败和通过记录，长路径在窄屏可读')
  }

  async function checkTaskEvidence() {
    const project = join(f.home, '任务执行证据')
    const path = 'src/pricing/standard-price-in-cents.mjs'
    const source = 'export const priceCents = 1250\n'
    const fixed = source.replace('1250', '1500')
    const note = '保留每件 1500 分，并通过结算入口核对两件与零件的金额。'
    const instructions = '所有金额用整数分。保留 check.mjs 和 checkout.mjs 的接口。\n'
    const assignments = [
      { title: '修正单价', description: '将单价改为 1500 分，通过结算入口核对两件应收 3000 分。保留 check.mjs 和公开接口。' },
      { title: '补充零件数回归', description: '新增 boundary.mjs，引用 checkout.mjs 的 total，核对零件合计为 0。保留 src/pricing/standard-price-in-cents.mjs 和原来的两件测试。' }
    ]
    const tool = ['node', 'check.mjs', '--first-task']
    const heldTool = [...tool, '--hold']
    const regression = "import assert from 'node:assert/strict'\nimport { total } from './checkout.mjs'\nassert.equal(total(0), 0)\n"
    mkdirSync(join(project, 'src', 'pricing'), { recursive: true })
    writeFileSync(join(project, '.gitignore'), 'hold.pid\n')
    writeFileSync(join(project, 'AGENTS.md'), instructions)
    writeFileSync(join(project, path), source)
    writeFileSync(join(project, 'checkout.mjs'), "import { priceCents } from './" + path + "'\nexport const total = count => priceCents * count\n")
    writeFileSync(join(project, 'check.mjs'), [
      "import assert from 'node:assert/strict'",
      "import { existsSync, writeFileSync } from 'node:fs'",
      "import { total } from './checkout.mjs'",
      'assert.equal(total(2), 3000)',
      "if (existsSync('boundary.mjs')) await import('./boundary.mjs')",
      "if (process.argv.includes('--hold')) {",
      "  writeFileSync('hold.pid', String(process.pid))",
      "  console.log('首任务工具等待暂停 3000 分')",
      "  setInterval(() => {}, 1000)",
      "} else {",
      "  console.log(process.argv.includes('--first-task') ? '首任务工具通过 3000 分' : '项目金额及回归验收通过')",
      "}", ''
    ].join('\n'))
    commitProject(project)
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1360, height: 880, deviceScaleFactor: 1, mobile: false })
    await click('new')
    await until('任务证据的新对话入口', draftReady)
    await click('plan-mode', '[data-mode="plan"]')
    await click('options')
    await fill({ project, test: 'node check.mjs', rounds: '2' })
    await evaluate("document.querySelector('#tool-options summary').click();true")
    await fill({ toolCommands: JSON.stringify(tool) + '\n' + JSON.stringify(heldTool) })
    assert.equal(await evaluate("document.getElementById('form').elements.qualityReview.checked"), true)
    await submit()
    await compose(evidenceTask); await enter()
    const first = await until('规划任务请求到达', () => evidenceRequests[0])
    const id = first.input.goalId
    await until('可从对话记录补充要求', () => evaluate("!!main.querySelector('.task-info')"))
    await evaluate("main.querySelector('.task-info').open=true;true")
    await click('note')
    await fill({ text: note }); await submit()
    const planning = await until('最新补充进入规划', () => evidenceRequests[1])
    assert.deepEqual(planning.input.notes.map(item => item.text), [note])
    assert.equal(planning.input.code.contents.find(file => file.path === 'AGENTS.md').text, instructions)
    reply(first.res, progress('done', '旧规划已被新要求替代', 'STALE_EVIDENCE_PLAN'))
    reply(planning.res, { ...progress('done', '按两项安排实现与回归', 'AUTHOR_EVIDENCE_PLAN'), tasks: assignments })
    const baseline = await until('第一项检查当前实现', () => evidenceRequests[2])
    reply(baseline.res, { ...progress('working', '运行原有结算测试'), runTest: true, readFiles: [path] })
    const repair = await until('首任务收到失败报告', () => evidenceRequests[3])
    assert.equal(repair.input.lastRealTest.exitCode, 1)
    assert.match(repair.input.lastRealTest.output, /2500 !== 3000/)
    const failed = repair.input.lastRealTest
    const file = repair.input.code.contents.find(item => item.path === path)
    const taskId = repair.input.plan.task.id
    const details = '#plan-panel .task-row[data-task="' + taskId + '"] .task-details'
    reply(repair.res, { ...progress('working', '按单价修正并核对工具结果'), readFiles: [path], runCommand: heldTool,
      edits: [{ path, beforeSha256: file.sha256, replacements: [{ before: '1250', after: '1500' }] }] })
    const pidFile = join(repair.input.workspace.path, 'hold.pid')
    const heldPid = await until('已授权工具正在等待暂停', () => {
      if (!existsSync(pidFile) || f.onDisk(id).inFlight?.phase !== 'check') return false
      const pid = Number(readFileSync(pidFile, 'utf8'))
      return Number.isSafeInteger(pid) && pid > 0 && pid
    })
    process.kill(heldPid, 0)
    await click('pause')
    await until('工具暂停后保存实际中断报告', () => f.onDisk(id).state === 'paused' && f.onDisk(id).lastCommand?.reason === 'cancelled')
    const paused = f.onDisk(id)
    await waitForExit(heldPid)
    await waitForExit(paused.inFlight.workerPid)
    const cancelled = await f.run('check', id, paused.inFlight.id)
    assert.equal(cancelled.reason, 'cancelled')
    assert.equal(cancelled.passed, false)
    assert.deepEqual(cancelled.argv, heldTool)
    assert.equal(readFileSync(join(paused.workspace, path), 'utf8'), fixed)
    assert.equal(paused.checkpoints.length, 2)
    const oldDaemon = daemon.pid
    await f.stop()
    await until('任务工具暂停后后台离线', () => evaluate("document.getElementById('connection').textContent==='后台未连接'"))
    await click('connect')
    await until('重启后台保留暂停的目标', () => evaluate("document.getElementById('connection').textContent.includes('后台已连接') && document.querySelector('.badge.paused')"))
    daemon = await f.run('status')
    assert.notEqual(daemon.pid, oldDaemon)
    assert.equal(f.onDisk(id).lastCommand.id, cancelled.id)
    assert.equal(f.onDisk(id).inFlight.id, cancelled.id)
    assert.equal(evidenceRequests.length, 4)
    const checkedNote = '已核对暂停的首任务工具、单价修改和中断报告。继续运行首任务工具检查。'
    await f.run('resume', id, '--checked', checkedNote)
    const resumed = await until('核对恢复后继续首任务', () => evidenceRequests[4])
    assert.equal(resumed.input.lastCommand.id, cancelled.id)
    assert.equal(resumed.input.lastCommand.reason, 'cancelled')
    const recoveredCheck = resumed.input.plan.tasks.find(task => task.id === taskId).execution.checks.find(check => check.id === cancelled.id)
    assert.deepEqual([recoveredCheck.step, recoveredCheck.afterStep, recoveredCheck.reconciled], [null, 2, true])
    const reconciliation = f.onDisk(id).errors.find(error => error.action === 'reconciled' && error.check?.id === cancelled.id)
    assert.equal(reconciliation.task.id, taskId)
    assert.equal(reconciliation.task.revision, 0)
    assert.equal(reconciliation.task.description, assignments[0].description)
    const confirmedEdit = reconciliation.editStates.find(file => file.path === path)
    assert.equal(confirmedEdit.state, 'after')
    assert.equal(confirmedEdit.applied, true)
    assert.equal(confirmedEdit.written, true)
    const recoveredRecord = '[data-reconciled-check="' + cancelled.id + '"]'
    const recoveredDetails = recoveredRecord + ' details'
    await until('核对记录中可查看真实中断工具', () => evaluate(`document.querySelector(${JSON.stringify(recoveredRecord)})?.querySelector('.operation').textContent.includes('已中断')`))
    assert.equal(await evaluate(`document.querySelectorAll('.operation[data-tab="checks"][data-check="${cancelled.id}"]').length`), 1)
    assert.equal(await evaluate("document.querySelectorAll('.assistant-message').length"), paused.checkpoints.length)
    await evaluate(`document.querySelector(${JSON.stringify(recoveredDetails)}).querySelector('summary').click();true`)
    const frozen = await evaluate(`document.querySelector(${JSON.stringify(recoveredDetails)}).innerText`)
    assert.ok(frozen.includes(assignments[0].description) && frozen.includes('修订 0') && frozen.includes(repair.input.session.id))
    assert.ok(frozen.includes('文件核对') && frozen.includes('核对确认写入') && frozen.includes(path))
    await evaluate(`document.querySelector(${JSON.stringify(recoveredRecord)}).querySelector('.operation[data-check="${cancelled.id}"]').click();true`)
    await until('核对记录按 ID 打开原中断报告', () => evaluate(`document.querySelector('[data-check-detail]')?.dataset.checkDetail==='${cancelled.id}'`))
    assert.equal(await evaluate("document.getElementById('check-output').textContent"), cancelled.output.replaceAll('\r\n', '\n'))
    await click('tab', '[data-tab="overview"]')
    await evaluate(`document.querySelector(${JSON.stringify(recoveredRecord)}).scrollIntoView({block:'center'});true`)
    await capture('recovered-task')
    reply(resumed.res, { ...progress('working', '核对暂停报告后再次运行首任务工具'), readFiles: [path], runCommand: tool })
    const delivered = await until('首任务工具结果已保存', () => evidenceRequests[5])
    const passed = delivered.input.lastCommand
    assert.equal(passed.exitCode, 0)
    assert.match(passed.output, /首任务工具通过 3000 分/)
    reply(delivered.res, progress('done', '第一项已通过工具检查', 'AUTHOR_EVIDENCE_FIRST'))
    const second = await until('后续任务保留首任务要求与报告', () => evidenceRequests[6])
    assert.equal(delivered.input.plan.task.id, taskId)
    const firstTaskChecks = [failed.id, cancelled.id, passed.id]
    await until('面板显示两项任务', () => evaluate("document.querySelectorAll('#plan-panel .task-row').length===2"))
    if (!await evaluate("document.getElementById('plan-panel').checkVisibility()")) await click('plan-panel')
    await evaluate(`document.querySelector(${JSON.stringify(details)}).querySelector('summary').click();true`)
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(details)}).querySelector('.task-requirements').textContent`), assignments[0].description)
    assert.deepEqual(await evaluate(`[...document.querySelector(${JSON.stringify(details)}).querySelectorAll('.task-checks [data-check]')].map(button=>button.dataset.check)`), firstTaskChecks)
    const recoveredLabel = await evaluate(`document.querySelector(${JSON.stringify(details)}).querySelector('[data-check="${cancelled.id}"]').textContent`)
    assert.ok(recoveredLabel.includes('中断后核对') && !recoveredLabel.includes('null'))
    assert.match(await evaluate(`document.querySelector(${JSON.stringify(details)}).innerText`), /src\/pricing\/standard-price-in-cents\.mjs/)
    await evaluate(`(() => {
      const summary = document.querySelector(${JSON.stringify(details + ' > summary')})
      summary.dataset.focusProbe = 'before'
      summary.focus()
      return true
    })()`)
    reply(second.res, { ...progress('done', '增加零件数回归断言', 'AUTHOR_EVIDENCE_SECOND'),
      edits: [{ path: 'boundary.mjs', beforeSha256: null, text: regression }] })
    const summary = await until('第二项完成后仍可查看早期报告', () => evidenceRequests[7])
    assert.equal(summary.input.plan.stage, 'summarizing')
    assert.deepEqual(summary.input.plan.tasks[0].execution.checks.map(check => check.id), firstTaskChecks)
    await until('新回包重绘后保留任务标题焦点', () => evaluate(`document.activeElement.matches(${JSON.stringify(details + ' > summary')}) && !document.activeElement.dataset.focusProbe`))
    await evaluate(`(() => {
      const button = document.querySelector(${JSON.stringify(details)}).querySelector('[data-check="${passed.id}"]')
      button.dataset.focusProbe = 'before'
      button.focus()
      return true
    })()`)
    await click('refresh')
    await until('刷新保留指定报告按钮的焦点', () => evaluate(`document.activeElement.dataset.check === '${passed.id}' && !!document.activeElement.closest(${JSON.stringify(details)}) && !document.activeElement.dataset.focusProbe`))
    await until('刷新保留任务详情展开', () => evaluate(`document.querySelector(${JSON.stringify(details)})?.open`))
    for (const [checkId, text] of [[failed.id, '2500 !== 3000'], [cancelled.id, '首任务工具等待暂停'], [passed.id, '首任务工具通过 3000 分']]) {
      await evaluate(`document.querySelector(${JSON.stringify(details)}).querySelector('[data-check="${checkId}"]').click();true`)
      await until('任务面板打开该次真实命令报告', () => evaluate(`document.querySelector('[data-check-detail]')?.dataset.checkDetail==='${checkId}' && document.getElementById('check-output').textContent.includes(${JSON.stringify(text)})`))
      await click('tab', '[data-tab="overview"]')
    }
    const desktop = (await evaluate(`window.agent.state('${id}')`)).goal
    const persisted = f.onDisk(id).checkpoints[3].input
    const context = desktop.checkpoints[3].input.context
    assert.equal(context.noteCount, persisted.notes.length)
    assert.deepEqual(context.rules, ['AGENTS.md'])
    assert.deepEqual(context.toolCommands, persisted.code.toolCommands)
    assert.equal(context.partial, false)
    await evaluate("document.querySelector('.message-controls details[data-detail=\"3\"]').querySelector('summary').click();true")
    const received = await evaluate("document.querySelector('.message-controls details[data-detail=\"3\"]').innerText")
    for (const text of ['本轮任务要求', assignments[0].description, '已收到 1 条补充', note, '已读项目规则', 'AGENTS.md', '本轮可用命令', 'node check.mjs --first-task']) assert.ok(received.includes(text), received)
    await capture('task-context')
    reply(summary.res, progress('done', '汇总两项要求和实际记录', 'AUTHOR_EVIDENCE_SUMMARY'))
    const reviewer = await until('整体验收后开始独立复核', () => evidenceRequests[8])
    assert.doesNotMatch(JSON.stringify(reviewer.messages), /AUTHOR_EVIDENCE/)
    assert.equal(reviewer.input.lastRealTest.passed, true)
    const missingId = '00000000-0000-4000-8000-000000000000'
    const expectedDirectory = (await f.run('checks', id)).checks.sort((left, right) => right.id.localeCompare(left.id))
    reply(reviewer.res, { ...progress('working', '独立核对金额、原接口与命令报告目录'),
      readFiles: [path, 'checkout.mjs', 'boundary.mjs', 'check.mjs'], listChecks: true })
    const directory = await until('复核获得实现原文与命令报告目录', () => evidenceRequests[9])
    assert.equal(directory.input.code.contents.find(item => item.path === path).text, fixed)
    assert.equal(directory.input.code.checkHistory.totalChecks, expectedDirectory.length)
    assert.deepEqual(directory.input.code.checkHistory.checks.map(report => report.id), expectedDirectory.map(report => report.id))
    assert.ok(directory.input.code.checkHistory.checks.every(report => !Object.hasOwn(report, 'output') && report.id === report.id.toLowerCase()))
    const earlyFailure = directory.input.code.checkHistory.checks.find(report => report.purpose === 'model' && !report.passed)
    const earlyTool = directory.input.code.checkHistory.checks.find(report => report.purpose === 'tool' && report.passed)
    assert.equal(earlyFailure.id, failed.id)
    assert.equal(earlyTool.id, passed.id)
    const recoveredEntry = directory.input.code.checkHistory.checks.find(report => report.id === cancelled.id)
    assert.equal(recoveredEntry.execution.reconciled, true)
    assert.equal(recoveredEntry.execution.afterStep, 2)
    assert.equal(recoveredEntry.execution.sessionId, repair.input.session.id)
    assert.deepEqual(recoveredEntry.execution.task, { id: taskId, title: assignments[0].title, revision: 0 })
    reply(directory.res, { ...progress('working', '根据目录读取单价修正前后的报告，同时核对指定目录游标'),
      readChecks: [earlyFailure.id, earlyTool.id, recoveredEntry.id, missingId], listChecks: { before: missingId } })
    const audit = await until('复核跨轮次上限获得历史报告与目录错误', () => evidenceRequests[10])
    assert.equal(audit.input.guard.round, 1)
    assert.equal(audit.input.handoff.turns, 2)
    assert.notEqual(audit.input.session.id, directory.input.session.id)
    assert.deepEqual(audit.input.code.checks.map(report => report.id), [failed.id, passed.id, cancelled.id, missingId])
    assert.match(audit.input.code.checks[0].output, /2500 !== 3000/)
    assert.equal(audit.input.code.checks[1].output, passed.output)
    assert.equal(audit.input.code.checks[2].execution.reconciled, true)
    assert.equal(audit.input.code.checks[2].execution.sessionId, repair.input.session.id)
    assert.equal(audit.input.code.checks[2].execution.task.description, assignments[0].description)
    assert.equal(audit.input.code.checks[2].reason, 'cancelled')
    assert.equal(audit.input.code.checks[2].output, cancelled.output)
    assert.match(audit.input.code.checks[3].error, /命令报告不存在/)
    assert.equal(audit.input.code.checkHistory.before, missingId)
    assert.ok(audit.input.code.checkHistory.error)
    reply(audit.res, { ...progress('working', '早期报告已核对，目录游标无效，重新查询完整目录'),
      readChecks: [failed.id, passed.id, cancelled.id], listChecks: true })
    const verdict = await until('目录查询恢复并继续读取历史报告', () => evidenceRequests[11])
    assert.equal(verdict.input.guard.round, 2)
    assert.equal(verdict.input.session.id, audit.input.session.id)
    assert.deepEqual(verdict.input.code.checks.map(report => report.id), [failed.id, passed.id, cancelled.id])
    assert.equal(verdict.input.code.checks[0].output, failed.output)
    assert.equal(verdict.input.code.checks[1].output, passed.output)
    assert.equal(verdict.input.lastRealTest.id, reviewer.input.lastRealTest.id)
    assert.equal(verdict.input.lastCommand.id, passed.id)
    assert.deepEqual(verdict.input.code.checkHistory, directory.input.code.checkHistory)
    const directoryDetails = '.message-controls details[data-detail="7"]'
    const historyDetails = '.message-controls details[data-detail="8"]'
    const restoredDetails = '.message-controls details[data-detail="9"]'
    await until('执行详情保留实际读取的历史报告', () => evaluate(`document.querySelector(${JSON.stringify(historyDetails)})?.querySelectorAll('.history-report').length===4`))
    await evaluate(`document.querySelector(${JSON.stringify(historyDetails)}).open=true;true`)
    const desktopHistory = (await evaluate(`window.agent.state('${id}')`)).goal.checkpoints
    const readReports = desktopHistory[8].input.code.checks
    assert.deepEqual(readReports.map(report => report.id), [failed.id, passed.id, cancelled.id, missingId])
    assert.ok(readReports.every(report => !Object.hasOwn(report, 'output') && !Object.hasOwn(report, 'workspaceHash')))
    assert.deepEqual(readReports[2].execution.task, { id: taskId, title: assignments[0].title, revision: 0 })
    assert.equal(readReports[2].execution.task.description, undefined)
    assert.equal(readReports[2].execution.sessionId, repair.input.session.id)
    assert.deepEqual(await evaluate(`[...document.querySelector(${JSON.stringify(historyDetails)}).querySelectorAll('.history-report')].map(button=>button.dataset.check)`), [failed.id, passed.id, cancelled.id, missingId])
    assert.match(await evaluate(`document.querySelector(${JSON.stringify(historyDetails)}).textContent`), /读取失败.*命令报告不存在/)
    assert.ok(await evaluate(`!document.querySelector(${JSON.stringify(historyDetails)}).querySelector('.operation.success,.operation.failed')`))
    assert.equal(desktopHistory[8].input.code.checkHistory.error, audit.input.code.checkHistory.error)
    await until('执行详情保留本轮命令报告目录', () => evaluate(`document.querySelector(${JSON.stringify(directoryDetails)})?.querySelectorAll('.history-entry').length===${expectedDirectory.length}`))
    await evaluate(`document.querySelector(${JSON.stringify(directoryDetails)}).open=true;true`)
    assert.deepEqual(await evaluate(`[...document.querySelector(${JSON.stringify(directoryDetails)}).querySelectorAll('.history-entry')].map(button=>button.dataset.check)`), expectedDirectory.map(report => report.id))
    const directorySource = await evaluate(`document.querySelector(${JSON.stringify(directoryDetails)}).querySelector('.history-entry[data-check="${cancelled.id}"]').closest('.tool-result').parentElement.querySelector('.report-execution').textContent`)
    const readSource = await evaluate(`document.querySelector(${JSON.stringify(historyDetails)}).querySelector('.history-report[data-check="${cancelled.id}"]').closest('.tool-result').parentElement.querySelector('.report-execution').textContent`)
    for (const executionText of [directorySource, readSource]) assert.ok(executionText.includes(assignments[0].title) && executionText.includes('修订 0') && executionText.includes('中断后核对') && executionText.includes('计划周期') && executionText.includes(repair.input.session.id))
    const directoryText = await evaluate(`document.querySelector(${JSON.stringify(directoryDetails)}).querySelector('.check-history').textContent`)
    assert.ok(directoryText.includes('共 ' + expectedDirectory.length + ' 份') && directoryText.includes('本轮 ' + expectedDirectory.length + ' 份'))
    assert.ok(directoryText.includes('本页已到目录末尾'))
    const queryError = await evaluate(`document.querySelector(${JSON.stringify(historyDetails)}).querySelector('.check-history').textContent`)
    assert.ok(queryError.includes('命令报告目录查询失败') && queryError.includes(audit.input.code.checkHistory.error) && queryError.includes(missingId))
    assert.ok(await evaluate(`!document.querySelector(${JSON.stringify(directoryDetails)}).querySelector('.history-entry.success,.history-entry.failed')`))
    await click('refresh')
    await until('刷新保留历史报告执行详情展开', () => evaluate(`document.querySelector(${JSON.stringify(historyDetails)})?.open`))
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(directoryDetails)})?.open`), true)
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(recoveredDetails)})?.open`), true)
    for (const [checkId, text] of [[failed.id, '2500 !== 3000'], [cancelled.id, '首任务工具等待暂停'], [passed.id, '首任务工具通过 3000 分']]) {
      await evaluate(`document.querySelector(${JSON.stringify(directoryDetails)}).querySelector('.history-entry[data-check="${checkId}"]').click();true`)
      await until('目录条目按 ID 打开原报告', () => evaluate(`document.querySelector('[data-check-detail]')?.dataset.checkDetail==='${checkId}' && document.getElementById('check-output').textContent.includes(${JSON.stringify(text)})`))
      await click('tab', '[data-tab="overview"]')
    }
    await evaluate(`document.querySelector(${JSON.stringify(directoryDetails)}).querySelector('.check-history .preview-toggle[data-check="${failed.id}"]').click();true`)
    await until('报告目录可展开实际命令输出', () => evaluate(`document.querySelector(${JSON.stringify(directoryDetails)}).querySelector('.check-history .tool-preview:not([hidden])')?.textContent.includes('2500 !== 3000')`))
    await evaluate(`document.querySelector(${JSON.stringify(directoryDetails)}).querySelector('.check-history .preview-toggle[data-check="${failed.id}"]').click();true`)
    await evaluate(`document.querySelector(${JSON.stringify(directoryDetails)}).scrollIntoView({block:'center'});true`)
    await capture('report-directory')
    await evaluate(`document.querySelector(${JSON.stringify(historyDetails)}).querySelector('.preview-toggle[data-check="${failed.id}"]').click();true`)
    await until('历史报告读取可展开实际命令输出', () => evaluate(`document.querySelector(${JSON.stringify(historyDetails)}).querySelector('.tool-preview:not([hidden])')?.textContent.includes('2500 !== 3000')`))
    await evaluate(`document.querySelector(${JSON.stringify(historyDetails)}).querySelector('.preview-toggle[data-check="${failed.id}"]').click();true`)
    await evaluate(`document.querySelector(${JSON.stringify(historyDetails)}).querySelector('.history-report[data-check="${missingId}"]').click();true`)
    await until('不存在的历史报告链接显示读取错误', () => evaluate("document.getElementById('content').textContent.includes('找不到这次执行的报告')"))
    await click('tab', '[data-tab="overview"]')
    for (const [checkId, text] of [[failed.id, '2500 !== 3000'], [cancelled.id, '首任务工具等待暂停'], [passed.id, '首任务工具通过 3000 分']]) {
      await evaluate(`document.querySelector(${JSON.stringify(historyDetails)}).querySelector('.history-report[data-check="${checkId}"]').click();true`)
      await until('历史读取入口打开对应的完整命令报告', () => evaluate(`document.querySelector('[data-check-detail]')?.dataset.checkDetail==='${checkId}' && document.getElementById('check-output').textContent.includes(${JSON.stringify(text)})`))
      await click('tab', '[data-tab="overview"]')
    }
    await evaluate(`document.querySelector(${JSON.stringify(historyDetails)}).scrollIntoView({block:'center'});true`)
    await capture('history-reports')
    reply(verdict.res, { ...progress('done', '复核金额和零件数通过', '两件应收 3000 分，零件应收 0 分。'),
      review: { verdict: 'pass', scenario: '单价 1500 分的两件与零件订单', expected: '3000 分与 0 分', actual: '结算与边界测试通过。',
        impact: 'checkout.mjs 保留 total 接口，check.mjs 与 boundary.mjs 覆盖结算。', paths: [path, 'boundary.mjs'] } })
    await until('复核已通过并等待确认', () => evaluate("!!document.querySelector('.badge.review') && !!document.querySelector('[data-action=finish]:enabled')"))
    await until('恢复后的目录和历史读取记录共同显示', () => evaluate(`document.querySelector(${JSON.stringify(restoredDetails)})?.querySelectorAll('.history-entry').length===${expectedDirectory.length} && document.querySelector(${JSON.stringify(restoredDetails)})?.querySelectorAll('.history-report').length===3`))
    await evaluate(`document.querySelector(${JSON.stringify(restoredDetails)}).open=true;true`)
    assert.deepEqual(await evaluate(`[...document.querySelector(${JSON.stringify(restoredDetails)}).querySelectorAll('.history-entry')].map(button=>button.dataset.check)`), expectedDirectory.map(report => report.id))
    assert.ok(await evaluate(`!document.querySelector(${JSON.stringify(restoredDetails)}).querySelector('.check-history').textContent.includes('查询失败')`))
    assert.deepEqual(await evaluate(`[...document.querySelector(${JSON.stringify(details)}).querySelectorAll('.task-checks [data-check]')].map(button=>button.dataset.check)`), firstTaskChecks)
    await capture('task-evidence')
    await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 880, deviceScaleFactor: 1, mobile: false })
    await click('plan-panel')
    await until('窄屏任务详情可查看', () => evaluate("document.getElementById('plan-drawer').open && document.getElementById('plan-panel').checkVisibility()"))
    await evaluate("for(const detail of document.querySelectorAll('#plan-panel .task-details')) detail.open=true;true")
    assert.deepEqual(await evaluate("[...document.querySelectorAll('#plan-panel .task-requirements')].map(element=>element.textContent)"), assignments.map(task => task.description))
    assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('#plan-panel .task-details,#plan-panel .task-requirements,#plan-panel .task-checks')].every(element=>element.scrollWidth<=element.clientWidth)"))
    await capture('task-evidence-narrow')
    await evaluate(`document.querySelector(${JSON.stringify(details)}).querySelector('[data-check="${cancelled.id}"]').click();true`)
    await until('窄屏任务面板打开恢复报告', () => evaluate(`!document.getElementById('plan-drawer').open && document.querySelector('[data-check-detail]')?.dataset.checkDetail==='${cancelled.id}'`))
    await click('plan-panel')
    await until('恢复报告仍保留任务抽屉要求', () => evaluate("document.getElementById('plan-drawer').open"))
    await evaluate(`document.querySelector(${JSON.stringify(details)}).querySelector('[data-check="${failed.id}"]').click();true`)
    await until('窄屏任务报告关闭抽屉并定位真实失败', () => evaluate(`!document.getElementById('plan-drawer').open && document.querySelector('[data-check-detail]')?.dataset.checkDetail === '${failed.id}' && document.getElementById('check-output').textContent.includes('2500 !== 3000')`))
    await capture('task-evidence-report-narrow')
    await click('plan-panel')
    await until('报告视图可以重新打开任务抽屉', () => evaluate(`document.getElementById('plan-drawer').open && document.querySelector(${JSON.stringify(details)})?.open`))
    await press('Escape')
    await click('tab', '[data-tab="overview"]')
    await until('窄屏可查看历史报告执行详情', () => evaluate(`document.querySelector(${JSON.stringify(historyDetails)})?.open`))
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(recoveredDetails)})?.open`), true)
    assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth && [document.querySelector(${JSON.stringify(recoveredRecord)}), ...document.querySelector(${JSON.stringify(recoveredRecord)}).querySelectorAll('.operations,.tool-row,.message-controls,.operation')].every(element=>element.scrollWidth<=element.clientWidth)`))
    await evaluate(`document.querySelector(${JSON.stringify(recoveredRecord)}).scrollIntoView({block:'center'});true`)
    await capture('recovered-task-narrow')
    assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth && [...document.querySelector(${JSON.stringify(historyDetails)}).querySelectorAll('.operations,.tool-row,.history-report')].every(element=>element.scrollWidth<=element.clientWidth)`))
    await evaluate(`document.querySelector(${JSON.stringify(historyDetails)}).scrollIntoView({block:'center'});true`)
    await capture('history-reports-narrow')
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(restoredDetails)})?.open`), true)
    assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth && [...document.querySelector(${JSON.stringify(restoredDetails)}).querySelectorAll('.check-history,.operations,.tool-row,.history-entry')].every(element=>element.scrollWidth<=element.clientWidth)`))
    await evaluate(`document.querySelector(${JSON.stringify(restoredDetails)}).scrollIntoView({block:'center'});true`)
    await capture('report-directory-narrow')
    await evaluate(`document.querySelector(${JSON.stringify(restoredDetails)}).querySelector('.history-entry[data-check="${failed.id}"]').click();true`)
    await until('窄屏目录条目按 ID 打开原失败报告', () => evaluate(`document.querySelector('[data-check-detail]')?.dataset.checkDetail==='${failed.id}' && document.getElementById('check-output').textContent.includes('2500 !== 3000')`))
    await click('tab', '[data-tab="overview"]')
    await evaluate(`document.querySelector(${JSON.stringify(historyDetails)}).querySelector('.history-report[data-check="${passed.id}"]').click();true`)
    await until('窄屏历史读取链接按 ID 打开工具报告', () => evaluate(`document.querySelector('[data-check-detail]')?.dataset.checkDetail==='${passed.id}' && document.getElementById('check-output').textContent.includes('首任务工具通过 3000 分')`))
    await cdp('Emulation.clearDeviceMetricsOverride')
    await click('finish')
    await until('任务证据流程完成前复验', () => f.onDisk(id).state === 'completed')
    await closeWindow(); await launch()
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1360, height: 880, deviceScaleFactor: 1, mobile: false })
    await until('重开保留完整任务和报告', () => evaluate(`main.dataset.goal==='${id}' && document.querySelector(${JSON.stringify(details)})?.open`))
    assert.deepEqual(await evaluate(`[...document.querySelector(${JSON.stringify(details)}).querySelectorAll('.task-checks [data-check]')].map(button=>button.dataset.check)`), firstTaskChecks)
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(recoveredDetails)})?.open`), true)
    assert.ok((await evaluate(`document.querySelector(${JSON.stringify(recoveredDetails)}).innerText`)).includes(assignments[0].description))
    assert.equal(await evaluate(`document.querySelectorAll('.operation[data-tab="checks"][data-check="${cancelled.id}"]:not(.history-entry):not(.history-report)').length`), 1)
    assert.ok((await evaluate(`document.querySelector(${JSON.stringify(details)}).querySelector('[data-check="${cancelled.id}"]').textContent`)).includes('中断后核对'))
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(historyDetails)})?.open`), true)
    assert.deepEqual(await evaluate(`[...document.querySelector(${JSON.stringify(historyDetails)}).querySelectorAll('.history-report')].map(button=>button.dataset.check)`), [failed.id, passed.id, cancelled.id, missingId])
    for (const selector of [directoryDetails, restoredDetails]) {
      assert.equal(await evaluate(`document.querySelector(${JSON.stringify(selector)})?.open`), true)
      assert.deepEqual(await evaluate(`[...document.querySelector(${JSON.stringify(selector)}).querySelectorAll('.history-entry')].map(button=>button.dataset.check)`), expectedDirectory.map(report => report.id))
    }
    assert.equal(evidenceRequests.length, 12)
    assert.equal(f.onDisk(id).checkpoints.length, 10)
    assert.doesNotMatch(JSON.stringify(f.onDisk(id).checkpoints), /STALE_EVIDENCE_PLAN/)
    assert.equal(readFileSync(join(project, path), 'utf8'), source)
    await compose('按原任务的报告核对交付，再规划下一次修改。'); await enter()
    const replan = await until('追问后重新规划', () => evidenceRequests[12])
    const prior = replan.input.plan.previous.find(task => task.id === taskId)
    assert.deepEqual(prior.execution.checks.map(check => check.id), firstTaskChecks)
    reply(replan.res, progress('blocked', '待确认下一次修改'))
    await until('重新规划后首任务归入历史记录', () => evaluate(
      `document.querySelector(${JSON.stringify(details)})?.closest('.task-row').dataset.state==='past' && !!document.querySelector('.badge.blocked')`))
    assert.deepEqual(await evaluate(`[...document.querySelector(${JSON.stringify(details)}).querySelectorAll('.task-checks [data-check]')].map(button=>button.dataset.check)`), firstTaskChecks)
    await evaluate(`document.querySelector(${JSON.stringify(details)}).querySelector('[data-check="${cancelled.id}"]').click();true`)
    await until('从历史任务打开核对过的中断报告', () => evaluate(
      `document.querySelector('[data-check-detail]')?.dataset.checkDetail==='${cancelled.id}' && document.getElementById('check-output').textContent.includes('首任务工具等待暂停')`))
    await click('tab', '[data-tab="overview"]')
    t.diagnostic('已授权工具暂停、后台重启、核对报告后继续成功，恢复报告留在原任务与来源会话，目录和读取显示任务修订，原要求、跨2轮读取、目录错误恢复、刷新、窄屏与重开通过')
  }

  await checkPlan()
  await checkFeedback()
  await checkToolCommands()
  await checkQualityReview()
  await checkTaskEvidence()

  await click('settings')
  assert.equal(await evaluate("document.getElementById('form').elements.key.value"), '')
  assert.ok(await evaluate("document.getElementById('fields').textContent.includes('已配置')"))
  await evaluate("document.getElementById('form').requestSubmit();true")
  await until('运行中阻止修改服务配置', () => evaluate("document.getElementById('form-error').textContent.includes('停止后台')"))
  await click('stop')
  await waitForExit(daemon.pid)
  const savedGoals = readFileSync(f.file)
  writeFileSync(f.file, '{"schema":')
  await evaluate("document.getElementById('diagnostics-panel').open=true;true")
  await click('diagnostics')
  await until('损坏存档诊断', () => evaluate("document.querySelector('#diagnostics-result [data-diagnostic=state]')?.dataset.status==='error'"))
  assert.equal(readFileSync(f.file, 'utf8'), '{"schema":')
  await evaluate("document.getElementById('diagnostics-panel').scrollIntoView();true")
  await capture('diagnostics-corrupt')
  writeFileSync(f.file, savedGoals)
  await click('diagnostics')
  await until('修复后诊断通过', () => evaluate("document.querySelector('#diagnostics-result [data-diagnostic=state]')?.dataset.status==='ok'"))
  assert.deepEqual(readFileSync(f.file), savedGoals)

  let diagnosticMode = 'legacy', diagnosticRequests = 0
  const projects = [f.onDisk(chat.id), f.onDisk(bulk.id)]
  const afterFinish = f.onDisk(target.id), oldFinish = afterFinish.lastRealTest
  let heldCheck
  const faultServer = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const input = JSON.parse(body)
    if (diagnosticMode === 'projects') {
      const project = projects.find(item => item.id === input.id)
      if (input.command === 'list') return res.end(JSON.stringify(projects.map(({ id, title, state, project }) => ({ id, title, state, project }))))
      if (input.command === 'status' && project) return res.end(JSON.stringify(project))
      const checks = [project?.lastRealTest]
      if (project === afterFinish && project.lastRealTest.id !== oldFinish.id) checks.push(oldFinish)
      if (input.command === 'checks') return res.end(JSON.stringify({ checks }))
      if (input.command === 'check') {
        const report = checks.find(item => item.id === input.checkId)
        assert.ok(report)
        if (input.id === chat.id) { heldCheck = res; return }
        return res.end(JSON.stringify(report))
      }
    }
    if (input.command === 'status') return res.end(JSON.stringify({ pid: process.pid }))
    if (input.command === 'list') return res.end('[]')
    assert.equal(input.command, 'diagnostics')
    diagnosticRequests++
    if (diagnosticMode === 'legacy') { res.writeHead(400); res.end(JSON.stringify({ error: '未知后台命令。' })); return }
    if (diagnosticMode === 'malformed') { res.end(JSON.stringify({ checks: [null] })); return }
    if (diagnosticMode === 'streaming') {
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.write('{')
      const timer = setInterval(() => res.write(' '), 40)
      res.once('close', () => clearInterval(timer))
      return
    }
    res.end(JSON.stringify({ checks: [{ id: 'node', label: 'Node', status: 'ok', detail: '诊断恢复成功' }] }))
  })
  const pipe = '\\\\.\\pipe\\xucheng-agent-' + createHash('sha256').update(realpathSync.native(f.home).toLowerCase()).digest('hex')
  faultServer.listen(pipe); await once(faultServer, 'listening')
  try {
    await fill({ name: '未保存的诊断草稿' })
    for (const mode of ['legacy', 'malformed', 'streaming']) {
      diagnosticMode = mode
      const started = Date.now()
      await click('diagnostics')
      await until('故障诊断可返回：' + mode, () => evaluate("!document.querySelector('[data-action=diagnostics]').disabled"), 18000)
      assert.ok(Date.now() - started < 18000)
      assert.ok(await evaluate("document.getElementById('diagnostics-result').textContent.includes('无法取得其运行环境')"))
      assert.equal(await evaluate("document.querySelector('#diagnostics-result [data-diagnostic=state]').dataset.status"), 'ok')
      assert.equal(await evaluate("document.getElementById('form').elements.name.value"), '未保存的诊断草稿')
      assert.deepEqual(readFileSync(f.file), savedGoals)
    }
    await evaluate("document.getElementById('diagnostics-result').lastElementChild.scrollIntoView();true")
    await capture('diagnostics-unavailable')
    diagnosticMode = 'recovered'
    await click('diagnostics')
    await until('后台诊断恢复', () => evaluate("document.getElementById('diagnostics-result').textContent.includes('诊断恢复成功')"))
    assert.equal(diagnosticRequests, 4)
    assert.equal(await evaluate("document.getElementById('form').elements.name.value"), '未保存的诊断草稿')
    await click('cancel')
    diagnosticMode = 'projects'
    await click('refresh')
    await until('恢复两个项目列表', () => evaluate(`!!document.querySelector('[data-id="${chat.id}"]')`))
    await switchChat(chat.id)
    await click('tab', '[data-tab="checks"]')
    await until('零售报告暂未返回', () => heldCheck)
    await switchChat(bulk.id)
    await compose('核对按箱价格')
    await click('tab', '[data-tab="checks"]')
    await until('批发报告先返回', () => evaluate(`document.querySelector('[data-check-detail]')?.dataset.checkDetail==='${whole.lastRealTest.id}'`))
    heldCheck.end(JSON.stringify(projects[0].lastRealTest))
    await once(heldCheck, 'finish')
    await evaluate("window.agent.state('new').then(()=>true)")
    assert.equal(await evaluate("document.querySelector('[data-check-detail]').dataset.checkDetail"), whole.lastRealTest.id)
    assert.equal(await evaluate("document.getElementById('check-output').textContent.trim()"), '批发：2 箱合计 120 元')
    assert.deepEqual(await composerState(), ['核对按箱价格', 'node bulk.test.mjs'])
    t.diagnostic('管道延迟零售报告至批发报告显示后再返回，当前验收 ID、真实输出和追问草稿均未被替换')

    // Replay native receipts and file confirmations through the desktop status endpoint.
    const confirmedSession = { id: 'confirmed-native-source', number: 1, turns: 1, requests: 1 }
    const nativeReceipt = { threadId: 'confirmed-native-thread', turnId: 'confirmed-native-turn', mode: 'started' }
    const confirmedView = { ...afterFinish, id: 'confirmed-native-files-view', title: '核对已确认的原生答复与文件阶段',
      state: 'paused', checkpoints: [], notes: [], errors: [], plan: undefined, quality: undefined,
      lastRealTest: null, lastCommand: null, session: confirmedSession,
      inFlight: { id: 'confirmed-native-attempt', sessionId: confirmedSession.id, answered: true, native: nativeReceipt,
        readRequests: { readFiles: [{ path: 'note.txt', startLine: 1, endLine: 2 }],
          readChecks: ['retained-check-request'], listChecks: {}, search: { query: 'audit', path: 'note.txt' } } } }
    projects.push(confirmedView)
    await click('refresh')
    await until('原生确认视图可查看', () => evaluate(`!!document.querySelector('.goal-link[data-id="${confirmedView.id}"]')`))
    await switchChat(confirmedView.id)
    await until('暂停时显示已确认答复与段内轮数', () => evaluate("document.querySelector('.activity')?.textContent.includes('模型答复已确认，待核对本轮操作')"))
    assert.equal(await evaluate("document.querySelector('.attention h2').textContent"), '模型答复已确认，待核对本轮操作')
    let confirmedText = await evaluate("document.querySelector('.activity').textContent")
    for (const text of ['本段已计 1 轮', nativeReceipt.threadId, nativeReceipt.turnId]) assert.ok(confirmedText.includes(text))
    for (const text of ['已保留读取请求', 'note.txt', 'retained-check-request', 'listChecks', 'audit']) assert.ok(confirmedText.includes(text))
    assert.equal(await evaluate("document.querySelectorAll('.assistant-message').length"), 0)
    confirmedView.state = 'running'
    await click('refresh')
    await until('确认后显示本轮调用仍在处理', () => evaluate("document.querySelector('.activity')?.textContent.includes('模型答复已确认，本轮调用仍在处理')"))
    confirmedView.state = 'paused'
    confirmedView.inFlight.phase = 'editing'
    confirmedView.inFlight.edits = ['confirmed-write.txt', 'attempt-only.txt']
    confirmedView.inFlight.writtenFiles = ['confirmed-write.txt']
    await click('refresh')
    await until('文件阶段显示记录写入与尝试路径', () => evaluate("document.querySelector('.activity')?.textContent.includes('attempt-only.txt')"))
    confirmedText = await evaluate("document.querySelector('.activity').textContent")
    assert.ok(confirmedText.includes('已记录写入') && confirmedText.includes('confirmed-write.txt') && confirmedText.includes('尝试编辑（结果需核对）'))
    assert.equal(await evaluate("document.querySelector('.attention h2').textContent"), '模型答复已确认，待核对本轮操作')
    const confirmedAt = new Date().toISOString()
    confirmedView.inFlight = null
    confirmedView.errors.push({ at: confirmedAt, action: 'superseded', sessionId: confirmedSession.id,
      session: { ...confirmedSession }, native: nativeReceipt, attemptId: 'confirmed-native-attempt', message: '已有答复按新要求重新核对。' })
    confirmedView.session = { id: 'confirmed-native-next', number: 2, turns: 0, requests: 0, reason: '按新要求接续' }
    await click('refresh')
    await until('更新要求后保留原生确认详情', () => evaluate(`!!document.querySelector('[data-detail="reconciled-0"]')`))
    await evaluate(`document.querySelector('[data-detail="reconciled-0"]').open=true;true`)
    const supersededText = await evaluate(`document.querySelector('[data-detail="reconciled-0"]').textContent`)
    for (const text of ['模型答复已确认', '本段已计 1 轮', nativeReceipt.threadId, nativeReceipt.turnId]) assert.ok(supersededText.includes(text))
    const reconciledSession = { ...confirmedView.session, turns: 1, requests: 1 }
    confirmedView.errors.push({ at: new Date(Date.parse(confirmedAt) + 1000).toISOString(), action: 'reconciled',
      sessionId: reconciledSession.id, session: reconciledSession,
      native: { ...nativeReceipt, threadId: 'reconciled-native-thread', turnId: 'reconciled-native-turn' },
      attemptId: 'reconciled-native-attempt', message: '已核对文件阶段。', attemptedFiles: ['confirmed-write.txt', 'before.txt', 'changed.txt', 'unavailable.txt'],
      readRequests: { readFiles: ['note.txt'], readChecks: ['retained-check-request'], listChecks: {},
        search: { query: 'audit', path: 'note.txt' } },
      editedFiles: ['confirmed-write.txt'], editStates: [
        { path: 'confirmed-write.txt', state: 'after', written: true, applied: true },
        { path: 'before.txt', state: 'before', written: false, applied: false },
        { path: 'changed.txt', state: 'changed', written: false, applied: false },
        { path: 'unavailable.txt', state: 'unavailable', written: false, applied: false, error: '当前文件无法读取。' }
      ] })
    confirmedView.errors.push({ at: new Date(Date.parse(confirmedAt) + 2000).toISOString(), action: 'reconciled',
      sessionId: reconciledSession.id, message: '旧尝试路径待核对。', editedFiles: ['legacy-attempt.txt'] })
    confirmedView.session = { id: 'confirmed-native-latest', number: 3, turns: 0, requests: 0, reason: '核对后接续' }
    await click('refresh')
    await until('核对记录与旧尝试详情可查看', () => evaluate(`!!document.querySelector('[data-detail="reconciled-2"]')`))
    await evaluate("for(const detail of document.querySelectorAll('.reconciled-record details')) detail.open=true;true")
    const fileText = await evaluate(`document.querySelector('[data-detail="reconciled-1"]').textContent`)
    for (const text of ['confirmed-write.txt · 核对确认写入', 'before.txt · 当前与写前内容一致',
      'changed.txt · 当前内容已有变化', 'unavailable.txt · 当前文件无法核对', 'reconciled-native-thread', 'reconciled-native-turn']) assert.ok(fileText.includes(text))
    for (const text of ['已保留读取请求', 'note.txt', 'retained-check-request', 'listChecks', 'audit']) assert.ok(fileText.includes(text))
    const legacyText = await evaluate(`document.querySelector('[data-detail="reconciled-2"]').textContent`)
    assert.ok(legacyText.includes('尝试编辑（结果需核对）') && legacyText.includes('legacy-attempt.txt'))
    assert.ok(!legacyText.includes('核对确认写入'))
    assert.equal(await evaluate("document.querySelectorAll('.assistant-message').length"), 0)
    assert.deepEqual(readFileSync(f.file), savedGoals)
    await capture('confirmed-native-files')
    await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 880, deviceScaleFactor: 1, mobile: false })
    assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('.reconciled-record,.message-controls details')].every(element=>element.scrollWidth<=element.clientWidth)"))
    await capture('confirmed-native-files-narrow')
    await cdp('Emulation.clearDeviceMetricsOverride')
    t.diagnostic('原生确认答复、段内计量、superseded与reconciled保留thread/turn，文件状态与旧尝试含义可核对，原存档字节一致')

    // Replay a legacy interruption and the following reconciliation on the same conversation.
    const savedText = f.onDisk(textGoal.id)
    const nextSession = { id: 'follow-up', number: 2, reason: '已达到每会话轮数上限', turns: 0 }
    const continued = { ...savedText, checkpoints: savedText.checkpoints.slice(0, 2), notes: savedText.notes.slice(0, 1), errors: [], state: 'completed' }
    projects.push(continued)
    await click('refresh')
    await until('接续前的旧会话', () => evaluate(`!!document.querySelector('.goal-link[data-id="${continued.id}"]')`))
    await switchChat(continued.id)
    await scrollMessages(180)
    await evaluate("getSelection().selectAllChildren(document.querySelector('.reply tbody td'));true")
    const selectedLine = () => evaluate("[getSelection().toString(),document.querySelector('.reply tbody td').getBoundingClientRect().top]")
    await until('上翻后保留选区', () => evaluate("!document.getElementById('latest').hidden"))
    const line = await selectedLine()
    continued.session = nextSession
    continued.state = 'running'
    continued.notes.push(savedText.notes[1])
    await click('refresh')
    await until('首次接续显示两段', () => evaluate("document.querySelectorAll('.session-link').length===2"))
    assert.deepEqual(await selectedLine(), line, '首段标题出现后选区仍在同一屏幕位置')
    const attemptId = 'cancelled-attempt'
    continued.inFlight = { id: attemptId, sessionId: nextSession.id, phase: 'check' }
    continued.testCmd = ['node', 'check.mjs']
    continued.lastRealTest = { id: attemptId, finishedAt: savedText.checkpoints[2].at, reason: 'cancelled', passed: false }
    continued.state = 'paused'
    await click('refresh')
    await until('暂停后显示中断报告', () => evaluate("!!document.querySelector('#part-2 [data-check=cancelled-attempt]')"))
    assert.equal(await evaluate("document.querySelectorAll('#part-2 .user-message').length"), 1)
    continued.inFlight = null
    continued.errors = [
      { at: continued.lastRealTest.finishedAt, code: 'CODE_INTERRUPTED', message: '旧版中断记录' },
      { at: savedText.checkpoints[3].at, action: 'reconciled', attemptId, sessionId: nextSession.id, message: '已核对' }
    ]
    continued.session = { id: 'recovered', number: 3, reason: '用户已核对中断的请求', turns: 0 }
    await click('refresh')
    await until('核对后保留中断会话', () => evaluate("document.querySelectorAll('.session-link').length===3"))
    assert.ok(await evaluate("document.querySelector('#part-2').textContent.includes('旧版中断记录') && !!document.querySelector('#part-2 [data-check=cancelled-attempt]')"))
    assert.deepEqual(await selectedLine(), line)
    t.diagnostic('上翻后首次出现接力标题，选区与行位置不变。暂停验收报告、旧版中断记录与核对记录均留在发起会话')

    // A follow-up can carry the same finish report through several turns before its own check.
    projects.push(afterFinish)
    await click('refresh')
    await until('已完成的复验目标', () => evaluate(`!!document.querySelector('.goal-link[data-id="${afterFinish.id}"]')`))
    await switchChat(afterFinish.id)
    const finishPart = `[data-session="${afterFinish.session.id}"]`
    const finishLink = `[data-check="${oldFinish.id}"]`
    await click('preview', finishLink)
    await until('展开完成前复验报告', () => evaluate("document.querySelector('.tool-preview .log')?.textContent.includes('复验测试命令通过')"))
    await click('toggle-session', finishPart)
    const autoIds = afterFinish.checkpoints.filter(step => step.check).map(step => step.check.id)
    const at = new Date().toISOString()
    const session = { id: 'after-finish', number: afterFinish.session.number + 1, turns: 2 }
    const nextReport = { ...oldFinish, id: 'new-check', purpose: 'model', finishedAt: at, output: '追问验收通过' }
    const turn = { kind: 'model', at, sessionId: session.id, input: { session, lastRealTest: oldFinish } }
    afterFinish.notes.push({ at, text: '请再核对一次' })
    afterFinish.checkpoints.push({ ...turn, result: progress('working', '再次核对') },
      { ...turn, attemptId: nextReport.id, check: nextReport, result: progress('done', '已核对', '等待审查') })
    Object.assign(afterFinish, { state: 'review', session, lastRealTest: nextReport })
    await click('refresh')
    await until('显示追问的新验收', () => evaluate("!!document.querySelector('.operation[data-check=new-check]')"))
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.overview .operation[data-tab=checks]')].map(el=>el.dataset.check)"),
      [...autoIds, oldFinish.id, nextReport.id])
    assert.ok(await evaluate(`document.querySelector('.operation${finishLink}').closest('.session-body').hidden`))
    await click('jump-session', finishPart)
    assert.ok(await evaluate(`document.querySelector('.operation${finishLink}').closest('.tool-result').querySelector('.log')?.textContent.includes('复验测试命令通过')`))
    await click('tab', finishLink)
    await until('从历史会话进入原复验报告', () => evaluate(`document.querySelector('[data-check-detail]')?.dataset.checkDetail==='${oldFinish.id}'`))
    t.diagnostic('追问后完成前复验与自动验收各显示一次，原段的折叠状态与展开输出保留，按原 ID 打开历史报告')
  } finally {
    faultServer.closeAllConnections(); await new Promise(resolve => faultServer.close(resolve))
  }
  await click('refresh')
  await until('断开提示', () => evaluate("document.getElementById('connection').textContent==='后台未连接'"))
  assert.deepEqual(errors, [])
  await closeWindow()
  t.diagnostic('诊断覆盖离线、在线、未保存草稿、关闭表单后的迟到响应、损坏存档与修复；配置检查没有发送模型请求或返回密钥')
  t.diagnostic('故障管道覆盖旧协议、异常响应、持续发送未结束结果和恢复；桌面按时显示说明、保留本机结果及未保存草稿，存档原始字节不变')
  t.diagnostic('PASS ' + (packaged ? 'Windows 便携包' : '开发版') + '；真实桌面操作与代码验收通过；模拟模型请求 ' + requests.length + ' 次')
})

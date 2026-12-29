import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { call as request, isOffline } from './ipc.mjs'
import { modelConfig } from './chat-completions.mjs'
import { startBackground } from './launcher.mjs'
import { diagnose } from './diagnostics.mjs'

const usage = `续程 Agent · Windows
  node src/cli.mjs start
  node src/cli.mjs doctor
  node src/cli.mjs submit "目标" --criteria "验收条件" [--step-ms 1000]
  node src/cli.mjs submit "文本目标" --criteria "验收条件" --executor model
       [--plan] [--rounds 100] [--context-tokens 244000] [--retries 5|forever] [--workspace Git根目录] [--expect-text "必须包含的文字"]
  node src/cli.mjs list
  node src/cli.mjs submit "代码目标" --executor code --project 路径 --criteria "验收条件" --test '["node","check.mjs"]' [--plan] [--rounds 100] [--context-tokens 244000]
       [--allow-command '["npm","run","build"]' ...] [--quality-review]
  node src/cli.mjs commands 目标ID --allow-command '["npm","run","build"]' [--allow-command ...] | --clear
  node src/cli.mjs guards 目标ID [--rounds 100] [--context-tokens 244000]
  node src/cli.mjs edit-task 目标ID 子任务ID [--title "名称"] [--description "要求"]
  node src/cli.mjs diff 目标ID [文件...]
  node src/cli.mjs apply 目标ID --hash 预览摘要 --file 文件 [--file 文件]
  node src/cli.mjs undo 目标ID 批次ID
  node src/cli.mjs reconcile 目标ID
  node src/cli.mjs finish 目标ID
  node src/cli.mjs checks 目标ID
  node src/cli.mjs check 目标ID 验收记录ID
  node src/cli.mjs archive-preview 目标ID
  node src/cli.mjs archive 目标ID --hash 归档预览摘要
  node src/cli.mjs restore 目标ID
  node src/cli.mjs archive-reconcile 目标ID
  node src/cli.mjs status [目标ID]
  node src/cli.mjs pause 目标ID
  node src/cli.mjs note 目标ID "用户补充"
  node src/cli.mjs message 目标ID "继续对话并执行"
  node src/cli.mjs resume 目标ID [--checked "中断请求的核对记录"]
  node src/cli.mjs stop

submit 默认使用两步演示执行器，加 --executor model 执行文本目标。status 可查看每一步的结果。`

const allowCommand = { type: 'string', multiple: true }

function parseCommands(values) {
  return values['allow-command']?.map(value => JSON.parse(value))
}

async function run([command, ...args]) {
  if (!command || command === '--help' || command === 'help') return console.log(usage)
  const model = process.env.XUCHENG_MODEL_TRANSPORT === 'magpie' && ['submit', 'message', 'resume'].includes(command)
    ? modelConfig() : undefined
  const call = input => request(input, { model })
  let result
  if (command === 'submit') {
    const { positionals, values } = parseArgs({
      args, allowPositionals: true, options: {
        criteria: { type: 'string' }, executor: { type: 'string' }, 'step-ms': { type: 'string' },
        plan: { type: 'boolean' }, 'quality-review': { type: 'boolean' }, 'context-tokens': { type: 'string' },
        rounds: { type: 'string' }, retries: { type: 'string' }, workspace: { type: 'string' }, 'expect-text': { type: 'string' },
        project: { type: 'string' }, test: { type: 'string' }, 'test-timeout-ms': { type: 'string' }, 'allow-command': allowCommand
      }
    })
    if (positionals.length !== 1) throw new Error(usage)
    result = await call({
      command, title: positionals[0], criteria: values.criteria, executor: values.executor,
      plan: values.plan, contextTokens: values['context-tokens'] === undefined ? undefined : Number(values['context-tokens']),
      stepMs: values['step-ms'] === undefined ? undefined : Number(values['step-ms']),
      rounds: values.rounds === undefined ? undefined : Number(values.rounds),
      retries: values.retries === undefined || values.retries === 'forever' ? values.retries : Number(values.retries),
      workspace: values.workspace === undefined ? undefined : resolve(values.workspace), expectText: values['expect-text'],
      project: values.project === undefined ? undefined : resolve(values.project),
      testCmd: values.test === undefined ? undefined : JSON.parse(values.test),
      toolCommands: parseCommands(values),
      qualityReview: values['quality-review'],
      testTimeoutMs: values['test-timeout-ms'] === undefined ? undefined : Number(values['test-timeout-ms'])
    })
  } else if (command === 'commands') {
    const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
      'allow-command': allowCommand, clear: { type: 'boolean' }
    } })
    if (positionals.length !== 1 || Boolean(values.clear) === Boolean(values['allow-command'])) throw new Error(usage)
    result = await call({ command, id: positionals[0], toolCommands: values.clear ? [] : parseCommands(values) })
  } else if (command === 'guards') {
    const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
      rounds: { type: 'string' }, 'context-tokens': { type: 'string' }
    } })
    if (positionals.length !== 1) throw new Error(usage)
    result = await call({ command, id: positionals[0],
      rounds: values.rounds === undefined ? undefined : Number(values.rounds),
      contextTokens: values['context-tokens'] === undefined ? undefined : Number(values['context-tokens']) })
  } else if (command === 'edit-task') {
    const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
      title: { type: 'string' }, description: { type: 'string' }
    } })
    if (positionals.length !== 2 || !Object.keys(values).length) throw new Error(usage)
    result = await call({ command, id: positionals[0], taskId: positionals[1], ...values })
  } else if (command === 'diff' && args.length >= 1) {
    result = await call({ command, id: args[0], files: args.length > 1 ? args.slice(1) : undefined })
  } else if (command === 'apply') {
    const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
      hash: { type: 'string' }, file: { type: 'string', multiple: true }
    } })
    if (positionals.length !== 1 || !values.hash || !values.file?.length) throw new Error(usage)
    result = await call({ command, id: positionals[0], hash: values.hash, files: values.file })
  } else if (command === 'undo' && args.length === 2) {
    result = await call({ command, id: args[0], batch: args[1] })
  } else if (command === 'check' && args.length === 2) {
    result = await call({ command, id: args[0], checkId: args[1] })
  } else if (command === 'archive') {
    const { positionals, values } = parseArgs({ args, allowPositionals: true, options: { hash: { type: 'string' } } })
    if (positionals.length !== 1 || !values.hash) throw new Error(usage)
    result = await call({ command, id: positionals[0], hash: values.hash })
  } else if (['reconcile', 'finish', 'checks', 'archive-preview', 'restore', 'archive-reconcile'].includes(command) && args.length === 1) {
    result = await call({ command, id: args[0] })
  } else if (['note', 'message'].includes(command) && args.length === 2) {
    result = await call({ command, id: args[0], text: args[1] })
  } else if (command === 'resume') {
    const { positionals, values } = parseArgs({ args, allowPositionals: true, options: { checked: { type: 'string' } } })
    if (positionals.length !== 1) throw new Error(usage)
    result = await call({ command, id: positionals[0], checked: values.checked })
  } else if (command === 'doctor' && args.length === 0) {
    result = await diagnose()
    if (result.hasErrors) process.exitCode = 1
  } else if (command === 'start' && args.length === 0) {
    result = await startBackground()
  } else if (['list', 'stop'].includes(command) && args.length === 0 ||
             command === 'status' && args.length <= 1 ||
             command === 'pause' && args.length === 1) {
    result = await call({ command, id: args[0] })
  } else {
    throw new Error(usage)
  }
  console.log(JSON.stringify(result, null, 2))
}

try {
  await run(process.argv.slice(2))
} catch (error) {
  console.error(isOffline(error) ? '后台未启动。请先运行 node src/cli.mjs start。' : error.message)
  process.exitCode = 1
}

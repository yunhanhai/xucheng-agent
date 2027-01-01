import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { disposition, retryTime } from './model-policy.mjs'
import { estimateTokens, fitContext } from './context.mjs'
import { activeTask, advancePlan, planBrief, planInstructions, repairPlan, restartPlan } from './plan.mjs'
import { repairInstructions, reviewInstructions } from './quality-review.mjs'

export const defaultContext = 244000

const system = '你是续程 Agent 的文本执行器。每轮推进用户目标，按验收条件给出可读的文本成果。' +
  '工作区信息由后台从磁盘只读采集。你没有执行命令或修改文件的工具。需要实际操作、缺少材料或需要人工判断时报告 blocked。' +
  '核对累计进展、错误与最新证据，避免重放已发生或结果不明的操作。' +
  '仅输出 JSON 对象，status 为 working、done 或 blocked。summary 保留累计进展，next 说明待办或所需帮助，' +
  '用字符串 evidence 写明事实依据。done 必须在 answer 中交付满足验收条件的完整文本。'

const codeSystem = '你是续程 Agent 的代码执行器，在目标专属 Git 工作树里推进用户目标。' +
  '遵守工作区 AGENTS.md，先核对已有文件、改动与实际测试记录，按事实更新累计进展。' +
  '只输出 JSON，含 status（working/done/blocked）、summary、next、evidence。用字符串 evidence 写明依据。done 还需 answer 说明改动。' +
  '工具放在 JSON 顶层。code.files 是项目文件预览，totalFiles 是总数。用 working 和 search 字符串按原文搜索，或 search:{query,path?,offset?,mode?}。' +
  'path 可限定目录或文件，mode 为 files 时查找路径名。下轮 code.search 给出命中，翻页用 nextOffset 作为 offset。修改公共接口前查找引用和测试。' +
  '用 working 和 readFiles 数组读取，最多16项。每项为路径字符串，或 {path,startLine,endLine}（1起含末行，最多400行）。' +
  '下轮 code.contents 返回 UTF-8 文本和整文件 sha256。有 error 时按提示重新读取。单次整读或片段上限128KiB，搜索、分段和局部替换支持2MiB文件。' +
  'truncated 表示预算内仅交接了部分行，text 为 null 时本轮未收到原文。按需从 nextStartLine 到 requestedEndLine 分批补读或直接读取诊断行。只看到片段时用局部替换。' +
  '需要查阅早期命令时，用 working 和 readChecks:[报告ID]，每轮最多4个不同ID。下轮 code.checks 返回这些历史报告的命令、退出码、输出和诊断，' +
  '读取失败时带 error，outputTruncated 表示正文有省略。ID 可从计划的 execution.checks 和实际报告取得。历史报告对应执行当时的文件，请核对当前代码与最近验收。' +
  '需要定位报告ID时，用 working 和 listChecks:true 查询目录。下轮 code.checkHistory 返回 checks、totalChecks，按报告ID倒序，每页最多20份。' +
  '有 nextBefore 时，照抄它给 listChecks:{before:nextBefore} 接续。truncated 表示本轮目录有省略。目录带 error 时用 listChecks:true 重新查询，查看新记录也从首页开始。' +
  '报告 execution 提供后台保存的来源会话、任务修订和计划周期，reconciled 表示中断后已核对，afterStep 为前序检查点。核对原任务要求及当前修订，再判断历史结果的适用范围。'
const editing = '修改用 edits 数组（最多16项）。先读后改，每项含 path、beforeSha256。局部补丁用 replacements:[{before,after}]，' +
  '每文件1到32处，before 必须是原文件内非空、唯一且互不重叠的原文。跨文件修改可一次提交。整写用 text（最多128KiB），新增文件摘要为 null，删除文件 text 为 null。' +
  '遵守子目录 AGENTS.md，保留用户编辑。仅当 code.toolCommands 有可用命令时，用 working 和 runCommand 逐项照抄一个完整参数数组；' +
  '或用 working 和 runTest:true 运行预设 testCmd。每轮至多一条，在编辑后执行。下轮 lastCommand 为工具报告，lastRealTest 为独立的验收报告。' +
  '根据退出码、输出和 diagnostics 的文件行列定位问题，读取相关代码再修复。code.lastCommandMatches 或 code.lastTestMatches 为 false 表示对应报告之后文件已变。' +
  '只能按已收到的报告陈述测试结果，差异格式检查不验证代码行为。'

function instructions(goal) {
  let prompt = system
  if (goal.quality?.stage === 'reviewing') {
    prompt = codeSystem + reviewInstructions
  } else if (goal.executor === 'code') {
    prompt = codeSystem
    if (!goal.plan || goal.plan.stage === 'executing') prompt += editing
    if (goal.quality?.stage === 'repairing' && (!goal.plan || goal.plan.stage === 'executing')) prompt += repairInstructions
    if (goal.quality) prompt += '实现时主动根据项目约定检查极值、异常输入、兼容性和跨文件影响，尽量补充能捕获回归的测试。自动验收通过后将独立复核。'
    if (!goal.plan) prompt += '完成修改时返回 done，后台运行 testCmd，真实失败会出现在 lastRealTest，继续修正直到通过。'
  }
  if (goal.plan && goal.quality?.stage !== 'reviewing') prompt += planInstructions(goal.plan.stage, goal.executor === 'code')
  return prompt + 'title 是首问，notes 是后续要求。按最新要求逐项核对验收。guard.prepare 为真时，在本轮 summary 写清累计结果、决定和约束，evidence 只列实测依据，next 写首个未完操作。' +
    '接到 handoff 时按最新现场和实际报告续做，避免重放已完成的操作。任务完成即可交付。用用户的语言回答，代码用 Markdown 代码块。'
}

function session(number, reason, plan) {
  const value = { id: randomUUID(), number, turns: 0, requests: 0, reason }
  if (plan) {
    value.stage = plan.stage
    value.cycle = plan.cycle
    if (plan.stage === 'executing') value.taskId = activeTask(plan).id
  }
  return value
}

export function modelFields(config, workspace, rounds, retries, expectText, contextTokens, planned) {
  const plan = planned ? { stage: 'planning', cycle: 1, tasks: [] } : undefined
  return {
    model: config, workspace, rounds, contextTokens, retries, expectText, lastCheck: null, session: session(1, '目标开始', plan),
    ...(plan && { plan }),
    notes: [], errors: [], failures: 0, retryAt: 0, inFlight: null
  }
}

export function rotate(goal, reason) {
  const { id, number, turns, requests } = goal.session
  goal.session = session(number + 1, reason, goal.plan)
  if (goal.quality) goal.session.qualityStage = goal.quality.stage
  goal.session.previous = { id, number, turns, requests, rounds: goal.rounds }
}

function changeRole(goal, reason) {
  if (goal.executor === 'code') {
    delete goal.failedCommand
    goal.readFiles = []
    delete goal.readChecks
    delete goal.listChecks
    delete goal.pendingSearch
    delete goal.search
  }
  rotate(goal, reason)
}

export function replan(goal) {
  if (goal.quality) goal.quality = { stage: 'coding' }
  restartPlan(goal)
  changeRole(goal, '按新要求重新规划')
}

export function restartCoding(goal) {
  const prior = goal.session
  if (goal.plan) replan(goal)
  else {
    goal.quality = { stage: 'coding' }
    changeRole(goal, '核对最新要求和文件')
  }
  // A role can be waiting to start when the user changes the brief. Keep the last real handoff.
  if (!prior.requests && !prior.turns && prior.previous && !goal.errors.some(error => error.sessionId === prior.id)) {
    goal.session.number = prior.number
    goal.session.previous = prior.previous
  }
}

export function beginTurn(goal, workspace, code, changes) {
  goal.contextTokens ??= defaultContext
  const limit = goal.contextTokens
  if (goal.session.turns >= goal.rounds) rotate(goal, '已达到每会话轮数上限')
  else if (goal.session.tokens >= limit) rotate(goal, '已达到上下文上限')
  // Pack the current handoff first. Replaying an oversized original instead of the sent summary
  // would force a new session on every subsequent turn of the child task.
  let turn = turnMessages(goal, workspace, code, changes)
  const history = []
  for (const step of goal.checkpoints) {
    if (step.sessionId !== goal.session.id) continue
    const input = { ...step.input, lastRealTest: reportInput(step.input.lastRealTest),
      ...(step.input.lastCommand && { lastCommand: reportInput(step.input.lastCommand) }) }
    history.push({ role: 'user', content: JSON.stringify(input) },
      { role: 'assistant', content: JSON.stringify(step.result) })
  }
  const tokens = turn.tokens + estimateTokens(history)
  const overhead = goal.session.overhead || 0
  const last = goal.checkpoints.at(-1)
  if (goal.model?.transport === 'magpie' && last?.sessionId === goal.session.id && last.native?.threadId && last.native.turnId) {
    // Native threads keep full edits omitted from replay. Add only the new user input,
    // keeping client overhead separate so a rebuild can use the shorter replay.
    turn.previous = last.native
    const retained = (last.usage?.tokens ?? 0) - overhead
    turn.resumeTokens = Math.max(tokens, retained + estimateTokens([turn.messages.at(-1)]))
  }
  if (history.length && (turn.resumeTokens ?? tokens) + overhead > limit) {
    rotate(goal, '已达到上下文上限')
    turn = turnMessages(goal, workspace, code, changes)
  } else if (history.length) {
    turn.messages.splice(1, 0, ...history)
    turn.tokens = tokens
  }
  goal.state = 'running'
  goal.retryAt = 0
  goal.inFlight = { id: randomUUID(), sessionId: goal.session.id, at: new Date().toISOString(), inputTokens: turn.tokens }
  if (goal.plan) {
    const task = activeTask(goal.plan)
    goal.inFlight.task = task ? structuredClone(task) : null
    goal.inFlight.cycle = goal.plan.cycle
  }
  return turn
}

export function taskForTurn(goal) {
  const pending = goal.inFlight
  const task = activeTask(goal.plan)
  if (!pending) return task && structuredClone(task)
  if (Object.hasOwn(pending, 'task')) return pending.task && structuredClone(pending.task)
  const prior = goal.checkpoints?.findLast(step => step.sessionId === pending.sessionId)?.input?.plan?.task
  if (prior) return structuredClone(prior)
  if (task && !(task.revision ?? 0) && pending.sessionId === goal.session?.id && goal.session.taskId === task.id) {
    return structuredClone(task)
  }
}

// A fast increase in context is a cue to keep a useful summary. Only the guard itself rotates.
function guardFor(goal) {
  const { turns, tokens = 0, id } = goal.session
  const prior = goal.checkpoints.at(-2)
  const growth = prior?.sessionId === id ? Math.max(0, tokens - (prior.usage?.tokens ?? tokens)) : 0
  const round = turns + 1
  return { round, rounds: goal.rounds, contextTokens: goal.contextTokens,
    prepare: round >= goal.rounds || tokens + growth >= goal.contextTokens }
}

// A checked worker result may be newer than the last committed model instruction.
function reconciledStep(goal, task) {
  const record = goal.errors.findLast(error => error.action === 'reconciled')
  if (!record?.check?.id || record.afterStep !== goal.checkpoints.length || record.attemptId !== record.check.id ||
      record.session?.qualityStage !== goal.quality?.stage || (record.cycle ?? record.session?.cycle) !== goal.plan?.cycle ||
      record.task?.id !== task?.id || (record.task?.revision ?? 0) !== (task?.revision ?? 0)) return
  const { purpose, id } = record.check
  if (purpose !== 'model' && purpose !== 'tool') return
  const report = purpose === 'tool' ? goal.lastCommand : goal.lastRealTest
  if (!report || report.id !== id || report.passed !== record.check.passed) return
  const label = purpose === 'tool' ? '工具命令' : '验收'
  if (report.reason) return '请先核对上次' + label + '的退出原因与当前文件，再判断如何继续。'
  if (report.passed) return '上次' + label + '已通过，核对报告和当前文件后继续未完成的工作。'
  return '上次' + label + '失败，先核对已确认的报告和当前文件，再修正未通过的部分。'
}

function nextStep(goal, last) {
  if (goal.quality?.stage === 'reviewing') return last?.result.next || '核对代码差异和调用点，构造边界输入，独立检查验收是否充分。'
  const newNotes = last && goal.notes.length > (last.input.notes?.length ?? 0)
  if (goal.plan?.stage === 'planning' && last && (last.input.plan?.cycle !== goal.plan.cycle ||
      last.input.plan?.stage !== 'planning' || newNotes)) {
    return '按最新要求核对已有成果和未完成的工作，重新规划。'
  }
  const task = activeTask(goal.plan)
  const recovered = !newNotes && reconciledStep(goal, task)
  if (recovered) return recovered
  if (last?.review?.verdict === 'revise' && goal.quality?.stage === 'repairing') return '先复现复核发现的反例，再修复并重新验收。'
  if (task && (last?.input.plan?.task?.id !== task.id || last.input.plan.task.revision !== task.revision)) {
    return '按当前分工执行「' + task.title + '」，核对最新要求与已有成果。'
  }
  if (goal.plan?.stage === 'summarizing' && last?.input.plan?.stage !== 'summarizing') return '汇总各项成果并核对整体验收条件。'
  if (newNotes && last.result.status !== 'working') return '按新增要求继续，保留已完成的工作。'
  if (last?.check?.purpose === 'tool' && !last.check.passed) {
    return '先核对失败命令的诊断、输出和当前文件，再修正问题。'
  }
  if (last?.check && !last.check.passed && last.check.id === goal.lastRealTest?.id) {
    return '上次验收失败，先核对验收报告和当前文件，再修正未通过的部分。'
  }
  return last?.result.next || '按验收条件推进目标'
}

function turnMessages(goal, workspace, code, changes) {
  const quality = goal.quality
  const reviewing = quality?.stage === 'reviewing'
  // Carry the reviewer's own progress across segments without replaying the author's conclusions.
  const recent = goal.checkpoints.slice(reviewing ? Math.max(goal.checkpoints.length - 8, quality.candidateStep) : -8)
  const last = recent.at(-1)
  const { previous, ...current } = goal.session
  const freshSession = previous && last?.sessionId !== current.id
  const fileRecords = goal.checkpoints.map((step, afterStep) => ({ afterStep, editedFiles: step.editedFiles || [] }))
    .concat(goal.errors.filter(error => error.action === 'reconciled' && error.editStates &&
      (Number.isInteger(error.afterStep) || error.sessionId === previous?.id)).map(error => ({
      afterStep: error.afterStep ?? 0, editedFiles: error.editedFiles || [], reconciled: true
    })))
  // A confirmed interrupted edit precedes the next committed checkpoint. Stable order preserves repeated recoveries.
  fileRecords.sort((a, b) => a.afterStep - b.afterStep || Number(Boolean(b.reconciled)) - Number(Boolean(a.reconciled)))
  const editedPaths = fileRecords.flatMap(record => record.editedFiles)
  const editedFiles = reviewing ? changes.files.slice(0, 16) :
    [...new Set(editedPaths.toReversed())].toReversed().slice(-16)
  const errors = reviewing ? goal.errors.slice(quality.errorStart) : goal.errors
  const handoff = {
    goalId: goal.id, title: goal.title, criteria: goal.criteria, notes: goal.notes,
    session: current, guard: guardFor(goal), completedTurns: goal.checkpoints.length,
    ...(freshSession && { handoff: { ...previous, editedFiles, noteCount: goal.notes.length } }),
    recentProgress: recent.map(({ number, result, check }) => ({
      number, summary: result.summary.slice(0, 1000), evidence: result.evidence.slice(0, 500),
      ...(check?.purpose === 'tool' && { command: check.argv, exitCode: check.exitCode, passed: check.passed })
    })),
    lastProgress: last?.result ?? null, next: nextStep(goal, last),
    recentErrors: errors.filter(error => error.code !== 'CONTEXT_BUDGET').slice(-8), workspace, expectText: goal.expectText,
    lastTextCheck: goal.lastCheck, lastRealTest: reportInput(goal.lastRealTest) ?? null,
    ...(goal.lastCommand && { lastCommand: reportInput(goal.lastCommand) }),
    ...(quality && { quality: { stage: quality.stage, issue: quality.issue, failedTest: quality.failedTest, changes } }),
    ...(goal.plan && { plan: planBrief(goal) }),
    ...(goal.executor === 'code' && { code: { ...code, toolCommands: reviewing ? [] : goal.toolCommands || [] }, testCmd: goal.testCmd })
  }
  const fresh = [{ role: 'system', content: instructions(goal) }, { role: 'user', content: JSON.stringify(handoff) }]
  const summaries = reviewing ? [] : goal.plan?.tasks.map(task => task.completedStep && goal.checkpoints[task.completedStep - 1].result.summary)
  const { messages, tokens } = fitContext(fresh, goal.contextTokens, summaries)
  return { messages, tokens, handoff: messages === fresh ? handoff : JSON.parse(messages.at(-1).content) }
}

function reportInput(check) {
  if (!check) return check
  const { execution, ...report } = check
  return report
}

// Recovery may have a finished worker report even when the model checkpoint was interrupted.
function rememberFailedTest(goal, check) {
  const { quality, inFlight } = goal
  if (quality?.stage !== 'repairing' || quality.failedTest || inFlight.reportError ||
      check?.purpose !== 'model' || check.id !== inFlight.id || check.reason !== null || !check.exitCode) return
  const { addedFiles = [], modifiedFiles } = inFlight.repairFiles ?? quality
  quality.failedTest = { id: check.id, exitCode: check.exitCode, editedFiles: inFlight.edits || [],
    addedFiles, ...(modifiedFiles?.length && { modifiedFiles }), output: check.output.slice(-1500).toWellFormed() }
  if (inFlight.repairLines) quality.repairLines = inFlight.repairLines
  delete quality.addedFiles
}

export function acknowledgeUnknown(goal, note, edits) {
  const { purpose, argv, workerPid, native, phase, sessionId, answered } = goal.inFlight
  const requests = goal.inFlight.readRequests
  if (requests) {
    goal.readFiles = requests.readFiles
    if (requests.readChecks?.length) goal.readChecks = requests.readChecks
    else delete goal.readChecks
    if (requests.listChecks) goal.listChecks = requests.listChecks
    else delete goal.listChecks
    if (requests.search != null) goal.pendingSearch = requests.search
    else delete goal.pendingSearch
    delete goal.search
  }
  const report = purpose === 'tool' ? goal.lastCommand : goal.lastRealTest
  const expected = purpose === 'tool' ? 'tool' : sessionId ? 'model' : 'finish'
  const reportPurpose = report?.purpose === 'legacy' ? expected : report?.purpose
  let check
  if (phase === 'check' && !goal.inFlight.reportError && report?.id === goal.inFlight.id && reportPurpose === expected) {
    const { id, passed, reason, exitCode, argv, workerPid, startedAt, finishedAt } = report
    check = { id, passed, reason, exitCode, purpose: reportPurpose, argv, workerPid, startedAt, finishedAt }
  }
  if (check?.purpose === 'model') rememberFailedTest(goal, report)
  // Older versions saved the action before counting the model reply. A manual finish has no sessionId.
  if (!answered && phase && sessionId === goal.session.id) goal.session.turns++
  goal.errors.push({
    ...(native && { native }),
    ...(requests && { readRequests: requests }),
    ...(goal.inFlight.edits?.length && { editedFiles: edits ? edits.files : goal.inFlight.edits }),
    ...(edits && { attemptedFiles: goal.inFlight.edits, editStates: edits.states }),
    ...((goal.plan || goal.quality || native || requests) && { session: { ...goal.session }, task: taskForTurn(goal) }),
    ...(goal.inFlight.cycle != null && { cycle: goal.inFlight.cycle }),
    ...(check && { check }),
    ...((check || edits) && { afterStep: goal.checkpoints?.length ?? 0 }),
    ...(purpose === 'tool' && { purpose, argv, workerPid }),
    at: new Date().toISOString(), sessionId: sessionId || goal.session.id, action: 'reconciled',
    attemptId: goal.inFlight.id, message: note
  })
  goal.inFlight = null
}

// Ignore Node test runner timings only for progress detection. Keep the raw reports for handoff.
function comparableOutput(output) {
  if (!output || !/^[ℹ#] duration_ms [\d.]+$/m.test(output)) return output
  return output.replace(/^([ℹ#] duration_ms | +duration_ms: )[\d.]+$/gm, '$1')
    .replace(/^( *[✔✖﹣▶] .*) \([\d.]+ms\)(?= # |$)/gm, '$1')
}

function sameCommandResult(goal, last, check) {
  if (!check) return !last
  const prior = check.purpose === 'tool' ? goal.lastCommand : goal.lastRealTest
  // Compare the actual reports before replacing the cache. Each run has its own ID and timestamps.
  return prior && prior.id === last?.id && prior.purpose === check.purpose &&
    prior.passed === check.passed && prior.exitCode === check.exitCode && prior.reason === check.reason &&
    comparableOutput(prior.output) === comparableOutput(check.output) && prior.workspaceHash === check.workspaceHash &&
    isDeepStrictEqual(prior.argv, check.argv) && isDeepStrictEqual(prior.diagnostics, check.diagnostics)
}

// A narrower preview of the same range (for example after adding a retry error)
// is not new evidence. A wider preview, a different request or changed bytes are.
function sameSources(before, after) {
  if (!before || !after) return before === after
  return before.length === after.length && after.every((file, index) => {
    const prior = before[index]
    if (!file.truncated || !prior.sha256) return isDeepStrictEqual(prior, file)
    return file.path === prior.path && file.sha256 === prior.sha256 && file.startLine === (prior.startLine ?? 1) &&
      file.requestedEndLine === (prior.requestedEndLine ?? prior.endLine ?? file.totalLines) &&
      file.endLine <= (prior.endLine ?? file.totalLines)
  })
}

function sameCheckHistory(before, after, lastCheck) {
  if (isDeepStrictEqual(before, after)) return true
  // Repeating a command adds its own report between two directory reads. On a full
  // page that single insertion can also push the last existing entry out of view.
  if (!lastCheck || !before?.checks || !after?.checks || before.before !== after.before ||
      after.totalChecks !== before.totalChecks + 1) return false
  const other = after.checks.filter(item => item.id !== lastCheck.id || item.error)
  if (other.length === before.checks.length) return isDeepStrictEqual(before.checks, other)
  return after.truncated && after.checks.length === before.checks.length &&
    isDeepStrictEqual(before.checks.slice(0, -1), other)
}

export function completeTurn(goal, result, input, codeRun, { usage, tasks, native }) {
  const last = goal.checkpoints.at(-1)
  const newNotes = goal.notes.length !== input.notes.length
  if (!goal.inFlight.answered) goal.session.turns++
  const repeated = !codeRun?.error && !codeRun?.changed && !codeRun?.readChanged && !newNotes && result.status === 'working' &&
    isDeepStrictEqual(last?.result, result) && sameCommandResult(goal, last.check, codeRun?.check) &&
    last.input.plan?.stage === input.plan?.stage && last.input.plan?.task?.id === input.plan?.task?.id &&
    last.input.plan?.task?.revision === input.plan?.task?.revision &&
    isDeepStrictEqual(last.input.workspace, input.workspace) && last.input.notes.length === input.notes.length &&
    sameSources(last.input.code?.contents, input.code?.contents) &&
    isDeepStrictEqual(last.input.code?.search, input.code?.search) &&
    last.input.code?.lastCommandMatches === input.code?.lastCommandMatches &&
    last.input.code?.lastTestMatches === input.code?.lastTestMatches &&
    isDeepStrictEqual(last.input.code?.checks, input.code?.checks) &&
    sameCheckHistory(last.input.code?.checkHistory, input.code?.checkHistory, last.check)
  const stalled = () => failTurn(goal, Object.assign(new Error('进度、工作区与用户补充均未变化，请核对上次结果再推进。'), { code: 'NO_PROGRESS' }), usage)
  // A repeated command still produced a new report. Commit it before applying the retry policy.
  if (repeated && !codeRun?.check) return stalled()
  Object.assign(goal.session, usage)
  goal.checkpoints.push({
    number: goal.checkpoints.length + 1, at: new Date().toISOString(), pid: process.pid, kind: 'model',
    sessionId: goal.session.id, attemptId: goal.inFlight.id, input, result, usage,
    ...(native && { native })
  })
  if (goal.executor === 'code') {
    const step = goal.checkpoints.at(-1)
    if (codeRun.changed || newNotes || result.status !== 'working') delete goal.failedCommand
    if (goal.inFlight.edits?.length) step.editedFiles = goal.inFlight.edits
    if (goal.inFlight.patches) step.patches = goal.inFlight.patches
    if (codeRun.check) {
      const { id, passed, reason, exitCode, purpose, argv, workerPid } = codeRun.check
      // Reads can separate identical failures. Compare before replacing the full report.
      if (!passed && result.status === 'working' && !newNotes) {
        const count = sameCommandResult(goal, goal.failedCommand, codeRun.check) ? goal.failedCommand.count : 0
        goal.failedCommand = { id, count: count + 1 }
        goal.failures = Math.max(goal.failures, count)
      } else delete goal.failedCommand
      step.check = { id, passed, reason, exitCode }
      if (purpose === 'tool') {
        Object.assign(step.check, { purpose, argv, workerPid })
        goal.lastCommand = codeRun.check
      } else {
        goal.lastRealTest = codeRun.check
        rememberFailedTest(goal, codeRun.check)
      }
    }
    goal.readFiles = codeRun.reads
    delete goal.pendingSearch
    if (codeRun.readChecks?.length) goal.readChecks = codeRun.readChecks
    else delete goal.readChecks
    if (codeRun.listChecks) goal.listChecks = codeRun.listChecks
    else delete goal.listChecks
    if (codeRun.search) {
      goal.search = codeRun.search
      const { query, matches, truncated, skipped, mode, path, offset } = codeRun.search
      step.search = { query, mode, path, offset, count: matches.length, truncated, skipped,
        locations: matches.map(hit => hit.line ? `${hit.path}:${hit.line}` : hit.path) }
    } else delete goal.search
  }
  const revised = input.plan?.task && activeTask(goal.plan)?.revision !== input.plan.task.revision
  if (newNotes && goal.quality?.stage === 'repairing') {
    restartCoding(goal)
  } else if (goal.plan && (newNotes || revised)) {
    delete goal.failedCommand
    // A file write already in progress must be recorded before adopting a new brief.
    if (newNotes && goal.plan.stage !== 'planning') replan(goal)
    else if (revised) rotate(goal, '子任务已调整')
  } else if (codeRun?.error || codeRun?.check && !codeRun.check.passed) {
    const message = codeRun.error || (codeRun.check.purpose === 'tool' ? '工具命令失败，请核对命令输出和编译位置。' : '真实命令验收失败，请根据退出码和输出修正。')
    const code = codeRun.errorCode || 'INVALID_PROGRESS'
    // A successful read between two failed deliveries must not reset the delivery budget.
    const delivery = goal.plan?.stage === 'summarizing' ? goal.plan :
      !goal.plan && result.status === 'done' && (goal.quality || goal)
    if (delivery && (codeRun.check || code === 'NO_PROGRESS')) {
      goal.failures = delivery.failedChecks || 0
      delivery.failedChecks = goal.failures + 1
      failTurn(goal, Object.assign(new Error(message), { code }))
      if (goal.plan) {
        repairPlan(goal, goal.quality?.issue)
        changeRole(goal, '验收失败，交给子任务修复')
      }
      return
    }
    return failTurn(goal, Object.assign(new Error(message), { code }))
  } else if (repeated) return stalled()
  else if (codeRun?.review) {
    const decision = codeRun.review
    goal.checkpoints.at(-1).review = decision
    if (decision.verdict === 'revise') {
      const rejections = (goal.quality.rejections || 0) + 1
      const exhausted = goal.retries !== null && rejections > goal.retries
      if (exhausted) failTurn(goal, Object.assign(new Error('独立复核已用完修复次数，请核对反例后继续。'), { code: 'REVIEW_LIMIT' }))
      goal.quality = { stage: 'repairing', issue: decision, rejections, rejectedHash: goal.lastRealTest.workspaceHash }
      if (goal.plan) repairPlan(goal, decision)
      changeRole(goal, '独立复核发现问题，交回修复')
      if (exhausted) return
    } else {
      goal.quality = { stage: 'passed' }
      goal.state = 'review'
    }
  } else if (result.status === 'done' && goal.plan && goal.plan.stage !== 'summarizing') {
    const reason = advancePlan(goal, tasks)
    changeRole(goal, reason)
  } else if (result.status === 'done' && goal.executor === 'model') {
    const passed = !goal.expectText || result.answer.includes(goal.expectText)
    goal.lastCheck = { at: new Date().toISOString(), kind: goal.expectText ? 'contains' : 'nonempty', passed }
    if (!passed) {
      return failTurn(goal, Object.assign(new Error('文本验收失败：成果缺少指定的预期文本。'), { code: 'INVALID_PROGRESS' }))
    }
    if (!newNotes) goal.state = 'completed'
  } else if (result.status === 'done' && !newNotes && goal.quality) {
    if (goal.plan) delete goal.plan.failedChecks
    delete goal.quality.failedChecks
    delete goal.quality.addedFiles
    if (codeRun.repairChanges) Object.assign(goal.quality.failedTest, codeRun.repairChanges)
    delete goal.quality.repairLines
    Object.assign(goal.quality, { stage: 'reviewing', candidateStep: goal.checkpoints.length, errorStart: goal.errors.length })
    changeRole(goal, '验收通过，进入独立复核')
  } else if (result.status === 'done' && !newNotes) {
    delete goal.failedChecks
    goal.state = 'review'
  }
  else if (result.status === 'blocked' && !newNotes) goal.state = 'blocked'
  if (goal.plan && ['review', 'completed'].includes(goal.state)) advancePlan(goal)
  goal.inFlight = null
  goal.failures = 0
  goal.retryAt = 0
}

export function failTurn(goal, error, usage) {
  const action = disposition(error)
  const at = Date.now()
  if (error.answered && !goal.inFlight?.answered) goal.session.turns++
  if (usage) Object.assign(goal.session, usage)
  const record = {
    session: { ...goal.session }, ...(goal.plan && { task: taskForTurn(goal) }),
    ...(goal.inFlight?.native && { native: goal.inFlight.native }),
    ...(goal.inFlight?.threadId && { threadId: goal.inFlight.threadId }),
    at: new Date(at).toISOString(), sessionId: goal.session.id, attemptId: goal.inFlight?.id ?? null,
    action, status: error.status ?? null, code: error.code || null, message: error.message
  }
  goal.errors.push(record)
  goal.inFlight = null
  goal.failures++
  goal.retryAt = error.notBefore || 0
  if (action === 'rotate') rotate(goal, '服务要求更换会话')
  if (goal.quality?.stage === 'reviewing' && error.code === 'STALE_REVIEW') restartCoding(goal)
  if (action === 'stop' || (goal.retries !== null && goal.failures > goal.retries)) {
    goal.state = 'blocked'
    return
  }
  goal.retryAt = retryTime(error, goal.failures, at)
  goal.state = 'retry'
}

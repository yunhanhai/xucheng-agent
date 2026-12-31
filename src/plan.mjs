import { randomUUID } from 'node:crypto'

const planning = '你是主会话，职责是分析和安排工作。按用户目标核对约束、现状、依赖和验收方式。' +
  '重新规划时，plan.previous 是上次分工，state 表示当时状态。按最新 notes 重新判断哪些要求仍适用，summaryTruncated 表示旧摘要有省略。' +
  '分析未完成时用 working 保存累计结论和下一步，换段后仍由你继续，直到能给出完整安排。仅提供公开进度与结论。' +
  '分析完成后返回 done，answer 简短说明安排，同时返回顶层 tasks 数组，按依赖顺序给出 1 至 32 项。' +
  '每项为 {"title":"简短标题","description":"独立、具体的任务范围、交付物及验收要求"}。只安排当前仍需完成的工作。' +
  '子会话将依次执行，交接已有成果，最后由你汇总。你不能执行子任务或提交 edits。'
const executing = '你在独立的子会话中执行 plan.task，按当前修订的任务要求工作。plan.summary 是规划结论，plan.tasks 是整体安排。' +
  '核对每项 description 的完整要求。execution 是后台记录的编辑路径和命令结果，checks 中的 step 是发起轮次，' +
  'totalFiles 和 totalChecks 保留总数，返回最近16个路径和8份报告。result 和 evidence 是此前执行者的成果和说明，请结合实际代码判断。' +
  '沿用前序成果，只完成本项，保留其他任务的工作。完成时用 done 提交 answer，evidence 写清已做与未做的验证。' +
  '需要更多轮时用 working 和明确的 next，后续任务由后台分配。'
const summarizing = '你是负责最终交付的主会话。所有子任务均已返回，请结合 plan.tasks 中的最新修订和成果、当前工作区和用户要求汇总答案。' +
  '逐项对照 description、evidence 和 execution 的真实编辑与命令记录，按报告结果说明验证范围，' +
  '命令检查只覆盖相应程序。没有实际验收的子任务请说明。' +
  '核对未完可用 working 继续，需要用户处理时用 blocked。只读汇总，禁止提交 edits 或重新派发。' +
  '以 done 和 answer 给出完整交付结果。仅陈述已有的检查证据。'

const codeInstructions = {
  planning: '主会话只能读取和检索。上次分工中的 execution 记录该修订实际编辑过的文件和命令结果。用 checks 中的 id 读取原报告，结合当前文件核对，避免重复执行。' +
    '子任务可使用 code.toolCommands 中的命令准备依赖、编译，也可提前运行 testCmd。把这些步骤编入对应的实现任务。整体验收由后台在汇总完成后统一执行。',
  executing: '整体验收在主会话汇总后运行。若本项要求提前测试，请调用 runTest。已有结果满足要求时直接返回 done。',
  summarizing: '后台在本次 done 后执行整体验收，失败由专门的子任务修复。请直接汇总已知成果，不要等待命令返回。'
}

export function planInstructions(stage, code) {
  return { planning, executing, summarizing }[stage] + (code ? codeInstructions[stage] : '')
}

export function activeTask(plan) {
  return plan?.tasks.find(task => task.state === 'running')
}

export function taskExecution(goal, task) {
  const taskCycle = task.cycle ?? goal.plan?.cycle
  const matches = (assignment, cycle) => task.id && assignment?.id === task.id &&
    (assignment.revision ?? 0) === (task.revision ?? 0) && (taskCycle == null || cycle == null || taskCycle === cycle)
  const steps = goal.checkpoints.slice(0, task.completedStep ?? goal.checkpoints.length).filter(step => {
    const plan = step.input?.plan
    return matches(plan?.task, plan?.cycle ?? step.input?.session?.cycle)
  })
  const committed = new Set(steps.map(step => step.check?.id).filter(Boolean))
  const recovered = (goal.errors || []).filter(error => {
    const checked = error.check?.id && error.check.id === error.attemptId
    const edited = Array.isArray(error.editStates) && error.editedFiles?.length
    return error.action === 'reconciled' && (checked || edited) && (!checked || !committed.has(error.check.id)) &&
      matches(error.task, error.cycle ?? error.session?.cycle) &&
      (!task.completedStep || error.afterStep < task.completedStep)
  })
  const records = steps.map(step => ({ number: step.number, afterStep: step.number - 1, at: step.at,
    editedFiles: step.editedFiles, check: step.check })).concat(recovered.map(error => ({
    number: null, afterStep: error.afterStep, at: error.at, editedFiles: error.editedFiles,
    check: error.check?.id === error.attemptId ? error.check : undefined, reconciled: true
  })))
  // A checked operation precedes the next committed model checkpoint.
  records.sort((a, b) => a.afterStep - b.afterStep || Number(Boolean(b.reconciled)) - Number(Boolean(a.reconciled)) ||
    (a.at || '').localeCompare(b.at || ''))
  const editedPaths = records.flatMap(record => record.editedFiles || [])
  const files = [...new Set(editedPaths.toReversed())].toReversed()
  const checks = new Map()
  for (const record of records) {
    const { check } = record
    if (!check?.id || checks.has(check.id)) continue
    const { id, passed, exitCode, reason, purpose, argv } = check
    checks.set(id, { id, step: record.number, passed, exitCode, reason, purpose: purpose || 'model', argv: argv || goal.testCmd,
      ...(record.reconciled && { reconciled: true, afterStep: record.afterStep }) })
  }
  return { editedFiles: files.slice(-16), totalFiles: files.length, checks: [...checks.values()].slice(-8), totalChecks: checks.size }
}

// The desktop groups old sessions by task ID. Index each dispatched task once,
// including older goals that never saved a plan.previous with IDs.
export function pastTaskExecutions(goal) {
  const current = new Set(goal.plan.tasks.map(task => task.id))
  const past = new Map()
  function records(task, cycle) {
    if (!task?.id || current.has(task.id)) return
    const { id, revision = 0 } = task
    const prior = past.get(id)
    if (prior && revision < prior.revision) return
    if (prior && revision === prior.revision) {
      prior.cycle ??= cycle
      return prior
    }
    const source = { revision, cycle, checkpoints: [], errors: [], testCmd: goal.testCmd }
    past.set(id, source)
    return source
  }
  for (const step of goal.checkpoints) {
    const plan = step.input?.plan
    records(plan?.task, plan?.cycle ?? step.input?.session?.cycle)?.checkpoints.push(step)
  }
  for (const error of goal.errors) records(error.task, error.cycle ?? error.session?.cycle)?.errors.push(error)
  return Object.fromEntries(Array.from(past, ([id, source]) => {
    const { revision, cycle } = source
    return [id, { revision, cycle, execution: taskExecution(source, { id, revision, cycle }) }]
  }))
}

export function checkExecution(goal, id) {
  if (typeof id !== 'string' || !id) return
  const step = goal.checkpoints?.find(step => step.check?.id === id)
  const recovered = !step && goal.errors?.find(error => error.action === 'reconciled' &&
    error.attemptId === id && error.check?.id === id)
  if (step || recovered) {
    const task = step ? step.input?.plan?.task : recovered.task
    const cycle = step ? step.input?.plan?.cycle : recovered.cycle ?? recovered.session?.cycle
    return { sessionId: step ? step.sessionId : recovered.sessionId,
      ...(cycle != null && { cycle }),
      ...(step ? { step: step.number } : { afterStep: recovered.afterStep, reconciled: true }),
      ...(task && { task: { id: task.id, title: task.title, description: task.description, revision: task.revision ?? 0 } }) }
  }
  const finish = goal.finishExecutions?.find(record => record.id === id)
  if (finish?.session?.id) return { sessionId: finish.session.id, afterStep: finish.afterStep,
    ...(finish.cycle != null && { cycle: finish.cycle }) }
  const legacy = legacyFinishExecution(goal, id)
  const changed = goal.errors?.find(error => error.code === 'WORKSPACE_CHANGED' &&
    error.purpose === 'finish' && error.attemptId === id)
  const sessionId = changed?.sessionId || changed?.session?.id
  if (!sessionId) return legacy
  const execution = { ...(legacy?.sessionId === sessionId && legacy), sessionId }
  const cycle = changed.cycle ?? changed.session?.cycle
  if (cycle != null) execution.cycle = cycle
  if (changed.afterStep != null) execution.afterStep = changed.afterStep
  return execution
}

function legacyFinishExecution(goal, id) {
  const receiver = goal.checkpoints?.findIndex(step => step.input?.lastRealTest?.id === id &&
    step.input.lastRealTest.purpose === 'finish') ?? -1
  const current = goal.lastRealTest?.id === id && goal.lastRealTest.purpose === 'finish'
  const afterStep = receiver >= 0 ? receiver : current ? goal.checkpoints?.length : 0
  const source = afterStep && goal.checkpoints[afterStep - 1]
  // A recorded review checkpoint ties a legacy finish to its issuing session.
  const reviewed = source?.kind === 'model' && source.result?.status === 'done' &&
    (source.review?.verdict === 'pass' || source.check?.passed && source.check.purpose !== 'tool' &&
      !source.input?.quality && (!source.input?.plan || source.input.plan.stage === 'summarizing'))
  const sessionId = source?.sessionId || source?.input?.session?.id
  if (!reviewed || !sessionId) return
  const cycle = source.input?.plan?.cycle ?? source.input?.session?.cycle
  return { sessionId, afterStep, ...(cycle != null && { cycle }) }
}

// This is the shared brief. The raw message history stays inside each role's current session.
export function planBrief(goal) {
  const { stage, cycle, tasks, previous } = goal.plan
  const outline = tasks.map(task => {
    const { id, title, description, revision = 0, state, completedStep } = task
    const item = { id, title, description, revision, execution: taskExecution(goal, task) }
    if (goal.quality?.stage === 'reviewing') return item
    item.state = state
    const result = completedStep && goal.checkpoints[completedStep - 1]?.result
    if (result) Object.assign(item, { completedStep, result: result.answer, evidence: result.evidence })
    return item
  })
  if (goal.quality?.stage === 'reviewing') {
    return { stage, cycle, tasks: outline }
  }
  if (stage === 'planning') return { stage, cycle, previous }
  const task = activeTask(goal.plan)
  const planningStep = goal.checkpoints.findLast(step => step.input.plan?.stage === 'planning' && step.result.status === 'done')
  return { stage, cycle, summary: planningStep?.result.summary, task, tasks: outline }
}

function newTask(title, description) {
  return { id: randomUUID(), title, description, revision: 0, state: 'pending' }
}

export function readPlan(raw, stage, status) {
  const data = JSON.parse(raw)
  if (stage !== 'executing' && data.edits?.length) throw new Error('主会话只负责分析和汇总，文件修改请分配给子任务。')
  if (stage !== 'planning' || status !== 'done') return
  if (!Array.isArray(data.tasks) || !data.tasks.length || data.tasks.length > 32) {
    throw new Error('主会话完成分析后需要在 tasks 中列出 1 至 32 个子任务。')
  }
  return data.tasks.map(task => {
    if (typeof task?.title !== 'string' || !task.title.trim() || task.title.trim().length > 100 ||
        typeof task.description !== 'string' || !task.description.trim() || task.description.trim().length > 4000) {
      throw new Error('每个子任务都需要简短标题（1 到 100 字）和明确的任务要求（1 到 4000 字）。')
    }
    return newTask(task.title.trim(), task.description.trim())
  })
}

// Called in the same store transaction that commits the successful turn.
export function advancePlan(goal, tasks) {
  const plan = goal.plan
  if (plan.stage === 'planning') {
    plan.tasks = tasks
    delete plan.previous
  } else if (plan.stage === 'executing') {
    const task = activeTask(goal.plan)
    task.state = 'done'
    task.completedStep = goal.checkpoints.length
  } else {
    plan.stage = 'done'
    return
  }
  const next = plan.tasks.find(task => task.state === 'pending')
  if (next) {
    next.state = 'running'
    plan.stage = 'executing'
    return '开始子任务'
  }
  plan.stage = 'summarizing'
  return '子任务已完成，返回主会话'
}

export function repairPlan(goal, issue) {
  const task = issue
    ? newTask('修复复核发现的问题', '复现并修复反例，补上回归测试，检查相关调用。' + issue.scenario)
    : newTask('修复验收失败', '核对最近的实际验收结果 lastRealTest，修复尚未通过的部分，保留已有成果和测试。')
  task.state = 'running'
  goal.plan.tasks.push(task)
  goal.plan.stage = 'executing'
}

export function restartPlan(goal) {
  const { cycle, tasks } = goal.plan
  // A second change of brief can arrive before the new planner has assigned any work.
  const previous = tasks.length ? tasks.map(({ id, title, description, revision = 0, state, completedStep }) => ({
    id, cycle, title, state, description, revision,
    ...(completedStep && { completedStep, summary: goal.checkpoints[completedStep - 1].result.summary }),
    ...(id && { execution: taskExecution(goal, { id, cycle, revision, completedStep }) })
  })) : goal.plan.previous ?? []
  goal.plan = { stage: 'planning', cycle: cycle + 1, previous, tasks: [] }
}

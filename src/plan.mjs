import { randomUUID } from 'node:crypto'

const planning = '你是主会话，职责是分析和安排工作。按用户目标核对约束、现状、依赖和验收方式。' +
  '分析未完成时用 working 保存累计结论和下一步，换段后仍由你继续，直到能给出完整安排。仅提供公开进度与结论。' +
  '分析完成后返回 done，answer 简短说明安排，同时返回顶层 tasks 数组，按依赖顺序给出 1 至 32 项。' +
  '每项为 {"title":"简短标题","description":"独立、具体的任务范围、交付物及验收要求"}。只安排当前仍需完成的工作。' +
  '子会话将依次执行，交接已有成果，最后由你汇总。你不能执行子任务或提交 edits。'
const executing = '你在独立的子会话中执行 plan.task，按当前修订的任务要求工作。plan.summary 是规划结论，plan.tasks 是整体安排。' +
  '沿用前序成果，只完成本项，保留其他任务的工作。只返回本项的进度和交付结果，完成时用 done 提交 answer。' +
  '需要更多轮时用 working 和明确的 next，后续任务由后台分配。'
const summarizing = '你是负责最终交付的主会话。所有子任务均已返回，请结合 plan.tasks 中的最新修订和成果、当前工作区和用户要求汇总答案。' +
  '核对未完可用 working 继续，需要用户处理时用 blocked。只读汇总，禁止提交 edits 或重新派发。' +
  '以 done 和 answer 给出完整交付结果。仅陈述已有的检查证据。'

const codeInstructions = {
  planning: '主会话只能读取和检索。子任务可使用 code.toolCommands 中的命令准备依赖、编译，也可提前运行 testCmd。把这些步骤编入对应的实现任务。整体验收由后台在汇总完成后统一执行。',
  executing: '整体验收在主会话汇总后运行。若本项要求提前测试，请调用 runTest。已有结果满足要求时直接返回 done。',
  summarizing: '后台在本次 done 后执行整体验收，失败由专门的子任务修复。请直接汇总已知成果，不要等待命令返回。'
}

export function planInstructions(stage, code) {
  return { planning, executing, summarizing }[stage] + (code ? codeInstructions[stage] : '')
}

export function activeTask(plan) {
  return plan?.tasks.find(task => task.state === 'running')
}

// This is the shared brief. The raw message history stays inside each role's current session.
export function planBrief(goal) {
  const { stage, cycle, tasks, previous } = goal.plan
  if (goal.quality?.stage === 'reviewing') {
    return { stage, cycle, tasks: tasks.map(({ title, revision, description }) => ({ title, ...(revision && { revision, description }) })) }
  }
  if (stage === 'planning') return { stage, cycle, previous }
  const task = activeTask(goal.plan)
  const planningStep = goal.checkpoints.findLast(step => step.input.plan?.stage === 'planning' && step.result.status === 'done')
  const outline = tasks.map(({ title, state, description, revision, completedStep }) => {
    const item = { title, state }
    if (revision && state !== 'running') Object.assign(item, { revision, description })
    if (completedStep) item.result = goal.checkpoints[completedStep - 1].result.answer
    return item
  })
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
  // Keep the prior assignments available while reconsidering the unfinished work.
  const previous = tasks.map(({ title, description, revision, state, completedStep }) => ({
    title, state,
    ...((!completedStep || revision) && { description, revision }),
    ...(completedStep && { summary: goal.checkpoints[completedStep - 1].result.summary })
  }))
  goal.plan = { stage: 'planning', cycle: cycle + 1, previous, tasks: [] }
}

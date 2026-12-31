import { randomUUID } from 'node:crypto'
import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { applyPatch, digest, expectedAfterPatch, fingerprints, git, regularPath, repository, snapshot, targetConflict } from './code-workspace.mjs'
import { verifyCode } from './acceptance.mjs'
import { requireApproval } from './quality-review.mjs'
import { CodeArchive } from './code-archive.mjs'

// The Windows project root is canonicalized when the goal is created.
function overlap(batch, files) {
  const names = new Set(batch.files.map(name => name.toLowerCase()))
  return files.filter(name => names.has(name.toLowerCase()))
}
const activeBatch = batch => !batch.undone && !batch.supersededBy

function overlappingBatches(goals, goal, files) {
  return goals.filter(other => other.project === goal.project)
    .flatMap(other => other.batches.filter(batch => activeBatch(batch) && overlap(batch, files).length))
}

export class CodeReview {
  constructor(store, isExecuting, signal = new AbortController().signal) {
    this.store = store
    this.isExecuting = isExecuting
    this.busy = new Set()
    this.verifying = new Set()
    this.signal = signal
    this.archiver = new CodeArchive(store, signal)
  }

  async run(input) {
    const goal = this.store.get(input.id)
    if (goal.executor !== 'code') throw new Error('该操作需要代码目标。')
    if (this.isExecuting(goal.id) || ['running', 'retry', 'queued'].includes(goal.state)) throw new Error('请先暂停目标，等待执行停止。')
    if (this.busy.has(goal.project)) throw new Error('该项目正在审查，请稍后再试。')
    this.busy.add(goal.project)
    try {
      if (input.command === 'archive-reconcile') return await this.archiver.reconcile(goal)
      if (goal.archiveTx) throw new Error('上次归档操作中断，请先运行 archive-reconcile。')
      if (input.command === 'restore') return await this.archiver.restore(goal)
      if (goal.state === 'archived') throw new Error('目标已归档，请先恢复工作树。')
      if (input.command === 'reconcile') return await this.reconcile(goal)
      if (goal.reviewTx) throw new Error('上次文件操作中断，请先运行 reconcile。')
      if (goal.inFlight) throw new Error('目标存在结果未知的执行，请先核对并继续。')
      if (input.command === 'archive-preview') return await this.archiver.preview(goal)
      if (input.command === 'archive') return await this.archiver.archive(goal, input.hash)
      if (input.command === 'diff') {
        const view = await snapshot(goal, input.files)
        const result = { files: view.files, hash: view.hash, text: view.patch.toString('utf8').slice(0, 220000), truncated: view.patch.length > 220000 }
        if (input.files) {
          // A read-only preview remains useful even when writing the original is unsafe.
          try { result.conflict = await this.applicationConflict(goal, view.files) }
          catch (error) { result.conflict = { message: error.message, files: view.files } }
        }
        return result
      }
      if (input.command === 'finish') {
        if (goal.state !== 'review') throw new Error('目标需先通过验收并进入 review。')
        if (!isDeepStrictEqual(goal.notes, goal.checkpoints.at(-1)?.input.notes)) {
          throw new Error('验收后收到新的用户补充，请 resume 后重新验收。')
        }
        this.verifying.add(goal.id)
        const before = await snapshot(goal)
        this.signal.throwIfAborted()
        if (before.hash !== goal.lastRealTest?.workspaceHash) throw new Error('验收后的文件已变化，请 resume 后重新验收。')
        requireApproval(goal, before.hash)
        const runId = randomUUID()
        this.store.change(goal.id, current => {
          current.finishExecutions ||= []
          current.finishExecutions.push({ id: runId, session: structuredClone(current.session),
            afterStep: current.checkpoints.length, ...(current.plan && { cycle: current.plan.cycle }) })
          current.inFlight = { id: runId, phase: 'check', at: new Date().toISOString() }
        })
        const check = await verifyCode(goal, runId, this.signal, (workerPid, report) => {
          this.signal.throwIfAborted()
          this.store.change(goal.id, current => { Object.assign(current.inFlight, { workerPid, report }) })
        }, 'finish')
        // Leave the saved attempt for recovery if shutdown interrupts either operation.
        if (this.signal.aborted) throw new Error('完成前复验中断，请重启后台后核对。')
        const after = await snapshot(goal)
        if (this.signal.aborted) throw new Error('完成前复验中断，请重启后台后核对。')
        const changed = before.hash !== after.hash
        if (changed) delete check.workspaceHash
        else check.workspaceHash = after.hash
        this.store.change(goal.id, current => {
          current.inFlight = null
          current.lastRealTest = check
          current.state = check.passed && !changed ? 'completed' : 'blocked'
          if (changed) current.errors.push({
            at: check.finishedAt, sessionId: goal.session.id, session: { ...goal.session },
            attemptId: runId, purpose: 'finish', action: 'stop', code: 'WORKSPACE_CHANGED',
            message: '完成前复验期间工作树发生变化，请核对改动后重新验收。'
          })
        })
        return this.store.get(goal.id)
      }
      if (input.command === 'apply') return await this.apply(goal, input)
      if (input.command === 'undo') return await this.undo(goal, input.batch)
      throw new Error('未知审查操作。')
    } finally {
      this.verifying.delete(goal.id)
      this.busy.delete(goal.project)
    }
  }

  pendingConflict(goal, files) {
    for (const other of this.store.goals) {
      if (other.id === goal.id || other.project !== goal.project || !other.reviewTx) continue
      const shared = overlap(other.reviewTx.batch, files)
      if (shared.length) return { message: '另一条对话的文件操作中断。请先到该对话核对文件状态。', files: shared, goalId: other.id }
    }
  }

  async applicationConflict(goal, files) {
    const pending = this.pendingConflict(goal, files)
    if (pending) return pending
    const conflict = await targetConflict(goal, files)
    // Receipts describe file writes, not who changed the project's HEAD.
    if (conflict?.kind === 'head-changed') return conflict
    for (const batch of goal.batches.filter(activeBatch)) {
      const shared = overlap(batch, files)
      if (shared.length) return { message: '所选文件已有应用记录。请先核对下方的批次，避免重复应用。', files: shared }
    }
    if (conflict) {
      const related = this.store.goals.find(other => other.id !== goal.id && other.project === goal.project &&
        other.batches.some(batch => activeBatch(batch) && overlap(batch, conflict.files).length))
      if (related) conflict.goalId = related.id
    }
    return conflict
  }

  // Save the receipt and retire overlapping undo actions in a single commit, including on recovery.
  recordApplication(goal, batch) {
    this.store.commit(goals => {
      const current = goals.find(item => item.id === goal.id)
      // Matching file bytes alone do not establish the order of interrupted legacy writes.
      for (const previous of overlappingBatches(goals, goal, batch.files)) {
        if (!current.reviewTx.previousBatchIds?.includes(previous.id)) {
          throw new Error('中断记录与其他批次重叠，无法确认应用顺序。请人工核对原项目。')
        }
        previous.supersededBy = { goalId: goal.id, batchId: batch.id }
      }
      current.batches.push(batch)
      current.reviewTx = null
    })
  }

  async apply(goal, input) {
    const view = await snapshot(goal, input.files)
    if (!input.files?.length || view.hash !== input.hash) throw new Error('差异已变化，请重新预览。')
    requireApproval(goal, view.workspaceHash)
    const conflict = await this.applicationConflict(goal, view.files)
    if (conflict) throw new Error(conflict.message + ' ' + conflict.files.join('、'))
    await applyPatch(goal.project, view.patch, { check: true })
    const before = await fingerprints(goal.project, view.files)
    const expected = await expectedAfterPatch(goal, view.files, view.patch)
    const index = await this.indexHash(goal, view.files)
    const batch = { id: randomUUID(), files: view.files, base: goal.base, hash: view.hash, before, after: expected, index, undone: false, originals: true }
    const dir = join(goal.runtime, 'patches')
    const originals = join(dir, batch.id + '.before')
    await mkdir(originals, { recursive: true })
    for (const [number, [name, mode, hash]] of before.entries()) {
      if (mode === null) continue
      const bytes = await readFile(await regularPath(goal.project, name))
      if (digest(bytes) !== hash) throw new Error('保存原始文件时内容已变化，请重新预览。')
      await writeFile(join(originals, String(number)), bytes, { flush: true })
    }
    await writeFile(join(dir, batch.id + '.patch'), view.patch, { flush: true })
    const previousBatchIds = overlappingBatches(this.store.goals, goal, view.files).map(item => item.id)
    this.store.change(goal.id, current => { current.reviewTx = { action: 'apply', batch, before, expected, previousBatchIds } })
    // Any failure from here retains the transaction, including a failed state save.
    const changed = await targetConflict(goal, view.files)
    if (changed) throw new Error(changed.message + ' ' + changed.files.join('、'))
    if (!isDeepStrictEqual(await fingerprints(goal.project, view.files), before)) throw new Error('写入前文件已变化，请核对。')
    await applyPatch(goal.project, view.patch)
    batch.after = await fingerprints(goal.project, view.files)
    if (!isDeepStrictEqual(batch.after, expected)) throw new Error('应用结果与预期不一致，请核对文件操作记录。')
    this.recordApplication(goal, batch)
    return batch
  }

  async undo(goal, id) {
    const batch = goal.batches.find(item => item.id === id && !item.undone)
    if (!batch) throw new Error('应用批次不存在或已经撤销。')
    if (batch.supersededBy) throw new Error('该批次涉及的文件有后续应用，无法再整体撤销。请核对批次 ' + batch.supersededBy.batchId + '。')
    const pending = this.pendingConflict(goal, batch.files)
    if (pending) throw new Error(pending.message + ' ' + pending.files.join('、'))
    // Older stores may contain multiple live receipts with no reliable ordering.
    if (overlappingBatches(this.store.goals, goal, batch.files).some(item => item.id !== id)) {
      throw new Error('多条对话有重叠的应用记录，无法确认应用顺序。已停止撤销，请人工核对原项目。')
    }
    if ((await repository(goal.project)).head !== batch.base ||
        !isDeepStrictEqual(await fingerprints(goal.project, batch.files), batch.after) ||
        await this.indexHash(goal, batch.files) !== batch.index) {
      throw new Error('应用后文件、暂存区或提交已有变化，撤销已停止。')
    }
    const patch = await readFile(join(goal.runtime, 'patches', batch.id + '.patch'))
    if (digest(patch) !== batch.hash) throw new Error('保存的补丁已变化。')
    const originals = []
    if (batch.originals) {
      for (const [number, [name, mode, hash]] of batch.before.entries()) {
        await regularPath(goal.project, name)
        const bytes = mode === null ? null : await readFile(join(goal.runtime, 'patches', batch.id + '.before', String(number)))
        if (bytes !== null && digest(bytes) !== hash) throw new Error('保存的原始文件已变化，撤销已停止。')
        originals.push(bytes)
      }
    } else {
      await applyPatch(goal.project, patch, { reverse: true, check: true })
    }
    this.store.change(goal.id, current => {
      current.reviewTx = { action: 'undo', batch, before: batch.after, expected: batch.before }
    })
    if (!isDeepStrictEqual(await fingerprints(goal.project, batch.files), batch.after) ||
        await this.indexHash(goal, batch.files) !== batch.index ||
        (await repository(goal.project)).head !== batch.base) throw new Error('撤销前文件、暂存区或提交已变化。')
    if (batch.originals) {
      for (const [number, [name, mode]] of batch.before.entries()) {
        const path = await regularPath(goal.project, name)
        if (mode === null) await rm(path)
        else {
          await mkdir(dirname(path), { recursive: true })
          await writeFile(path, originals[number], { flush: true })
          await chmod(path, mode & 0o777)
        }
      }
    } else {
      await applyPatch(goal.project, patch, { reverse: true })
    }
    if (!isDeepStrictEqual(await fingerprints(goal.project, batch.files), batch.before)) {
      throw new Error('撤销结果与原始文件不一致，请核对文件操作记录。')
    }
    this.store.change(goal.id, current => {
      current.batches.find(item => item.id === id).undone = true
      current.reviewTx = null
    })
    return this.store.get(goal.id).batches.find(item => item.id === id)
  }

  async indexHash(goal, files) {
    return digest(await git(goal.project, ['ls-files', '--stage', '-z', '--', ...files]))
  }

  async reconcile(goal) {
    const tx = goal.reviewTx
    if (!tx) throw new Error('没有待核对的文件操作。')
    if ((await repository(goal.project)).head !== tx.batch.base ||
        await this.indexHash(goal, tx.batch.files) !== tx.batch.index) throw new Error('提交或暂存区已变化，请先核对。')
    const actual = await fingerprints(goal.project, tx.batch.files)
    const before = isDeepStrictEqual(actual, tx.before)
    const after = isDeepStrictEqual(actual, tx.expected)
    if (!before && !after) throw new Error('现场不匹配操作前后记录，请先核对文件并恢复到任一已记录状态。')
    if (after && tx.action === 'apply') {
      const pending = this.pendingConflict(goal, tx.batch.files)
      if (pending) throw new Error(pending.message + ' ' + pending.files.join('、'))
      this.recordApplication(goal, { ...tx.batch, after: actual })
    } else this.store.change(goal.id, current => {
      if (after && tx.action === 'undo') current.batches.find(item => item.id === tx.batch.id).undone = true
      current.reviewTx = null
    })
    return { reconciled: after ? 'applied' : 'unchanged', goal: goal.id }
  }
}

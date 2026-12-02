import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, writeState } from './storage'
import { createSnapshot } from './snapshots'
import { chapterFingerprint } from './cuts'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import type { CutRange, Item, Parameters, Role, Snapshot, State } from './types'

export function createWorkspace() {
  let current: State = readState() ?? { items: structuredClone(seedRecords), cuts: [], runs: [], handoffs: [], role: 'operator' }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    saveCut(source: CutRange) {
      if (current.role !== 'operator') return '当前身份仅可查看删剪方案。'
      if (!Number.isFinite(source.start) || !Number.isFinite(source.end)) return '请填写有效的删剪起止时间。'
      if (source.start < 0) return '删剪起点不能早于片首。'
      if (source.end <= source.start) return '删剪区间的终点必须晚于起点。'
      if (source.end > 3600) return '删剪终点超出可录入的时间范围。'
      const cut: CutRange = { id: source.id || crypto.randomUUID(), start: source.start, end: source.end, note: source.note.trim() }
      const cuts = source.id ? current.cuts.map(existing => existing.id === source.id ? cut : existing) : [...current.cuts, cut]
      return commit({ ...current, cuts })
    },
    removeCut(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看删剪方案。'
      return commit({ ...current, cuts: current.cuts.filter(cut => cut.id !== id) })
    },
    removeCuts(ids: string[]) {
      if (current.role !== 'operator') return '当前身份仅可查看删剪方案。'
      const dropped = new Set(ids)
      return commit({ ...current, cuts: current.cuts.filter(cut => !dropped.has(cut.id)) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario, current.cuts)
        // 同底稿、同参数、同删剪方案重跑不新增待签稿，沿用既有演算。
        const existing = current.runs.some(row => row.fingerprint === run.fingerprint)
        if (existing) return '相同底稿、参数与删剪方案已演算过，未新增待签稿。'
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    // 按原底稿与当前删剪方案重算；仅用于判断待签稿是否失效，不改写历史快照。
    // 已签发的凭证按当时时间码冻结，永远不参与复核。
    revalidate(run: Snapshot): boolean {
      if (current.handoffs.some(handoff => handoff.runId === run.id)) return false
      const items = run.inputIds?.map(id => current.items.find(item => item.id === id)).filter((item): item is Item => Boolean(item)) ?? []
      if (!run.inputIds?.length || items.length !== run.inputIds.length) return true
      const before = chapterFingerprint(run.result.chapters ?? [])
      const after = chapterFingerprint(evaluate(items, run.parameters, current.cuts).chapters)
      return before !== after
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      const run = current.runs.find(row => row.id === runId)
      if (!run) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      if (this.revalidate(run)) return '删剪方案更新后章节已有变化，这份待签稿已失效，请重算后再签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
  }
}

export const workspace = createWorkspace()

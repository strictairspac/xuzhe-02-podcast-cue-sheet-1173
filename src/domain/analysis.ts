import { isRemoved, normalizeCuts, removedDuration, toFinalTime } from '../core/cuts'
import type { Chapter, CutRange, Finding, Item, Parameters, Result } from '../core/types'

type Cut = { item: Item; at: number; rawAt: number; anchor: boolean }
type Plan = { cuts: Cut[]; anchors: number; shift: number }

function preferred(candidate: Plan, current: Plan): boolean {
  if (candidate.cuts.length !== current.cuts.length) return candidate.cuts.length > current.cuts.length
  if (candidate.anchors !== current.anchors) return candidate.anchors > current.anchors
  return candidate.shift < current.shift
}

function time(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}

export function evaluate(items: Item[], p: Parameters, rawCuts: CutRange[] = []): Result {
  const duration = Number(p.duration)
  const minimum = Number(p.minimum)
  const tolerance = Number(p.tolerance)
  const cuts = normalizeCuts(rawCuts, Number.isFinite(duration) ? duration : undefined)
  const finalDuration = Number.isFinite(duration) ? Math.max(0, duration - removedDuration(cuts)) : 0
  const empty: Plan = { cuts: [], anchors: 0, shift: 0 }
  const active = items.filter(item => item.values.include === '采用')
    .sort((left, right) => Number(left.values.at) - Number(right.values.at) || left.id.localeCompare(right.id))
  let states = new Map([[0, empty]])
  if (!Number.isFinite(duration) || finalDuration < minimum) {
    return {
      headline: '成片时长不足以生成章节',
      summary: '请减少最短章节秒数、修正总时长，或调整删剪区间。',
      metrics: [], findings: [], chapters: [],
      plot: { title: '发布章节跨度', unit: 's', variant: 'bars', marks: [] },
    }
  }

  // 动态规划只在成片时间码上推进：最后一个切点决定后续切点是否可行。
  for (const item of active) {
    const raw = Number(item.values.at)
    const silence = Number(item.values.silence)
    if (isRemoved(raw, cuts)) continue
    const finalRaw = toFinalTime(raw, cuts)
    // 删到的静音锚不用：锚点本身落在删剪区间内时只保留编辑建议位置。
    const silenceRemoved = isRemoved(silence, cuts)
    const nearby = !silenceRemoved && Math.abs(raw - silence) <= tolerance
    const options = [{ at: finalRaw, anchor: nearby && silence === raw }]
    if (nearby && silence !== raw) options.push({ at: toFinalTime(silence, cuts), anchor: true })
    const next = new Map(states)
    for (const [last, plan] of states) {
      for (const option of options) {
        // 片首、片尾与相邻切点都按成片时间校验最短章节时长。
        if (!(option.at - last >= minimum && finalDuration - option.at >= minimum)) continue
        const candidate: Plan = {
          cuts: [...plan.cuts, { ...option, rawAt: raw, item }],
          anchors: plan.anchors + Number(option.anchor),
          shift: plan.shift + Math.abs(option.at - finalRaw),
        }
        const stored = next.get(option.at)
        if (!stored || preferred(candidate, stored)) next.set(option.at, candidate)
      }
    }
    states = next
  }

  const plan = [...states.values()].reduce((best, choice) => preferred(choice, best) ? choice : best, empty)
  const used = new Map(plan.cuts.map(cut => [cut.item.id, cut]))
  const removed = new Map(active.filter(item => isRemoved(Number(item.values.at), cuts)).map(item => [item.id, true]))
  const findings: Finding[] = active.map(item => {
    const raw = Number(item.values.at)
    if (removed.has(item.id)) {
      return { id: item.id, title: item.name, detail: `原音轨 ${time(raw)} 落在删剪区间内，标记退出编排。`, value: '已删', tone: 'warn' }
    }
    const cut = used.get(item.id)
    if (!cut) {
      return { id: item.id, title: item.name, detail: '保留这一切点会缩短相邻章节，或与更优方案冲突。', value: time(toFinalTime(raw, cuts)), tone: 'warn' }
    }
    const finalSilence = isRemoved(Number(item.values.silence), cuts) ? null : toFinalTime(Number(item.values.silence), cuts)
    const anchorText = cut.anchor ? `贴合静音锚（成片 ${time(finalSilence ?? cut.at)}）` : (finalSilence === null ? '静音锚已随删剪移除，沿用编辑建议' : '沿用编辑建议')
    return {
      id: item.id, title: item.name,
      detail: `原音轨 ${time(raw)} → 成片 ${time(cut.at)}，${anchorText}。`,
      value: time(cut.at), tone: 'good',
    }
  })
  const chapters: Chapter[] = [
    { label: '开场', at: 0, anchor: false },
    ...plan.cuts.map(cut => ({ label: cut.item.name, at: cut.at, anchor: cut.anchor })),
  ]
  return {
    headline: `可用切点 ${plan.cuts.length} 处`,
    summary: `成片 ${time(finalDuration)}（删去 ${removedDuration(cuts)} 秒），已编排 ${chapters.length} 段章节，片首、片尾与相邻切点均满足最短 ${minimum} 秒。`,
    metrics: [
      { label: '章节总数', value: String(chapters.length), detail: `成片长度 ${time(finalDuration)}` },
      { label: '删剪时长', value: `${removedDuration(cuts)} s`, detail: `原片 ${time(duration)}，按原音轨录入` },
      { label: '静音锚点', value: String(plan.anchors), detail: `吸附半径 ±${tolerance} s，删到的锚不参与` },
      { label: '位移总量', value: `${plan.shift} s`, detail: '成片切点距编辑建议映射位置的偏移之和' },
    ],
    findings,
    chapters,
    plot: {
      title: '发布章节跨度', unit: 's', variant: 'bars',
      marks: chapters.map((chapter, index) => ({ label: chapter.label, value: (chapters[index + 1]?.at ?? finalDuration) - chapter.at, limit: minimum })),
    },
  }
}

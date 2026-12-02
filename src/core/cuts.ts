import type { CutRange } from './types'

// 合并相交或相邻的删剪区间，统一按起点排序。演算与复核都以合并后的区间为准。
// mergedIds 保留组成该区间的全部原始区间 id，供界面整组删除；指纹只看时间。
export type MergedCut = CutRange & { mergedIds: string[] }
export function normalizeCuts(cuts: CutRange[], duration?: number): MergedCut[] {
  const bounded = cuts
    .map(cut => ({ ...cut }))
    .filter(cut => Number.isFinite(cut.start) && Number.isFinite(cut.end) && cut.end > cut.start)
    .map(cut => {
      if (duration === undefined) return cut
      const start = Math.min(Math.max(0, cut.start), duration)
      const end = Math.min(Math.max(0, cut.end), duration)
      return { ...cut, start, end }
    })
    .filter(cut => cut.end > cut.start)
    .sort((a, b) => a.start - b.start || a.end - b.end)
  const merged: MergedCut[] = []
  for (const cut of bounded) {
    const last = merged[merged.length - 1]
    if (last && cut.start <= last.end) {
      last.end = Math.max(last.end, cut.end)
      last.mergedIds.push(cut.id)
    } else {
      merged.push({ ...cut, mergedIds: [cut.id] })
    }
  }
  return merged
}

export function removedDuration(cuts: CutRange[], duration?: number): number {
  return normalizeCuts(cuts, duration).reduce((total, cut) => total + cut.end - cut.start, 0)
}

// 原音轨时间 -> 成片时间。严格落入删剪区间内部的点不做映射（调用方先判定 isRemoved）。
// 落在删剪起点的点保留，映射到该区间删后衔接位置；落在终点的点已在区间之外，照常扣减。
export function toFinalTime(raw: number, cuts: CutRange[]): number {
  let result = raw
  for (const cut of normalizeCuts(cuts)) {
    if (cut.end <= raw || cut.start <= raw) result -= cut.end - cut.start
  }
  return result
}

// 区间为左闭右开：恰好落在删剪起点的点仍属于成片，只有严格落入区间内部才算删到。
export function isRemoved(raw: number, cuts: CutRange[]): boolean {
  return normalizeCuts(cuts).some(cut => raw > cut.start && raw < cut.end)
}

// 供待签稿复核与重跑去重使用：同底稿、同参数、同删剪方案应得到同一指纹。
export function planFingerprint(
  inputIds: string[],
  parameters: Record<string, number | string>,
  cuts: CutRange[],
): string {
  const orderedIds = [...inputIds].sort()
  const parameterText = Object.keys(parameters).sort().map(key => `${key}=${parameters[key]}`).join('|')
  const cutText = normalizeCuts(cuts).map(cut => `${cut.start}-${cut.end}`).join(',')
  return JSON.stringify({ inputs: orderedIds, parameters: parameterText, cuts: cutText })
}

export function chapterFingerprint(chapters: { label: string; at: number }[]): string {
  return JSON.stringify(chapters.map(chapter => [chapter.label, Math.round(chapter.at * 100) / 100]))
}

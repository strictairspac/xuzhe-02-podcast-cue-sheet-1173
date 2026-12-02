export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack' }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot; chapters: Chapter[] }
export type Parameters = Record<string, InputValue>

// 删剪区间始终按原音轨时间录入，单位秒；区间为左闭右开 [start, end)。
export type CutRange = { id: string; start: number; end: number; note: string }
export type Chapter = { label: string; at: number; anchor: boolean }

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = {
  id: string
  at: string
  scenario: string
  parameters: Parameters
  inputs: string[]
  inputIds: string[]
  cuts: CutRange[]
  fingerprint: string
  result: Result
}
export type Handoff = { runId: string; at: string; note: string }
export type State = { items: Item[]; cuts: CutRange[]; runs: Snapshot[]; handoffs: Handoff[]; role: Role }

import { planFingerprint } from './cuts'
import { evaluate } from '../domain/analysis'
import type { CutRange, Item, Parameters, Snapshot } from './types'

export function createSnapshot(items: Item[], values: Parameters, scenario: string, cuts: CutRange[] = []): Snapshot {
  const inputs = items.map(item => item.name + ' · ' + item.id)
  const inputIds = items.map(item => item.id)
  const parameters = { ...values }
  return {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    scenario, parameters, inputs, inputIds,
    cuts: cuts.map(cut => ({ ...cut })),
    fingerprint: planFingerprint(inputIds, parameters, cuts),
    result: evaluate(items, parameters, cuts),
  }
}

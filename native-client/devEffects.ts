import { battleCatalog } from '../src/data/collection'
import { displayCardName } from '../src/ui/cardLanguage'
import { effectRows, isAreaEffect, isReplacementOnly, normalizeEffectAssignments, visualEffects,
  type AssignedValue, type EffectAssignments } from '../src/ui/presentation/visualEffects'

const replacementNames = {
  portal: '传送门替换', eject: '飞入挤飞', earth: '破土而出', glow: '明光笼罩', mist: '迷雾替换',
  rappel: '绳降', spotlight: '聚光灯', window: '破窗进入',
}
const choices = Object.entries({ ...visualEffects, ...replacementNames, none: '无特效' }).map(([id, name]) => ({
  id: id as AssignedValue, name: id === 'crystal-ball' ? '回溯战场' : name, area: isAreaEffect(id as AssignedValue),
}))
const definitions = effectRows(battleCatalog)
export const initialDevEffects = (saved: object = {}) => normalizeEffectAssignments(saved)

export function devEffectView(assignments: EffectAssignments) {
  return {
    rows: definitions.map(row => ({ key: row.key, art: row.definitionId, name: displayCardName(row.name, row.definitionId),
      kind: row.kind, tag: row.tag, group: row.group, replacement: row.replacement,
      selected: assignments[row.key] ?? row.defaultFx ?? 'none', modified: Object.hasOwn(assignments, row.key) })),
    choices,
  }
}

export function updatedDevEffects(assignments: EffectAssignments, key: unknown, value: unknown): EffectAssignments {
  if (typeof key !== 'string' || typeof value !== 'string') throw Error('请选择特效条目。')
  const row = definitions.find(entry => entry.key === key)
  if (!row) throw Error('特效条目不存在。')
  const next = { ...assignments }
  if (value === 'default') delete next[key]
  else {
    const choice = choices.find(entry => entry.id === value)
    if (!choice || choice.id !== 'none' && choice.id !== 'portal' && isReplacementOnly(choice.id) !== !!row.replacement)
      throw Error('该特效不适用于此条目。')
    next[key] = choice.id
  }
  return next
}

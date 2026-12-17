import { baselinePolicy, type AiPolicy } from './ai'

const key = 'dimension-summon.ai-policy.v1'
export function readAiPolicy(): AiPolicy {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null')
    const weights = Object.keys(baselinePolicy) as (keyof AiPolicy)[]
    if (value && weights.every(id => Number.isFinite(value[id]) && value[id] >= .25 && value[id] <= 4)) {
      return { health: value.health, field: value.field, resources: value.resources, pressure: value.pressure }
    }
  } catch { /* Use the standard policy when storage is unavailable. */ }
  return baselinePolicy
}

export function saveAiPolicy(policy: AiPolicy) {
  localStorage.setItem(key, JSON.stringify(policy))
}

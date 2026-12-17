// Only imported test snapshots use these retired serialized identifiers.
const legacyCardEffects = new Set(['CARD_EFFECT_1', 'CARD_EFFECT_2', 'CARD_EFFECT_3', 'PASSIVE_CARD'])
const legacySkills = new Set(['SKILL_EFFECT_1', 'SKILL_EFFECT_2', 'SKILL_EFFECT_3', 'SUPER_SKILL'])

export function migrateLegacyEventTree(value: unknown) {
  if (Array.isArray(value)) {
    for (const item of value) migrateLegacyEventTree(item)
    return
  }
  if (!value || typeof value !== 'object') return
  const node = value as Record<string, unknown>
  const type = typeof node.type === 'string' ? node.type : ''
  if (legacyCardEffects.has(type)) {
    node.type = 'CARD_EFFECT'
    const payload = node.payload as Record<string, unknown> | undefined
    if (payload?.imageId) payload.imageTrigger = true
  } else if (legacySkills.has(type)) {
    node.type = 'SKILL_EFFECT'
    const payload = node.payload as Record<string, unknown> | undefined ?? {}
    if (type !== 'SKILL_EFFECT_1' && !payload.firstSegment) payload.skillFollowUp = true
    if (payload.linkedSegment) payload.linkedSkill = true
    delete payload.firstSegment
    delete payload.linkedSegment
    node.payload = payload
  }
  for (const entry of Object.values(node)) migrateLegacyEventTree(entry)
}

import type { GameEvent, PlayerId } from './events'
import type { Card, CardDefinition, Catalog, GameState, PriorCardUsage } from './model'

export const usageCardTypes = ['audio', 'image', 'cipher', 'plugin'] as const satisfies readonly CardDefinition['type'][]

export function packUsageTotal(usage: PriorCardUsage | undefined, pack: string) {
  const typed = Object.values(usage?.byType?.[pack] ?? {}).reduce((sum, count) => sum + count, 0)
  return Math.min(Number.MAX_SAFE_INTEGER, Math.max(typed, usage?.packs?.[pack] ?? 0))
}

export function wulinPluginFamilies(catalog: Catalog) {
  const plugins = Object.values(catalog.cards).filter(card => card.pack === 'wulin' && card.type === 'plugin')
  const ids = new Set(plugins.map(card => card.id))
  const upgrades = new Set(plugins.flatMap(card => card.pluginUpgrade && ids.has(card.pluginUpgrade) ? [card.pluginUpgrade] : []))
  return plugins.filter(card => !upgrades.has(card.id)).map(card => ({
    card,
    ids: card.pluginUpgrade && upgrades.has(card.pluginUpgrade) ? [card.id, card.pluginUpgrade] : [card.id],
  }))
}

export function usedDefinition(event: GameEvent, seat: PlayerId, catalog: Catalog) {
  if (event.type !== 'PLAY_CARD' || event.playerId !== seat || event.status !== 'resolved' ||
      event.rewound || event.context.replacedPlay) return
  const card = event.context.card as Card | undefined
  return card && catalog.cards[card.definitionId]
}

export function matchPackPlayCount(state: GameState, catalog: Catalog, seat: PlayerId, pack: string) {
  let count = packUsageTotal(state.players[seat].priorCardUsage, pack)
  for (const event of state.history) {
    if (usedDefinition(event, seat, catalog)?.pack === pack) count++
  }
  return Math.min(Number.MAX_SAFE_INTEGER, count)
}

export function matchCardUsage(state: GameState, catalog: Catalog, seat: PlayerId): PriorCardUsage {
  const preset = state.players[seat].priorCardUsage
  const packs = new Map(Object.entries(preset?.packs ?? {}))
  const byType = new Map(Object.entries(preset?.byType ?? {}).map(([pack, counts]) => [pack, { ...counts }]))
  for (const pack of byType.keys()) packs.set(pack, packUsageTotal(preset, pack))
  const plugins = new Set(preset?.wulinPlugins)
  const pluginFamilies = new Map(wulinPluginFamilies(catalog).flatMap(({ card, ids }) =>
    ids.map(id => [id, card.id] as const)))
  for (const event of state.history) {
    const definition = usedDefinition(event, seat, catalog)
    if (!definition) continue
    packs.set(definition.pack, Math.min(Number.MAX_SAFE_INTEGER, (packs.get(definition.pack) ?? 0) + 1))
    const counts = byType.get(definition.pack) ?? {}
    counts[definition.type] = Math.min(Number.MAX_SAFE_INTEGER, (counts[definition.type] ?? 0) + 1)
    byType.set(definition.pack, counts)
    const plugin = pluginFamilies.get(definition.id)
    if (plugin) plugins.add(plugin)
  }
  return {
    ...(packs.size && { packs: Object.fromEntries(packs) }),
    ...(byType.size && { byType: Object.fromEntries(byType) }),
    ...(plugins.size && { wulinPlugins: [...plugins] }),
  }
}

export function wulinPluginProgress(state: GameState, catalog: Catalog, seat: PlayerId) {
  const used = new Set(matchCardUsage(state, catalog, seat).wulinPlugins)
  const families = wulinPluginFamilies(catalog)
  const missing = families.filter(({ card }) => !used.has(card.id)).map(({ card }) => card.id)
  return { used: families.length - missing.length, total: families.length, missing,
    complete: families.length > 0 && missing.length === 0 }
}


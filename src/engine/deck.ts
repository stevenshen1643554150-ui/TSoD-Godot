export type DeckList = { units: readonly string[]; cards: readonly string[] }
type NamedCards = Readonly<Record<string, { name: string; derivedOnly?: boolean }>>

export function deckErrors(catalog: { units: NamedCards; cards: NamedCards }, list: DeckList,
  { allowRepeatedCards = false } = {}): string[] {
  const problems: string[] = []
  const units = list.units.map(id => Object.hasOwn(catalog.units, id) && !catalog.units[id].derivedOnly ? catalog.units[id].name : undefined)
  if (units.length !== 3 || units.includes(undefined) || new Set(units).size !== 3) {
    problems.push('必须构筑三个不同的随从。')
  }
  if (list.cards.length !== 20) problems.push('必须构筑二十张游戏牌。')
  const counts = new Map<string, number>()
  const missing = new Set<string>()
  for (const id of list.cards) {
    if (!Object.hasOwn(catalog.cards, id) || catalog.cards[id].derivedOnly) {
      missing.add(id)
      continue
    }
    const { name } = catalog.cards[id]
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  for (const id of missing) problems.push('未知卡牌 ' + id)
  if (!allowRepeatedCards && [...counts.values()].some(count => count > 2)) problems.push('同名游戏牌最多两张。')
  return problems
}

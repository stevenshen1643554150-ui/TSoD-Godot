import { battleCatalog } from '../src/data/collection'
import { displayCardName } from '../src/ui/cardLanguage'
import type { CardStatistics, CardStatRow } from '../src/data/cardStatistics'

export function statisticsView(sources: CardStatistics) {
  const known = new Map<string, { name: string; kind: 'unit' | 'card' | 'retired' }>([
    ...Object.values(battleCatalog.units).map(card => [card.id, { name: displayCardName(card.name, card.id), kind: 'unit' }] as const),
    ...Object.values(battleCatalog.cards).map(card => [card.id, { name: displayCardName(card.name, card.id), kind: 'card' }] as const),
  ])
  for (const bucket of Object.values(sources)) {
    for (const id of Object.keys(bucket.cards)) if (!known.has(id)) known.set(id, { name: id, kind: 'retired' })
  }
  const names = [...known].map(([id, entry]) => ({ id, ...entry }))
  const rows = Object.entries(sources).map(([source, bucket]) => [source, {
    seats: bucket.seats,
    cards: Object.fromEntries(Object.entries(bucket.cards).map(([id, row]): [string, CardStatRow] => [id, {
      seats: row.seats ?? bucket.seats, included: row.included, includedWins: row.includedWins,
      played: row.played, playedWins: row.playedWins, firstRoundSum: row.firstRoundSum,
    }])),
  }])
  return { cards: names, sources: Object.fromEntries(rows) }
}

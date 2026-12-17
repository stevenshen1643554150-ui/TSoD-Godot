import { bannedDeckCards, type ContentRestrictions } from './contentRestrictions'
import { exampleDeckError } from './exampleDecks'
import type { SavedDeck } from './localDecks'
import { playerSkinName, type PlayerSkinRegistry } from './playerSkins'
import type { PlazaGuest } from './plazaLayout'

export type PlazaGuestStatus = 'waiting' | 'walking' | 'reserved' | 'seated' | 'leaving'
export type PlazaQueueEntry = PlazaGuest & { status: PlazaGuestStatus }
export type PlazaQueueControls = { plazaQueue: () => PlazaQueueEntry[]; setPlazaQueue: (order: string[]) => PlazaQueueEntry[] }

export function orderPlazaGuests<T extends PlazaGuest>(guests: readonly T[], preferred: readonly string[] = []) {
  const positions = new Map(preferred.map((id, index) => [id, index]))
  return [...guests].sort((a, b) => (positions.get(a.skin) ?? preferred.length) - (positions.get(b.skin) ?? preferred.length))
}

export function availableBotDecks(examples: readonly SavedDeck[], restrictions: ContentRestrictions) {
  return examples.filter(deck => !deck.invalidCode && !exampleDeckError(deck, examples) && !bannedDeckCards(deck, restrictions.cards).length)
}

export function availableBotSkins(skins: PlayerSkinRegistry, restrictions: ContentRestrictions) {
  return skins.filter(skin => !restrictions.skins.includes(skin.id))
}

export function buildPlazaGuests(skins: PlayerSkinRegistry, restrictions: ContentRestrictions, hasDecks: boolean): PlazaGuest[] {
  return hasDecks ? availableBotSkins(skins, restrictions).map(({ id: skin }) =>
    ({ name: playerSkinName(skin, skins) + '（AI）', skin })) : []
}

export function shufflePlazaQueue(order: readonly string[], random = Math.random) {
  const next = [...order]
  for (let last = next.length - 1; last > 0; last--) {
    const index = Math.floor(random() * (last + 1))
    ;[next[last], next[index]] = [next[index], next[last]]
  }
  return next
}

export function movePlazaGuest(order: readonly string[], guest: string, target: string) {
  const from = order.indexOf(guest)
  const to = order.indexOf(target)
  if (from < 0 || to < 0 || from === to) return
  const next = [...order]
  next.splice(from, 1)
  next.splice(to, 0, guest)
  return next
}

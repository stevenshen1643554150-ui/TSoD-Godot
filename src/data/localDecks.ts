import type { DeckList } from '../engine/deck'
import { officialPlayerSkins, savedPlayerSkinId, type PlayerSkinId } from './playerSkins'

// Missing metadata means both modes are checked, including legacy imports.
export type DeckVisibility = { visibleIn?: 0 | 1 | 2 }
export function deckVisibility(value: unknown): DeckVisibility {
  return value === 0 || value === 1 || value === 2 ? { visibleIn: value } : {}
}
export function shownIn(deck: DeckVisibility, team: boolean) {
  return ((deck.visibleIn ?? 3) & (team ? 2 : 1)) !== 0
}
export function toggleDeckMode<T extends DeckVisibility>(deck: T, team: boolean) {
  const { visibleIn = 3, ...rest } = deck
  return { ...rest, ...deckVisibility(visibleIn ^ (team ? 2 : 1)) }
}
export type SavedDeck = DeckList & DeckVisibility & { id: string; name: string; englishName?: string; invalidCode?: true; skin?: PlayerSkinId }
export const maxDeckNameLength = 80
export function normalizeDeckEnglishName(value: unknown) {
  if (typeof value !== 'string') return
  const name = value.trim()
  return name && name.length <= maxDeckNameLength ? name : undefined
}
const deckKey = 'dimension-summon.decks.v1'

const retiredUnits = new Set(['sentinel', 'striker', 'warden', 'gods-chuangshizhiling'])
const retiredCards = new Set(['image-1', 'cipher-1', ...Array.from({ length: 8 }, (_, index) => 'audio-' + (index + 1))])

export function readDecks(storage: Pick<Storage, 'getItem' | 'setItem'>, key = deckKey, registry = officialPlayerSkins): SavedDeck[] {
  const raw = storage.getItem(key)
  if (!raw) return []
  const parsed: unknown = JSON.parse(raw)
  if (!Array.isArray(parsed)) throw new Error('本地套牌数据格式无效。')
  const saved = parsed.filter((deck): deck is SavedDeck => !!deck && typeof deck.id === 'string' &&
    typeof deck.name === 'string' && Array.isArray(deck.units) && Array.isArray(deck.cards) &&
    [...deck.units, ...deck.cards].every(id => typeof id === 'string'))
  const cleaned = saved.map(deck => {
    const units = deck.units.filter(id => !retiredUnits.has(id))
    const cards = deck.cards.filter(id => !retiredCards.has(id))
    const skin = savedPlayerSkinId(deck.skin, registry)
    const englishName = normalizeDeckEnglishName(deck.englishName)
    if (deck.visibleIn === deckVisibility(deck.visibleIn).visibleIn && deck.skin === skin && deck.englishName === englishName && units.length === deck.units.length &&
        cards.length === deck.cards.length) return deck
    const { visibleIn, skin: _savedSkin, englishName: _savedEnglishName, ...metadata } = deck
    return { ...metadata, ...deckVisibility(visibleIn), units, cards, ...(skin && { skin }), ...(englishName && { englishName }) }
  })
  if (cleaned.some((deck, index) => deck !== saved[index])) {
    try { writeDecks(storage, cleaned, key) } catch { /* Keep the cleaned decks available in this session. */ }
  }
  return cleaned
}

export function writeDecks(storage: Pick<Storage, 'setItem'>, decks: readonly SavedDeck[], key = deckKey) {
  storage.setItem(key, JSON.stringify(decks))
}

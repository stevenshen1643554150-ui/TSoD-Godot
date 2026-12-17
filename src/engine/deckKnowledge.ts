import type { PlayerId } from './events'
import { isDerivedCard, type Card, type Catalog, type DeckNote, type Player } from './model'

const seats = ['p1', 'p2'] as const

export function noteDeckInsertion(player: Player, card: Card, viewers: readonly PlayerId[], catalog: Catalog) {
  if (!isDerivedCard(card) || !catalog.cards[card.definitionId]?.onDraw?.length) return
  const knowledge = player.deckKnowledge ??= {}
  const publiclyKnown = seats.every(seat => viewers.includes(seat))
  for (const viewer of viewers) {
    const notes = knowledge[viewer] ??= []
    if (!notes.some(note => note.cardId === card.id)) {
      notes.push({ cardId: card.id, definitionId: card.definitionId, uncertain: false, ...(publiclyKnown && { public: true }) })
    }
  }
}

export function publicDeckNotes(player: Player) {
  const knowledge = player.deckKnowledge
  const otherNotes = new Map(knowledge?.p2?.filter(note => note.cardId).map(note => [note.cardId, note.definitionId]))
  // Older snapshots can still identify shared notes that retain their card ID.
  return knowledge?.p1?.filter(note => note.public ||
    (note.cardId && otherNotes.get(note.cardId) === note.definitionId))
}

export function noteDeckDeparture(player: Player, card: Card) {
  const knowledge = player.deckKnowledge
  if (!knowledge) return
  if (!player.deck.length) {
    delete player.deckKnowledge
    return
  }
  for (const viewer of seats) {
    const notes = knowledge[viewer]
    if (!notes) continue
    const index = notes.findIndex(note => note.cardId === card.id)
    if (index < 0) continue
    const note = notes[index]
    if (note.definitionId === card.definitionId) notes.splice(index, 1)
    // Do not expose which former card was changed when its replacement leaves the deck.
    else delete note.cardId
  }
}

export function markDeckKnowledgeUncertain(player: Player) {
  for (const viewer of seats) {
    for (const note of player.deckKnowledge?.[viewer] ?? []) note.uncertain = true
  }
}

export function restoreDeckKnowledge(player: Player, catalog: Catalog) {
  const knowledge = player.deckKnowledge
  if (!knowledge) return
  for (const viewer of seats) {
    const notes = knowledge[viewer]
    if (!Array.isArray(notes)) {
      delete knowledge[viewer]
      continue
    }
    knowledge[viewer] = notes.filter(note => {
      if (!note || !Object.hasOwn(catalog.cards, note.definitionId)) return false
      const definition = catalog.cards[note.definitionId]
      if (!definition.onDraw?.length) return false
      if (typeof note.uncertain === 'boolean' || definition.derivedOnly) return true
      // Legacy notes also included ordinary cards.
      const instance = player.deck.find(card => card.id === note.cardId)
      return !!instance && isDerivedCard(instance)
    }).map((note): DeckNote => ({ ...note, uncertain: note.uncertain ?? note.cardId === undefined }))
  }
}

export function knownDeckCards(player: Player, viewer: PlayerId) {
  const groups = new Map<string, { confirmed: number; unconfirmed: number }>()
  const notes = player.deckKnowledge?.[viewer] ?? []
  const unknownSlots = Math.max(0, player.deck.length - notes.filter(note => !note.uncertain).length)
  if (!player.deck.length) return []
  for (const note of notes) {
    const group = groups.get(note.definitionId) ?? { confirmed: 0, unconfirmed: 0 }
    if (note.uncertain) group.unconfirmed++
    else group.confirmed++
    groups.set(note.definitionId, group)
  }
  // Use catalog IDs as display order, independent of physical deck positions.
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).flatMap(([definitionId, group]) => {
    const unconfirmed = Math.min(group.unconfirmed, unknownSlots)
    const count = group.confirmed + unconfirmed
    return count ? [{ definitionId, count, uncertain: unconfirmed > 0 }] : []
  })
}

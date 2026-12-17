import type { EventInput, GameEvent, PlayerId } from './events'
import type { Card, Catalog, EffectOrigin, GameState, Player, Unit } from './model'
import type { ViewOption } from './view'

export type EffectEnv = {
  state: GameState
  catalog: Catalog
  source: GameEvent
  observed?: GameEvent
  random: <T>(items: readonly T[]) => T | undefined
  emit: (type: EventInput['type'], targets?: string[], payload?: EventInput['payload']) => EventInput
  origin?: EffectOrigin
  cardDamageBonus: number
  findUnit: (id: string) => { unit: Unit; playerId: PlayerId } | undefined
  stats: (unitId: string, attack: number, health?: number, duration?: boolean | 'untilDeath') => void
  cleanse: (unit: Unit) => void
}

export function sample<T>(items: readonly T[], count: number, random: EffectEnv['random']) {
  const remaining = [...items]
  const chosen: T[] = []
  while (remaining.length && chosen.length < count) {
    const next = random(remaining)!
    chosen.push(next)
    remaining.splice(remaining.indexOf(next), 1)
  }
  return chosen
}

export type CardSource = { playerId: PlayerId; zone: 'hand' | 'deck' | 'discard' | 'cipher' | 'image' | 'destroyed' | 'removed' }

export function handInsertion(playerId: PlayerId, sourceId: string, card: Card, from?: CardSource,
  reason?: 'draw' | 'opening'): EventInput {
  return { type: 'HAND_INSERT', playerId, sourceId, targets: [card.id], payload: { card, from, reason } }
}

export function deckOrder(playerId: PlayerId, sourceId: string, ordered: readonly Card[]): EventInput {
  return { type: 'DECK_REORDER', playerId, sourceId, payload: { order: ordered.map(card => card.id) } }
}

export function deckInsertion(playerId: PlayerId, sourceId: string, card: Card,
  placement: 'top' | 'bottom' | 'random' = 'random', from?: CardSource): EventInput {
  return { type: 'DECK_INSERT', playerId, sourceId, targets: [card.id], payload: { card, placement, from } }
}

export function publicDeckInsertion(playerId: PlayerId, sourceId: string, card: Card,
  placement: 'top' | 'bottom' | 'random' = 'random', from?: CardSource): EventInput {
  const insertion = deckInsertion(playerId, sourceId, card, placement, from)
  return { ...insertion, payload: { ...insertion.payload, revealInsertion: true } }
}

export const generatedPool = (catalog: Catalog) => Object.values(catalog.cards).filter(card => !card.derivedOnly)
export const cardOption = (card: Card): ViewOption => ({ id: card.id, kind: 'card', card })

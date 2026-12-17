import { deckErrors, type DeckList } from './deck'
import { act, event, resolve } from './game'
import type { PlayerId } from './events'
import { isLiving, isSilenced, type Catalog, type GameState } from './model'
import { createState } from './setup'

export type DeckTactic = {
  kind: 'refresh' | 'repeat'
  unit: string
  card: string
}

const cache = new WeakMap<Catalog, Map<string, readonly DeckTactic[]>>()

export function analyzeDeckTactics(catalog: Catalog, deck: DeckList): readonly DeckTactic[] {
  let analyzed = cache.get(catalog)
  if (!analyzed) cache.set(catalog, analyzed = new Map())
  const key = JSON.stringify([deck.units, [...deck.cards].sort()])
  const cached = analyzed.get(key)
  if (cached) return cached
  const found: DeckTactic[] = []
  if (analyzed.size >= 256) analyzed.delete(analyzed.keys().next().value!)
  analyzed.set(key, found)
  if (deckErrors(catalog, deck, { allowRepeatedCards: true }).length) return found

  const cards = [...new Set(deck.cards)].map(id => catalog.cards[id])
  const replacements = cards.filter(card => card.effects.some(effect => effect.handler === 'offerReplacement'))
  const setup = (unitIndex: number) => {
    const state = createState(catalog, { p1: deck, p2: deck }, 37407, { allowRepeatedCards: true })
    state.phase = 'action'
    state.active = 'p1'
    const own = state.players.p1
    own.energy = own.energyCap = 7
    own.ownTurns = 6
    const unit = own.units[unitIndex]
    unit.status = 'ALIVE'
    return { state, own, unit }
  }
  for (const [index, unitId] of deck.units.entries()) {
    const definition = catalog.units[unitId]
    if (replacements.length && definition.marks?.limit && definition.marks.onLimit?.length) {
      const { state, own, unit } = setup(index)
      // Unsupported interactions may fail in a synthetic position. Continue
      // analyzing other features of the deck without disrupting a real match.
      try {
        resolve(state, catalog, [event('CARD_EFFECT', 'p1', unit.id, [], {
          effects: [{ handler: 'addMarks', target: 'source', amount: definition.marks.limit }],
        })])
      } catch {
        state.eventsHalted = true
      }
      const spent = own.units[index]
      if (!state.eventsHalted && spent.definitionId === unitId && isLiving(spent) && !spent.marks) {
        for (const card of replacements) {
          own.hand = [{ id: 'probe-card', definitionId: card.id }]
          const result = act(state, catalog, { type: 'PLAY_CARD', cardId: 'probe-card', targetId: spent.id })
          const choice = result.ok ? result.state.pendingChoice?.continuation : undefined
          if (choice?.kind === 'replaceUnit' && choice.targetId === spent.id) found.push({ kind: 'refresh', unit: unitId, card: card.id })
        }
      }
    }
    const reactions = definition.skills.passive?.filter(trigger => trigger.event === 'PLAY_CARD') ?? []
    if (!reactions.length) continue
    for (const card of cards.filter(card => card.targetRules === 'none' &&
      reactions.some(trigger => !trigger.playedType || trigger.playedType === card.type))) {
      let { state, own } = setup(index)
      own.hand = [{ id: 'probe-card', definitionId: card.id }]
      own.deck = []
      own.extraTurns = 1
      let cycles = 0
      for (; cycles < 2; cycles++) {
        const opening = state.players.p1.hand.find(item => item.definitionId === card.id)
        if (!opening) break
        const play = act(state, catalog, { type: 'PLAY_CARD', cardId: opening.id })
        if (!play.ok || (play.state.players.p1.pendingExtraTurns ?? 0) <= 0 ||
            play.state.players.p1.deck.length !== 1 || play.state.players.p1.deck[0].definitionId !== card.id) break
        const pass = act(play.state, catalog, { type: 'END_TURN' })
        if (!pass.ok || pass.state.phase !== 'action' || pass.state.active !== 'p1' ||
            !pass.state.players.p1.extraTurns || pass.state.players.p1.deck.length) break
        state = pass.state
      }
      if (cycles === 2) found.push({ kind: 'repeat', unit: unitId, card: card.id })
    }
  }
  return found
}

export function tacticPosition(tactic: DeckTactic, state: GameState, seat: PlayerId) {
  const own = state.players[seat]
  const unit = own.units.find(item => item.definitionId === tactic.unit)
  const copies = own.hand.filter(card => card.definitionId === tactic.card).length
  const available = !!unit && isLiving(unit) && !isSilenced(unit)
  return { own, unit, copies, available }
}

import { describe, expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { createMatch, createTeamMatch } from '../engine/game'
import { handPlayHighlight } from './handPlayHighlight'

const catalog = battleCatalog
const card = (definitionId: string) => ({ id: definitionId, definitionId })

describe.each([false, true])('hand highlight (team battle: %s)', team => {
  function setup(definitionId: string) {
    const state = team
      ? createTeamMatch(catalog, { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 42)
      : createMatch(catalog, { p1: sampleDeck, p2: sampleDeck }, 42)
    const own = state.players[state.active]
    const played = card(definitionId)
    own.energy = 8
    own.hand = [played]
    return { state, own, highlight: () => handPlayHighlight(state, catalog, played) }
  }

  it('only highlights the draw bonus at two or more payable draws', () => {
    const { own, highlight } = setup('yuepunk-15')
    own.burden.PLAY_CARD = 0
    expect(highlight()).toBe('playable')
    own.burden.PLAY_CARD = 1
    expect(highlight()).toBe('bonus')
    own.deck = own.deck.slice(0, 1)
    expect(highlight()).toBe('playable')
    own.energy = 0
    expect(highlight()).toBeUndefined()
    own.freeAction = true
    expect(highlight()).toBe('playable')
  })

  it('checks the public removed-card pile, regardless of ownership', () => {
    const { state, highlight } = setup('yuepunk-16')
    expect(highlight()).toBe('playable')
    state.removedCards.push({ card: card('classic-01') })
    expect(highlight()).toBe('bonus')
  })

  it('highlights 威压 when any legal target can be destroyed', () => {
    const { own, highlight } = setup('yuepunk-6')
    const [normal, stunned] = own.units
    normal.status = stunned.status = 'ALIVE'
    normal.currentHealth = stunned.currentHealth = 3
    expect(highlight()).toBe('playable')
    stunned.stun = 1
    expect(highlight()).toBe('bonus')
    stunned.cardImmune = true
    expect(highlight()).toBe('playable')
  })

  it('only highlights 天使投资 when all possible rolls succeed', () => {
    const { own, highlight } = setup('capital-2')
    own.burden.PLAY_CARD = 2
    expect(highlight()).toBe('playable')
    own.diceWeights = [1, 1, 1, 1, 0, 0]
    expect(highlight()).toBe('bonus')
    own.diceWeights[4] = 1
    expect(highlight()).toBe('playable')
  })
})

import { expect, it } from 'vitest'
import { battleCatalog as catalog, sampleDeck } from '../data/collection'
import { defaultExampleDecks } from '../data/exampleDecks'
import { chooseAiAction } from './ai'
import { deckStrategy, planTurn } from './aiStrategy'
import { act, createMatch, createOpeningMatch } from './game'

it('learns effect links from unfamiliar IDs and recalculates them after a deck edit', () => {
  const healer = { ...catalog.cards['gods-1'], id: 'unknown-a', name: 'A', description: '' }
  const engine = { ...catalog.units['gods-mijiale'], id: 'unknown-b', name: 'B', description: '' }
  const custom = { ...catalog, units: { ...catalog.units, [engine.id]: engine }, cards: { ...catalog.cards, [healer.id]: healer } }
  const deck = { cards: [healer.id, 'classic-02'], units: [engine.id] }
  const plan = deckStrategy(custom, deck)
  expect(plan.roles.get(healer.id)?.partners).toEqual([engine.id])
  expect(plan.roles.get('classic-02')?.partners).toEqual([])
  expect(deckStrategy(custom, { ...deck, cards: [...deck.cards].reverse() })).toBe(plan)
  deck.units[0] = 'potato-kuleipa'
  const updated = deckStrategy(custom, deck)
  expect(updated.roles.get(healer.id)?.partners).toEqual([])
  expect(updated.roles.get('classic-02')?.partners).toEqual(['potato-kuleipa'])
})

it('prioritizes complementary opening cards without a profile or opponent information', () => {
  const deck = defaultExampleDecks.find(d => d.units.includes('gods-mijiale') && d.cards.includes('gods-1'))!
  const state = createOpeningMatch(catalog, { p1: deck, p2: sampleDeck }, 81, { firstSeat: 'p1', groupedOpening: true })
  const groups = state.opening!.offers!.p1!.groups
  const sleep = deck.cards.find(id => catalog.cards[id].effects.some(e => e.handler === 'reduceAllAlliedSleep'))!
  const heal = deck.cards.find(id => catalog.cards[id].effects.some(e => e.handler === 'heal'))!
  const wake = deck.cards.find(id => catalog.cards[id].effects.some(e => e.gods === 'descend'))!
  const common = deck.cards.find(id => ![sleep, heal, wake, 'gods-1'].includes(id))!
  const sets = [[sleep, sleep, common], ['gods-1', heal, common], ['gods-1', heal, wake]]
  groups.forEach((group, i) => { group.cards = sets[i].map((definitionId, j) => ({ id: i + '-' + j, definitionId })) })
  expect(chooseAiAction(state, catalog, undefined, true, { deck })).toEqual({ type: 'KEEP_OPENING', group: 1 })
})

it('valuing a synergy engine accounts for remaining support but never reads shuffled identities', () => {
  const deck = defaultExampleDecks.find(d => d.units.includes('gods-mijiale') && d.cards.includes('gods-1'))!
  const state = createMatch(catalog, { p1: deck, p2: sampleDeck }, 81)
  const own = state.players.p1
  const unit = own.units.find(u => u.definitionId === 'gods-mijiale')!
  const action = { type: 'ENTER', lane: unit.lane!, unitId: unit.id } as const
  const next = act(state, catalog, action)
  expect(next.ok).toBe(true)
  const original = planTurn(state, catalog, 'p1', deck)
  const score = original.score(action, next.state)
  expect(score).toBeGreaterThan(0)
  own.deck.reverse()
  state.players.p2.hand = []
  const masked = planTurn(state, catalog, 'p1', deck)
  expect(masked.stock).toEqual(original.stock)
  expect(masked.score(action, next.state)).toBe(score)
  own.hand = []
  own.discard = deck.cards.map((definitionId, index) => ({ id: 'p1-card-' + index, definitionId }))
  expect(planTurn(state, catalog, 'p1', deck).score(action, next.state)).toBe(0)
})

it('recognizes cipher and plugin engines from the submitted list alone', () => {
  for (const [aura, type] of [['morganaCiphers', 'cipher'], ['pietroPlugins', 'plugin']] as const) {
    const deck = defaultExampleDecks.find(d => d.units.some(id => catalog.units[id].aura === aura))!
    const engine = deck.units.find(id => catalog.units[id].aura === aura)!
    const plan = deckStrategy(catalog, deck)
    expect([...plan.roles.values()].some(role => role.card.type === type && role.partners.includes(engine))).toBe(true)
  }
})

it('compares damage multiplier images before and after attacking, including a renamed image', () => {
  const image = { ...catalog.cards['avalon-11'], id: 'unknown-image', name: 'C', description: '' }
  const custom = { ...catalog, cards: { ...catalog.cards, [image.id]: image } }
  const deck = { ...sampleDeck, cards: [image.id, ...sampleDeck.cards.slice(1)] }
  const state = createMatch(custom, { p1: deck, p2: sampleDeck }, 81)
  const [unit, ...bench] = state.players.p1.units
  for (const other of [...bench, ...state.players.p2.units]) Object.assign(other, { status: 'DORMANT', currentHealth: 0, sleep: 3 })
  Object.assign(unit, { status: 'ALIVE', currentHealth: 4, baseAttack: 4 })
  state.players.p1.energy = 2
  state.players.p1.hand = [{ id: 'p1-card-0', definitionId: image.id }]
  expect(state.players.p2.hand.length).toBeGreaterThanOrEqual(3)
  const put = { type: 'PLAY_CARD', cardId: 'p1-card-0' } as const
  const hit = { type: 'ATTACK', unitId: unit.id } as const
  const before = act(act(state, custom, put).state, custom, hit).state
  const after = act(act(state, custom, hit).state, custom, put).state
  expect(before.players.p2.health).toBeLessThan(after.players.p2.health)
  expect(chooseAiAction(state, custom, undefined, true, { deck })).toEqual(put)
  state.players.p2.health = 4
  expect(chooseAiAction(state, custom, undefined, true, { deck })).toEqual(hit)
})


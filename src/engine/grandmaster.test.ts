import { expect, it } from 'vitest'
import { battleCatalog as catalog, sampleDeck } from '../data/collection'
import { challengeScene, defaultChallengeScene, startChallenge } from '../data/challenges'
import { wulinMasterId } from '../data/wulin'
import { currentAttack } from './auras'
import { damage } from './effects'
import { act, createTeamMatch, event, resolve } from './game'
import { wulinPluginFamilies } from './matchCardUsage'
import { currentHealthValue, maxHealthValue, type Action, type GameState } from './model'
import { createUnit } from './setup'

const families = wulinPluginFamilies(catalog)
const preset = () => defaultChallengeScene(catalog, sampleDeck, 122)
const plugins = () => families.map(({ ids }, index) => ({ id: 'held-' + index, definitionId: ids.at(-1)! }))

function installMaster(state: GameState) {
  const player = state.players.p1
  const before = player.units[0]
  const master = createUnit(catalog.units[wulinMasterId], before.id, before.order, before.lane)
  master.status = 'ALIVE'
  player.units[0] = master
  return master
}

function play(state: GameState, action: Action) {
  const result = act(state, catalog, action)
  if (!result.ok) throw Error(result.error)
  return result.state
}

it('opens the choice on the same turn after drawing the seventh different plugin', () => {
  const state = preset()
  const player = state.players.p1
  const hand = plugins()
  player.hand = hand.slice(0, -1)
  player.deck.unshift(hand.at(-1)!)
  const original = player.units[0]
  original.status = 'ALIVE'
  resolve(state, catalog, [event('DRAW', 'p1')])
  expect(state.pendingChoice).toMatchObject({ owner: 'p1', continuation: { choice: 'grandmaster' } })
  expect(state.pendingChoice?.options).toHaveLength(4)
  const next = play(state, { type: 'CHOOSE_OPTION', optionId: original.id })
  expect(next.players.p1.units[0]).toMatchObject({
    id: original.id, status: 'ALIVE', definitionId: wulinMasterId, infiniteAttack: 'infinite', infiniteHealth: true,
  })
  expect(next.players.p1.hand).toEqual(hand)
  expect(next.players.p1.wulinMasterOffered).toBe(true)
  expect(next.pendingChoice).toBeUndefined()
})

it('counts upgraded and original plugins as one family and does not use historical plays', () => {
  const state = preset()
  const player = state.players.p1
  player.priorCardUsage = { wulinPlugins: families.map(({ card }) => card.id) }
  player.hand = plugins().slice(0, -1)
  player.hand.push({ id: 'unupgraded-duplicate', definitionId: families[0].card.id })
  resolve(state, catalog, [])
  expect(state.pendingChoice).toBeUndefined()
  expect(player.wulinMasterOffered).toBeUndefined()
})

it('waits for the holder’s own turn and spending the choice prevents a repeat', () => {
  const state = preset()
  state.players.p1.hand = []
  state.players.p2.hand = plugins()
  resolve(state, catalog, [])
  expect(state.pendingChoice).toBeUndefined()
  const offer = play(state, { type: 'END_TURN' })
  expect(offer.pendingChoice).toMatchObject({ owner: 'p2', continuation: { choice: 'grandmaster' } })
  const declined = play(offer, { type: 'CHOOSE_OPTION', optionId: 'grandmaster:decline' })
  expect(declined.players.p2.wulinMasterOffered).toBe(true)
  expect(declined.players.p2.hand).toHaveLength(7)
  const next = play(play(declined, { type: 'END_TURN' }), { type: 'END_TURN' })
  expect(next.active).toBe('p2')
  expect(next.pendingChoice).toBeUndefined()
})

it.each(['DORMANT', 'NOT_DEPLOYED'] as const)('can replace a %s minion from a challenge without changing its deployment state', status => {
  const starting = preset()
  const target = starting.players.p1.units[1]
  Object.assign(target, { status, sleep: status === 'DORMANT' ? 2 : 0, currentHealth: status === 'DORMANT' ? 0 : target.currentHealth })
  starting.players.p1.hand = plugins()
  const opening = startChallenge({ id: 'test', title: '宗师测试', description: '', kind: 'lethal',
    scene: challengeScene(starting, catalog) }, catalog, 122)
  const next = play(opening, { type: 'CHOOSE_OPTION', optionId: target.id })
  expect(next.players.p1.units[1]).toMatchObject({ definitionId: wulinMasterId, status, sleep: target.sleep })
  expect(next.pendingChoice).toBeUndefined()
})

it('counts each seat’s hand separately in 2v2 and only offers its own minions', () => {
  const state = createTeamMatch(catalog, { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 55)
  state.players.p1.hand = plugins().slice(0, 4)
  state.players.p3.hand = plugins().slice(4)
  resolve(state, catalog, [])
  expect(state.pendingChoice).toBeUndefined()
  state.players.p1.hand = plugins()
  resolve(state, catalog, [])
  expect(state.pendingChoice?.options.filter(option => option.kind === 'unit').map(option => option.id))
    .toEqual(state.players.p1.units.map(unit => unit.id))
  const next = play(state, { type: 'CHOOSE_OPTION', optionId: 'grandmaster:decline' })
  expect(next.players.p1.wulinMasterOffered).toBe(true)
  expect(next.players.p3.wulinMasterOffered).toBeUndefined()
})

it('keeps infinite attributes through finite adjustments and stores no numeric infinity in JSON', () => {
  const state = preset()
  const master = installMaster(state)
  resolve(state, catalog, [
    event('CARD_EFFECT', 'p2', 'finite-stats', [master.id], { effects: [{ handler: 'modifyStats', target: 'selected',
      stats: { attack: -50, health: -50, permanent: true } }] }),
    damage('p2', 'p2', master.id, 1000000, 'CARD_DAMAGE'),
    event('LOSE_HEALTH', 'p2', 'loss', [master.id], { amount: 100 }),
    event('CARD_EFFECT', 'p2', 'silence', [master.id], { effects: [{ handler: 'cleanseAndSilence', target: 'selected' }] }),
  ])
  expect(currentAttack(state, state.players.p1, master, catalog)).toBe(Infinity)
  expect(currentHealthValue(master)).toBe(Infinity)
  const loaded = challengeScene(JSON.parse(JSON.stringify(state)), catalog)
  expect(maxHealthValue(loaded.players.p1.units[0])).toBe(Infinity)
  resolve(loaded, catalog, [damage('p2', 'p2', master.id, Infinity, 'ATTACK_DAMAGE')])
  expect(loaded.players.p1.units[0]).toMatchObject({ status: 'DORMANT', currentHealth: 0 })
})

it('loads a saved finite Grandmaster with the current infinite base stats', () => {
  const state = preset()
  const master = installMaster(state)
  delete master.infiniteAttack
  delete master.infiniteHealth
  master.currentHealth = 7
  const restored = challengeScene(JSON.parse(JSON.stringify(state)), catalog).players.p1.units[0]
  expect(restored).toMatchObject({ infiniteAttack: 'infinite', infiniteHealth: true, currentHealth: 1 })
})

it('remains Grandmaster after attacking, including when it strikes a player', () => {
  const state = preset()
  const player = state.players.p1
  player.hand = plugins()
  const original = player.units[0]
  original.status = 'ALIVE'
  state.players.p2.units[0].status = 'ALIVE'
  resolve(state, catalog, [])
  const transformed = play(state, { type: 'CHOOSE_OPTION', optionId: original.id })
  const struck = play(transformed, { type: 'ATTACK', unitId: original.id })
  expect(struck.players.p1.units[0].definitionId).toBe(wulinMasterId)
  expect(struck.players.p2.units[0].status).toBe('DORMANT')
  struck.players.p1.units[0].attacks = 0
  struck.players.p1.energy = 7
  const finished = play(struck, { type: 'ATTACK', unitId: original.id })
  expect(finished.winner).toBe('p1')
  expect(finished.players.p1.units[0].definitionId).toBe(wulinMasterId)
})

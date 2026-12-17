import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { act, createMatch, event, resolve } from './game'
import type { GameState } from './model'

function battle() {
  const state = createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 70)
  for (const player of Object.values(state.players)) {
    player.energy = 7
    for (const unit of player.units) Object.assign(unit, { status: 'ALIVE', baseMaxHealth: 30, currentHealth: 30 })
  }
  return state
}

function hit(state: GameState, target: string, amount = 3) {
  resolve(state, battleCatalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', [target], { amount, damageSource: 'CARD_DAMAGE' })])
}

it('Sweep uses the actual primary loss, hits both adjacent lanes, and lets each defend separately', () => {
  const state = battle()
  const attacker = state.players.p1.units[1]
  Object.assign(attacker, { baseAttack: 6, sweep: true })
  const [left, middle, right] = state.players.p2.units
  middle.cunning = true
  right.block = true
  const result = act(state, battleCatalog, { type: 'ATTACK', unitId: attacker.id })
  expect(result.ok).toBe(true)
  expect(result.state.players.p2.units.map(unit => unit.currentHealth)).toEqual([29, 29, 30])
  expect(result.state.players.p2.units[2].block).toBeUndefined()
  const impacts = result.state.history.filter(record => record.type === 'RECEIVE_DAMAGE' && record.payload.damageSource === 'ATTACK_DAMAGE' && !record.payload.reflection)
  expect(impacts.map(record => [record.targets[0], record.originalValue])).toEqual([[middle.id, 6], [left.id, 1], [right.id, 1]])
  expect(impacts.slice(1).every(record => record.payload.sweepHit)).toBe(true)
})

it.each(['ATTACK_DAMAGE', 'CARD_DAMAGE', 'SKILL_DAMAGE'] as const)('满血狡诈限制 %s，受伤后停用，回满后再次生效', damageSource => {
  const state = battle()
  const [target] = state.players.p1.units
  Object.assign(target, { cunning: true, permanentHealthModifier: 5, currentHealth: 35 })
  const damage = () => resolve(state, battleCatalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', [target.id], { amount: 8, damageSource })])
  damage()
  expect(target.currentHealth).toBe(34)
  damage()
  expect(target.currentHealth).toBe(26)
  resolve(state, battleCatalog, [event('HEAL', 'p1', 'p1', [target.id], { amount: 20 })])
  expect(target.currentHealth).toBe(35)
  damage()
  expect(target.currentHealth).toBe(34)
})

it('Sweep does not spread a blocked attack, a hit on a player, or a reflected hit', () => {
  const state = battle()
  const attacker = state.players.p1.units[2]
  attacker.sweep = true
  const right = state.players.p2.units[2]
  right.block = true
  right.sweep = true
  const attack = { type: 'ATTACK', unitId: attacker.id } as const
  const blocked = act(state, battleCatalog, attack)
  expect(blocked.ok).toBe(true)
  expect(blocked.state.history.some(record => record.payload.sweepHit)).toBe(false)
  right.status = 'NOT_DEPLOYED'
  const heroHit = act(state, battleCatalog, attack)
  expect(heroHit.ok).toBe(true)
  expect(heroHit.state.history.some(record => record.payload.sweepHit)).toBe(false)
})

it.each(['p1', 'p2'] as const)('Chain follows the counterclockwise circuit from the starting half (%s)', side => {
  const state = battle()
  const own = state.players[side]
  const enemy = state.players[side === 'p1' ? 'p2' : 'p1']
  const [left, middle, right] = own.units
  const [enemyLeft, , enemyRight] = enemy.units
  for (const character of [own, enemy, left, middle, right, enemyLeft, enemyRight]) character.chain = true
  hit(state, left.id)
  expect(state.history.filter(record => record.type === 'RECEIVE_DAMAGE').map(record => record.targets[0])).toEqual([
    left.id, middle.id, right.id, enemyRight.id, enemyLeft.id, enemy.id, own.id,
  ])
  expect([own, enemy, left, middle, right, enemyLeft, enemyRight].every(character => !character.chain)).toBe(true)
  expect(own.health).toBe(37)
  expect(enemy.health).toBe(37)
})

it('Chain stops at a shield and keeps Chain on the character that took no damage', () => {
  const state = battle()
  const [left, middle, right] = state.players.p1.units
  for (const unit of [left, middle, right]) unit.chain = true
  middle.block = true
  hit(state, left.id)
  expect([left.currentHealth, middle.currentHealth, right.currentHealth]).toEqual([27, 30, 30])
  expect([left.chain, middle.chain, right.chain, middle.block]).toEqual([undefined, true, true, undefined])
  expect(state.history.filter(record => record.type === 'RECEIVE_DAMAGE').map(record => record.targets[0])).toEqual([left.id, middle.id])
})

it('redirected Chain damage cannot restart propagation at the substitute target', () => {
  const state = battle()
  const right = state.players.p1.units[2]
  const [, enemyMiddle, enemyRight] = state.players.p2.units
  for (const unit of [right, enemyMiddle, enemyRight]) unit.chain = true
  state.players.p2.ciphers = [{ id: 'decoy', definitionId: 'yuepunk-11' }]
  hit(state, right.id)
  const option = state.pendingChoice?.options.find(item => item.kind === 'card')
  expect(option).toBeDefined()
  const result = act(state, battleCatalog, { type: 'CHOOSE_OPTION', optionId: option!.id })
  expect(result.ok).toBe(true)
  const impacts = result.state.history.filter(record => record.type === 'RECEIVE_DAMAGE')
  expect(impacts.filter(record => record.payload.chainFrom).map(record => [record.targets[0], record.status])).toEqual([[enemyRight.id, 'skipped']])
  expect(impacts.some(record => record.payload.suppressChain && record.settledValue === 3)).toBe(true)
  expect(result.state.players.p2.units[1].chain).toBe(true)
})

it('Chain passes only actual healing and stops on a full-health recipient', () => {
  const state = battle()
  const owner = state.players.p1
  const [left, middle, right] = owner.units
  for (const character of [owner, left, middle, right]) character.chain = true
  owner.health = 36
  left.currentHealth = 28
  right.currentHealth = 20
  resolve(state, battleCatalog, [event('HEAL', 'p1', 'p1', ['p1'], { amount: 9 })])
  expect(state.history.filter(record => record.type === 'HEAL').map(record => [record.targets[0], record.originalValue, record.settledValue]))
    .toEqual([['p1', 9, 4], [left.id, 4, 2], [middle.id, 2, 0]])
  expect([owner.chain, left.chain, middle.chain, right.chain]).toEqual([undefined, undefined, true, true])
  expect(right.currentHealth).toBe(20)
})

it('a lone chained minion consumes Chain without hitting itself a second time', () => {
  const state = battle()
  const single = state.players.p1.units[0]
  single.chain = true
  hit(state, single.id, 35)
  expect(single.status).toBe('DORMANT')
  expect(single.chain).toBeUndefined()
  expect(state.history.filter(record => record.type === 'RECEIVE_DAMAGE')).toHaveLength(1)
})

import { expect, test } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { act, createTeamMatch, event, resolve } from './game'
import { validate } from './actions'
import { chooseAiAction, explainAiActions } from './ai'
import { preferredBurdenOption } from './aiBurden'
import { createView } from './view'
import type { Action, GameState } from './model'
import { ownerOfUnit, seatOfUnit } from './teamBattle'
import { createPresentationRecorder } from '../ui/presentation/records'

function start() {
  const left = { ...sampleDeck, units: [...sampleDeck.units.slice(0, 2), 'yuepunk-jinghe'] }
  return createTeamMatch(battleCatalog, { p1: left, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 17)
}

function play(state: GameState, action: Action) {
  const result = act(state, battleCatalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}

test('2v2 最终通牒在敌方回合摧毁不会生效，己方回合生效时只扣出牌者的生命', () => {
  let state = start()
  state.players.p1.hand = [{ id: 'ultimatum', definitionId: 'wulin-18' }]
  state = play(state, { type: 'PLAY_CARD', cardId: 'ultimatum' })
  state = play(state, { type: 'END_TURN' })
  expect(state.active).toBe('p2')
  resolve(state, battleCatalog, [event('IMAGE_DESTROY', 'p1', 'p2', ['ultimatum'])])
  expect(state.players.p1.image).toBeNull()
  expect(state.players.p1.wulinPhantomThroughOwnTurn).toBeUndefined()

  state = start()
  state.players.p1.hand = [
    { id: 'ultimatum', definitionId: 'wulin-18' },
    { id: 'phantom-shot', definitionId: 'classic-02', phantom: true },
  ]
  state = play(state, { type: 'PLAY_CARD', cardId: 'ultimatum' })
  resolve(state, battleCatalog, [event('IMAGE_DESTROY', 'p1', 'p1', ['ultimatum'])])
  Object.assign(state.players.p1, { health: 1, energy: 0 })
  state = play(state, { type: 'PLAY_CARD', cardId: 'phantom-shot', targetId: 'p2' })
  expect(state.phase).toBe('ended')
  expect(state.players.p2.health).toBe(35)
  expect(state.players.p3.health).toBe(40)
  expect(state.players.p4.health).toBe(40)
  expect(state.winner).toBe('p2')
})

test('2v2 召回按战场的实际对位交换随从与归属', () => {
  const state = start()
  const { p1, p2, p3, p4 } = state.players
  const enemy = p4.units[0]
  const opposite = p3.units[0]
  enemy.status = 'ALIVE'
  opposite.status = 'DORMANT'
  opposite.sleep = 2
  ;[p2.slots.left, p4.slots.left] = [p4.slots.left, p2.slots.left]
  ;[p1.slots.left, p3.slots.left] = [p3.slots.left, p1.slots.left]
  p1.hand = [{ id: 'recall', definitionId: 'capital-21' }]
  p1.energy = 7
  const next = play(state, { type: 'PLAY_CARD', cardId: 'recall', targetId: enemy.id })
  expect(seatOfUnit(next, enemy.id)).toBe('p1')
  expect(ownerOfUnit(next, enemy.id)?.id).toBe('p3')
  expect(seatOfUnit(next, opposite.id)).toBe('p2')
  expect(ownerOfUnit(next, opposite.id)).toMatchObject({
    id: 'p4', units: expect.arrayContaining([expect.objectContaining({ id: opposite.id, status: 'DORMANT', sleep: 2 })]),
  })
})

test('2v2 奥伯伦换到队友半场后，查看该半场对面的敌方手牌', () => {
  const deck = { ...sampleDeck, units: ['avalon-oberon', ...sampleDeck.units.slice(1)] }
  const state = createTeamMatch(battleCatalog, { p1: deck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 17)
  const { p1, p2, p3, p4 } = state.players
  const oberon = p1.units[0]
  oberon.status = 'ALIVE'
  ;[p1.slots.left, p3.slots.left] = [p3.slots.left, p1.slots.left]
  expect(seatOfUnit(state, oberon.id)).toBe('p3')
  p1.hand = [{ id: 'rations', definitionId: 'classic-04', phantom: true }]
  p2.hand = [{ id: 'near', definitionId: 'classic-07' }]
  p4.hand = [{ id: 'opposite', definitionId: 'classic-05' }]
  const inspecting = play(state, { type: 'PLAY_CARD', cardId: 'rations' })
  expect(inspecting.pendingChoice?.options.map(option => option.id)).toEqual(['opposite'])
  const converted = play(inspecting, { type: 'CHOOSE_OPTION', optionId: 'opposite' })
  expect(converted.players.p4.hand[0].phantom).toBe(true)
  expect(converted.players.p2.hand[0].phantom).toBeUndefined()
})

test('2v2 可以对本半场的队友随从使用巫毒之咒，伤害跟随实际所属', () => {
  const state = start()
  const unit = state.players.p3.units[0]
  const mover = state.players.p1.units[2]
  mover.status = 'ALIVE'
  Object.assign(unit, { status: 'ALIVE', definitionId: 'classic-as', currentHealth: 7 })
  state.players.p1.hand = [{ id: 'curse', definitionId: 'potato-18' }]
  state.players.p1.energy = 7
  const positioned = play(state, { type: 'SWAP', unitId: mover.id, direction: 1 })
  expect(seatOfUnit(positioned, unit.id)).toBe('p1')
  const next = play(positioned, { type: 'PLAY_CARD', cardId: 'curse', targetId: unit.id })
  expect(next.players.p3.units[0].plugin?.card.definitionId).toBe('potato-18')
  const { p1, p3 } = next.players
  const casterHealth = p1.health
  const wearerOwnerHealth = p3.health
  resolve(next, battleCatalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', [unit.id], { amount: 3, damageSource: 'CARD_DAMAGE' })])
  expect(p1.health).toBe(casterHealth)
  expect(p3.health).toBe(wearerOwnerHealth - 3)
})

test('2v2 AI saves factory durability unless the next supply can clinch the match', () => {
  const state = start()
  state.players.p1.hand = []
  state.players.p1.energy = 4
  state.players.p1.burden.ENTER = 8
  state.players.p1.image = { card: { id: 'factory', definitionId: 'classic-09' }, durability: 1 }
  const activate = { type: 'ACTIVE_IMAGE', cardId: 'factory' } as const
  expect(validate(state, battleCatalog, activate).ok).toBe(true)
  expect(chooseAiAction(state, battleCatalog, undefined, false)?.type).toBe('END_TURN')

  state.players.p2.health = 5
  expect(chooseAiAction(state, battleCatalog, undefined, false)).toEqual(activate)
  const supplied = play(state, activate)
  expect(chooseAiAction(supplied, battleCatalog, undefined, false)).toMatchObject({ type: 'PLAY_CARD', targetId: 'p2' })
})

test('four independent hands and health totals, with seats taking alternating team turns', () => {
  let state = start()
  expect(Object.values(state.players).map(player => [player.health, player.hand.length])).toEqual(Array(4).fill([40, 3]))
  expect(new Set(Object.values(state.players).flatMap(player => player.hand.map(card => card.id))).size).toBe(12)
  for (const id of ['p2', 'p3', 'p4', 'p1']) {
    state = play(state, { type: 'END_TURN' })
    expect(state.active).toBe(id)
    expect(state.round).toBe(id === 'p1' ? 2 : 1)
  }
})

test('a 2v2 AI can redraw its own opening hand without changing its teammate’s cards', () => {
  const state = createTeamMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 17, true)
  const computer = 'p3'
  state.opening!.playerId = computer
  state.players[computer].hand.forEach(card => { card.definitionId = 'classic-13' })
  expect(chooseAiAction(state, battleCatalog, undefined, false)).toEqual({ type: 'REDRAW_OPENING' })
  const next = play(state, { type: 'REDRAW_OPENING' })
  expect(next.opening!.redrawsLeft[computer]).toBe(4)
  expect(next.players.p1.hand).toEqual(state.players.p1.hand)
})

test.each([
  ['A2', 'p3', 'p4', 'p1'],
  ['B2', 'p4', 'p3', 'p2'],
] as const)('%s AI takes a lethal attack when the match records its teammate as the winner',
  (_, computer, remainingEnemy, winner) => {
    const state = start()
    state.active = computer
    state.players[computer].energy = 1
    state.players[computer].hand = []
    state.players[remainingEnemy].health = 1
    const attacker = state.players[computer].units[0]
    attacker.status = 'ALIVE'

    const attack = { type: 'ATTACK', unitId: attacker.id }
    const selected = chooseAiAction(state, battleCatalog, undefined, false)
    expect(selected).toEqual(attack)
    const ended = play(state, selected)
    expect(ended.phase).toBe('ended')
    expect(ended.winner).toBe(winner)
    expect(explainAiActions(state, battleCatalog, computer)[0]).toMatchObject({ action: attack, reason: 'lethal' })

    state.players[remainingEnemy].health = 40
    expect(play(state, selected).phase).not.toBe('ended')
    expect(explainAiActions(state, battleCatalog, computer).every(advice => advice.reason !== 'lethal')).toBe(true)
  })

test('crossing the middle preserves ownership and moves Jinghe’s volley to the right half', () => {
  let state = start()
  for (const player of Object.values(state.players)) {
    for (const unit of player.units) unit.status = 'ALIVE'
  }
  const jinghe = state.players.p1.units[2]
  const partner = state.players.p3.units[0]
  state.players.p1.energy = 20
  expect(validate(state, battleCatalog, { type: 'SWAP', unitId: partner.id, direction: -1 }).ok).toBe(false)
  state = play(state, { type: 'SWAP', unitId: jinghe.id, direction: 1 })
  expect(seatOfUnit(state, jinghe.id)).toBe('p3')
  expect(ownerOfUnit(state, jinghe.id)?.id).toBe('p1')
  expect(validate(state, battleCatalog, { type: 'ATTACK', unitId: partner.id }).ok).toBe(false)
  state.players.p1.hand.unshift({ definitionId: 'capital-12', id: 'test-fuse' })
  state = play(state, { type: 'PLAY_CARD', cardId: 'test-fuse' })
  const damage = state.history.filter(event => event.sourceId === jinghe.id && event.type === 'RECEIVE_DAMAGE')
  expect(damage).toHaveLength(3)
  expect(damage.every(event => seatOfUnit(state, event.targets[0]) === 'p4')).toBe(true)
})

test('2v2 Dimensional Summoning replaces a teammate-owned minion on the caster’s half', () => {
  let state = start()
  const { p1, p3 } = state.players
  const mover = p1.units[2]
  const teammate = p3.units[0]
  mover.status = teammate.status = 'ALIVE'
  p1.energy = 7
  p1.hand.push({ id: 'summoning', definitionId: 'classic-18' })
  state = play(state, { type: 'SWAP', unitId: mover.id, direction: 1 })
  expect(seatOfUnit(state, teammate.id)).toBe('p1')
  state = play(state, { type: 'PLAY_CARD', cardId: 'summoning', targetId: teammate.id })
  const choice = state.pendingChoice!.options.find(option => option.kind === 'unit' && option.definitionId !== teammate.definitionId)!
  const replaced = play(state, { type: 'CHOOSE_OPTION', optionId: choice.id })

  expect(replaced.pendingChoice).toBeUndefined()
  expect(ownerOfUnit(replaced, teammate.id)?.id).toBe('p3')
  expect(seatOfUnit(replaced, teammate.id)).toBe('p1')
  expect(replaced.players.p3.units.find(unit => unit.id === teammate.id)?.definitionId).toBe(choice.id)
  expect(replaced.players.p1.units.some(unit => unit.id === teammate.id)).toBe(false)
})

test('2v2 burden choices look up blocking units by actual owner after a cross-field swap', () => {
  let state = start()
  for (const player of Object.values(state.players)) for (const unit of player.units) unit.status = 'ALIVE'
  state.players.p1.energy = 20
  const mover = state.players.p1.units[2]
  state = play(state, { type: 'SWAP', unitId: mover.id, direction: 1 })
  expect(seatOfUnit(state, mover.id)).toBe('p3')
  state.players.p4.units[0].block = true
  state.pendingChoice = createView({ owner: 'p1', title: '负担调整',
    options: [{ id: 'pass', kind: 'text', label: '结束调整', action: 'cancel' }],
    continuation: { kind: 'capitalChoice', plan: { choice: 'burden' } },
  })
  expect(preferredBurdenOption(state, battleCatalog)).toBeDefined()
})

test('a crossed Firewalker damages the heroes sharing its half even during the other half’s turn', () => {
  const left = { ...sampleDeck, units: [...sampleDeck.units.slice(0, 2), 'potato-huoyanxingzhe'] }
  let state = createTeamMatch(battleCatalog, { p1: left, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 17)
  const walker = state.players.p1.units[2]
  walker.status = 'ALIVE'
  state.players.p1.energy = 20
  state = play(state, { type: 'SWAP', unitId: walker.id, direction: 1 })
  expect(seatOfUnit(state, walker.id)).toBe('p3')

  state = play(state, { type: 'END_TURN' })
  expect([state.players.p1.health, state.players.p2.health, state.players.p3.health, state.players.p4.health])
    .toEqual([40, 40, 39, 39])
})

test.each([
  ['p1', 'left', -1, 'p3', 'right'],
  ['p3', 'right', 1, 'p1', 'left'],
  ['p2', 'left', -1, 'p4', 'right'],
] as const)('swapping outside seats from %s %s wraps around while preserving control', (owner, lane, direction, ally, destination) => {
  const state = start()
  state.active = owner
  state.players[owner].energy = 20
  const unitId = state.players[owner].slots[lane]
  const partnerId = state.players[ally].slots[destination]
  state.players[owner].units.find(unit => unit.id === unitId)!.status = 'ALIVE'
  const recorder = createPresentationRecorder(state, battleCatalog)
  const result = act(state, battleCatalog, { type: 'SWAP', direction, unitId }, undefined, recorder.observe)
  if (!result.ok) throw new Error(result.error)
  expect(result.state.players[owner].slots[lane]).toBe(partnerId)
  expect(result.state.players[ally].slots[destination]).toBe(unitId)
  expect(ownerOfUnit(result.state, unitId)?.id).toBe(owner)
  expect(ownerOfUnit(result.state, partnerId)?.id).toBe(ally)
  expect(recorder.steps.flatMap(step => step.cues).find(cue => cue.kind === 'swap')).toMatchObject({
    targets: [unitId, partnerId], swapAroundEdges: true,
  })
})

test('Armageddon is confined to the card player’s half, and one eliminated seat loses for the team', () => {
  let state = start()
  for (const player of Object.values(state.players)) {
    for (const unit of player.units) unit.status = 'ALIVE'
  }
  state.players.p1.hand.unshift({ definitionId: 'gods-6', id: 'test-armageddon' })
  state = play(state, { type: 'PLAY_CARD', cardId: 'test-armageddon' })
  expect(state.players.p2.units.every(unit => unit.status === 'DORMANT')).toBe(true)
  expect(state.players.p4.units.every(unit => unit.status === 'ALIVE')).toBe(true)
  expect(state.players.p4.health).toBe(40)
  state = play(state, { type: 'DISCONNECT_FORFEIT', playerIds: ['p2'] })
  expect(state.phase).toBe('ended')
  expect(state.players.p2.health).toBe(0)
  expect(state.players.p4.health).toBe(40)
  expect(state.winner).toBe('p1')
})

test('simultaneous defeats on opposite teams are a draw', () => {
  const state = play(start(), { type: 'DISCONNECT_FORFEIT', playerIds: ['p1', 'p4'] })
  expect(state).toMatchObject({ phase: 'ended', winner: null })
})

test('passing a card pays the sender’s normal play burden without releasing it', () => {
  const state = start()
  const card = { id: 'to-pass', definitionId: 'classic-02' }
  state.players.p1.hand.push(card)
  state.players.p1.energy = 3
  state.players.p1.burden.PLAY_CARD = 1
  state.players.p1.freeAction = true
  const next = play(state, { type: 'PASS_CARD', cardId: card.id })
  expect(next.players.p1).toMatchObject({ energy: 1, burden: { PLAY_CARD: 2 }, freeAction: true })
  expect(next.players.p1.hand).not.toContainEqual(card)
  expect(next.players.p3.hand).toContainEqual(card)
  expect(next.history.slice(state.history.length).some(event => event.type === 'PLAY_CARD')).toBe(false)
  expect(act(next, battleCatalog, { type: 'PASS_CARD', cardId: card.id }).ok).toBe(false)
})

test('Military Drone can hit the opposing seat in its half but cannot target the other half', () => {
  const state = start()
  const cardId = 'test-drone'
  state.players.p1.hand.push({ id: cardId, definitionId: 'classic-02' })
  expect(validate(state, battleCatalog, { type: 'PLAY_CARD', cardId, targetId: 'p4' }).ok).toBe(false)
  const next = play(state, { type: 'PLAY_CARD', cardId, targetId: 'p2' })
  expect(next.players.p2.health).toBe(35)
  expect(next.players.p4.health).toBe(40)
})

test('2v2 surrender requires the active seat and its teammate, and produces one two-flag cue', () => {
  const state = start()
  expect(act(state, battleCatalog, { type: 'TEAM_SURRENDER', playerId: 'p3' }).ok).toBe(false)
  expect(act(state, battleCatalog, { type: 'SURRENDER', playerId: 'p1' }).ok).toBe(false)
  const pending = play(state, { type: 'TEAM_SURRENDER', playerId: 'p1' })
  expect(act(pending, battleCatalog, { type: 'TEAM_SURRENDER', playerId: 'p2', approve: true }).ok).toBe(false)
  expect(act(pending, battleCatalog, { type: 'END_TURN' }).ok).toBe(false)
  const rejected = play(pending, { type: 'TEAM_SURRENDER', playerId: 'p3', approve: false })
  expect(rejected).toEqual(state)

  const recorder = createPresentationRecorder(pending, battleCatalog)
  const result = act(pending, battleCatalog, { type: 'TEAM_SURRENDER', playerId: 'p3', approve: true }, undefined, recorder.observe)
  if (!result.ok) throw new Error(result.error)
  expect(result.state).toMatchObject({ phase: 'ended', winner: 'p2', players: { p1: { health: 0 }, p3: { health: 40 } } })
  expect(recorder.steps.flatMap(step => step.cues).filter(cue => cue.kind === 'surrender'))
    .toMatchObject([{ targets: ['p1', 'p3'] }])
})

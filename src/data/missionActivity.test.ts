import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from './collection'
import { act, createMatch, event, resolve } from '../engine/game'
import { missionActivity } from './missionActivity'
import { applyMissionActivity, currentMissions, missionById, missionCardTypes, missionProgress, readMissions } from './missions'
import { awardAiMatch, type Economy } from './economy'
import { emptyRank } from './rank'

const match = () => createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 42)
const time = Date.UTC(2026, 10, 22, 16)

it('keeps mission counts with each controller across a side swap', () => {
  const state = match()
  state.turn = 8
  state.round = 7
  resolve(state, battleCatalog, [
    event('RECEIVE_DAMAGE', 'p1', 'p1', ['p2'], { amount: 3 }),
    event('SWAP_CONTROL', 'p2', 'system'),
    event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 5 }),
  ])
  const ended = act(state, battleCatalog, { type: 'SURRENDER', playerId: 'p1' })
  expect(missionActivity(ended.state, 'p2')).toMatchObject({ wins: 1, heroDamage: 8 })
  expect(missionActivity(ended.state, 'p1')).toMatchObject({ wins: 0, heroDamage: 0 })
})

it.each([6, 7])('第 %i 轮主动投降按轮次判定，提前投降时双方所有任务均无进度', round => {
  const state = match()
  state.turn = 16
  state.round = round
  state.players.p2.health = 39
  resolve(state, battleCatalog, [event('RECEIVE_DAMAGE', 'p1', 'p1', ['p2'], { amount: 3 })])
  const lost = act(state, battleCatalog, { type: 'SURRENDER', playerId: 'p1' })
  const won = act(state, battleCatalog, { type: 'SURRENDER', playerId: 'p2' })
  expect(missionActivity(lost.state, 'p1')).toMatchObject({ matches: Number(round >= 7), wins: 0, heroDamage: round >= 7 ? 3 : 0 })
  expect(missionActivity(won.state, 'p1')).toMatchObject({ matches: Number(round >= 7), wins: Number(round >= 7), heroDamage: round >= 7 ? 3 : 0 })
})

it.each([['classic-futiya', 3], ['classic-duoluolisi', 3]] as const)('双方都能见证 %s 的所有实际变身', (definitionId, expected) => {
  const state = createMatch(battleCatalog, { p1: { ...sampleDeck, units: [definitionId, 'classic-as', 'classic-js'] }, p2: sampleDeck }, 83)
  const [unit] = state.players.p1.units
  const enemy = state.players.p2
  unit.status = 'ALIVE'
  enemy.health = enemy.maxHealth = 500
  if (definitionId === 'classic-futiya') {
    unit.marks!.count = 19
    state.players.p1.energy = 1
    resolve(state, battleCatalog, [event('TURN_END', 'p1')])
  } else {
    for (let i = 0; i < 9; i++) resolve(state, battleCatalog, [event('ATTACK', 'p1', unit.id)])
    expect(state.players.p1.units[0].definitionId).toBe('classic-duoluolisi-destined')
  }
  expect(missionActivity(state, 'p1').transformed).toBe(0)
  enemy.deck = []
  resolve(state, battleCatalog, [event('DRAW', 'p2')])
  expect(missionActivity(state, 'p1').transformed).toBe(expected)
  expect(missionActivity(state, 'p2').transformed).toBe(expected)
  const missions = { ...currentMissions(undefined, time), daily: null, weekly: ['weekly-transformed', null, null] as const }
  expect(applyMissionActivity({ ...missions, weekly: [...missions.weekly] }, missionActivity(state, 'p2')).gold).toBe(150)
})

it('次元召唤选中不同随从后计变身，替换为同一形态的事件不计入', () => {
  const state = match()
  const [unit] = state.players.p1.units
  state.players.p1.hand = [{ id: 'summon', definitionId: 'classic-18' }]
  state.players.p1.energy = 60
  const played = act(state, battleCatalog, { type: 'PLAY_CARD', cardId: 'summon', targetId: unit.id })
  if (!played.ok) throw new Error(played.error)
  const option = played.state.pendingChoice?.options.find(option => option.kind === 'unit' && option.definitionId !== unit.definitionId)
  expect(option).toBeDefined()
  const picked = act(played.state, battleCatalog, { type: 'CHOOSE_OPTION', optionId: option!.id })
  if (!picked.ok) throw new Error(picked.error)
  const replacement = picked.state.players.p1.units[0]
  replacement.status = 'ALIVE'
  picked.state.players.p2.deck = []
  resolve(picked.state, battleCatalog, [
    event('REPLACE_UNIT', 'p1', replacement.id, [replacement.id], { definitionId: replacement.definitionId, expectedDefinitionId: replacement.definitionId }),
    event('DRAW', 'p2'),
  ])
  expect(missionActivity(picked.state, 'p1').transformed).toBe(1)
})

it('繁琐复制成不同随从后，双方都计一次变身', () => {
  const state = createMatch(battleCatalog, { p1: { ...sampleDeck, units: ['classic-fansuo', 'classic-as', 'classic-js'] }, p2: sampleDeck }, 83)
  const [researcher, other] = state.players.p1.units
  Object.assign(researcher, { status: 'ALIVE', marks: { count: 40 } })
  other.status = 'ALIVE'
  resolve(state, battleCatalog, [event('TURN_START', 'p1')])
  const copied = act(state, battleCatalog, { type: 'CHOOSE_OPTION', optionId: other.id })
  if (!copied.ok) throw new Error(copied.error)
  copied.state.players.p2.deck = []
  resolve(copied.state, battleCatalog, [event('DRAW', 'p2')])
  expect(missionActivity(copied.state, 'p1').transformed).toBe(1)
  expect(missionActivity(copied.state, 'p2').transformed).toBe(1)
})

it('reads effective healing, combat kills, destruction, leave, transform and deck-out from the game', () => {
  const state = match()
  const ally = Object.assign(state.players.p1.units[0], { status: 'ALIVE' as const, currentHealth: 2 })
  const [target, retreat, otherTarget] = state.players.p2.units.map(unit => Object.assign(unit, { status: 'ALIVE' as const, currentHealth: 3 }))
  const card = { id: 'destroyed-card', definitionId: 'classic-01' }
  state.players.p1.health = 34
  state.players.p2.deck = []
  resolve(state, battleCatalog, [
    event('HEAL', 'p2', 'p2', ['p1'], { amount: 20 }),
    event('HEAL', 'p1', 'p1', [ally.id], { amount: 1 }),
    event('RECEIVE_DAMAGE', 'p1', ally.id, [target.id], { amount: 4 }),
    event('CARD_EFFECT', 'p1', 'p1', [otherTarget.id], { effects: [{ handler: 'destroyUnit', target: 'selected' }] }),
    event('RECEIVE_DAMAGE', 'p2', 'p2', ['p2'], { amount: 8 }),
    event('LEAVE', 'p2', retreat.id, [retreat.id]),
    event('REPLACE_UNIT', 'p1', ally.id, [ally.id], { definitionId: 'classic-js', expectedDefinitionId: ally.definitionId }),
    event('CARD_DESTROY', 'p2', card.id, [card.id], { card }),
    event('DRAW', 'p2'),
  ])
  expect(missionActivity(state, 'p1')).toMatchObject({ matches: 1, wins: 1, kills: 2, heroHeal: 6, alliedHeal: 7,
    heroDamage: 8, enemyDamage: 12, destroyed: 1, left: 1, transformed: 1, deckOut: 1 })
})

it.each(Object.keys(missionCardTypes) as (keyof typeof missionCardTypes)[])('credits any three card categories, omitting %s', omitted => {
  let state = match()
  const types = (Object.keys(missionCardTypes) as (keyof typeof missionCardTypes)[]).filter(type => type !== omitted)
  const definitions = types.map(type => type === 'plugin' ? battleCatalog.cards['wulin-14'] :
    Object.values(battleCatalog.cards).find(card => card.type === type && card.targetRules === 'none' && !card.derivedOnly)!)
  state.players.p1.units[0].status = 'ALIVE'
  state.players.p1.hand = definitions.map(card => ({ id: 'play-' + card.type, definitionId: card.id }))
  state.players.p1.energy = 60
  for (const card of [...state.players.p1.hand]) {
    const played = act(state, battleCatalog, { type: 'PLAY_CARD', cardId: card.id,
      targetId: card.id === 'play-plugin' ? state.players.p1.units[0].id : undefined })
    if (!played.ok) throw new Error(played.error)
    state = played.state
  }
  state.players.p2.deck = []
  resolve(state, battleCatalog, [event('DRAW', 'p2')])
  const activity = missionActivity(state, 'p1')
  const audio = Number(omitted !== 'audio')
  expect(activity).toMatchObject({ cards: 3, audio, nonAudio: 3 - audio, types: 15 ^ missionCardTypes[omitted] })
  expect(activity.energy).toBeGreaterThan(0)
  const missions = { ...currentMissions(undefined, time), daily: 'daily-types' }
  expect(applyMissionActivity(missions, activity).gold).toBe(100)
  const allFour = applyMissionActivity(missions, { ...activity, types: 15 })
  expect(missionProgress(allFour.missions, missionById.get('daily-types')!)).toBe(3)
  expect(applyMissionActivity(allFour.missions, activity).gold).toBe(0)
})

it('accumulates categories and match counters across games and pays only once per completed mission', () => {
  const state = act({ ...match(), round: 7 }, battleCatalog, { type: 'SURRENDER', playerId: 'p2' }).state
  const activity = missionActivity(state, 'p1')
  let economy: Economy = { coins: 1.1, owned: {}, skins: {}, rank: emptyRank, rewarded: [], skinMisses: 0,
    missions: { ...currentMissions(undefined, time), daily: 'daily-types', weekly: ['weekly-wins', 'weekly-matches', null] } }
  for (const [index, types] of [1, 1, 2, 4, 4].entries()) {
    const id = 'match-' + index
    const recorded = awardAiMatch(economy, id, 'win', time, { ...activity, types })
    expect(recorded.missionGold).toBe(index === 3 ? 250 : 0)
    economy = recorded.economy
    expect(awardAiMatch(economy, id, 'win', time, activity).economy).toBe(economy)
  }
  const saved = readMissions(JSON.parse(JSON.stringify(economy.missions)))!
  expect(missionProgress(saved, missionById.get('daily-types')!)).toBe(3)
  expect(saved.progress['weekly-matches']).toBe(5)
  expect(economy.coins).toBe(1251.1)
})

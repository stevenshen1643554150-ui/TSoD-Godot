import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { act, createMatch, event, resolve } from '../engine/game'
import { runTesterEvent } from '../engine/tester'
import { matchResultDetails } from './matchResult'

const match = () => createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 42)

it('names the damage type, actual amount, owning player and released card', () => {
  const state = match()
  state.players.p2.health = 2
  state.players.p1.hand = [{ id: 'sweep', definitionId: 'classic-03' }]
  const result = act(state, battleCatalog, { type: 'PLAY_CARD', cardId: 'sweep' })
  if (!result.ok) throw new Error(result.error)
  expect(matchResultDetails(result.state, battleCatalog)).toEqual([
    '玩家二受到玩家一的「战场扫荡」造成的 3 点卡牌伤害而落败。',
  ])
})

it.each([['ATTACK_DAMAGE', '攻击伤害'], ['SKILL_DAMAGE', '技能伤害']] as const)(
  'labels %s and preserves the original source even if it is replaced', (damageSource, label) => {
    const state = match()
    const unit = state.players.p2.units[0]
    const source = battleCatalog.units[unit.definitionId].name
    state.players.p1.health = 2
    resolve(state, battleCatalog, [event('RECEIVE_DAMAGE', 'p2', unit.id, ['p1'], { amount: 4, damageSource })])
    state.players.p2.units.shift()
    expect(matchResultDetails(state, battleCatalog)).toEqual([ '玩家一受到玩家二的「' + source + '」造成的 4 点' + label + '而落败。' ])
  },
)

it('names a delayed card effect that directly destroys its owner', () => {
  const state = match()
  resolve(state, battleCatalog, [event('CARD_EFFECT', 'p1', 'expired-debt', ['p1'], {
    effects: [{ handler: 'capital', capital: 'closeDebt' }],
    effectOrigin: { kind: 'card', definitionId: 'capital-18' },
  })])
  expect(matchResultDetails(state, battleCatalog)).toEqual(['玩家一被玩家一的「死猫反弹」牌效直接消灭。'])
})

it('names a unit whose skill directly destroys a player', () => {
  const state = match()
  const unit = state.players.p2.units[0]
  Object.assign(unit, { definitionId: 'constellations-chunvzuo', status: 'ALIVE', marks: { count: 36 } })
  resolve(state, battleCatalog, [event('SKILL_EFFECT', 'p2', unit.id, [], {
    effects: [{ handler: 'star', star: 'virgoFinish' }],
  })])
  expect(matchResultDetails(state, battleCatalog)).toEqual(['玩家一被「处女座」的技能直接消灭。'])
})

it('shows the two verified causes separately in a draw and leaves an unattributed death plain', () => {
  const state = match()
  state.players.p1.deck = []
  state.players.p2.health = 0
  resolve(state, battleCatalog, [event('DRAW', 'p1'), event('PLAYER_DEATH', 'p2', 'p2', ['p2'])])
  expect(matchResultDetails(state, battleCatalog)).toEqual(['玩家一因抽牌时牌堆耗尽而落败。', '玩家二死亡。'])
})

it('reports surrender separately', () => {
  const result = act(match(), battleCatalog, { type: 'SURRENDER', playerId: 'p2' })
  if (!result.ok) throw new Error(result.error)
  expect(matchResultDetails(result.state, battleCatalog)).toEqual(['玩家二举起白旗，投降。'])
})

it('supports an unattributed death dispatched by the tester console', () => {
  const state = runTesterEvent(match(), battleCatalog, { type: 'PLAYER_DEATH', playerId: 'p1', targetId: 'p1', amount: 1 })
  expect(state).toMatchObject({ phase: 'ended', winner: 'p2' })
  expect(matchResultDetails(state, battleCatalog)).toEqual(['玩家一死亡。'])
})

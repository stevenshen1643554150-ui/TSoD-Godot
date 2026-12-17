import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { cardTargets } from './actions'
import { act, createMatch, createTeamMatch, event, resolve } from './game'
import { isLiving, targetIdOf } from './model'

const catalog = battleCatalog
const match = () => createMatch(catalog, { p1: sampleDeck, p2: sampleDeck }, 101)

it('插件允许选全场存活随从，魔免、休眠和未入场的随从均不可选', () => {
  for (const state of [match(), createTeamMatch(catalog, { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 101)]) {
    const players = Object.values(state.players)
    for (const { units } of players) {
      units[0].status = 'ALIVE'
      units[1].status = 'ALIVE'
      units[1].cardImmune = true
      units[2].status = 'DORMANT'
    }
    state.players.p2.units[2].status = 'NOT_DEPLOYED'
    for (const definition of Object.values(catalog.cards).filter(card => card.type === 'plugin')) {
      expect(cardTargets(state, 'p1', definition.targetRules, catalog).map(targetIdOf), definition.id)
        .toEqual(players.map(player => player.units[0].id))
    }
    state.players.p1.energy = 7
    state.players.p1.hand = [{ id: 'gauntlet', definitionId: 'wulin-16' }]
    const target = state.players[state.teamBattle ? 'p4' : 'p2'].units[0]
    const action = { type: 'PLAY_CARD', cardId: 'gauntlet', targetId: target.id } as const
    target.cardImmune = true
    expect(act(state, catalog, action).ok).toBe(false)
    target.cardImmune = false
    const result = act(state, catalog, action)
    if (!result.ok) throw new Error(result.error)
    expect(result.state.players[state.teamBattle ? 'p4' : 'p2'].units[0].plugin?.card.id).toBe('gauntlet')
  }
})

it('当前牌库的指向性卡牌只按显式目标规则选择未入场或休眠的随从', () => {
  const state = match()
  for (const player of Object.values(state.players)) {
    const [active, dormant, undeployed] = player.units
    active.status = 'ALIVE'
    dormant.status = 'DORMANT'
    dormant.sleep = 2
    undeployed.status = 'NOT_DEPLOYED'
    player.health = 0
  }
  for (const card of Object.values(catalog.cards)) {
    const rule = card.targetRules
    if (rule === 'none') continue
    for (const choice of cardTargets(state, 'p1', rule, catalog)) {
      expect(choice.unitId, card.id).toBeDefined()
      const unit = state.players[choice.playerId].units.find(item => item.id === choice.unitId)!
      const eligible = rule.unitState === 'any' ||
        rule.unitState === 'dormant' && unit.status === 'DORMANT' ||
        rule.unitState === 'aliveOrUndeployed' && unit.status === 'NOT_DEPLOYED' || isLiving(unit)
      expect(eligible, card.id).toBe(true)
    }
  }
  const candidates = (id: string) => cardTargets(state, 'p1', catalog.cards[id].targetRules, catalog).map(targetIdOf)
  expect(candidates('classic-02')).toEqual([state.players.p1.units[0].id, state.players.p2.units[0].id])
  expect(candidates('gods-5')).toEqual([state.players.p1.units[1].id, state.players.p2.units[1].id])
  expect(candidates('classic-18')).toEqual(state.players.p1.units.map(unit => unit.id))
})

it('强制攻击无法以休眠随从为目标，也不会发动攻击时的技能', () => {
  const state = createMatch(catalog, {
    p1: { ...sampleDeck, units: ['wulin-malgana', ...sampleDeck.units.slice(1)] }, p2: sampleDeck,
  }, 101)
  const attacker = state.players.p1.units[0]
  const target = state.players.p2.units[0]
  attacker.status = 'ALIVE'
  target.status = 'DORMANT'
  resolve(state, catalog, [event('ATTACK', 'p1', attacker.id, [target.id], {
    forced: true, forcedTarget: target.id,
  })])
  expect(state.history.findLast(item => item.type === 'ATTACK')?.status).toBe('skipped')
  expect(state.players.p1.deck.some(card => card.definitionId === 'wulin-20')).toBe(false)
  expect(state.history.some(item => item.type === 'SKILL_EFFECT' && item.sourceId === attacker.id)).toBe(false)
})

it('同批结算中，普通伤害和治疗会跳过已阵亡的牌手', () => {
  const state = match()
  state.players.p2.health = 2
  const harm = () => event('RECEIVE_DAMAGE', 'p1', 'damage', ['p2'], { amount: 3 })
  resolve(state, catalog, [
    harm(), harm(), event('HEAL', 'p2', 'heal', ['p2'], { amount: 5 }),
  ])
  expect(state.history.filter(item => item.type === 'RECEIVE_DAMAGE').map(item => item.status))
    .toEqual(['resolved', 'skipped'])
  expect(state.history.findLast(item => item.type === 'HEAL')?.status).toBe('skipped')
  expect(state.winner).toBe('p1')
})

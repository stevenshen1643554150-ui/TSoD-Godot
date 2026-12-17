import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { baselinePolicy, rankAiActions } from './ai'
import { forecastPosition } from './positionForecast'
import { runExperiment, wilson } from './experiments'
import { simulateMatch } from './simulateMatch'
import { createMatch, legalActions } from './game'

it('模拟初始状态、操作与卡牌统计可按种子重现', () => {
  const deck = { p1: sampleDeck, p2: sampleDeck }
  const policies = { p1: baselinePolicy, p2: baselinePolicy }
  const play = () => simulateMatch(battleCatalog, deck, policies, 123, true, 18)
  expect(play()).toEqual(play())
  expect(simulateMatch(battleCatalog, deck, policies, 123, false, 0).finished).toBe(false)
})

it('非法构筑不能进入胜率评估，空样本不会产生胜率区间', () => {
  expect(() => runExperiment(battleCatalog, { kind: 'evaluate', deck: { units: [], cards: [] },
    pool: [sampleDeck], games: 16, seed: 123, policy: baselinePolicy }, () => {})).toThrow('合法')
  expect(wilson({ games: 0, capped: 16, wins: 0, draws: 0 })).toBeUndefined()
  const [min, max] = wilson({ games: 40, capped: 0, wins: 20, draws: 0 })!
  expect(min).toBeLessThan(.5)
  expect(max).toBeGreaterThan(.5)
})

it('胜率模拟与推荐会排除含暂时禁用牌的套牌样本', () => {
  const bannedCards = [sampleDeck.cards[0]]
  const config = { pool: [sampleDeck], games: 16, seed: 123, policy: baselinePolicy, bannedCards }
  expect(() => runExperiment(battleCatalog, { kind: 'recommend', ...config }, () => {})).toThrow('合法的对战套牌作为样本')
  const alternate = Object.values(battleCatalog.cards).find(card => !card.derivedOnly && !sampleDeck.cards.includes(card.id))!
  const pool = [{ ...sampleDeck, cards: sampleDeck.cards.map(id => id === bannedCards[0] ? alternate.id : id) }]
  expect(() => runExperiment(battleCatalog, { ...config, kind: 'evaluate', deck: sampleDeck, pool }, () => {})).toThrow('只能模拟测试合法')
})

it('行动提示只推荐当前合法行动，局势根据视角与已决胜负改变', () => {
  const state = createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 31)
  const choices = rankAiActions(state, battleCatalog).slice(0, 2)
  expect(choices).toHaveLength(2)
  for (const action of choices) expect(legalActions(state, battleCatalog)).toContainEqual(action)
  state.players.p2.health = 4
  expect(forecastPosition(state, battleCatalog, 'p1').chance).toBeGreaterThan(forecastPosition(state, battleCatalog, 'p2').chance)
  state.phase = 'ended'
  state.winner = 'p1'
  expect(forecastPosition(state, battleCatalog, 'p1').chance).toBe(100)
})

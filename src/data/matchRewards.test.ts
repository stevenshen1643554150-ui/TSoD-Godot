import { expect, it } from 'vitest'
import { act, createMatch } from '../engine/game'
import { battleCatalog, sampleDeck } from './collection'
import { defaultMatchRewards, eligibleMatchGold, onlineMatchGold, readMatchRewards, writeMatchRewards } from './matchRewards'

it('自定义对局金币按模式独立保存，奇数活动金币也能精确折半', () => {
  let saved = ''
  const storage = { getItem: () => saved, setItem: (_key: string, value: string) => { saved = value } }
  const rewards = { ...defaultMatchRewards, activity: { win: 125, loss: 91, draw: 60 },
    casual: { win: 51, loss: 0, draw: 52 }, localAi: { win: 150, loss: 70, draw: 112 } }
  expect(readMatchRewards(storage)).toEqual(defaultMatchRewards)
  writeMatchRewards(rewards, storage)
  expect(readMatchRewards(storage)).toEqual(rewards)
  expect(onlineMatchGold(rewards, 'activity', 'loss', 7, true)).toBe(45.5)
  expect(onlineMatchGold(rewards, 'activity', 'win', 7, true)).toBe(62.5)
  expect(onlineMatchGold(rewards, 'activity', 'draw', 7, true)).toBe(30)
  expect(onlineMatchGold(rewards, 'activity', 'win', 19)).toBe(125)
  expect(onlineMatchGold(rewards, 'activity', 'loss', 19)).toBe(91)
  expect(onlineMatchGold(rewards, 'activity', 'draw', 19)).toBe(60)
  expect(onlineMatchGold(rewards, 'casual', 'win', 3)).toBe(76)
  expect(onlineMatchGold(rewards, 'casual', 'loss', 9)).toBe(0)
  expect(onlineMatchGold(rewards, 'ranked', 'win', 3)).toBe(105)
  expect(onlineMatchGold(rewards, 'plaza', 'win', 3, true)).toBe(0)
  const updated = { ...rewards, arena: { win: 40, loss: 8, draw: 20 },
    plazaArena: { win: 50, loss: 14, draw: 30 }, plazaActivity: { win: 145, loss: 50, draw: 80 }, plazaTipPercent: 12.5, surrenderRewardRound: 5 }
  writeMatchRewards(updated, storage)
  expect(readMatchRewards(storage)).toEqual(updated)
  expect(onlineMatchGold(updated, 'arena', 'win', 3)).toBe(60)
  expect(onlineMatchGold(updated, 'arena', 'loss', 3)).toBe(12)
  expect(onlineMatchGold(updated, 'arena', 'draw', 3)).toBe(30)
  expect(onlineMatchGold(updated, 'arena', 'win', 3, true)).toBe(30)
  expect(onlineMatchGold(updated, 'plazaArena', 'win', 3)).toBe(75)
  expect(onlineMatchGold(updated, 'plazaActivity', 'win', 3)).toBe(145)
  expect(onlineMatchGold(updated, 'plazaActivity', 'loss', 3)).toBe(50)
  expect(onlineMatchGold(updated, 'plazaActivity', 'draw', 3)).toBe(80)
  expect(onlineMatchGold(updated, 'plazaArena', 'win', 3, true)).toBe(0)
  expect(onlineMatchGold(updated, 'plazaActivity', 'win', 3, true)).toBe(0)
  expect(() => writeMatchRewards({ ...rewards, activity: { ...rewards.activity, loss: -1 } }, storage)).toThrow('整数')
  expect(() => writeMatchRewards({ ...updated, plazaTipPercent: 101 }, storage)).toThrow('小费比例')
  expect(() => writeMatchRewards({ ...updated, plazaTipPercent: 10.01 }, storage)).toThrow('小费比例')
  expect(readMatchRewards(storage)).toEqual(updated)
})

it('匹配人机和传统训练按真人结算结果折半，保留半枚金币', () => {
  const rewards = { ...defaultMatchRewards, casual: { win: 51, loss: 35, draw: 47 },
    arena: { win: 67, loss: 41, draw: 53 } }
  for (const mode of ['casual', 'arena'] as const) for (const outcome of ['win', 'loss', 'draw'] as const) {
    const pvp = onlineMatchGold(rewards, mode, outcome, 3)
    expect(onlineMatchGold(rewards, mode, outcome, 3, true)).toBe(pvp / 2)
  }
  expect(onlineMatchGold(rewards, 'arena', 'win', 3, true)).toBe(50)
  expect(onlineMatchGold(rewards, 'arena', 'win', 2, true)).toBe(33.5)
  expect(onlineMatchGold(rewards, 'ai', 'win', 3, true)).toBe(0)
})

it('保留已有金币配置，并为旧档补零值的传统奖励', () => {
  const { arena, plazaArena, plazaActivity, plazaTipPercent, surrenderRewardRound, ...legacy } = { ...defaultMatchRewards, activity: 170 }
  expect(readMatchRewards({ getItem: () => JSON.stringify(legacy) })).toEqual({
    ...legacy, arena, plazaArena, activity: { win: 170, loss: 170, draw: 170 }, plazaActivity, plazaTipPercent, surrenderRewardRound,
  })
  expect(readMatchRewards({ getItem: () => JSON.stringify({ ...legacy, plazaActivity: 0 }) }).plazaActivity)
    .toEqual({ win: 0, loss: 0, draw: 0 })
})

it('主动投降受所设轮数限制，达到阈值即可发奖，牌效投降不受影响', () => {
  const game = createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 1)
  const result = act(game, battleCatalog, { type: 'SURRENDER', playerId: 'p1' })
  expect(result.ok).toBe(true)
  if (!result.ok) return
  const state = { ...result.state, round: 5 }
  expect(eligibleMatchGold(state)).toBe(false)
  expect(eligibleMatchGold(state, 6)).toBe(false)
  expect(eligibleMatchGold(state, 5)).toBe(true)
  expect(eligibleMatchGold({ ...state, history: state.history.map(event => event.result?.surrender ? { ...event, parentId: 99 } : event) }, 6)).toBe(true)
})

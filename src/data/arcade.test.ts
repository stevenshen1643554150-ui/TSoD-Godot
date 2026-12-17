import { expect, it } from 'vitest'
import { blackjackPoints, changeArcade, noticePreferences, publicArcade, slotPayouts, slotSymbols, slotTier,
  updateNoticePreference, type ArcadeState, type BlackjackAction } from './arcade'
import { gestures, handRadius, simulateHandRace } from './arcadePhysics'

it('枚举老虎机全部 1728 种结果，三档奖励互斥且毛返还率恰为 95%', () => {
  const counts = { miss: 0, pair: 0, triple: 0, jackpot: 0 }
  for (const a of slotSymbols.keys()) for (const b of slotSymbols.keys()) for (const c of slotSymbols.keys()) counts[slotTier([a, b, c])]++
  expect(counts).toEqual({ miss: 1320, pair: 396, triple: 11, jackpot: 1 })
  const returnedTenths = Object.entries(counts).reduce((sum, [tier, count]) =>
    sum + count * Math.round(slotPayouts[tier as keyof typeof slotPayouts] * 10), 0)
  expect(returnedTenths / (slotSymbols.length ** 3 * 10)).toBe(.95)
})

it('下注只能使用余额内整数，期间不能重转，头奖结束后仅入账一次', () => {
  expect(() => changeArcade({}, 10, { type: 'slots', stake: 11 }, 10, () => 0)).toThrow('余额')
  expect(() => changeArcade({}, 10, { type: 'slots', stake: 1.5 }, 10, () => 0)).toThrow('整数')
  const start = changeArcade({}, 50, { type: 'slots', stake: 7 }, 10, () => 11)
  expect(start.coins).toBe(43)
  expect(() => changeArcade(start.arcade, 43, { type: 'slots', stake: 4 }, 11)).toThrow('等待')
  expect(changeArcade(start.arcade, 43, { type: 'collect' }, 100).coins).toBe(43)
  const paid = changeArcade(start.arcade, 43, { type: 'collect' }, 1710)
  expect(paid).toMatchObject({ coins: 1016, jackpot: { tier: 'jackpot' }, arcade: { slots: { paid: true } } })
  expect(changeArcade(paid.arcade, paid.coins, { type: 'collect' }, 1720)).toMatchObject({ coins: 1016, jackpot: undefined })
})

it('任一场初始各三个等大圆，三种手势轮换标签后路径一致，任一押注期望均为零', () => {
  let verdicts = 0
  for (const seed of [1, 7, 42, 1729, 0xabcdef]) {
    const reference = simulateHandRace(seed, 0)
    const outcomes = gestures.map((_, index) => simulateHandRace(seed, index, false))
    expect(outcomes.every(item => item.duration === reference.duration)).toBe(true)
    expect(gestures.map(hand => reference.frames[0].filter(body => body.hand === hand).length)).toEqual([3, 3, 3])
    if (reference.winner) {
      expect(new Set(outcomes.map(item => item.winner))).toEqual(new Set(gestures))
      expect(new Set(reference.frames.at(-1)!.map(body => body.hand))).toEqual(new Set([reference.winner]))
      verdicts++
    }
    expect(reference.frames.every(frame => frame.length === 9 && frame.every(({ x, y }) =>
      x >= handRadius && x <= 1 - handRadius && y >= handRadius && y <= 1 - handRadius))).toBe(true)
    for (const bet of gestures) expect(outcomes.reduce((sum, item) => sum + (item.winner ? item.winner === bet ? 3 : 0 : 1), 0)).toBe(3)
  }
  expect(verdicts).toBeGreaterThan(0)
})

it('猜拳由同一个种子结算，三倍返还包含本金', () => {
  const seed = Array.from({ length: 20 }, (_, index) => index).find(i => simulateHandRace(i, 0, false).winner !== null)!
  const winner = simulateHandRace(seed, 0, false).winner!
  const start = changeArcade({}, 10, { type: 'race', stake: 5, bet: winner }, 100,
    limit => limit === 3 ? 0 : seed)
  expect(start.arcade!.race).toMatchObject({ seed, winner, payout: 15, paid: false })
  expect(start.coins).toBe(5)
  expect(changeArcade(start.arcade, 5, { type: 'collect' }, start.arcade!.race!.finishAt).coins).toBe(20)
})

it('关闭窗口立刻兑现已经抽好的老虎机和猜拳结果，重复关闭不二次支付', () => {
  const slots = changeArcade({}, 50, { type: 'slots', stake: 5 }, 10, () => 11)
  const race = changeArcade(slots.arcade, slots.coins, { type: 'race', stake: 7, bet: 'rock' }, 20, () => 0)
  expect(race.arcade!.slots!.finishAt).toBeGreaterThan(30)
  expect(race.arcade!.race!.finishAt).toBeGreaterThan(30)
  const closed = changeArcade(race.arcade, race.coins, { type: 'close' }, 30)
  expect(closed.coins).toBe(38 + 695 + race.arcade!.race!.payout)
  expect(closed.arcade).toMatchObject({ slots: { paid: true, finishAt: 30 }, race: { paid: true, finishAt: 30 } })
  expect(closed.jackpot?.id).toBe(slots.arcade!.slots!.id)
  expect(changeArcade(closed.arcade, closed.coins, { type: 'close' }, 32)).toMatchObject({ coins: closed.coins, jackpot: undefined })
})

type Table = NonNullable<ArcadeState['blackjack']>
const setup = (cards: number[], dealer = [4, 1], shoe = [10, 9], stake = 5): ArcadeState => ({
  blackjack: { id: 'round', revision: 0, shoe, dealer, hands: [{ cards, stake, done: false }], active: 0, settled: false, payout: 0 },
})
function move(state: ArcadeState, coins: number, action: BlackjackAction) {
  return changeArcade(state, coins, { type: 'blackjack-action', round: 'round', revision: state.blackjack!.revision, move: action }, 100)
}
it('二十一点正确处理软硬 A、庄家软 17 停牌、平局及爆牌', () => {
  expect(blackjackPoints([0, 13, 8])).toBe(21)
  expect(blackjackPoints([0, 13, 9])).toBe(12)
  const table = setup([9, 6], [0, 5], [8, 7])
  const ended = move(table, 40, 'stand')
  expect(ended.coins).toBe(45)
  expect(ended.arcade!.blackjack).toMatchObject({ dealer: [0, 5], shoe: [8, 7], payout: 5, settled: true,
    hands: [{ outcome: 'push' }] })
  const busted = move(setup([9, 8], [0, 1], [9]), 40, 'hit')
  expect(busted.arcade!.blackjack).toMatchObject({ dealer: [0, 1], hands: [{ outcome: 'loss' }] })
  expect(busted.coins).toBe(40)
})

it('自然 21 点赔 3:2，庄家同为自然 21 点时退回本金', () => {
  const initial = (cards: number[]) => {
    const shoe = Array.from({ length: 312 }, (_, index) => index % 52)
    const remaining = [...cards]
    return (limit: number) => {
      if (limit > 308 && limit < 313) {
        const i = shoe.findIndex((card, index) => index < limit && card === remaining[0])
        remaining.shift()
        const last = shoe[limit - 1]
        shoe[limit - 1] = shoe[i]
        shoe[i] = last
        return i
      }
      return limit - 1
    }
  }
  const natural = changeArcade({}, 20, { type: 'blackjack', stake: 5 }, 100, initial([0, 6, 9, 1]))
  expect(natural).toMatchObject({ coins: 27.5, arcade: { blackjack: { dealer: [6, 1], hands: [{ outcome: 'natural' }] } } })
  const push = changeArcade({}, 20, { type: 'blackjack', stake: 5 }, 100, initial([0, 22, 9, 13]))
  expect(push).toMatchObject({ coins: 20, arcade: { blackjack: { hands: [{ outcome: 'push' }] } } })
})

it('加倍只拿一张，分 A 后每手只拿一张，盖牌和牌靴不发送给玩家', () => {
  const table = setup([4, 5], [8, 7], [9, 6, 9])
  const publicTable = publicArcade(table, 50).blackjack!
  expect(publicTable.dealer).toEqual([8, null])
  expect(publicTable).not.toHaveProperty('shoe')
  expect(move(table, 50, 'double')).toMatchObject({ coins: 65, arcade: { blackjack: {
    settled: true, hands: [{ cards: [4, 5, 9], stake: 10, outcome: 'win' }],
  } } })
  const split = move(setup([0, 13], [9, 7], [9, 9, 6]), 40, 'split')
  expect(split).toMatchObject({ coins: 50, arcade: { blackjack: { settled: true, hands: [
    { cards: [0, 6], stake: 5, outcome: 'push' }, { cards: [13, 9], stake: 5, outcome: 'win' },
  ] } } })
  const updated = move(setup([1, 2], [5, 6], [5, 2]), 10, 'hit')
  expect(() => changeArcade(updated.arcade, 10, { type: 'blackjack-action', round: 'round', revision: 0, move: 'hit' })).toThrow('当前不能')
})

it('庄家明牌为 A 时保险赔 2:1，赔付前只显示盖牌', () => {
  const table = setup([2, 9], [0, 9])
  table.blackjack!.insurance = 'offer'
  expect(publicArcade(table, 10).blackjack).toMatchObject({ dealer: [0, null], actions: ['insure', 'decline-insurance'] })
  expect(move(table, 10, 'insure')).toMatchObject({ coins: 15, arcade: {
    blackjack: { dealer: [0, 9], insurance: 2.5, insurancePayout: 7.5, settled: true, hands: [{ outcome: 'loss' }] },
  } })
  expect(move(table, 10, 'decline-insurance').coins).toBe(10)
})

it('关闭二十一点视为所有剩余手牌停牌，并跳过尚未决定的保险', () => {
  const two = setup([9, 8], [6, 6], [8, 2])
  two.blackjack!.hands.push({ cards: [9, 7], stake: 5, done: false, split: true })
  const closed = changeArcade(two, 40, { type: 'close' }, 200)
  expect(closed.coins).toBe(60)
  expect(closed.arcade?.blackjack).toMatchObject({ dealer: [6, 6, 2], settled: true, hands: [
    { done: true, cards: [9, 8], outcome: 'win' }, { done: true, cards: [9, 7], outcome: 'win' },
  ] })
  const insurance = setup([4, 8], [0, 9])
  insurance.blackjack!.insurance = 'offer'
  expect(changeArcade(insurance, 40, { type: 'close' }, 200)).toMatchObject({ coins: 40,
    arcade: { blackjack: { insurance: 0, settled: true, hands: [{ outcome: 'loss' }] } } })
})

it('二十一点在轮次间保留六副牌的牌靴，抵达切牌线才洗新牌', () => {
  const state = setup([2, 9])
  const table = state.blackjack!
  table.settled = true
  table.shoe = Array.from({ length: 80 }, (_, index) => index % 52)
  const next = changeArcade(state, 20, { type: 'blackjack', stake: 1 }, 100, limit => limit - 1).arcade!.blackjack!
  expect(next.shoe).toHaveLength(76)
  next.settled = true
  const renewed = changeArcade({ blackjack: next }, 20, { type: 'blackjack', stake: 1 }, 200, limit => limit - 1).arcade!.blackjack!
  expect(renewed.shoe).toHaveLength(308)
})

it('通告总开关保留单项选择，且拒绝无效键', () => {
  const prefs = updateNoticePreference(updateNoticePreference(undefined, 'plaza', false), 'all', false)
  expect(noticePreferences(prefs)).toEqual({ all: false, jackpot: true, plaza: false, friends: true })
  expect(updateNoticePreference(prefs, 'all', true)).toEqual({ all: true, jackpot: true, plaza: false, friends: true })
  expect(updateNoticePreference(prefs, 'friends', false).friends).toBe(false)
  expect(() => updateNoticePreference(prefs, 'arbitrary', true)).toThrow('通告')
})

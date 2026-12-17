import { expect, it } from 'vitest'
import { collectionEntries, sampleDeck } from './collection'
import { availablePlayerSkin, contentUnlocked, skinUnlockId } from './contentUnlocks'
import { addNewCardPlayTime, awardAiMatch, deckShortages, drawNewCard, drawPrizes, lotteryPacks, lotteryPool, lotteryPrice,
  newCardPlaySegment, newCardPool, newCardProgress, ownershipCounts, readEconomy, recordMatch, recordNewCardPlay,
  surplusCards, tradeCard, writeEconomy, type Economy } from './economy'
import { futiyaPlayerSkin, officialPlayerSkins } from './playerSkins'
import { futiyaBattleSkin } from '../engine/model'
import { emptyRank, rankedGold, recordMatchStats, winRate } from './rank'
import { runAccountCommand } from './accountCommands'
import { formatBattleDuration } from './playerProfile'
import { availableCosmeticPrizes } from './playerCosmetics'

const fresh = (coins = 0): Economy => ({ coins, owned: {}, skins: {}, rank: emptyRank, rewarded: [], skinMisses: 0 })
const packs = lotteryPacks.slice(0, 3)
const sequence = (...values: number[]) => () => values.shift() ?? .9

it('新卡券跨局累积，每 15 分钟发一张，重放结算不会重复发放', () => {
  const first = recordNewCardPlay(fresh(), 'first', 10 * 60_000)
  expect(recordNewCardPlay(first, 'first', 10 * 60_000)).toBe(first)
  const second = recordNewCardPlay(first, 'second', 21 * 60_000)
  expect(newCardProgress(second)).toEqual({ tickets: 2, progressMs: 60_000 })
  expect(readEconomy(undefined, { getItem: () => JSON.stringify(second) })).toEqual(second)
  expect(newCardProgress(addNewCardPlayTime(fresh(), 30 * 60 * 60_000)).tickets).toBe(120)
  expect(newCardPlaySegment(0, 4_000_000)).toBe(180_000)
})

it('新卡券只消耗券并从指定卡包发一张未拥有的牌', () => {
  const missing = newCardPool({}, 'classic').at(-1)!
  const economy = { ...fresh(500), skinMisses: 49, newCardProgress: { tickets: 2, progressMs: 30_000 },
    owned: Object.fromEntries(newCardPool({}, 'classic').filter(entry => entry.id !== missing.id).map(entry => [entry.id, 1])) }
  const drawn = drawNewCard(economy, 'classic', () => 0)
  expect(drawn.prize.id).toBe(missing.id)
  expect(drawn.economy).toMatchObject({ coins: 500, skinMisses: 49, owned: { [missing.id]: 1 },
    newCardProgress: { tickets: 1, progressMs: 30_000 } })
  expect(() => drawNewCard(drawn.economy, 'classic')).toThrow('已集齐')
  expect(() => drawNewCard(economy, 'unknown')).toThrow('有效的卡包')
  expect(() => drawNewCard(fresh(), 'classic')).toThrow('新卡券不足')
  expect(lotteryPrice).toBe(200)
})

it('普通战绩计算胜率和连胜连败，金币保留原有乘数', () => {
  expect(winRate({ ...emptyRank, played: 3, wins: 1 })).toBe(3333)
  const won = recordMatchStats(emptyRank, 'win')
  expect(won).toMatchObject({ played: 1, wins: 1, points: 0, streak: 1 })
  expect(recordMatchStats(won, 'win')).toMatchObject({ points: 0, streak: 2 })
  expect(recordMatchStats(won, 'loss')).toMatchObject({ points: 0, streak: -1 })
  expect(recordMatchStats(emptyRank, 'draw')).toMatchObject({ draws: 1, points: 0, streak: 0 })
  expect([rankedGold('win', 11), rankedGold('draw', 11), rankedGold('loss', 11)]).toEqual([385, 330, 275])
})

it.each([['win', 200], ['loss', 100], ['draw', 150]] as const)('人机 %s 发 %i 金币，一局只发一次', (outcome, gold) => {
  const first = awardAiMatch(fresh(), 'same-game', outcome)
  expect(first.gold).toBe(gold)
  expect(first.economy).toMatchObject({ coins: gold, rank: { played: 1, points: 0 } })
  expect(awardAiMatch(first.economy, 'same-game', outcome)).toEqual({ gold: 0, missionGold: 0, economy: first.economy })
  expect(awardAiMatch(first.economy, 'next-game', outcome).economy.coins).toBe(gold * 2)
})

it('个人资料保留最新十场正式人机结果和模式，保存后可恢复', () => {
  let economy: Economy = { ...fresh(), profile: {
    nickname: '牌手', achievements: [{ id: 'sample', name: '测试成就' }], recent: [], totalBattleMs: 0,
  } }
  for (let i = 0; i < 11; i++) economy = awardAiMatch(economy, 'match-' + i, i === 10 ? 'draw' : 'win', 1710000000000 + i).economy
  expect(economy.profile?.recent.map(item => item.id)).toEqual(Array.from({ length: 10 }, (_, index) => 'match-' + (10 - index)))
  expect(economy.profile?.recent[0]).toMatchObject({ mode: 'local-ai', outcome: 'draw', time: 1710000000010 })
  let saved = ''
  writeEconomy({ setItem: (_key, value) => { saved = value } }, economy)
  expect(readEconomy(undefined, { getItem: () => saved })).toEqual(economy)
})

it('账户命令事务保留独立的总场次和累计时长，老档案可补齐默认值', () => {
  const old = readEconomy(undefined, { getItem: () => JSON.stringify({
    rank: { wins: 3, losses: 2, draws: 1 }, profile: { nickname: '牌手' },
  }) })
  expect(old.rank.played).toBe(6)
  expect(old.profile?.totalBattleMs).toBe(0)
  const edited = ['grant gold 13.2', 'revoke gold 1.1', 'set wins 7', 'set losses 3', 'set draws 2', 'set played 15', 'set duration 3661']
    .reduce((account, command) => runAccountCommand(account, command).next, old)
  expect(edited).toMatchObject({ coins: 12.1, rank: { wins: 7, losses: 3, draws: 2, played: 15 },
    profile: { totalBattleMs: 3661000 } })
  expect(runAccountCommand(edited, 'show').result).toContain('1 小时 1 分 1 秒')
  expect(runAccountCommand(edited, 'set gold 0').next.coins).toBe(0)
  expect(() => runAccountCommand(edited, 'set played 11')).toThrow('总场次至少')
  expect(() => runAccountCommand(edited, 'set duration -1')).toThrow()
  expect(() => runAccountCommand(edited, 'grant gold 1.05')).toThrow()
  expect(() => runAccountCommand(edited, 'revoke gold 12.2')).toThrow('不足')
  expect(() => runAccountCommand(edited, 'give gold 1')).toThrow('未知命令')
  expect(readEconomy(undefined, { getItem: () => JSON.stringify(edited) })).toEqual(edited)
})

it('账号控制台可以增减新卡券，保留累计时间，并在存档恢复装饰撤回与成就状态', () => {
  const starting = addNewCardPlayTime(fresh(), 30_000)
  const changed = ['grant ticket 3', 'revoke ticket 2', 'grant achievement 十场胜利', 'revoke frame 骄傲']
    .reduce((economy, command) => runAccountCommand(economy, command).next, starting)
  const restored = readEconomy(undefined, { getItem: () => JSON.stringify(changed) })
  expect(newCardProgress(restored)).toEqual({ tickets: 1, progressMs: 30_000 })
  expect(runAccountCommand(restored, 'show achievement win-10').result).toContain('待领奖')
  expect(runAccountCommand(restored, 'show frame rainbow').result).toContain('已撤回')
  expect(() => runAccountCommand(restored, 'revoke ticket 2')).toThrow('不足')
  expect(() => runAccountCommand(restored, 'grant ticket 0')).toThrow('正整数')
})

it('正式本地对局按实际耗时累计，双人对局不发金币，同一对局只记录一次', () => {
  const first = awardAiMatch(fresh(), 'ai', 'win', 10000, undefined, 1601).economy
  const match = { id: 'duel', outcome: 'draw', mode: 'local-duel', time: 13000, durationMs: 1499 } as const
  const finished = recordMatch(first, match)
  expect(finished).toMatchObject({ coins: 200, rank: { wins: 1, draws: 1, played: 2, points: 0 },
    profile: { totalBattleMs: 3100, recent: [match, { id: 'ai', durationMs: 1601 }] } })
  expect(recordMatch(finished, match)).toBe(finished)
  expect(awardAiMatch(finished, 'ai', 'win', 14000, undefined, 2700).economy).toBe(finished)
  expect(formatBattleDuration(finished.profile!.totalBattleMs)).toBe('3 秒')
})

it('定向购买检查余额、份数和上限，最后一份也能出售', () => {
  const card = 'classic-01'
  const unit = sampleDeck.units[0]
  expect(() => tradeCard(fresh(499), card, 'buy')).toThrow('金币不足')
  const boughtUnit = tradeCard(fresh(2000), unit, 'buy')
  expect(boughtUnit).toMatchObject({ coins: 1000, owned: { [unit]: 1 } })
  expect(() => tradeCard(boughtUnit, unit, 'buy')).toThrow('购买上限')
  const one = tradeCard(boughtUnit, card, 'buy')
  const deck = { units: [unit], cards: [card, card] }
  expect(deckShortages(one.owned, deck)).toEqual([{ id: card, owned: 1, needed: 2 }])
  const two = tradeCard(one, card, 'buy')
  expect(deckShortages(two.owned, deck)).toEqual([])
  expect(tradeCard(two, card, 'sell')).toMatchObject({ coins: 125, owned: { [card]: 1 } })
  expect(tradeCard(boughtUnit, unit, 'sell')).toMatchObject({ coins: 1250, owned: { [unit]: 0 } })
  expect(() => tradeCard(fresh(300), card, 'sell')).toThrow('没有可出售')
})

it('消费和发奖保留下注余额的小数，实际不足整价时拒绝购买', () => {
  expect(() => tradeCard(fresh(499.9), 'classic-01', 'buy')).toThrow('金币不足')
  const bought = tradeCard(fresh(500.1), 'classic-01', 'buy')
  expect(bought.coins).toBe(.1)
  expect(tradeCard(bought, 'classic-01', 'sell').coins).toBe(125.1)
  expect(awardAiMatch(bought, 'win', 'win').economy.coins).toBe(200.1)
})

it('一键出售只减少超额份数，比例按拥有的独立牌统计', () => {
  const unit = sampleDeck.units[0]
  const cards = ['classic-01', 'classic-02']
  const owned = { [unit]: 3, [cards[0]]: 5 }
  const result = surplusCards({ ...fresh(), owned })
  expect(result).toMatchObject({ copies: 5, coins: 875, economy: { owned: { [unit]: 1, [cards[0]]: 2 } } })
  expect(ownershipCounts(owned, [unit, ...cards].map(id => collectionEntries.get(id)!))).toEqual({ unitsOwned: 1, units: 1, gamesOwned: 1, games: 2 })
})

it('抽奖只使用所选卡包，限定至少三包、扣款和两类卡牌概率边界', () => {
  expect(() => drawPrizes(fresh(2000), officialPlayerSkins, packs.slice(0, 2), 1)).toThrow('三个卡包')
  expect(() => drawPrizes(fresh(1999), officialPlayerSkins, packs, 10)).toThrow('金币不足')
  for (const [rate, type] of [[.349, 'unit'], [.35, 'card']] as const) {
    const { prizes, economy } = drawPrizes(fresh(200), officialPlayerSkins, packs, 1, sequence(.1, rate, .999))
    expect(prizes[0].type).toBe(type)
    expect(lotteryPool(packs).some(entry => entry.id === prizes[0].id)).toBe(true)
    expect(economy).toMatchObject({ coins: 0, skinMisses: 1, owned: { [prizes[0].id]: 1 } })
  }
})

it('普通芙提雅能抽取并用于套牌，隐藏的军官芙提雅不进抽奖池', () => {
  const skins = Object.fromEntries(officialPlayerSkins.filter(skin => skin.id !== futiyaPlayerSkin)
    .map(skin => [skinUnlockId(skin.id), true]))
  const start = { ...fresh(400), skins }
  const first = drawPrizes(start, officialPlayerSkins, packs, 1, () => 0)
  expect(first.prizes).toEqual([{ type: 'skin', id: futiyaPlayerSkin }])
  expect(availablePlayerSkin(first.economy.skins, futiyaPlayerSkin)).toBe(futiyaPlayerSkin)
  expect(availablePlayerSkin(first.economy.skins, futiyaBattleSkin)).toBe('Steven')
  const second = drawPrizes(first.economy, officialPlayerSkins, packs, 1, () => 0)
  expect(second.prizes[0].type).toBe('unit')
})

it('第 50 抽必出未拥有的皮肤，十连独立更新保底并允许重复牌', () => {
  const start = { ...fresh(2000), skinMisses: 48, skins: { 'skin:Daniel': true } }
  const { prizes, economy } = drawPrizes(start, officialPlayerSkins, packs, 10, () => .9)
  expect(prizes).toHaveLength(10)
  expect(prizes.filter(prize => prize.type === 'skin')).toHaveLength(1)
  expect(prizes[1].type).toBe('skin')
  expect(contentUnlocked(start.skins, skinUnlockId(prizes[1].id))).toBe(false)
  expect(contentUnlocked(economy.skins, skinUnlockId(prizes[1].id))).toBe(true)
  expect(economy).toMatchObject({ coins: 0, skinMisses: 8, owned: { [prizes[0].id]: 9 } })

  const early = drawPrizes({ ...fresh(200), skinMisses: 7 }, officialPlayerSkins, packs, 1, sequence(.029, 0))
  expect(early.prizes[0]).toEqual({ type: 'skin', id: 'Daniel' })
  expect(early.economy.skinMisses).toBe(0)
})

it('基础概率依次抽皮肤、尾迹、头像框和卡牌，十连避开已有及已撤回装饰', () => {
  const pick = (roll: number, ...next: number[]) => drawPrizes(fresh(200), officialPlayerSkins, packs, 1, sequence(roll, ...next)).prizes[0]
  expect(pick(.0299, 0).type).toBe('skin')
  expect(pick(.03, 0)).toEqual({ type: 'trail', id: 'rainbow' })
  expect(pick(.0649, 0).type).toBe('trail')
  expect(pick(.065, 0)).toEqual({ type: 'frame', id: 'rainbow' })
  expect(pick(.0999, 0).type).toBe('frame')
  expect(pick(.1, .3499, 0).type).toBe('unit')
  expect(pick(.1, .35, 0).type).toBe('card')
  const starting = { ...fresh(2000), revokedRewards: ['trail:rainbow'] }
  const ten = drawPrizes(starting, officialPlayerSkins, packs, 10, sequence(...Array.from({ length: 10 }, () => [.04, 0]).flat()))
  expect(new Set(ten.prizes.map(prize => prize.id)).size).toBe(10)
  expect(ten.prizes.some(prize => prize.id === 'rainbow' || prize.type !== 'trail')).toBe(false)
  expect(ten.economy.skinMisses).toBe(10)
  const completedTrails = availableCosmeticPrizes('trail').flatMap(prize => prize.type === 'trail' ? [prize.id] : [])
  const completedFrames = availableCosmeticPrizes('frame').flatMap(prize => prize.type === 'frame' ? [prize.id] : [])
  const onePool = { ...fresh(200), cosmetics: { unlocked: { trail: completedTrails } } }
  expect(drawPrizes(onePool, officialPlayerSkins, packs, 1, sequence(.04, 0)).prizes[0].type).toBe('frame')
  const bothPools = { ...onePool, cosmetics: { unlocked: { trail: completedTrails, frame: completedFrames } } }
  expect(drawPrizes(bothPools, officialPlayerSkins, packs, 1, sequence(.08, .9, 0)).prizes[0].type).toBe('card')
})

it('全皮肤时仍可抽卡，金币、保底、持有量和结算记录一并还原', () => {
  const skins = Object.fromEntries(officialPlayerSkins.map(skin => [skinUnlockId(skin.id), true]))
  const awarded = awardAiMatch({ ...fresh(), skinMisses: 49, skins }, 'id', 'win').economy
  const { prizes, economy } = drawPrizes(awarded, officialPlayerSkins, packs, 1, () => .9)
  expect(prizes[0].type).toBe('card')
  expect(economy.skinMisses).toBe(50)
  let saved = ''
  writeEconomy({ setItem: (_key, value) => { saved = value } }, economy)
  expect(readEconomy(officialPlayerSkins, { getItem: () => saved })).toEqual(economy)
})

it('皮肤保底可累积，只有抽到未拥有的皮肤时才消耗一次', () => {
  const skins = Object.fromEntries(officialPlayerSkins.map(skin => [skinUnlockId(skin.id), true]))
  const waiting = drawPrizes({ ...fresh(2600), skinMisses: 90, skins }, officialPlayerSkins, packs, 10, () => .9)
  expect(waiting.economy.skinMisses).toBe(100)
  const firstSkin = { id: 'first', name: '新皮肤一', artwork: 'first', contentRating: null }
  const secondSkin = { id: 'second', name: '新皮肤二', artwork: 'second', contentRating: null }
  const first = drawPrizes(waiting.economy, [...officialPlayerSkins, firstSkin], packs, 1, () => .9)
  expect(first.prizes).toEqual([{ type: 'skin', id: 'first' }])
  expect(first.economy.skinMisses).toBe(50)
  const noNewSkins = drawPrizes(first.economy, [...officialPlayerSkins, firstSkin], packs, 1, () => .9)
  expect(noNewSkins.economy.skinMisses).toBe(51)
  const second = drawPrizes(noNewSkins.economy, [...officialPlayerSkins, firstSkin, secondSkin], packs, 1, () => .9)
  expect(second.prizes).toEqual([{ type: 'skin', id: 'second' }])
  expect(second.economy.skinMisses).toBe(1)
})

it('两张新皮肤入池时，十连前两抽兑现累计的两次保底且保留余数', () => {
  const skins = Object.fromEntries(officialPlayerSkins.map(skin => [skinUnlockId(skin.id), true]))
  const registry = [...officialPlayerSkins,
    { id: 'first', name: '新皮肤一', artwork: 'first', contentRating: null },
    { id: 'second', name: '新皮肤二', artwork: 'second', contentRating: null }]
  const { prizes, economy } = drawPrizes({ ...fresh(2000), skinMisses: 124, skins }, registry, packs, 10, () => .9)
  expect(prizes.slice(0, 2)).toEqual([{ type: 'skin', id: 'second' }, { type: 'skin', id: 'first' }])
  expect(prizes.slice(2).every(prize => prize.type === 'card')).toBe(true)
  expect(economy.skinMisses).toBe(32)
})

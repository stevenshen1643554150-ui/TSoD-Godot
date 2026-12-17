import { addCoins, isCoinAmount } from './coins'
import { gestures, simulateHandRace, type Gesture } from './arcadePhysics'

export const slotSymbols = ['◆', '☀', '☾', '✦', '✿', '♜', '♛', '⚡', '🔔', '🍒', '🍋', '7'] as const
export const slotSymbolNames = ['宝石', '太阳', '新月', '星光', '花朵', '城堡', '王冠', '闪电', '铃铛', '樱桃', '柠檬', '幸运七'] as const
export const slotPayouts = { pair: 3.1, triple: 25, jackpot: 139, miss: 0 } as const
export const slotTier = ([a, b, c]: readonly number[]): keyof typeof slotPayouts =>
  a === b && b === c ? a === slotSymbols.length - 1 ? 'jackpot' : 'triple' : a === b || a === c || b === c ? 'pair' : 'miss'

export const noticeCategories = { jackpot: '小游戏头奖', plaza: '广场下注结算', friends: '好友申请' } as const
export type NoticePreferences = { all: boolean; jackpot: boolean; plaza: boolean; friends?: boolean }
export type JackpotNotice = { id: string; name: string; payout: number; at: number }
export function noticePreferences(value?: Partial<NoticePreferences>): NoticePreferences {
  return { all: value?.all !== false, jackpot: value?.jackpot !== false, plaza: value?.plaza !== false, friends: value?.friends !== false }
}
export function updateNoticePreference(current: Partial<NoticePreferences> | undefined, key: unknown, value: unknown) {
  if ((key !== 'all' && key !== 'jackpot' && key !== 'plaza' && key !== 'friends') || typeof value !== 'boolean') throw new Error('通告设置有误。')
  return { ...noticePreferences(current), [key]: value }
}
export const maximumArcadeStake = Math.floor(Number.MAX_SAFE_INTEGER / (10 * slotPayouts.jackpot))
export type ArcRandom = (limit: number) => number
export function arcadeRandom(limit: number) {
  const number = new Uint32Array(1)
  const upper = 0x100000000 - 0x100000000 % limit
  do { globalThis.crypto.getRandomValues(number) } while (number[0] >= upper)
  return number[0] % limit
}

type PayoutRound = { id: string; stake: number; startedAt: number; finishAt: number; payout: number; paid: boolean }
export type SlotRound = PayoutRound & { reels: number[]; tier: ReturnType<typeof slotTier> }
export type RaceRound = PayoutRound & { seed: number; rotation: number; bet: Gesture; winner: Gesture | null }
export type BlackjackHand = { cards: number[]; stake: number; done: boolean; split?: true; outcome?: 'win' | 'push' | 'loss' | 'natural' }
export type BlackjackAction = 'hit' | 'stand' | 'double' | 'split' | 'insure' | 'decline-insurance'
type BlackjackTable = { id: string; revision: number; shoe: number[]; dealer: number[]; hands: BlackjackHand[]; active: number
  settled: boolean; payout: number; insurance?: 'offer' | number; insurancePayout?: number }
export type ArcadeState = { slots?: SlotRound; race?: RaceRound; blackjack?: BlackjackTable }
export type ArcadeViewState = Omit<ArcadeState, 'blackjack'> & {
  blackjack?: Omit<BlackjackTable, 'shoe' | 'dealer'> & { dealer: (number | null)[]; actions: BlackjackAction[] }
}
export type ArcadeAction = { type: 'slots' | 'blackjack'; stake: number }
  | { type: 'race'; stake: number; bet: Gesture }
  | { type: 'blackjack-action'; round: string; revision: number; move: BlackjackAction } | { type: 'collect' | 'close' }

export function blackjackRank(card: number) { return card % 13 }
export function blackjackPoints(cards: readonly number[]) {
  let total = 0, aces = 0
  for (const card of cards) {
    const rank = blackjackRank(card)
    total += Math.min(rank + 1, 10)
    if (!rank) aces++
  }
  return total + (aces && total <= 11 ? 10 : 0)
}
const natural = (cards: readonly number[]) => cards.length === 2 && blackjackPoints(cards) === 21
function legalBlackjack(table: BlackjackTable, balance: number): BlackjackAction[] {
  if (table.settled) return []
  if (table.insurance === 'offer') return balance >= table.hands[0].stake / 2 ? ['insure', 'decline-insurance'] : ['decline-insurance']
  const hand = table.hands[table.active]
  if (!hand || hand.done) return []
  const firstTwo = hand.cards.length === 2 && balance >= hand.stake
  return ['hit', 'stand', ...(firstTwo ? ['double' as const] : []),
    ...(firstTwo && table.hands.length < 4 && blackjackRank(hand.cards[0]) === blackjackRank(hand.cards[1]) ? ['split' as const] : [])]
}
export function publicArcade(arcade: ArcadeState | undefined, balance: number): ArcadeViewState {
  const { blackjack, ...games } = arcade ?? {}
  if (!blackjack) return games
  const { shoe: _shoe, dealer, ...table } = blackjack
  return { ...games, blackjack: { ...table, dealer: blackjack.settled ? dealer : [dealer[0], null], actions: legalBlackjack(blackjack, balance) } }
}
export function nextArcadePayout(arcade?: ArcadeState) {
  return Math.min(...[arcade?.slots, arcade?.race].flatMap(round => round && !round.paid ? [round.finishAt] : []))
}
export function settleArcade(arcade: ArcadeState | undefined, coins: number, now: number, finishNow = false) {
  let next = arcade
  let jackpot: SlotRound | undefined
  for (const game of ['slots', 'race'] as const) {
    const round = arcade?.[game]
    if (!round || round.paid || !finishNow && now < round.finishAt) continue
    coins = addCoins(coins, round.payout)
    next = { ...next, [game]: { ...round, paid: true, finishAt: Math.min(now, round.finishAt) } }
    if (game === 'slots' && arcade?.slots?.tier === 'jackpot') jackpot = arcade.slots
  }
  return { arcade: next, coins, jackpot }
}
function take(table: BlackjackTable) {
  const value = table.shoe.pop()
  if (value === undefined) throw new Error('牌靴已空。')
  return value
}
function finishBlackjack(table: BlackjackTable, initialNaturals = false) {
  const dealerNatural = natural(table.dealer)
  const anyContender = table.hands.some(hand => blackjackPoints(hand.cards) <= 21)
  if (!initialNaturals && !dealerNatural && anyContender) while (blackjackPoints(table.dealer) < 17) table.dealer.push(take(table))
  const dealer = blackjackPoints(table.dealer)
  table.settled = true
  if (typeof table.insurance === 'number' && table.insurance > 0) {
    table.insurancePayout = dealerNatural ? table.insurance * 3 : 0
    table.payout += table.insurancePayout
  }
  for (const hand of table.hands) {
    const score = blackjackPoints(hand.cards)
    hand.done = true
    hand.outcome = score > 21 ? 'loss' : natural(hand.cards) && !hand.split ? dealerNatural ? 'push' : 'natural'
      : dealerNatural ? 'loss' : dealer > 21 || score > dealer ? 'win' : score === dealer ? 'push' : 'loss'
    table.payout += hand.stake * ({ loss: 0, push: 1, win: 2, natural: 2.5 })[hand.outcome]
  }
}
function checkedStake(coins: number, stake: unknown) {
  if (typeof stake !== 'number' || !Number.isSafeInteger(stake) || stake < 1 || stake > maximumArcadeStake || stake > coins) {
    throw new Error('下注需为余额范围内的整数金币。')
  }
  if (!isCoinAmount(addCoins(coins, stake * slotPayouts.jackpot))) throw new Error('余额已接近金币上限。')
  return stake
}
function newBlackjack(stake: number, id: string, random: ArcRandom, previousShoe?: readonly number[]): BlackjackTable {
  const keepShoe = previousShoe && previousShoe.length >= 78
  const shoe = keepShoe ? [...previousShoe] : Array.from({ length: 52 * 6 }, (_, index) => index % 52)
  if (!keepShoe) {
    for (let i = shoe.length - 1; i > 0; i--) {
      const j = random(i + 1)
      const previous = shoe[i]
      shoe[i] = shoe[j]
      shoe[j] = previous
    }
  }
  const hand: BlackjackHand = { cards: [], stake, done: false }
  const table: BlackjackTable = { id, revision: 0, shoe, dealer: [], hands: [hand], active: 0, settled: false, payout: 0 }
  for (let i = 0; i < 2; i++) {
    hand.cards.push(take(table))
    table.dealer.push(take(table))
  }
  if (blackjackRank(table.dealer[0]) === 0) table.insurance = 'offer'
  else if (natural(hand.cards) || natural(table.dealer)) finishBlackjack(table, true)
  return table
}
function moveBlackjack(table: BlackjackTable, move: BlackjackAction) {
  const hand = table.hands[table.active]
  if (move === 'split') {
    const first = hand.cards[0], second = hand.cards[1]
    const aceSplit = blackjackRank(first) === 0
    const split = (card: number): BlackjackHand => {
      const cards = [card, take(table)]
      return { cards, stake: hand.stake, split: true, done: aceSplit || blackjackPoints(cards) === 21 }
    }
    table.hands.splice(table.active, 1, split(first), split(second))
  } else {
    if (move === 'double') hand.stake *= 2
    if (move !== 'stand') hand.cards.push(take(table))
    hand.done = move !== 'hit' || blackjackPoints(hand.cards) >= 21
  }
  while (table.hands[table.active]?.done) table.active++
  if (table.active >= table.hands.length) finishBlackjack(table)
}
export function changeArcade(current: ArcadeState | undefined, coins: number, action: unknown, now = Date.now(), random: ArcRandom = arcadeRandom) {
  const input = action as Partial<ArcadeAction> | undefined
  const settled = settleArcade(current, coins, now, input?.type === 'close')
  coins = settled.coins
  const arcade = { ...settled.arcade }
  if (input?.type === 'close') {
    if (!arcade.blackjack || arcade.blackjack.settled) return settled
    const table = structuredClone(arcade.blackjack)
    table.revision++
    if (table.insurance === 'offer') table.insurance = 0
    table.active = table.hands.length
    finishBlackjack(table, natural(table.dealer) || table.hands.length === 1 && !table.hands[0].split && natural(table.hands[0].cards))
    return { ...settled, arcade: { ...arcade, blackjack: table }, coins: addCoins(coins, table.payout) }
  }
  if (input?.type === 'collect') return settled
  if (input?.type === 'blackjack-action') {
    const table = arcade.blackjack
    if (!table || input.round !== table.id || input.revision !== table.revision || !input.move || !legalBlackjack(table, coins).includes(input.move)) {
      throw new Error('当前不能进行该操作。')
    }
    const next = structuredClone(table)
    next.revision++
    if (input.move === 'insure' || input.move === 'decline-insurance') {
      next.insurance = input.move === 'insure' ? next.hands[0].stake / 2 : 0
      coins = addCoins(coins, -next.insurance)
      if (natural(next.hands[0].cards) || natural(next.dealer)) finishBlackjack(next, true)
    } else {
      if (input.move === 'split' || input.move === 'double') coins = addCoins(coins, -next.hands[next.active].stake)
      moveBlackjack(next, input.move)
    }
    return { ...settled, arcade: { ...arcade, blackjack: next }, coins: addCoins(coins, next.payout) }
  }
  if (input?.type !== 'slots' && input?.type !== 'race' && input?.type !== 'blackjack') throw new Error('请选择一个小游戏。')
  const stake = checkedStake(coins, input.stake)
  const id = now.toString(36) + '-' + random(0x100000000).toString(36) + '-' + input.type
  coins = addCoins(coins, -stake)
  if (input.type === 'slots') {
    if (arcade.slots && !arcade.slots.paid) throw new Error('请等待这次转动结束。')
    const reels = Array.from({ length: 3 }, () => random(slotSymbols.length))
    const tier = slotTier(reels)
    arcade.slots = { id, stake, startedAt: now, finishAt: now + 1700, payout: addCoins(0, stake * slotPayouts[tier]), paid: false, reels, tier }
  } else if (input.type === 'race') {
    if (arcade.race && !arcade.race.paid) throw new Error('请等待比赛结束。')
    if (!input.bet || !gestures.includes(input.bet)) throw new Error('请选择石头、剪刀或布。')
    const seed = random(0x100000000), rotation = random(3)
    const { winner, duration } = simulateHandRace(seed, rotation, false)
    arcade.race = { id, stake, startedAt: now, finishAt: now + Math.max(1000, duration),
      payout: winner === null ? stake : winner === input.bet ? stake * 3 : 0, paid: false, seed, rotation, bet: input.bet, winner }
  } else {
    if (arcade.blackjack && !arcade.blackjack.settled) throw new Error('请先完成当前的二十一点。')
    arcade.blackjack = newBlackjack(stake, id, random, arcade.blackjack?.shoe)
    coins = addCoins(coins, arcade.blackjack.payout)
  }
  return { ...settled, arcade, coins }
}

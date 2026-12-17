import { collection, collectionEntries, packNames, type CollectionEntry } from './collection'
import { contentUnlocked, readContentUnlocks, setContentUnlocked, skinUnlockId, type Unlocks } from './contentUnlocks'
import { officialPlayerSkins, type PlayerSkinRegistry } from './playerSkins'
import { emptyRank, recordMatchStats, type MatchOutcome, type RankStats } from './rank'
import { defaultMatchRewards, type OutcomeGold } from './matchRewards'
import type { DeckList } from '../engine/deck'
import { readPlaza, type PlazaState } from './plaza'
import { addCoins, isCoinAmount } from './coins'
import { noticePreferences, type ArcadeState, type NoticePreferences } from './arcade'
import { defaultProfile, readPlayerProfile, recordPersonalMatch, type PersonalMatch, type PlayerProfile } from './playerProfile'
import { applyMissionActivity, currentMissions, readMissions, type MissionActivity, type MissionRewards, type MissionState } from './missions'
import type { PlazaNotice, PlazaWager } from './onlineProtocol'
import { currentTitleId, type PlayerTitle } from './playerTitles'
import { availableCosmeticPrizes, readPlayerCosmetics, unlockCosmetic, type CosmeticPrize, type PlayerCosmetics } from './playerCosmetics'
import type { ForecastMilestones } from './forecastMilestones'
import { readTutorialStage, tutorialAchievementId, tutorialFirstClearGold, type TutorialStage } from './tutorialCourse'

export type Inventory = Readonly<Record<string, number>>
export type Economy = { coins: number; owned: Inventory; skins: Unlocks; rank: RankStats; rewarded: readonly string[]; skinMisses: number;
  plaza?: PlazaState; profile?: PlayerProfile; missions?: MissionState; clearedChallenges?: readonly string[];
  challengePackClaims?: readonly string[];
  newCardProgress?: { tickets: number; progressMs: number };
  achievementStats?: AchievementStats; claimedAchievements?: readonly string[];
  achievementOverrides?: Readonly<Record<string, 'granted' | 'revoked'>>;
  unlockedTitles?: readonly PlayerTitle[]; equippedTitle?: PlayerTitle;
  cosmetics?: PlayerCosmetics;
  revokedRewards?: readonly string[];
  plazaLedger?: { wagers: Record<string, PlazaWager>; notices: PlazaNotice[]; tipRooms?: string[] }
  arcade?: ArcadeState; notices?: NoticePreferences; tutorialStage?: TutorialStage; tutorialGoldSettled?: true }
export type DrawPrize = { type: 'skin' | 'unit' | 'card'; id: string } | CosmeticPrize
type AchievementStats = { matches: number; wins: number; jackpot: boolean; comeback?: boolean; letItSlip?: boolean; tutorialCompleted?: boolean }

export function readAchievementStats(value?: Partial<AchievementStats>): AchievementStats {
  return { matches: count(value?.matches), wins: count(value?.wins), jackpot: value?.jackpot === true,
    ...(value?.comeback === true && { comeback: true }), ...(value?.letItSlip === true && { letItSlip: true }),
    ...(value?.tutorialCompleted === true && { tutorialCompleted: true }) }
}

export function recordTutorialCompletion(economy: Economy): Economy {
  if (economy.achievementStats?.tutorialCompleted === true) return economy
  return { ...economy, achievementStats: { ...readAchievementStats(economy.achievementStats), tutorialCompleted: true } }
}

export function recordTutorialStage(economy: Economy, stage: TutorialStage): Economy {
  if (stage !== readTutorialStage(economy.tutorialStage) + 1) return economy
  const next = { ...economy, tutorialStage: stage }
  return stage === 5 ? recordTutorialCompletion(next) : next
}

export function migrateTutorialReward(economy: Economy): Economy {
  if (economy.tutorialGoldSettled) return economy
  if (economy.claimedAchievements?.includes(tutorialAchievementId)) {
    const titles = unlockedPlayerTitles(economy)
    if (!titles.includes('newcomer') && !economy.revokedRewards?.includes('title:newcomer') &&
      economy.achievementOverrides?.[tutorialAchievementId] !== 'revoked') {
      return { ...economy, tutorialGoldSettled: true, unlockedTitles: [...titles, 'newcomer'] }
    }
    return { ...economy, tutorialGoldSettled: true }
  }
  if (readTutorialStage(economy.tutorialStage) < 5) return economy
  const coins = addCoins(economy.coins, tutorialFirstClearGold)
  return isCoinAmount(coins) ? { ...economy, coins, tutorialGoldSettled: true } : economy
}

export function recordAchievementMatch(economy: Economy, outcome: MatchOutcome, forecast?: ForecastMilestones): Economy {
  const progress = readAchievementStats(economy.achievementStats)
  return recordForecastAchievements({ ...economy, achievementStats: { ...progress, matches: progress.matches + 1,
    wins: progress.wins + Number(outcome === 'win') } }, outcome, forecast)
}

export function recordForecastAchievements(economy: Economy, outcome: MatchOutcome, forecast?: ForecastMilestones): Economy {
  const comeback = outcome === 'win' && forecast?.underdog
  const letItSlip = outcome === 'loss' && forecast?.favorite
  if (!comeback && !letItSlip) return economy
  return { ...economy, achievementStats: { ...readAchievementStats(economy.achievementStats),
    ...(comeback && { comeback: true }), ...(letItSlip && { letItSlip: true }) } }
}

export const unlockedPlayerTitles = (economy: Economy) => [...new Set((economy.unlockedTitles ?? []).flatMap(id => currentTitleId(id) ?? []))]

export function recordSlotJackpot(economy: Economy, jackpot: boolean): Economy {
  if (!jackpot || economy.achievementStats?.jackpot) return economy
  return { ...economy, achievementStats: { ...readAchievementStats(economy.achievementStats), jackpot: true } }
}

export function equipPlayerTitle(economy: Economy, id: unknown): Economy {
  const { equippedTitle, ...account } = economy
  if (id === '') return account
  const title = currentTitleId(id)
  if (!title || !unlockedPlayerTitles(economy).includes(title)) throw new Error('该称号尚未解锁。')
  return { ...account, equippedTitle: title }
}
export const economyStorageKey = 'dimension-summon.economy.v1'
export const lotteryPrice = 200
export const lotteryOdds = { skin: .03, cosmetics: .07, unitAmongCards: .35 } as const

export const drawCostRoundedUp = (probability: number) => Math.ceil(lotteryPrice / probability / 1000) * 1000
export const newCardTicketIntervalMs = 15 * 60_000
export const newCardPlaySegment = (since: number | undefined, now: number) => since === undefined ? 0
  : Math.min(3 * 60_000, Math.max(0, Math.floor(now - since)))
export const aiMatchGold = defaultMatchRewards.localAi
export const skinGuarantee = 50
export const minimumLotteryPacks = 3
const pool = collection.filter(entry => entry.playable)
export const lotteryPacks = Object.keys(packNames).filter(pack => pool.some(entry => entry.pack === pack))
export const lotteryPool = (packs: readonly string[]) => pool.filter(entry => packs.includes(entry.pack))

export const purchasePrice = (entry: CollectionEntry) => entry.kind === 'unit' ? 1000 : 500
export const salePrice = (entry: CollectionEntry) => purchasePrice(entry) / 4
export const purchaseLimit = (entry: CollectionEntry) => entry.kind === 'unit' ? 1 : 2
export const copiesOwned = (inventory: Inventory, id: string) => Object.hasOwn(inventory, id) ? inventory[id] : 0

export const newCardProgress = (economy: Economy) => economy.newCardProgress ?? { tickets: 0, progressMs: 0 }

export function addNewCardPlayTime(economy: Economy, elapsedMs: number) {
  if (!Number.isSafeInteger(elapsedMs) || elapsedMs <= 0) return economy
  const { tickets, progressMs } = newCardProgress(economy)
  const total = progressMs + elapsedMs
  return { ...economy, newCardProgress: { tickets: Math.min(Number.MAX_SAFE_INTEGER, tickets + Math.floor(total / newCardTicketIntervalMs)),
    progressMs: total % newCardTicketIntervalMs } }
}

export function recordNewCardPlay(economy: Economy, id: string, elapsedMs: number) {
  if (economy.rewarded.includes(id)) return economy
  const next = addNewCardPlayTime(economy, elapsedMs)
  return next === economy ? economy : { ...next, rewarded: [...next.rewarded.slice(-63), id] }
}

export function newCardPool(owned: Inventory, pack: string) {
  return pool.filter(entry => entry.pack === pack && copiesOwned(owned, entry.id) === 0)
}

export function drawNewCard(economy: Economy, pack: string, random = Math.random) {
  const progress = newCardProgress(economy)
  if (!progress.tickets) throw new Error('新卡券不足。')
  if (!lotteryPacks.includes(pack)) throw new Error('请选择有效的卡包。')
  const choices = newCardPool(economy.owned, pack)
  if (!choices.length) throw new Error('该卡包已集齐，请选择其他卡包。')
  const entry = choices[Math.floor(random() * choices.length)]!
  const prize: DrawPrize = { id: entry.id, type: entry.kind === 'unit' ? 'unit' : 'card' }
  return { prize, economy: { ...economy, owned: { ...economy.owned, [entry.id]: 1 },
    newCardProgress: { ...progress, tickets: progress.tickets - 1 } } }
}

export function ownershipCounts(inventory: Inventory, entries: readonly CollectionEntry[]) {
  let units = 0, unitsOwned = 0, games = 0, gamesOwned = 0
  for (const entry of entries) {
    const owned = Number(copiesOwned(inventory, entry.id) > 0)
    if (entry.kind === 'unit') { units++; unitsOwned += owned }
    else { games++; gamesOwned += owned }
  }
  return { unitsOwned, units, gamesOwned, games }
}

export function deckShortages(inventory: Inventory, deck: DeckList) {
  const needed = new Map<string, number>()
  for (const id of [...deck.units, ...deck.cards]) needed.set(id, (needed.get(id) ?? 0) + 1)
  return [...needed].flatMap(([id, count]) => copiesOwned(inventory, id) < count
    ? [{ id, owned: copiesOwned(inventory, id), needed: count }] : [])
}

function count(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0
}

function readPlazaLedger(value: unknown): Economy['plazaLedger'] {
  if (!value || typeof value !== 'object') return
  const ledger = value as NonNullable<Economy['plazaLedger']>
  const wagers = Object.fromEntries(Object.entries(ledger.wagers ?? {}).filter(([room, wager]) =>
    /^[a-f\d-]{36}$/i.test(room) && (wager?.side === 'p1' || wager?.side === 'p2') && count(wager.amount) > 0))
  const notices = Array.isArray(ledger.notices) ? ledger.notices.filter(notice => typeof notice?.room === 'string' &&
    isCoinAmount(notice.payout) && ['win', 'loss', 'refund', 'tip'].includes(notice.outcome)) : []
  const tipRooms = Array.isArray(ledger.tipRooms) ? ledger.tipRooms.filter(room => typeof room === 'string' && /^[a-f\d-]{36}$/i.test(room)) : undefined
  return { wagers, notices, ...(tipRooms && { tipRooms }) }
}

export function readEconomy(registry: PlayerSkinRegistry = officialPlayerSkins, storage?: Pick<Storage, 'getItem'>): Economy {
  const defaults: Economy = { coins: 0, owned: {}, skins: {}, rank: emptyRank, rewarded: [], skinMisses: 0 }
  try {
    const source = storage ?? localStorage
    const saved = JSON.parse(source.getItem(economyStorageKey) ?? 'null')
    if (!saved) return { ...defaults, skins: Object.fromEntries(Object.entries(readContentUnlocks(source, registry))
      .filter(([id]) => id.startsWith('skin:'))) }
    const owned = Object.fromEntries(collection.flatMap(entry => {
      const copies = count(saved.owned?.[entry.id])
      return copies ? [[entry.id, copies]] : []
    }))
    const wins = count(saved.rank?.wins), losses = count(saved.rank?.losses), draws = count(saved.rank?.draws)
    const streak = saved.rank?.streak
    const skins = Object.fromEntries(registry.flatMap(skin => typeof saved.skins?.[skinUnlockId(skin.id)] === 'boolean'
      ? [[skinUnlockId(skin.id), saved.skins[skinUnlockId(skin.id)]]] : []))
    const missions = readMissions(saved.missions)
    const unlockedTitles = Array.isArray(saved.unlockedTitles) ? unlockedPlayerTitles(saved) : undefined
    const equippedTitle = currentTitleId(saved.equippedTitle)
    return migrateTutorialReward({ coins: isCoinAmount(saved.coins) ? saved.coins : 0, owned, skins, skinMisses: count(saved.skinMisses), rank: { wins, losses, draws,
      played: Math.max(count(saved.rank?.played), wins + losses + draws),
      points: count(saved.rank?.points), streak: Number.isSafeInteger(streak) ? streak : 0 },
      rewarded: Array.isArray(saved.rewarded) ? saved.rewarded.filter((id: unknown) => typeof id === 'string').slice(-64) : [],
      ...(Array.isArray(saved.clearedChallenges) && { clearedChallenges: saved.clearedChallenges.filter((id: unknown) => typeof id === 'string') }),
      ...(Array.isArray(saved.challengePackClaims) && { challengePackClaims: saved.challengePackClaims.filter((claim: unknown) =>
        typeof claim === 'string' && /^[a-z0-9-]{1,80}:[a-z0-9-]+$/i.test(claim)) }),
      ...(saved.newCardProgress && { newCardProgress: { tickets: count(saved.newCardProgress.tickets),
        progressMs: count(saved.newCardProgress.progressMs) % newCardTicketIntervalMs } }),
      ...(saved.achievementStats && { achievementStats: readAchievementStats(saved.achievementStats) }),
      ...(readTutorialStage(saved.tutorialStage) && { tutorialStage: saved.tutorialStage }),
      ...(saved.tutorialGoldSettled === true && { tutorialGoldSettled: true }),
      ...(Array.isArray(saved.claimedAchievements) && { claimedAchievements: saved.claimedAchievements.filter((id: unknown) => typeof id === 'string') }),
      ...(saved.achievementOverrides && typeof saved.achievementOverrides === 'object' && !Array.isArray(saved.achievementOverrides) && {
        achievementOverrides: Object.fromEntries(Object.entries(saved.achievementOverrides).filter(([id, value]) =>
          /^[a-z0-9-]+$/.test(id) && (value === 'granted' || value === 'revoked'))) }),
      ...(Array.isArray(saved.revokedRewards) && { revokedRewards: saved.revokedRewards.filter((key: unknown) =>
        typeof key === 'string' && /^(title|trail|frame):[a-z0-9-]+$/.test(key)) }),
      ...(unlockedTitles && { unlockedTitles, ...(equippedTitle && unlockedTitles.includes(equippedTitle) && { equippedTitle }) }),
      ...(saved.cosmetics && { cosmetics: readPlayerCosmetics(saved.cosmetics) }),
      ...(saved.plaza && { plaza: readPlaza(saved.plaza) }),
      ...(saved.plazaLedger && { plazaLedger: readPlazaLedger(saved.plazaLedger) }),
      ...(saved.arcade && typeof saved.arcade === 'object' && !Array.isArray(saved.arcade) && { arcade: saved.arcade }),
      ...(saved.notices && { notices: noticePreferences(saved.notices) }),
      ...(saved.profile && { profile: readPlayerProfile(saved.profile) }),
      ...(missions && { missions }) })
  } catch { return defaults }
}

export function writeEconomy(storage: Pick<Storage, 'setItem'>, economy: Economy) {
  storage.setItem(economyStorageKey, JSON.stringify(economy))
}

export function tradeCard(economy: Economy, id: string, action: 'buy' | 'sell'): Economy {
  const entry = collectionEntries.get(id)
  if (!entry) throw new Error('找不到这张牌。')
  const copies = copiesOwned(economy.owned, id)
  if (action === 'buy') {
    if (!entry.playable) throw new Error('这张牌暂未开放购买。')
    if (copies >= purchaseLimit(entry)) throw new Error('已达到该牌的购买上限。')
    if (economy.coins < purchasePrice(entry)) throw new Error('金币不足。')
    return { ...economy, coins: addCoins(economy.coins, -purchasePrice(entry)), owned: { ...economy.owned, [id]: copies + 1 } }
  }
  if (!copies) throw new Error('没有可出售的卡牌。')
  return { ...economy, coins: addCoins(economy.coins, salePrice(entry)), owned: { ...economy.owned, [id]: copies - 1 } }
}

export function surplusCards(economy: Economy) {
  let copies = 0
  let coins = 0
  const owned = { ...economy.owned }
  for (const entry of collection) {
    const excess = copiesOwned(owned, entry.id) - purchaseLimit(entry)
    if (excess <= 0) continue
    copies += excess
    coins += excess * salePrice(entry)
    owned[entry.id] = purchaseLimit(entry)
  }
  return { copies, coins, economy: copies ? { ...economy, coins: addCoins(economy.coins, coins), owned } : economy }
}

export function drawPrizes(economy: Economy, registry: PlayerSkinRegistry, packs: readonly string[],
  times: 1 | 10, random: () => number = Math.random) {
  if (times !== 1 && times !== 10) throw new Error('只能单抽或十连。')
  const selected = lotteryPacks.filter(pack => packs.includes(pack))
  if (selected.length < minimumLotteryPacks) throw new Error('至少选择三个卡包。')
  const cost = lotteryPrice * times
  if (economy.coins < cost) throw new Error('金币不足。')
  const choices = lotteryPool(selected)
  const units = choices.filter(entry => entry.kind === 'unit')
  const cards = choices.filter(entry => entry.kind !== 'unit')
  const prizes: DrawPrize[] = []
  const owned = { ...economy.owned }
  let skinMisses = economy.skinMisses
  let skins = economy.skins
  let cosmetics = economy.cosmetics
  for (let i = 0; i < times; i++) {
    const eligible = registry.filter(skin => !contentUnlocked(skins, skinUnlockId(skin.id), registry))
    const guaranteed = eligible.length > 0 && skinMisses >= skinGuarantee - 1
    const roll = guaranteed ? 0 : random()
    if (eligible.length && (guaranteed || roll < lotteryOdds.skin)) {
      const skin = eligible[Math.floor(random() * eligible.length)]
      prizes.push({ type: 'skin', id: skin.id })
      skins = setContentUnlocked(skins, [skinUnlockId(skin.id)], true, registry)
      skinMisses = Math.max(0, skinMisses - skinGuarantee)
      continue
    }
    skinMisses++
    if (roll >= lotteryOdds.skin && roll < lotteryOdds.skin + lotteryOdds.cosmetics) {
      const kind = roll - lotteryOdds.skin < lotteryOdds.cosmetics / 2 ? 'trail' : 'frame'
      const selectedCosmetics = availableCosmeticPrizes(kind, cosmetics, economy.revokedRewards)
      const available = selectedCosmetics.length ? selectedCosmetics
        : availableCosmeticPrizes(kind === 'trail' ? 'frame' : 'trail', cosmetics, economy.revokedRewards)
      if (available.length) {
        const prize = available[Math.floor(random() * available.length)]!
        prizes.push(prize)
        cosmetics = unlockCosmetic(cosmetics, prize)
        continue
      }
    }
    const unit = random() < lotteryOdds.unitAmongCards
    const pool = unit ? units : cards
    const { id } = pool[Math.floor(random() * pool.length)]
    prizes.push({ type: unit ? 'unit' : 'card', id })
    owned[id] = copiesOwned(owned, id) + 1
  }
  return { prizes, economy: { ...economy, coins: addCoins(economy.coins, -cost), owned, skins, skinMisses,
    ...(cosmetics && { cosmetics }) } }
}

export function recordMatch(economy: Economy, match: PersonalMatch): Economy {
  if (economy.rewarded.includes(match.id)) return economy
  return { ...economy, profile: recordPersonalMatch(economy.profile ?? defaultProfile, match),
    rank: recordMatchStats(economy.rank, match.outcome), rewarded: [...economy.rewarded.slice(-63), match.id] }
}

export function awardAiMatch(economy: Economy, id: string, outcome: MatchOutcome, time = Date.now(), activity?: MissionActivity, durationMs = 0,
  rewards: OutcomeGold = aiMatchGold, missionRewards?: MissionRewards) {
  if (economy.rewarded.includes(id)) return { economy, gold: 0, missionGold: 0 }
  const gold = rewards[outcome]
  const completed = activity && applyMissionActivity(currentMissions(economy.missions, time), activity, missionRewards)
  const missionGold = completed?.gold ?? 0
  const recorded = recordMatch(economy, { id, time, outcome, mode: 'local-ai', durationMs })
  return { economy: { ...recorded, coins: addCoins(economy.coins, gold + missionGold),
    ...(completed && { missions: completed.missions }) }, gold, missionGold }
}

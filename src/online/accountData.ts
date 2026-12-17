import { collectionEntries, packNames, sampleDeck } from '../data/collection'
import { runAccountCommand } from '../data/accountCommands'
import { publishedExampleDecks, exampleDeckError } from '../data/exampleDecks'
import { addNewCardPlayTime, deckShortages, drawNewCard, drawPrizes, equipPlayerTitle, migrateTutorialReward, recordAchievementMatch, recordForecastAchievements, recordNewCardPlay,
  recordSlotJackpot, surplusCards, tradeCard, type Economy } from '../data/economy'
import type { TutorialStage } from '../data/tutorialCourse'
import { settleTutorialStage } from '../data/tutorialRewards'
import { claimAchievement } from '../data/achievements'
import { equipCosmetic } from '../data/playerCosmetics'
import { currentTitleId } from '../data/playerTitles'
import type { ForecastMilestones } from '../data/forecastMilestones'
import type { MatchOutcome } from '../data/rank'
import { availablePlayerSkin } from '../data/contentUnlocks'
import { addCoins } from '../data/coins'
import { onlineTestNoticeVersion } from '../data/onlineTestNotice'
import { changeArcade, nextArcadePayout, publicArcade, settleArcade, updateNoticePreference, type JackpotNotice } from '../data/arcade'
import { settleChallengeClear, type ChallengeReward } from '../data/challengeRewards'
import { aiPlayerName } from '../ui/playerSkins'
import { allowedSkin, bannedDeckCards, publishedRestrictions, temporarilyBanned, type ContentRestrictions } from '../data/contentRestrictions'
import { applyRatingResult, calculateRating, emptyRank, emptyRating, migrateRating, placement, rankOf, winRate,
  type RankedRating, type RatingSnapshot } from '../data/rank'
import { defaultProfile, nicknameLimit, profileModes, recordFormatMatch, recordModeMatch, recordPersonalMatch, type MatchFormat, type ProfileMode } from '../data/playerProfile'
import { updateAudioPreference } from '../data/audioPreferences'
import { defaultPlayerSkin, isPlayerSkin, publishedPlayerSkins } from '../data/playerSkins'
import { availableBotSkins } from '../data/plazaQueue'
import { publishedContent, publishedMatchRewards, publishedMissionRewards } from '../data/publishedContent'
import { onlineMatchGold, type MatchRewardMode } from '../data/matchRewards'
import { deckVisibility, maxDeckNameLength, type SavedDeck } from '../data/localDecks'
import { sortDeckCards } from '../data/deckCode'
import type { ActiveOnlineMatch, ActiveOnlineQueue, ActivePlazaGame, OnlineMode, PlazaNotice, PlazaWager, QueueMode, QueueOpponentStats, RoomIdentity } from '../data/onlineProtocol'
import type { GameState } from '../engine/model'
import type { PlayerId, SeatMap } from '../engine/events'
import { isAnimationSpeed, type AnimationSpeed } from '../data/animationSpeed'
import { defaultHiddenLogTypes, normalizeHiddenLogTypes, type LogKind } from '../ui/battleLog'
import { applyMissionActivity, currentMissions, replaceMission, validMissionRewards, type MissionActivity } from '../data/missions'
export { missionActivity } from '../data/missionActivity'

export type AccountData = { economy?: Economy; decks?: SavedDeck[]; animationSpeed?: AnimationSpeed; separateMatchHistory?: true
  hiddenLogTypes?: LogKind[]
  plazaWagers?: Record<string, PlazaWager>; plazaNotices?: PlazaNotice[]; plazaTipRooms?: string[]; clearedChallenges?: string[]; rating?: RankedRating
  incidentCompensations?: Record<string, { at: number; gold: number; reason?: 'hot-patch'; dismissed?: true }>;
  dismissedAnnouncements?: string[]
  testNoticeAcceptance?: { version: number; acceptedAt: number }
  battleConsole?: { version?: string; enabled?: true; revoked?: true } }
export class AccountDataError extends Error {}
export const hasAcceptedOnlineTest = (data: AccountData) =>
  data.testNoticeAcceptance?.version === onlineTestNoticeVersion && data.testNoticeAcceptance.acceptedAt > 0
const readEconomy = (data: AccountData): Economy => data.economy ? migrateTutorialReward(data.economy) : {
  coins: 0, owned: {}, skins: {}, rank: emptyRank, rewarded: [], skinMisses: 0, profile: defaultProfile,
}
export function newOnlineAccount(): AccountData {
  return { separateMatchHistory: true, rating: emptyRating, economy: { ...readEconomy({}), profile: { ...defaultProfile, onboarding: 'nickname' } } }
}

export function ratingForAccount(data: AccountData): RankedRating {
  const economy = readEconomy(data)
  return data.rating ?? migrateRating(economy.rank.points, economy.profile?.byMode?.ranked?.stats)
}

export function cleanOnlineMatchHistory(data: AccountData): AccountData {
  if (data.separateMatchHistory || !data.economy) return data
  const economy = data.economy
  const original = economy.profile ?? defaultProfile
  let profile = { ...original, recent: original.recent.filter(match => match.mode !== 'online') }
  if (!profile.byMode?.arena) {
    for (const match of [...profile.recent].reverse()) {
      if (match.mode === 'arena') profile = recordModeMatch(profile, 'arena', match, emptyRank)
    }
  }
  const rank = { ...(profile.byMode?.ranked?.stats ?? emptyRank), points: economy.rank.points }
  if (profile.byMode?.ranked) {
    profile.byMode = { ...profile.byMode, ranked: { ...profile.byMode.ranked, stats: rank } }
  }
  profile.totalBattleMs = Math.min(Number.MAX_SAFE_INTEGER,
    Object.values(profile.byMode ?? {}).reduce((total, mode) => total + mode.totalBattleMs, 0) +
    profile.recent.filter(match => match.mode === 'online-ai').reduce((total, match) => total + (match.durationMs ?? 0), 0))
  return { ...data, separateMatchHistory: true, economy: { ...economy, profile, rank } }
}
function onlineMissions(username: string, economy: Economy, time: number) {
  let offset = 0
  for (const character of username) offset = (Math.imul(offset, 31) + character.charCodeAt(0)) >>> 0
  return currentMissions(economy.missions, time, offset)
}

export function accountView(username: string, data: AccountData, time = Date.now()) {
  const animationSpeed = isAnimationSpeed(data.animationSpeed) ? data.animationSpeed : 'normal'
  const hiddenLogTypes = Array.isArray(data.hiddenLogTypes) ? normalizeHiddenLogTypes(data.hiddenLogTypes) : defaultHiddenLogTypes
  const { arcade, ...economy } = readEconomy(cleanOnlineMatchHistory(data))
  const rating = ratingForAccount(data)
  return { username, economy, decks: data.decks ?? [], animationSpeed, hiddenLogTypes, missions: onlineMissions(username, economy, time),
    clearedChallengeCount: new Set(data.clearedChallenges).size,
    testNotice: { version: onlineTestNoticeVersion, accepted: hasAcceptedOnlineTest(data) },
    rating: { ...rating, history: rating.history.slice(-10) },
    plazaNotices: data.plazaNotices ?? [], arcade: publicArcade(arcade, economy.coins), serverTime: time,
    incidentNotices: Object.entries(data.incidentCompensations ?? {}).flatMap(([id, notice]) =>
      notice.dismissed ? [] : [{ id, at: notice.at, gold: notice.gold, reason: notice.reason }]) }
}

export function queueOpponentStats(data: AccountData, mode: QueueMode | 'plaza'): QueueOpponentStats {
  const account = cleanOnlineMatchHistory(data)
  const stats = readEconomy(account).profile?.byMode?.[mode]?.stats
  const economy = readEconomy(account)
  const title = currentTitleId(economy.equippedTitle)
  const avatarFrame = economy.cosmetics?.equipped?.frame
  return { rank: rankOf(ratingForAccount(account)), winRate: stats?.played ? winRate(stats) : null,
    ...(title && { title }), ...(avatarFrame && { avatarFrame }) }
}
export type IdleSessionStatus = { serverTime: number; deadline: number | null; timeoutSeconds: number; warningSeconds: number }
export type AccountView = ReturnType<typeof accountView> & { activeMatch?: ActiveOnlineMatch; activeQueue?: ActiveOnlineQueue; activeGame?: ActivePlazaGame; release?: string; jackpotNotices?: JackpotNotice[];
  teamLobby?: import('../data/onlineTeam').TeamLobbyView
  idleSession?: IdleSessionStatus; onlinePlayers?: number
  battleConsole?: { configured: boolean; revoked: boolean; granted: boolean; enabled: boolean } }

export function collectOnlineArcade(data: AccountData, username: string, time = Date.now()) {
  const economy = readEconomy(data)
  const settled = settleArcade(economy.arcade, economy.coins, time)
  const jackpot: JackpotNotice | undefined = settled.jackpot && { id: username + ':' + settled.jackpot.id,
    name: onlinePlayerName(username, data), payout: settled.jackpot.payout, at: time }
  return { data: settled.arcade === economy.arcade ? data : { ...data, economy: recordSlotJackpot({ ...economy,
    arcade: settled.arcade, coins: settled.coins }, !!settled.jackpot) },
    jackpot }
}
export const onlineArcadeDeadline = (data: AccountData) => nextArcadePayout(data.economy?.arcade)

export function recordOnlineChallengeClear(data: AccountData, id: string, reward?: ChallengeReward) {
  const cleared = Array.isArray(data.clearedChallenges) ? data.clearedChallenges : []
  const economy = readEconomy(data)
  const result = settleChallengeClear(economy, cleared, id, reward, publishedPlayerSkins)
  return { data: result.progress === cleared && result.economy === economy
    ? data : { ...data, clearedChallenges: [...result.progress], economy: result.economy },
    granted: result.granted }
}
export function onlinePlayerName(username: string, data: AccountData) {
  const nickname = readEconomy(data).profile?.nickname
  return nickname && nickname !== defaultProfile.nickname ? nickname : username
}

export function onlineProfileAvatar(data: AccountData) {
  const economy = readEconomy(data)
  return allowedSkin(availablePlayerSkin(economy.skins, economy.profile?.avatarSkin, publishedPlayerSkins),
    publishedRestrictions.skins, defaultPlayerSkin)
}

export function administerOnlineAccount(data: AccountData, line: string): { data: AccountData; result: string } {
  const command = line.trim().toLowerCase()
  if (command === 'revoke console') return { data: { ...data, battleConsole: { revoked: true as const } }, result: '已撤销对局控制台权限。' }
  if (command === 'allow console') {
    const { battleConsole: _access, ...rest } = data
    return { data: rest, result: '已允许该账号重新使用密码解锁对局控制台。' }
  }
  data = cleanOnlineMatchHistory(data)
  const economy = readEconomy(data)
  const rating = ratingForAccount(data)
  const { next, result } = runAccountCommand(economy, line, publishedPlayerSkins, rating, new Set(data.clearedChallenges).size)
  if (command === 'help') return { data, result: result + '\nrevoke console · 撤销对局控制台\nallow console · 允许密码重新解锁' }
  if (/^set\s+points\s/.test(line.trim())) {
    const points = next.rank.points
    return { data: { ...data, rating: { ...rating, points, placementMatches: placement.matches,
      highestPoints: Math.max(points, rating.highestPoints) } }, result }
  }
  return { data: next === economy ? data : { ...data, separateMatchHistory: true as const, economy: next }, result }
}

function checkedDeck(value: unknown): SavedDeck {
  const deck = value as Partial<SavedDeck> | undefined
  if (!deck || typeof deck.id !== 'string' || !/^[\w-]{1,80}$/.test(deck.id) ||
      typeof deck.name !== 'string' || !deck.name.trim() || deck.name.length > maxDeckNameLength ||
      !Array.isArray(deck.units) || !Array.isArray(deck.cards) || deck.units.length > 3 || deck.cards.length > 20 ||
      deck.units.some(id => typeof id !== 'string' || collectionEntries.get(id)?.kind !== 'unit') ||
      deck.cards.some(id => typeof id !== 'string' || !collectionEntries.has(id) || collectionEntries.get(id)?.kind === 'unit')) {
    throw new AccountDataError('套牌数据有误。')
  }
  return sortDeckCards({ ...deckVisibility(deck.visibleIn), id: deck.id, name: deck.name.trim(), units: deck.units, cards: deck.cards,
    ...(typeof deck.skin === 'string' && { skin: deck.skin.slice(0, 80) }), ...(deck.invalidCode === true && { invalidCode: true }) })
}

export function validatePublishedContent() {
  if (!publishedContent) return
  if (publishedContent.missionRewards !== undefined && !validMissionRewards(publishedContent.missionRewards)) {
    throw new AccountDataError('任务金币奖励配置无效。请为正式任务填写 0 至 1,000,000 的整数。')
  }
  const publishedSkins = new Map(publishedPlayerSkins.map(skin => [skin.id, skin]))
  if (new Set(publishedContent.skins.map(skin => skin.id)).size !== publishedContent.skins.length ||
      publishedContent.skins.some(skin => publishedSkins.get(skin.id)?.name !== skin.name || publishedSkins.get(skin.id)?.artwork !== skin.artwork)) {
    throw new AccountDataError('牌手皮肤登记存在重复标识、名称或无效字段。')
  }
  if (publishedRestrictions.cards.some(id => !collectionEntries.has(id)) ||
      publishedRestrictions.skins.some(id => !isPlayerSkin(id, publishedPlayerSkins))) {
    throw new AccountDataError('临时禁用名单含有不存在的卡牌或牌手皮肤。')
  }
  const ids = new Set<string>()
  for (const input of publishedContent.decks) {
    const deck = checkedDeck(input)
    const error = exampleDeckError(deck, publishedContent.decks)
    if (ids.has(deck.id) || error || deck.invalidCode) {
      throw new AccountDataError('示例套牌「' + deck.name + '」无法发布。' + (error ?? '请检查重复标识和套牌码。'))
    }
    ids.add(deck.id)
  }
}

export function changeAccount(data: AccountData, { command, ...input }: Record<string, unknown>, username = '', time = Date.now()): {
  data: AccountData; result?: unknown
} {
  const economy = readEconomy(data)
  const decks = data.decks ?? []
  let result: unknown
  try {
    switch (command) {
      case 'accept-test-notice': {
        if (input.version !== onlineTestNoticeVersion) throw new AccountDataError('测试须知已更新，请刷新页面后重新阅读。')
        if (input.adult !== true || input.agreed !== true) throw new AccountDataError('请确认年龄并同意测试须知。')
        if (hasAcceptedOnlineTest(data)) return { data }
        return { data: { ...data, testNoticeAcceptance: { version: onlineTestNoticeVersion, acceptedAt: time } } }
      }
      case 'arcade': {
        if ((input.action as { type?: string } | undefined)?.type === 'collect') {
          const collected = collectOnlineArcade(data, username, time)
          return { data: collected.data, result: collected.jackpot }
        }
        const changed = changeArcade(economy.arcade, economy.coins, input.action, time)
        return { data: { ...data, economy: recordSlotJackpot({ ...economy, coins: changed.coins, arcade: changed.arcade }, !!changed.jackpot) },
          result: changed.jackpot && { id: username + ':' + changed.jackpot.id, name: onlinePlayerName(username, data),
            payout: changed.jackpot.payout, at: time } }
      }
      case 'notice-preference':
        return { data: { ...data, economy: { ...economy, notices: updateNoticePreference(economy.notices, input.key, input.value) } } }
      case 'replace-mission': {
        if (typeof input.id !== 'string') throw new Error('请选择有效任务。')
        const missions = replaceMission(onlineMissions(username, economy, time), input.id)
        return { data: { ...data, economy: { ...economy, missions } } }
      }
      case 'animation-speed':
        if (!isAnimationSpeed(input.value)) throw new Error('请选择有效的动画速度。')
        return { data: { ...data, animationSpeed: input.value } }
      case 'log-settings':
        if (!Array.isArray(input.hidden) || input.hidden.length > 100) throw new AccountDataError('无法保存日志显示设置。')
        return { data: { ...data, hiddenLogTypes: normalizeHiddenLogTypes(input.hidden) } }
      case 'audio-preference': {
        const profile = economy.profile ?? defaultProfile
        const audio = updateAudioPreference(profile.audio, input.key, input.value)
        return { data: { ...data, economy: { ...economy, profile: { ...profile, audio } } } }
      }
      case 'profile-avatar': {
        const skin = input.skin
        if (!isPlayerSkin(skin, publishedPlayerSkins) || publishedRestrictions.skins.includes(skin) ||
            availablePlayerSkin(economy.skins, skin, publishedPlayerSkins) !== skin) throw new Error('请选择已解锁且可用的牌手皮肤。')
        const profile = { ...(economy.profile ?? defaultProfile), avatarSkin: skin }
        return { data: { ...data, economy: { ...economy, profile } } }
      }
      case 'nickname':
      case 'onboarding-nickname': {
        const nickname = typeof input.nickname === 'string' ? input.nickname.trim() : ''
        if (!nickname || nickname.length > nicknameLimit) throw new Error('请输入有效昵称。')
        const profile = economy.profile ?? defaultProfile
        if (command === 'onboarding-nickname' && profile.onboarding !== 'nickname') throw new Error('账号已设置初始昵称。')
        const onboarding = command === 'onboarding-nickname' ? 'tutorial-choice' : 'complete'
        return { data: { ...data, economy: { ...economy, profile: { ...profile, nickname, onboarding } } } }
      }
      case 'finish-onboarding': {
        const profile = economy.profile
        if (profile?.onboarding !== 'tutorial-choice') return { data }
        return { data: { ...data, economy: { ...economy, profile: { ...profile, onboarding: 'complete' } } } }
      }
      case 'save-deck': {
        const deck = checkedDeck(input.deck)
        if (decks.length >= 100 && !decks.some(item => item.id === deck.id)) throw new Error('已保存 100 套套牌。')
        const next = decks.some(item => item.id === deck.id) ? decks.map(item => item.id === deck.id ? deck : item) : [...decks, deck]
        return { data: { ...data, decks: next } }
      }
      case 'remove-deck': return { data: { ...data, decks: decks.filter(deck => deck.id !== input.id) } }
      case 'trade': {
        if (typeof input.id !== 'string' || input.action !== 'buy' && input.action !== 'sell') throw new Error('交易信息有误。')
        return { data: { ...data, economy: tradeCard(economy, input.id, input.action) } }
      }
      case 'surplus': {
        const next = surplusCards(economy)
        return { data: { ...data, economy: next.economy }, result: { copies: next.copies, coins: next.coins } }
      }
      case 'draw': {
        if ((input.times !== 1 && input.times !== 10) || !Array.isArray(input.packs) ||
            input.packs.some(pack => typeof pack !== 'string' || !Object.hasOwn(packNames, pack))) throw new Error('奖池信息有误。')
        const draw = drawPrizes(economy, publishedPlayerSkins.filter(skin => !publishedRestrictions.skins.includes(skin.id)), input.packs, input.times)
        result = draw.prizes
        return { data: { ...data, economy: draw.economy }, result }
      }
      case 'draw-new-card': {
        if (typeof input.pack !== 'string') throw new Error('请选择有效的卡包。')
        const { economy: next, prize } = drawNewCard(economy, input.pack)
        return { data: { ...data, economy: next }, result: [prize] }
      }
      case 'equip-title': return { data: { ...data, economy: equipPlayerTitle(economy, input.id) } }
      case 'equip-cosmetic': return { data: { ...data, economy: { ...economy, cosmetics: equipCosmetic(economy.cosmetics, input.kind, input.id) } } }
      case 'claim-achievement': return { data: { ...data, economy: claimAchievement(economy, new Set(data.clearedChallenges).size, input.id, publishedPlayerSkins) } }
      default: throw new Error('不支持此账号操作。')
    }
  } catch (error) {
    throw new AccountDataError(error instanceof Error ? error.message : '账号操作失败。')
  }
}

export function selectRoomIdentity(username: string, data: AccountData, id: unknown, restrictions: ContentRestrictions = publishedRestrictions): RoomIdentity {
  const examples = publishedExampleDecks.find(item => item.id === id)
  const deck = examples ?? data.decks?.find(item => item.id === id)
  const economy = readEconomy(data)
  if (!deck || deck.invalidCode || exampleDeckError(deck, []) || (!examples && deckShortages(economy.owned, deck).length)) {
    throw new AccountDataError('请选择一套合法且牌数足够的套牌。')
  }
  const blocked = bannedDeckCards(deck, restrictions.cards)
  if (blocked.length) throw new AccountDataError('套牌包含' + temporarilyBanned + '的卡牌：' +
    blocked.map(id => collectionEntries.get(id)?.name ?? id).join('、') + '。')
  const skin = examples ? defaultPlayerSkin : availablePlayerSkin(economy.skins, deck.skin, publishedPlayerSkins)
  return { name: onlinePlayerName(username, data),
    skin: allowedSkin(skin, restrictions.skins, defaultPlayerSkin),
    deck, tier: rankOf(ratingForAccount(data)) + 1 }
}

export function incidentCompensation(mode: MatchRewardMode, tierSum: number, computer = false) {
  return 5 * onlineMatchGold(publishedMatchRewards, mode, 'win', tierSum, computer)
}

export function awardIncidentCompensation(data: AccountData, id: string, gold: number, at: number, reason?: 'hot-patch'): AccountData {
  if (!gold || data.incidentCompensations?.[id]) return data
  const economy = readEconomy(data)
  return { ...data, economy: { ...economy, coins: addCoins(economy.coins, gold) },
    incidentCompensations: { ...data.incidentCompensations, [id]: { at, gold, ...(reason && { reason }) } } }
}

export function dismissIncidentNotice(data: AccountData, id: string): AccountData {
  if (!data.incidentCompensations || !Object.hasOwn(data.incidentCompensations, id)) return data
  const notice = data.incidentCompensations[id]
  return { ...data, incidentCompensations: { ...data.incidentCompensations, [id]: { ...notice, dismissed: true } } }
}

export function settleHotPatchAccount(data: AccountData, release: string, target: { interrupted: boolean; wagers: PlazaNotice[] }, at: number) {
  const settled = target.wagers.reduce((current, notice) => settlePlazaWager(current, {
    ...notice, at: notice.at ?? at, ...(notice.outcome === 'refund' && { reason: 'hot-patch' }),
  }), data)
  return target.interrupted ? awardIncidentCompensation(settled, 'hot-patch-' + release, 500, at, 'hot-patch') : settled
}

export function recordOnlineTutorialCompletion(data: AccountData, stage: TutorialStage) {
  const { economy, granted } = settleTutorialStage(readEconomy(data), stage, publishedPlayerSkins)
  return { data: { ...data, economy }, granted }
}

export function recordOnlineResult(data: AccountData, id: string, winner: GameState['winner'], seat: PlayerId, start: number, time: number, tierSum: number,
  mission?: { username: string; activity: MissionActivity }, mode: OnlineMode = 'ranked', eligibleForGold = true,
  snapshots?: SeatMap<RatingSnapshot>, computer = false, rewardMode: MatchRewardMode = mode, newCardPlayMs = 0,
  forecast?: ForecastMilestones, format: MatchFormat = '1v1'): AccountData {
  if (mode === 'tutorial' || mode === 'challenge' || (rewardMode === 'activity' || rewardMode === 'plazaActivity') && !eligibleForGold) return data
  data = cleanOnlineMatchHistory(data)
  const economy = readEconomy(data)
  const outcome = winner === null ? 'draw' : winner === seat ? 'win' : 'loss'
  if (economy.rewarded.includes(id) || (mode === 'ranked' && data.rating?.history.some(entry => entry.matchId === id))) return data
  const completed = eligibleForGold && mission &&
    applyMissionActivity(onlineMissions(mission.username, economy, time), mission.activity, publishedMissionRewards)
  const gold = eligibleForGold ? onlineMatchGold(publishedMatchRewards, rewardMode, outcome, tierSum, computer) + (completed ? completed.gold : 0) : 0
  const match = { id, mode: mode === 'ai' ? 'online-ai' as const : mode, format, time, durationMs: time - start, outcome,
    ...(gold > 0 && { goldAwarded: gold }) } as const
  const previousProfile = economy.profile ?? defaultProfile
  const modeIsTracked = profileModes.includes(mode as ProfileMode)
  const profile = recordPersonalMatch(modeIsTracked ? recordFormatMatch(previousProfile, mode as ProfileMode, match) : previousProfile, match)
  const rewarded = eligibleForGold && newCardPlayMs > 0 ? recordAchievementMatch(addNewCardPlayTime(economy, newCardPlayMs), outcome, forecast) : economy
  const recorded: Economy = { ...rewarded, profile: modeIsTracked
    ? recordModeMatch(profile, mode as ProfileMode, match, economy.rank) : profile,
  rewarded: [...economy.rewarded.slice(-63), id] }
  if (mode === 'ranked') {
    const rating = ratingForAccount(data)
    const opponent = seat === 'p1' ? 'p2' : 'p1'
    const result = calculateRating(snapshots?.[seat] ?? rating, snapshots?.[opponent] ?? emptyRating, outcome, id, time)
    data = { ...data, rating: applyRatingResult(rating, result) }
    recorded.rank = recorded.profile!.byMode!.ranked!.stats
  }
  return { ...data, separateMatchHistory: true, economy: {
    ...recorded, coins: addCoins(recorded.coins, gold),
    ...(completed && { missions: completed.missions }),
  } }
}

export function recordOnlineChallengePlay(data: AccountData, id: string, elapsedMs: number, outcome: MatchOutcome = 'draw',
  forecast?: ForecastMilestones): AccountData {
  const economy = readEconomy(data)
  const next = recordNewCardPlay(economy, id, elapsedMs)
  return next === economy ? data : { ...data, economy: recordForecastAchievements(next, outcome, forecast) }
}

export function selectExampleOpponent(id: unknown, random = Math.random) {
  if (!publishedExampleDecks.some(deck => deck.id === id)) throw new AccountDataError('请选择一套示例套牌作为人机对手。')
  const identity = selectRoomIdentity('', {}, id)
  const skins = availableBotSkins(publishedPlayerSkins, publishedRestrictions)
  const skin = skins[Math.floor(random() * skins.length)]?.id ?? defaultPlayerSkin
  return { ...identity, skin, name: aiPlayerName(skin, publishedPlayerSkins) }
}

export function selectActivityOpponent() {
  const config = publishedContent?.activity
  if (!config?.open) throw new AccountDataError('人机活动尚未开放。')
  if (config.opponentId) return selectExampleOpponent(config.opponentId)
  const deck = publishedExampleDecks.find(deck => !exampleDeckError(deck, publishedExampleDecks) &&
    !bannedDeckCards(deck, publishedRestrictions.cards).length)
  if (!deck) throw new AccountDataError('人机活动需要至少一套可用的示例套牌。')
  return selectExampleOpponent(deck.id)
}

export function selectArenaIdentity(username: string, data: AccountData): RoomIdentity {
  return { name: onlinePlayerName(username, data), skin: allowedSkin(defaultPlayerSkin, publishedRestrictions.skins, defaultPlayerSkin),
    deck: sampleDeck, tier: rankOf(ratingForAccount(data)) + 1 }
}

export function placePlazaWager(data: AccountData, room: string, wager: PlazaWager): AccountData {
  const economy = readEconomy(data)
  if (!Number.isSafeInteger(wager.amount) || wager.amount < 1 || wager.amount > economy.coins) {
    throw new AccountDataError('请输入余额范围内的整数金币。')
  }
  const previous = data.plazaWagers?.[room]
  if (previous && previous.side !== wager.side) throw new AccountDataError('本局只能向同一位牌手追加下注。')
  const amount = (previous?.amount ?? 0) + wager.amount
  if (!Number.isSafeInteger(amount)) throw new AccountDataError('累计下注金额过大。')
  return { ...data, economy: { ...economy, coins: addCoins(economy.coins, -wager.amount) },
    plazaWagers: { ...data.plazaWagers, [room]: { ...wager, amount } } }
}

export function chargePlazaGuestDeck(data: AccountData, price: number): AccountData {
  const economy = readEconomy(data)
  if (economy.coins < price) throw new AccountDataError('金币不足。')
  return { ...data, economy: { ...economy, coins: addCoins(economy.coins, -price) } }
}

export function settlePlazaWager(data: AccountData, notice: PlazaNotice): AccountData {
  const economy = readEconomy(data)
  const paid = () => ({ ...data, economy: { ...economy, coins: addCoins(economy.coins, notice.payout) },
    plazaNotices: [...(data.plazaNotices ?? []), { ...notice, at: notice.at ?? Date.now() }] })
  if (notice.outcome === 'tip') {
    if (data.plazaTipRooms?.includes(notice.room)) return data
    return { ...paid(), plazaTipRooms: [...(data.plazaTipRooms ?? []), notice.room] }
  }
  if (!data.plazaWagers?.[notice.room]) return data
  const { [notice.room]: _, ...plazaWagers } = data.plazaWagers
  return { ...paid(), plazaWagers }
}

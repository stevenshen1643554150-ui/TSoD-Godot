import { achievementsFor, claimAchievement } from '../src/data/achievements'
import { changeArcade, noticePreferences, publicArcade, settleArcade, updateNoticePreference } from '../src/data/arcade'
import { plazaSettlementText } from '../src/ui/plazaNoticeLanguage'
import { jackpotNotice } from './notices'
import { simulateHandRace } from '../src/data/arcadePhysics'
import { challengePrizes, settleChallengeClear, type ChallengeReward } from '../src/data/challengeRewards'
import { battleCatalog, collectionDisplayEntries, collectionEntries, packNames, relatedFaces } from '../src/data/collection'
import { cardGalleryPages } from './cardGallery'
import { contentUnlocked, skinUnlockId } from '../src/data/contentUnlocks'
import { copiesOwned, drawNewCard, drawPrizes, economyStorageKey, equipPlayerTitle, lotteryPacks, lotteryPrice, recordSlotJackpot,
  lotteryPool, lotteryOdds, minimumLotteryPacks, newCardPool, newCardProgress, newCardTicketIntervalMs,
  purchaseLimit, purchasePrice, readEconomy, salePrice, skinGuarantee, surplusCards, tradeCard,
  type DrawPrize, type Economy } from '../src/data/economy'
import { currentMissions, formalMissions, missionProgress, missionReward, replaceMission, replacementOptions } from '../src/data/missions'
import { cosmeticName, cosmeticCatalog, cosmeticPrize, cosmeticSets, equipCosmetic, unlockedCosmetic } from '../src/data/playerCosmetics'
import { defaultProfile, nicknameLimit, onboardingStep, readPlayerProfile } from '../src/data/playerProfile'
import { defaultPlayerSkinCrop } from '../src/data/playerSkinCrops'
import { defaultPlayerSkin, isPlayerSkin, orderPlayerSkins, playerSkinArt, playerSkinName, publishedPlayerSkins, publishedSkinOrder } from '../src/data/playerSkins'
import { playerTitleName } from '../src/data/playerTitles'
import { publishedContent, publishedMissionRewards } from '../src/data/publishedContent'
import { settleTutorialStage } from '../src/data/tutorialRewards'
import type { TutorialStage } from '../src/data/tutorialCourse'
import { displayCardDescription, displayCardName, displayPack } from '../src/ui/cardLanguage'

export type ProfileStorage = { read(): Promise<string | null>; save(economy: Economy): Promise<void> }
const registry = publishedPlayerSkins

export function prizeView(prize: DrawPrize | ReturnType<typeof challengePrizes>[number]) {
  switch (prize.type) {
    case 'coins': return { ...prize, name: prize.amount + ' 金币' }
    case 'pack': return { ...prize, name: '完整卡包 · ' + packNames[prize.id] }
    case 'skin': return { ...prize, name: playerSkinName(prize.id, registry), art: 'skin-' + prize.id }
    case 'title': return { ...prize, name: playerTitleName(prize.id) }
    case 'frame': case 'trail': return { ...prize, name: cosmeticName(prize), art: prize.type + '-' + prize.id }
    default: return { ...prize, name: collectionEntries.get(prize.id)?.name ?? prize.id, art: prize.id }
  }
}

export const rewardView = (reward?: ChallengeReward) => challengePrizes(reward).map(prizeView)

export function missionView(missions: ReturnType<typeof currentMissions>) {
  const active = [missions.daily, ...missions.weekly]
  return {
    missions: active.flatMap((id, index) => {
      const mission = formalMissions.find(item => item.id === id)
      return mission ? [{ ...mission, slot: index, progress: missionProgress(missions, mission),
        reward: missionReward(mission, publishedMissionRewards), replaceable: replacementOptions(missions, id).length > 0 }] : []
    }),
    missionReplaced: missions.replaced,
  }
}

export function inventoryView(economy: Economy) {
  const pool = lotteryPool(lotteryPacks)
  const count = (entries: typeof pool) => ({
    unit: [entries.filter(entry => entry.kind === 'unit' && copiesOwned(economy.owned, entry.id) > 0).length,
      entries.filter(entry => entry.kind === 'unit').length],
    game: [entries.filter(entry => entry.kind !== 'unit' && copiesOwned(economy.owned, entry.id) > 0).length,
      entries.filter(entry => entry.kind !== 'unit').length],
  })
  const tickets = newCardProgress(economy)
  return {
    coins: economy.coins, tickets: tickets.tickets, cosmetics: economy.cosmetics ?? {},
    packs: Object.fromEntries(Object.keys(packNames).map(id => [id, displayPack(id)])),
    lotteryPacks, lotteryPrice, skinMisses: economy.skinMisses, lotteryOdds, minimumLotteryPacks, skinGuarantee,
    ticketProgress: tickets.progressMs, ticketInterval: newCardTicketIntervalMs,
    lotteryCollection: Object.fromEntries(lotteryPacks.map(pack => [pack, count(pool.filter(entry => entry.pack === pack))])),
    newCardPacks: lotteryPacks.map(pack => ({ id: pack, missing: newCardPool(economy.owned, pack).length })),
    cosmeticItems: Object.fromEntries((['trail', 'frame'] as const).map(kind => [kind,
      Object.entries(cosmeticCatalog[kind]).map(([id, name]) => ({ id, name, set: Object.hasOwn(cosmeticSets, id),
        unlocked: !!unlockedCosmetic(economy.cosmetics, cosmeticPrize(kind, id)!),
        equipped: economy.cosmetics?.equipped?.[kind] === id,
        revoked: economy.revokedRewards?.includes(kind + ':' + id) ?? false,
      }))])),
  }
}

export function collectionView(economy: Economy) {
  return {
    coins: economy.coins, surplus: surplusCards(economy).copies,
    cards: collectionDisplayEntries.map(entry => ({ id: entry.id, name: displayCardName(entry.name, entry.id), pack: entry.pack, kind: entry.kind,
      description: displayCardDescription(entry.description, entry.id), stats: entry.kind === 'unit' ? entry.stats : undefined, catalogOnly: entry.catalogOnly,
      artworkPages: cardGalleryPages(entry),
      related: relatedFaces(entry.id).flatMap(group => group.entries.map(face => ({
        group: group.keyword, name: displayCardName(face.name, face.unitId ?? face.cardId), description: face.description,
        art: face.unitId ?? face.cardId,
      }))),
      owned: copiesOwned(economy.owned, entry.id), limit: purchaseLimit(entry),
      buy: purchasePrice(entry), sell: salePrice(entry), playable: entry.playable &&
        !!(battleCatalog.units[entry.id] || battleCatalog.cards[entry.id]) })),
    skins: orderPlayerSkins(registry, publishedSkinOrder).map(skin => ({ id: skin.id, name: skin.name, art: 'skin-' + skin.id,
      hasArt: !!playerSkinArt(skin.id, registry),
      crop: publishedContent?.crops.skins?.[skin.id]?.avatar ?? defaultPlayerSkinCrop(skin.id, 'avatar'),
      owned: contentUnlocked(economy.skins, skinUnlockId(skin.id), registry) })),
  }
}

export async function createOfflineProfile(storage?: ProfileStorage) {
  const raw = await storage?.read() ?? null
  if (raw !== null) {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('本地存档无法读取。')
  }
  let economy = readEconomy(registry, { getItem: key => key === economyStorageKey ? raw : null })
  let tail = Promise.resolve()
  function change<T>(update: (current: Economy) => { economy: Economy; result: T }) {
    const next = tail.then(async () => {
      const { economy: saved, result } = update(economy)
      if (saved !== economy) await storage?.save(saved)
      economy = saved
      return result
    })
    tail = next.then(() => undefined, () => undefined)
    return next
  }
  const progress = () => economy.clearedChallenges ?? []
  const read = () => economy
  const notificationView = () => {
    const preferences = noticePreferences(economy.notices)
    const rows = preferences.all && preferences.plaza ? (economy.plazaLedger?.notices ?? []).map(row => ({
      id: 'local-plaza:' + row.room, title: '广场下注结算', text: plazaSettlementText(row.outcome, row.payout), at: row.at ?? 0,
    })) : []
    const slots = economy.arcade?.slots
    if (preferences.all && preferences.jackpot && slots?.paid && slots.tier === 'jackpot') {
      rows.push(jackpotNotice({ id: 'local:' + slots.finishAt, name: economy.profile?.nickname ?? defaultProfile.nickname,
        payout: slots.payout, at: slots.finishAt }))
    }
    return { noticePreferences: preferences, gameNotices: rows.sort((a, b) => b.at - a.at) }
  }
  const summary = () => ({
    coins: economy.coins, tutorialStage: economy.tutorialStage ?? 0, clearedChallenges: progress(),
    profile: economy.profile ?? defaultProfile, onboarding: onboardingStep(economy.profile),
    cosmetics: economy.cosmetics ?? {}, titles: economy.unlockedTitles ?? [],
    equippedTitle: economy.equippedTitle ?? '', tickets: newCardProgress(economy).tickets,
    ...notificationView(),
    ...missionView(currentMissions(economy.missions, Date.now())),
  })

  function overview(arcadePage = false) {
    const race = arcadePage ? economy.arcade?.race : undefined
    return {
      ...summary(), ...inventoryView(economy),
      rank: economy.rank,
      ...collectionView(economy),
      achievements: achievementsFor(economy, progress().length),
      titleNames: Object.fromEntries((economy.unlockedTitles ?? []).map(id => [id, playerTitleName(id)])),
      cosmeticNames: cosmeticCatalog,
      notices: economy.notices,
      arcade: publicArcade(economy.arcade, economy.coins),
      ...(race && { raceTrack: simulateHandRace(race.seed, race.rotation) }),
    }
  }

  return {
    read, summary, overview, change, notificationView,
    reset() { return change(() => ({ economy: readEconomy(registry, { getItem: () => null }), result: undefined })) },
    tutorial(stage: TutorialStage) {
      return change(current => {
        const result = settleTutorialStage(current, stage, registry)
        return { economy: result.economy, result: rewardView(result.granted) }
      })
    },
    challenge(id: string, reward?: ChallengeReward) {
      return change(current => {
        const result = settleChallengeClear(current, current.clearedChallenges ?? [], id, reward, registry)
        return { economy: { ...result.economy, clearedChallenges: result.progress }, result: rewardView(result.granted) }
      })
    },
    transaction(input: unknown) {
      const data = input as Record<string, unknown> | null
      return change<{ prizes?: ReturnType<typeof prizeView>[] }>(current => {
        switch (data?.action) {
          case 'trade': {
            if (typeof data.id !== 'string' || (data.operation !== 'buy' && data.operation !== 'sell')) throw Error('请选择可交易的卡牌。')
            return { economy: tradeCard(current, data.id, data.operation), result: {} }
          }
          case 'trade-surplus': return { economy: surplusCards(current).economy, result: {} }
          case 'lottery': {
            if ((data.count !== 1 && data.count !== 10) || !Array.isArray(data.packs)) throw Error('请选择抽奖卡包和次数。')
            const result = drawPrizes(current, registry, data.packs, data.count)
            return { economy: result.economy, result: { prizes: result.prizes.map(prizeView) } }
          }
          case 'ticket': {
            if (typeof data.pack !== 'string') throw Error('请选择卡包。')
            const result = drawNewCard(current, data.pack)
            return { economy: result.economy, result: { prizes: [prizeView(result.prize)] } }
          }
          case 'nickname': {
            const nickname = typeof data.name === 'string' ? data.name.trim() : ''
            if (!nickname || [...nickname].length > nicknameLimit) throw Error('昵称长度无效。')
            return { economy: { ...current, profile: readPlayerProfile({ ...current.profile, nickname,
              onboarding: onboardingStep(current.profile) === 'nickname' ? 'tutorial-choice' : (current.profile?.onboarding ?? 'complete') }) }, result: {} }
          }
          case 'onboarding': return { economy: { ...current, profile: { ...current.profile ?? defaultProfile, onboarding: 'complete' } }, result: {} }
          case 'claim': return { economy: claimAchievement(current, (current.clearedChallenges ?? []).length, data.id, registry), result: {} }
          case 'title': return { economy: equipPlayerTitle(current, data.id), result: {} }
          case 'cosmetic': return { economy: { ...current, cosmetics: equipCosmetic(current.cosmetics, data.type, data.id) }, result: {} }
          case 'equip-skin': {
            const id = data.id
            if (!isPlayerSkin(id, registry) || (id !== defaultPlayerSkin && !contentUnlocked(current.skins, skinUnlockId(id), registry))) throw Error('尚未拥有这款皮肤。')
            return { economy: { ...current, profile: { ...current.profile ?? defaultProfile, avatarSkin: id } }, result: {} }
          }
          case 'notice': return { economy: { ...current, notices: updateNoticePreference(current.notices, data.key, data.value) }, result: {} }
          case 'replace-mission': return { economy: { ...current,
            missions: replaceMission(currentMissions(current.missions, Date.now()), String(data.id)) }, result: {} }
          case 'arcade': {
            const now = Date.now()
            const settled = settleArcade(current.arcade, current.coins, now, (data.move as { type?: string })?.type === 'close')
            const next = changeArcade(settled.arcade, settled.coins, data.move, now)
            return { economy: recordSlotJackpot({ ...current, coins: next.coins, arcade: next.arcade }, !!settled.jackpot), result: {} }
          }
          default: throw Error('找不到这项本地操作。')
        }
      })
    },
  }
}

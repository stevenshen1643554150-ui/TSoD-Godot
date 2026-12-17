import { collection, collectionEntries, packNames } from './collection'
import { addCoins, isCoinAmount } from './coins'
import { contentUnlocked, setContentUnlocked, skinUnlockId } from './contentUnlocks'
import { copiesOwned, drawCostRoundedUp, lotteryOdds, purchaseLimit, unlockedPlayerTitles, type Economy } from './economy'
import { isPlayerSkin, type PlayerSkinRegistry } from './playerSkins'
import { currentTitleId, type PlayerTitle } from './playerTitles'
import { cosmeticPrize, unlockCosmetic, unlockedCosmetic, type CosmeticPrize } from './playerCosmetics'

export type ChallengePrize = { type: 'coins'; amount: number } | { type: 'unit' | 'skin'; id: string } |
  { type: 'pack'; id: string; claimLevel?: string } |
  { type: 'card'; id: string; amount: number } | { type: 'title'; id: PlayerTitle } | CosmeticPrize
export type ChallengeReward = ChallengePrize | { type: 'bundle'; rewards: readonly ChallengePrize[] }

export const challengeDuplicateGold = {
  skin: drawCostRoundedUp(lotteryOdds.skin),
  cosmetic: drawCostRoundedUp(lotteryOdds.cosmetics / 2),
}

const units = (amount: unknown): amount is number => typeof amount === 'number' && Number.isSafeInteger(amount) && amount > 0
export const challengeRewardPacks = Object.keys(packNames).filter(pack => collection.some(entry => entry.pack === pack && entry.playable))
export const challengePrizes = (reward?: ChallengeReward): readonly ChallengePrize[] =>
  !reward ? [] : reward.type === 'bundle' ? reward.rewards : [reward]
export const bundleChallengePrizes = (rewards: readonly ChallengePrize[]): ChallengeReward | undefined =>
  rewards.length > 1 ? { type: 'bundle', rewards } : rewards[0]

function validatePrize(input: unknown, registry: PlayerSkinRegistry): ChallengePrize {
  const reward = input as Partial<{ type: string; id: string; amount: number; claimLevel: string }> | null
  if (reward?.type === 'coins' && units(reward.amount)) return { type: 'coins', amount: reward.amount }
  const id = reward?.id
  if (reward && typeof id === 'string') {
    const title = reward.type === 'title' && currentTitleId(id)
    if (title) return { type: 'title', id: title }
    const cosmetic = cosmeticPrize(reward.type, id)
    if (cosmetic) return cosmetic
    if (reward.type === 'skin' && isPlayerSkin(id, registry)) return { type: 'skin', id }
    if (reward.type === 'pack' && challengeRewardPacks.includes(id)) {
      if (reward.claimLevel === undefined) return { type: 'pack', id }
      if (typeof reward.claimLevel === 'string' && /^[a-z0-9-]{1,80}$/i.test(reward.claimLevel)) {
        return { type: 'pack', id, claimLevel: reward.claimLevel }
      }
    }
    const entry = collectionEntries.get(id)
    if (reward.type === 'unit' && entry?.kind === 'unit') return { type: 'unit', id }
    if (reward.type === 'card' && entry && entry.kind !== 'unit' && units(reward.amount)) {
      return { type: 'card', id, amount: reward.amount }
    }
  }
  throw new Error('请选择有效的首通奖励。金币和游戏牌份数须为正整数。')
}

export function validateChallengeReward(input: unknown, registry: PlayerSkinRegistry): ChallengeReward | undefined {
  if (input === undefined) return
  const reward = input as { type?: string; rewards?: unknown } | null
  if (reward?.type !== 'bundle') return validatePrize(input, registry)
  if (!Array.isArray(reward.rewards) || !reward.rewards.length) throw new Error('请选择有效的首通奖励。')
  return bundleChallengePrizes(reward.rewards.map(item => validatePrize(item, registry)))
}

export function settleChallengeClear(economy: Economy, progress: readonly string[], id: string,
  reward: ChallengeReward | undefined, registry: PlayerSkinRegistry,
  refundDuplicates = true): { economy: Economy; progress: readonly string[]; granted?: ChallengeReward } {
  const cleared = progress.includes(id)
  const completed = cleared ? progress : [...progress, id]
  const granted: ChallengePrize[] = []
  function payCoins(amount: number) {
    const coins = addCoins(economy.coins, amount)
    if (!isCoinAmount(coins)) throw new Error('金币余额超出可保存范围。')
    economy = { ...economy, coins }
    granted.push({ type: 'coins', amount })
  }
  for (const prize of challengePrizes(reward)) {
    if (prize.type === 'title') {
      const unlocked = unlockedPlayerTitles(economy)
      if (unlocked.includes(prize.id) || economy.revokedRewards?.includes('title:' + prize.id)) continue
      economy = { ...economy, unlockedTitles: [...unlocked, prize.id] }
      granted.push(prize)
      continue
    }
    if (prize.type === 'trail' || prize.type === 'frame') {
      if (economy.revokedRewards?.includes(prize.type + ':' + prize.id)) continue
      if (unlockedCosmetic(economy.cosmetics, prize)) {
        if (!cleared && refundDuplicates) payCoins(challengeDuplicateGold.cosmetic)
        continue
      }
      economy = { ...economy, cosmetics: unlockCosmetic(economy.cosmetics, prize) }
      granted.push(prize)
      continue
    }
    if (prize.type === 'pack') {
      // Packs added to an already-cleared level can be earned by clearing it again.
      const claim = (prize.claimLevel ?? id) + ':' + prize.id
      if (economy.challengePackClaims?.includes(claim)) continue
      const owned = { ...economy.owned }
      for (const entry of collection) {
        if (entry.pack !== prize.id || !entry.playable) continue
        const copies = copiesOwned(owned, entry.id) + purchaseLimit(entry)
        if (!Number.isSafeInteger(copies)) throw new Error('卡牌持有数超出可保存范围。')
        owned[entry.id] = copies
      }
      economy = { ...economy, owned, challengePackClaims: [...(economy.challengePackClaims ?? []), claim] }
      granted.push(prize)
      continue
    }
    if (cleared) continue
    if (prize.type === 'coins') {
      payCoins(prize.amount)
      continue
    } else if (prize.type === 'skin') {
      const key = skinUnlockId(prize.id)
      if (contentUnlocked(economy.skins, key, registry)) {
        if (refundDuplicates) payCoins(challengeDuplicateGold.skin)
        continue
      }
      economy = { ...economy, skins: setContentUnlocked(economy.skins, [key], true, registry) }
    } else {
      const copies = copiesOwned(economy.owned, prize.id) + (prize.type === 'card' ? prize.amount : 1)
      if (!Number.isSafeInteger(copies)) throw new Error('卡牌持有数超出可保存范围。')
      economy = { ...economy, owned: { ...economy.owned, [prize.id]: copies } }
    }
    granted.push(prize)
  }
  const payout = bundleChallengePrizes(granted)
  return { economy, progress: completed, ...(payout && { granted: payout }) }
}

import { addCoins, isCoinAmount } from './coins'
import { equipPlayerTitle, newCardProgress, unlockedPlayerTitles, type Economy } from './economy'
import { defaultProfile, formatBattleDuration, nicknameLimit } from './playerProfile'
import { collection, collectionEntries } from './collection'
import { contentUnlocked, setContentUnlocked, skinUnlockId } from './contentUnlocks'
import { defaultPlayerSkin, officialPlayerSkins, savedPlayerSkinId, type PlayerSkinRegistry } from './playerSkins'
import { rankName, rankOf, type RankedRating } from './rank'
import { achievementsFor } from './achievements'
import { currentTitleId, playerTitles } from './playerTitles'
import { cosmeticCatalog, cosmeticPrize, revokeCosmetic, unlockCosmetic, unlockedCosmetic } from './playerCosmetics'

const outcomes = { wins: '胜场', losses: '败场', draws: '平局' } as const

function changeRewardRevocation(economy: Economy, key: string, revoke: boolean): Economy {
  const keys = economy.revokedRewards ?? []
  if (keys.includes(key) === revoke) return economy
  return { ...economy, revokedRewards: revoke ? [...keys, key] : keys.filter(item => item !== key) }
}

export function runAccountCommand(economy: Economy, line: string, registry: PlayerSkinRegistry = officialPlayerSkins,
  rating?: RankedRating, clearedChallengeCount = new Set(economy.clearedChallenges).size): { next: Economy; result: string } {
  const [verb, field, ...args] = line.trim().split(/\s+/u)
  const amount = Number(args[0])
  const { rank } = economy
  const profile = economy.profile ?? defaultProfile
  if (verb === 'help' && !field) return { next: economy, result: [
    'show · grant gold 数量 · revoke gold 数量 · set nickname 昵称',
    'set gold|wins|losses|draws|played|points|streak|skinmisses|duration 数值',
    'show copies 卡名或 ID · set copies 卡名或 ID 份数',
    'show skin 皮肤名或 ID · set skin 皮肤名或 ID 0 或 1',
    'show ticket · grant ticket 数量 · revoke ticket 数量',
    'show title|trail|frame|achievement [名称或 ID]',
    'grant title|trail|frame|achievement 名称或 ID · revoke title|trail|frame|achievement 名称或 ID',
    'duration 使用秒。streak 为正表示连胜，为负表示连败。',
  ].join('\n') }
  if (verb === 'show' && !field) return { next: economy, result: profile.nickname + ' · 金币 ' + economy.coins +
    ' · 胜 ' + rank.wins + ' · 败 ' + rank.losses + ' · 平 ' + rank.draws + ' · 总场次 ' + rank.played +
    (rating ? ' · 段位 ' + rankName(rankOf(rating)) + ' · 排位积分 ' + rating.points : '') + ' · 连胜／连败 ' + rank.streak +
    ' · 未抽到皮肤次数 ' + economy.skinMisses + ' · 累计对战 ' + formatBattleDuration(profile.totalBattleMs) +
    ' · 新卡券 ' + newCardProgress(economy).tickets + ' 张' }
  if (verb === 'show' || verb === 'grant' || verb === 'revoke') {
    const query = args.join(' ')
    const revoke = verb === 'revoke'
    const show = verb === 'show'
    if (field === 'ticket') {
      const progress = newCardProgress(economy)
      if (show && !query) return { next: economy, result: `新卡券 · ${progress.tickets} 张 · 已累计 ${formatBattleDuration(progress.progressMs)}` }
      if (show || !/^\d+$/.test(query) || !Number.isSafeInteger(amount) || amount <= 0) throw new Error('新卡券数量须为正整数。')
      const tickets = progress.tickets + (revoke ? -amount : amount)
      if (tickets < 0) throw new Error('可撤回的新卡券不足。')
      if (!Number.isSafeInteger(tickets)) throw new Error('新卡券余额超出可保存范围。')
      return { next: { ...economy, newCardProgress: { ...progress, tickets } }, result: `新卡券余额 · ${tickets} 张` }
    }
    if (field === 'achievement') {
      const achievements = achievementsFor(economy, clearedChallengeCount)
      const selected = achievements.filter(item => item.id === query || item.name === query)
      if (show) {
        const rows = query ? selected : achievements
        if (!rows.length) throw new Error('没有找到该成就。')
        return { next: economy, result: rows.map(item => {
          const status = economy.achievementOverrides?.[item.id] === 'revoked' ? '已撤回' : item.claimed ? '已领取'
            : item.progress >= item.target ? '待领奖' : `${item.progress} / ${item.target}`
          return `${item.name} (${item.id}) · ${status}`
        }).join('\n') }
      }
      const item = selected[0]
      if (!item) throw new Error('没有找到该成就。')
      if (!revoke && item.progress >= item.target) {
        return { next: economy, result: `${item.name} · ${item.claimed ? '已拥有此成就，奖励已领取。' : '已达成此成就，奖励待领取。'}` }
      }
      const status = revoke ? 'revoked' : 'granted'
      const next: Economy = economy.achievementOverrides?.[item.id] === status ? economy
        : { ...economy, achievementOverrides: { ...economy.achievementOverrides, [item.id]: status } }
      const feedback = revoke ? '已撤回' : economy.claimedAchievements?.includes(item.id) ? '已恢复成就，奖励已领取。' : '已授予成就，奖励待领取。'
      return { next, result: `${item.name} · ${feedback}` }
    }
    if (field === 'title' || field === 'trail' || field === 'frame') {
      const catalog = field === 'title' ? playerTitles : cosmeticCatalog[field]
      const entries = Object.entries(catalog)
      const unlockedTitles = unlockedPlayerTitles(economy)
      const equipped = field === 'title' ? currentTitleId(economy.equippedTitle) : economy.cosmetics?.equipped?.[field]
      const isUnlocked = (key: string) => {
        const prize = cosmeticPrize(field, key)
        return prize ? !!unlockedCosmetic(economy.cosmetics, prize) : unlockedTitles.some(id => id === key)
      }
      const selected = entries.find(([key, name]) => key === query || name === query || field === 'title' && key === currentTitleId(query))
      if (show) {
        if (query && !selected) throw new Error('请输入有效的名称或 ID。')
        return { next: economy, result: (selected ? [selected] : entries).map(([key, name]) => {
          const status = economy.revokedRewards?.includes(field + ':' + key) ? '已撤回'
            : equipped === key ? '已装备' : isUnlocked(key) ? '已解锁' : '未解锁'
          return `${name} (${key}) · ${status}`
        }).join('\n') }
      }
      if (!selected) throw new Error('请输入有效的名称或 ID。')
      const [key, name] = selected
      let next = changeRewardRevocation(economy, `${field}:${key}`, revoke)
      const title = field === 'title' && currentTitleId(key)
      const cosmetic = cosmeticPrize(field, key)
      const ownershipChanges = isUnlocked(key) === revoke || revoke && equipped === key
      if (title && ownershipChanges) {
        next = { ...next, unlockedTitles: revoke ? unlockedTitles.filter(id => id !== title) : [...unlockedTitles, title] }
        if (revoke && equipped === key) next = equipPlayerTitle(next, '')
      }
      if (cosmetic && ownershipChanges) {
        next = { ...next, cosmetics: revoke ? revokeCosmetic(next.cosmetics, cosmetic) : unlockCosmetic(next.cosmetics, cosmetic) }
      }
      return { next, result: `${name} · ${revoke ? '已撤回' : '已解锁'}` }
    }
  }
  if ((verb === 'show' || verb === 'set') && (field === 'copies' || field === 'skin')) {
    const query = (verb === 'set' ? args.slice(0, -1) : args).join(' ')
    const value = args.at(-1) ?? ''
    if (!query) throw new Error('请输入要查看或调整的内容名称或 ID。')
    if (field === 'copies') {
      const matches = collection.filter(entry => entry.name === query)
      const card = collectionEntries.get(query) ?? (matches.length === 1 ? matches[0] : undefined)
      if (!card) throw new Error(matches.length ? '卡名有歧义，请输入卡牌 ID。' : '没有找到这张卡牌。')
      if (verb === 'show') return { next: economy, result: card.name + ' · 持有 ' + (economy.owned[card.id] ?? 0) + ' 张' }
      const copies = Number(value)
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(copies)) throw new Error('持有份数须为非负整数。')
      return { next: { ...economy, owned: { ...economy.owned, [card.id]: copies } }, result: card.name + ' · 持有 ' + copies + ' 张' }
    }
    const skin = registry.find(item => item.id === savedPlayerSkinId(query, registry) || item.name === query)
    if (!skin) throw new Error('没有找到该牌手皮肤。')
    const id = skinUnlockId(skin.id)
    if (verb === 'show') return { next: economy, result: skin.name + (contentUnlocked(economy.skins, id, registry) ? ' · 已解锁' : ' · 未解锁') }
    if (value !== '0' && value !== '1') throw new Error('皮肤解锁值须为 0 或 1。')
    if (skin.id === defaultPlayerSkin && value === '0') throw new Error('史蒂文是默认解锁皮肤。')
    return { next: { ...economy, skins: setContentUnlocked(economy.skins, [id], value === '1', registry) },
      result: skin.name + (value === '1' ? ' · 已解锁' : ' · 未解锁') }
  }
  if (verb === 'set' && field === 'nickname') {
    const nickname = args.join(' ')
    if (!nickname || nickname.length > nicknameLimit) throw new Error('请输入 1 至 ' + nicknameLimit + ' 字的昵称。')
    return { next: { ...economy, profile: { ...profile, nickname } }, result: '昵称 · ' + nickname }
  }
  if ((verb === 'set' || verb === 'grant' || verb === 'revoke') && field === 'gold') {
    if (args.length !== 1 || !/^\d+(?:\.\d)?$/.test(args[0]) || !isCoinAmount(amount) || (verb !== 'set' && amount === 0)) {
      throw new Error('请输入有效的金币数值，最多一位小数。发放和撤回数量须大于零。')
    }
    if (verb === 'revoke' && amount > economy.coins) throw new Error('可撤回的金币不足。')
    const coins = verb === 'set' ? amount : addCoins(economy.coins, verb === 'grant' ? amount : -amount)
    if (!isCoinAmount(coins)) throw new Error('金币余额超出可保存范围。')
    return { next: { ...economy, coins }, result: '金币余额 · ' + coins }
  }
  if (verb === 'set' && field === 'streak') {
    if (args.length !== 1 || !/^-?\d+$/.test(args[0]) || !Number.isSafeInteger(amount)) throw new Error('请输入有效的连胜或连败整数。')
    return { next: { ...economy, rank: { ...rank, streak: amount } }, result: '连胜／连败 · ' + amount }
  }
  if (verb !== 'set' || (!['played', 'duration', 'points', 'skinmisses'].includes(field) && !Object.hasOwn(outcomes, field))) {
    throw new Error('未知命令。输入 help 查看用法。')
  }
  if (args.length !== 1 || !/^\d+$/.test(args[0]) || !Number.isSafeInteger(amount)) throw new Error('请输入有效的非负整数。')
  if (field === 'points') return { next: { ...economy, rank: { ...rank, points: amount } }, result: '积分 · ' + amount }
  if (field === 'skinmisses') return { next: { ...economy, skinMisses: amount }, result: '未抽到皮肤次数 · ' + amount }
  if (field === 'duration') {
    const totalBattleMs = amount * 1000
    if (!Number.isSafeInteger(totalBattleMs)) throw new Error('累计对战时长超出可保存范围。')
    return { next: { ...economy, profile: { ...profile, totalBattleMs } }, result: '累计对战时长 · ' + formatBattleDuration(totalBattleMs) }
  }
  if (field === 'played') {
    if (amount < rank.wins + rank.losses + rank.draws) throw new Error('总场次至少等于胜场、败场与平局之和。')
    return { next: { ...economy, rank: { ...rank, played: amount } }, result: '总场次 · ' + amount }
  }
  const kind = field as keyof typeof outcomes
  const adjusted = { ...rank, [kind]: amount }
  const completed = adjusted.wins + adjusted.losses + adjusted.draws
  if (!Number.isSafeInteger(completed)) throw new Error('已记录的场次超出可保存范围。')
  const played = Math.max(completed, rank.played)
  return { next: { ...economy, rank: { ...adjusted, played } },
    result: outcomes[kind] + ' · ' + amount + ' ／ 总场次 · ' + played }
}

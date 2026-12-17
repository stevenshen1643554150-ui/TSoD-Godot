import { settleChallengeClear, type ChallengeReward } from './challengeRewards'
import { readAchievementStats, type Economy } from './economy'
import type { PlayerSkinRegistry } from './playerSkins'
import { tutorialAchievementId } from './tutorialCourse'

type Metric = 'matches' | 'wins' | 'challenges' | 'jackpot' | 'comeback' | 'letItSlip' | 'tutorialCompleted'
type AchievementDefinition = { id: string; name: string; metric: Metric; target: number; reward: ChallengeReward }

export const achievementDefinitions: readonly AchievementDefinition[] = [
  { id: tutorialAchievementId, name: '完成新手教学', metric: 'tutorialCompleted', target: 1, reward: { type: 'title', id: 'newcomer' } },
  { id: 'win-1', name: '第一场胜利', metric: 'wins', target: 1, reward: { type: 'title', id: 'first-victory' } },
  { id: 'win-10', name: '十场胜利', metric: 'wins', target: 10, reward: { type: 'bundle', rewards: [
    { type: 'title', id: 'ten-victories' }, { type: 'coins', amount: 500 },
  ] } },
  { id: 'win-100', name: '百场胜利', metric: 'wins', target: 100, reward: { type: 'bundle', rewards: [
    { type: 'title', id: 'hundred-wins' }, { type: 'coins', amount: 2000 },
  ] } },
  { id: 'comeback', name: '逆风翻盘', metric: 'comeback', target: 1, reward: { type: 'bundle', rewards: [
    { type: 'title', id: 'comeback' }, { type: 'trail', id: 'wind' },
  ] } },
  { id: 'let-it-slip', name: '放虎归山', metric: 'letItSlip', target: 1, reward: { type: 'bundle', rewards: [
    { type: 'title', id: 'let-it-slip' }, { type: 'frame', id: 'sunglasses' },
  ] } },
  { id: 'play-10', name: '渐入佳境', metric: 'matches', target: 10, reward: { type: 'coins', amount: 300 } },
  { id: 'play-50', name: '久经对局', metric: 'matches', target: 50, reward: { type: 'coins', amount: 800 } },
  { id: 'play-100', name: '百局历练', metric: 'matches', target: 100, reward: { type: 'bundle', rewards: [
    { type: 'title', id: 'elder' }, { type: 'trail', id: 'footprints' },
  ] } },
  { id: 'challenge-1', name: '迈出第一步', metric: 'challenges', target: 1, reward: { type: 'coins', amount: 200 } },
  { id: 'challenge-9', name: '星途启程', metric: 'challenges', target: 9, reward: { type: 'title', id: 'nova-traveler' } },
  { id: 'challenge-30', name: '试炼之巅', metric: 'challenges', target: 30, reward: { type: 'title', id: 'challenge-master' } },
  { id: 'slots-777', name: '超级幸运星', metric: 'jackpot', target: 1, reward: { type: 'title', id: 'super-lucky-star' } },
]

export function achievementsFor(economy: Economy, clearedChallengeCount: number) {
  const { matches, wins, jackpot, comeback, letItSlip, tutorialCompleted } = readAchievementStats(economy.achievementStats)
  const progress = { matches, wins, jackpot: Number(jackpot), challenges: clearedChallengeCount,
    comeback: Number(!!comeback), letItSlip: Number(!!letItSlip), tutorialCompleted: Number(!!tutorialCompleted) }
  return achievementDefinitions.map(achievement => {
    const override = economy.achievementOverrides?.[achievement.id]
    return { ...achievement,
      progress: override === 'revoked' ? 0 : override === 'granted' ? achievement.target : Math.min(achievement.target, progress[achievement.metric]),
      claimed: override !== 'revoked' && (economy.claimedAchievements?.includes(achievement.id) ?? false),
    }
  })
}

export function claimAchievement(economy: Economy, clearedChallengeCount: number, id: unknown, registry: PlayerSkinRegistry) {
  const achievement = achievementsFor(economy, clearedChallengeCount).find(item => item.id === id)
  if (achievement?.claimed) return economy
  if (!achievement || achievement.progress < achievement.target) throw new Error('尚未达成该成就。')
  const result = settleChallengeClear(economy, [], 'achievement-' + achievement.id, achievement.reward, registry, false)
  return { ...result.economy, claimedAchievements: [...(economy.claimedAchievements ?? []), achievement.id] }
}

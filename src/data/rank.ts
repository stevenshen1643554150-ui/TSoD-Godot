import { defaultMatchRewards, tierMatchGold } from './matchRewards'

export type MatchOutcome = 'win' | 'draw' | 'loss'
// Generic match statistics. `points` also retains the score from old accounts for migration.
export type RankStats = { played: number; wins: number; losses: number; draws: number; points: number; streak: number }
export const emptyRank: RankStats = { played: 0, wins: 0, losses: 0, draws: 0, points: 0, streak: 0 }

export const ratingStep = 500
export const ratingPerRankDifference = 5
export const placement = { matches: 5, pointsByWins: [0, 125, 250, 375, 500, 625] } as const
export const rankedTiers = [
  { name: '菜鸟', win: 120, loss: -80 },
  { name: '学徒', win: 115, loss: -85 },
  { name: '精英', win: 110, loss: -90 },
  { name: '专家', win: 105, loss: -95 },
  { name: '大师', win: 95, loss: -105 },
  { name: '至尊', win: 90, loss: -110 },
  { name: '传奇', win: 85, loss: -115 },
  { name: '神话', win: 80, loss: -120 },
] as const

export type RatingSnapshot = { points: number; placementMatches: number; placementWins: number }
export type RatingResult = {
  matchId: string; time: number; outcome: MatchOutcome; opponentRank: number
  before: RatingSnapshot; after: RatingSnapshot
  base: number; modifier: number; placementPoints: number; change: number
}
export type RankedRating = RatingSnapshot & { highestPoints: number; history: readonly RatingResult[] }
export const emptyRating: RankedRating = { points: 0, placementMatches: 0, placementWins: 0, highestPoints: 0, history: [] }

export function ratingSnapshot({ points, placementMatches, placementWins }: RatingSnapshot): RatingSnapshot {
  return { points, placementMatches, placementWins }
}

export function rankForPoints(points: number) {
  return Math.min(Math.floor(Math.max(0, points) / ratingStep) + 1, rankedTiers.length)
}

export function rankOf(rating: RatingSnapshot) {
  return rating.placementMatches >= placement.matches ? rankForPoints(rating.points) : 0
}

export const rankName = (rank: number) => rankedTiers[rank - 1]?.name ?? '尚未定级'

export function calculateRating(before: RatingSnapshot, opponent: RatingSnapshot, outcome: MatchOutcome, matchId: string, time: number): RatingResult {
  const selfRank = rankOf(before)
  const opponentRank = rankOf(opponent)
  const after = ratingSnapshot(before)
  let base = 0, modifier = 0, placementPoints = 0
  if (!selfRank) {
    after.placementMatches++
    if (outcome === 'win') after.placementWins++
    if (after.placementMatches === placement.matches) {
      placementPoints = placement.pointsByWins[after.placementWins] ?? 0
      after.points = placementPoints
    }
  } else if (outcome !== 'draw') {
    base = rankedTiers[selfRank - 1][outcome]
    if (opponentRank) modifier = ratingPerRankDifference * (opponentRank - selfRank)
    after.points = Math.max(0, before.points + base + modifier)
  }
  return { matchId, time, outcome, before: ratingSnapshot(before), after, opponentRank, base, modifier, placementPoints,
    change: after.points - before.points }
}

export function applyRatingResult(rating: RankedRating, result: RatingResult): RankedRating {
  if (rating.history.some(entry => entry.matchId === result.matchId)) return rating
  return { ...result.after, highestPoints: Math.max(rating.highestPoints, result.after.points), history: [...rating.history, result] }
}

export function migrateRating(legacyPoints: number, confirmedRanked?: RankStats): RankedRating {
  const placementMatches = Math.min(confirmedRanked?.played ?? 0, placement.matches)
  const placementWins = Math.min(confirmedRanked?.wins ?? 0, placementMatches)
  const points = placementMatches === placement.matches ? Math.max(0, legacyPoints * 5) : 0
  return { ...emptyRating, points, highestPoints: points, placementMatches, placementWins }
}

export function winRate(stats: RankStats) {
  return stats.played ? Math.trunc(stats.wins * 10000 / stats.played) : 0
}

export function recordMatchStats(stats: RankStats, outcome: MatchOutcome): RankStats {
  const streak = outcome === 'win' ? Math.max(0, stats.streak) + 1 :
    outcome === 'loss' ? Math.min(0, stats.streak) - 1 : 0
  return { ...stats, played: stats.played + 1, wins: stats.wins + Number(outcome === 'win'),
    losses: stats.losses + Number(outcome === 'loss'), draws: stats.draws + Number(outcome === 'draw'), streak }
}

export function rankedGold(outcome: MatchOutcome, rankSum: number) {
  return tierMatchGold(defaultMatchRewards.ranked[outcome], rankSum)
}

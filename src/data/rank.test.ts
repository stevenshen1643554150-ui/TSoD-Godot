import { expect, it } from 'vitest'
import { applyRatingResult, calculateRating, emptyRank, emptyRating, migrateRating, rankName, rankOf, ratingSnapshot,
  type MatchOutcome } from './rank'

const rated = (points: number) => ({ points, placementMatches: 5, placementWins: 0 })
const match = (points: number, rival: number, outcome: MatchOutcome) => calculateRating(rated(points), rated(rival), outcome, 'match', 0)

it.each([
  ['菜鸟', 0, 120, -80], ['学徒', 500, 115, -85], ['精英', 1000, 110, -90], ['专家', 1500, 105, -95],
  ['大师', 2000, 95, -105], ['至尊', 2500, 90, -110], ['传奇', 3000, 85, -115], ['神话', 3500, 80, -120],
] as const)('%s 同段位基础分和晋降级门槛', (name, points, win, loss) => {
  expect(rankName(rankOf(rated(points)))).toBe(name)
  expect(match(points + 150, points, 'win')).toMatchObject({ base: win, modifier: 0, change: win })
  expect(match(points + 150, points, 'loss')).toMatchObject({ base: loss, modifier: 0, change: loss })
  expect(win - loss).toBe(200)
  if (points > 0) {
    const previous = rankOf(rated(points)) - 1
    expect(rankOf(rated(points - 1))).toBe(previous)
    expect(rankOf(match(points - 1, points - 1, 'win').after)).toBe(previous + 1)
    expect(rankOf(match(points, points, 'loss').after)).toBe(previous)
  }
})

it('跨段修正每级 5 分，胜负都适用且最大差为七级', () => {
  expect(match(1380, 2050, 'win')).toMatchObject({ base: 110, modifier: 10, change: 120, after: { points: 1500 } })
  expect(match(2050, 1380, 'loss')).toMatchObject({ base: -105, modifier: -10, change: -115 })
  expect(match(2050, 1380, 'win')).toMatchObject({ base: 95, modifier: -10, change: 85 })
  expect(match(1380, 2050, 'loss')).toMatchObject({ base: -90, modifier: 10, change: -80 })
  expect(match(1250, 1750, 'win').modifier).toBe(5)
  expect(match(200, 4000, 'win').change).toBe(155)
  expect(match(4000, 200, 'loss').change).toBe(-155)
  expect(match(4000, 200, 'win').change).toBe(45)
  expect(match(200, 4000, 'loss').change).toBe(-45)
})

it('0 分保护、神话继续累积、正式段位平局不变分', () => {
  expect(match(13, 20, 'loss')).toMatchObject({ base: -80, change: -13, after: { points: 0 } })
  expect(match(100_000_000, 99_000_000, 'win').after.points).toBe(100_000_080)
  expect(match(500, 3500, 'draw')).toMatchObject({ base: 0, modifier: 0, change: 0 })
})

it.each([0, 125, 250, 375, 500, 625])('定级结果对应 %i 初始分', (expected) => {
  let rating = emptyRating
  const opponent = rated(3500)
  for (let round = 0; round < 5; round++) {
    expect(rankOf(rating)).toBe(0)
    const result = calculateRating(rating, opponent, round < expected / 125 ? 'win' : 'draw', 'placement-' + round, round)
    expect(result).toMatchObject({ base: 0, modifier: 0 })
    rating = applyRatingResult(rating, result)
    expect(applyRatingResult(rating, result)).toBe(rating)
  }
  expect(rating).toMatchObject({ points: expected, highestPoints: expected, placementMatches: 5, placementWins: expected / 125 })
  expect(rankOf(rating)).toBe(expected >= 500 ? 2 : 1)
})

it('已定级玩家对未定级玩家只取基础分，试算不改输入或档案', () => {
  const before = Object.freeze(rated(3500))
  const opponent = Object.freeze(emptyRating)
  expect(calculateRating(before, opponent, 'loss', 'trial', 0)).toMatchObject({ base: -120, modifier: 0, change: -120 })
  expect(before.points).toBe(3500)
  expect(opponent.history).toEqual([])
})

it('只有可确认的旧排位场次计入迁移，达到五场后沿用五倍积分', () => {
  expect(migrateRating(330)).toEqual(emptyRating)
  expect(ratingSnapshot(migrateRating(330, { ...emptyRank, played: 4, wins: 3 })))
    .toEqual({ points: 0, placementMatches: 4, placementWins: 3 })
  expect(migrateRating(330, { ...emptyRank, played: 12, wins: 9 }))
    .toMatchObject({ points: 1650, highestPoints: 1650, placementMatches: 5 })
})

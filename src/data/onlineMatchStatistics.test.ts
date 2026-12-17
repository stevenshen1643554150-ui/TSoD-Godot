import { expect, it } from 'vitest'
import { isMatchStatistics, summarizeMatchStatistics, type MatchStatisticsSnapshot } from './onlineMatchStatistics'

it('筛选提前投降并按对应样本计算均值、中位数及总体方差', () => {
  const snapshot: MatchStatisticsSnapshot = { version: 1, modes: {
    casual: { pve: {
      4: { matches: 1, humanWins: 0, rounds: { 4: 1 }, healthGaps: { 20: 1 }, winnerHealth: { 20: 1 } },
      played: { matches: 2, humanWins: 1, rounds: { 8: 1, 10: 1 }, healthGaps: { 4: 1, 6: 1 }, winnerHealth: { 3: 1 } },
    } },
    ranked: { pvp: {
      7: { matches: 1, humanWins: 0, rounds: { 7: 1 }, healthGaps: { 11: 1 }, winnerHealth: { 16: 1 } },
    } },
  } }
  const filter = { mode: 'all', type: 'all', earlyBefore: 7, includeEarly: false } as const
  expect(isMatchStatistics(snapshot)).toBe(true)
  expect(isMatchStatistics({ ...snapshot, modes: { challenge: {} } })).toBe(false)
  expect(summarizeMatchStatistics(snapshot, filter)).toMatchObject({
    matches: 3, earlyExcluded: 1,
    groups: [{ mode: 'ranked', type: 'pvp', count: 1 }, { mode: 'casual', type: 'pve', count: 2 }],
    humanWin: { count: 2, mean: .5, median: .5, variance: .25 },
    surrender: { count: 3, mean: 1 / 3, median: 0 },
    winnerHealth: { count: 2, mean: 9.5, median: 9.5, variance: 42.25 },
  })
  const casual = summarizeMatchStatistics(snapshot, { ...filter, mode: 'casual', includeEarly: true })
  expect(casual.rounds).toMatchObject({ count: 3, mean: 22 / 3, median: 8 })
  expect(casual.healthGap).toMatchObject({ count: 3, mean: 10, median: 6, variance: 152 / 3 })
  expect(summarizeMatchStatistics(snapshot, { ...filter, type: 'pvp' }).humanWin.count).toBe(0)
})

it('keeps new combat distributions and limit draws scoped to the filters without counting legacy matches as zero', () => {
  const legacy = { matches: 3, humanWins: 0, rounds: { 3: 3 }, healthGaps: { 5: 3 }, winnerHealth: {} }
  const newBucket = { matches: 2, humanWins: 0, rounds: { 25: 2 }, healthGaps: { 20: 2 }, winnerHealth: {},
    combat: { wakeups: { 2: 1, 4: 1 }, effectiveHealing: { 0: 2 }, effectiveDamage: { 8: 1, 12: 1 },
      kills: { 1: 2 }, deckOutDeaths: { 0: 1, 2: 1 } }, limitDraws: { rounds: 1, turns: 0 } }
  const snapshot: MatchStatisticsSnapshot = { version: 1, modes: {
    casual: { pvp: { played: legacy } }, ranked: { pvp: { played: newBucket } },
  } }
  const filter = { mode: 'all', type: 'all', earlyBefore: 7, includeEarly: false } as const
  expect(isMatchStatistics(snapshot)).toBe(true)
  const all = summarizeMatchStatistics(snapshot, filter)
  expect(all.matches).toBe(5)
  expect(all.limitDraws).toEqual({ rounds: 1, turns: 0 })
  expect(all.combat.find(metric => metric.key === 'wakeups')?.values).toEqual({ count: 2, total: 6, mean: 3, median: 3, variance: 1 })
  expect(all.combat.find(metric => metric.key === 'deckOutDeaths')?.values).toMatchObject({ count: 2, total: 2 })
  const old = summarizeMatchStatistics(snapshot, { ...filter, mode: 'casual' })
  expect(old.limitDraws).toEqual({ rounds: 0, turns: 0 })
  expect(old.combat.every(metric => metric.values.count === 0)).toBe(true)
})

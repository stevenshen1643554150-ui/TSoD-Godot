export const matchStatisticModes = {
  ranked: '排位', casual: '匹配', arena: '传统', activity: '活动', ai: '训练模式',
  'plaza-classic': '广场经典', 'plaza-arena': '广场传统', 'plaza-activity': '广场活动',
} as const
export const matchStatisticTypes = { pvp: '玩家对战', pve: '玩家对 AI', bots: '双 AI' } as const
export type MatchStatisticMode = keyof typeof matchStatisticModes
export type MatchStatisticType = keyof typeof matchStatisticTypes
export const combatMetricNames = {
  wakeups: '唤醒次数', effectiveHealing: '有效治疗量', effectiveDamage: '有效伤害值',
  kills: '随从击杀次数', deckOutDeaths: '空抽死亡次数',
} as const
type CombatMetric = keyof typeof combatMetricNames
const combatMetrics = Object.keys(combatMetricNames) as CombatMetric[]
export type MatchCombatCounts = Record<CombatMetric, number>
type LimitDrawCounts = Record<'rounds' | 'turns', number>
export type MatchStatisticSample = {
  mode: MatchStatisticMode; type: MatchStatisticType; round: number; surrendered: boolean
  healthGap: number; winnerHealth?: number; humanWon?: boolean
  combat?: MatchCombatCounts; limitDraw?: keyof LimitDrawCounts
}
type Histogram = Record<string, number>
type Bucket = {
  matches: number; humanWins: number; rounds: Histogram; healthGaps: Histogram; winnerHealth: Histogram
  combat?: Record<CombatMetric, Histogram>; limitDraws?: LimitDrawCounts
}
export type MatchStatisticsSnapshot = {
  version: 1; since?: number; updatedAt?: number
  modes: Partial<Record<MatchStatisticMode, Partial<Record<MatchStatisticType, Record<string, Bucket>>>>>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const isNumberKey = (key: string) => /^(?:0|[1-9]\d*)$/.test(key) && isCount(Number(key))
const isHistogram = (value: unknown): value is Histogram => isRecord(value) &&
  Object.entries(value).every(([key, count]) => isNumberKey(key) && isCount(count))
const isCombatHistogram = (value: unknown) => isRecord(value) && Object.entries(value).every(([key, count]) =>
  Number.isFinite(Number(key)) && Number(key) >= 0 && String(Number(key)) === key && isCount(count))
const isCombatDistribution = (value: unknown) => isRecord(value) && combatMetrics.every(key => isCombatHistogram(value[key]))

export function isMatchStatistics(value: unknown): value is MatchStatisticsSnapshot {
  return isRecord(value) && value.version === 1 && (value.since === undefined || isCount(value.since)) &&
    (value.updatedAt === undefined || isCount(value.updatedAt)) && isRecord(value.modes) &&
    Object.entries(value.modes).every(([mode, types]) => Object.hasOwn(matchStatisticModes, mode) && isRecord(types) &&
      Object.entries(types).every(([type, groups]) => Object.hasOwn(matchStatisticTypes, type) && isRecord(groups) &&
        Object.entries(groups).every(([round, row]) => (round === 'played' || isNumberKey(round)) && isRecord(row) &&
          isCount(row.matches) && isCount(row.humanWins) && row.humanWins <= row.matches &&
          isHistogram(row.rounds) && isHistogram(row.healthGaps) && isHistogram(row.winnerHealth) &&
          (row.combat === undefined || isCombatDistribution(row.combat)) &&
          (row.limitDraws === undefined || isRecord(row.limitDraws) && isCount(row.limitDraws.rounds) && isCount(row.limitDraws.turns)))))
}

function merge(into: Histogram, from: Histogram) {
  for (const [value, count] of Object.entries(from)) into[value] = (into[value] ?? 0) + count
}

function distribution(values: Histogram) {
  const sorted = Object.entries(values).filter(([, count]) => count > 0).map(([v, n]) => [Number(v), n])
    .sort(([a], [b]) => a - b)
  const count = sorted.reduce((sum, [, size]) => sum + size, 0)
  if (!count) return { count, total: null, mean: null, median: null, variance: null }
  const total = sorted.reduce((sum, [value, size]) => sum + value * size, 0)
  const mean = total / count
  const variance = sorted.reduce((sum, [value, size]) => sum + (value - mean) ** 2 * size, 0) / count
  let offset = 0
  let middle = 0
  const a = Math.floor((count - 1) / 2)
  const b = Math.floor(count / 2)
  for (const [value, size] of sorted) {
    if (offset <= a && a < offset + size) middle += value
    if (offset <= b && b < offset + size) { middle += value; break }
    offset += size
  }
  return { count, total, mean, median: middle / 2, variance }
}

export function summarizeMatchStatistics(snapshot: MatchStatisticsSnapshot, filter: {
  mode: MatchStatisticMode | 'all'; type: MatchStatisticType | 'all'; includeEarly: boolean; earlyBefore: number
}) {
  const rounds: Histogram = {}, healthGaps: Histogram = {}, winnerHealth: Histogram = {}
  const combat: Record<CombatMetric, Histogram> = { wakeups: {}, effectiveHealing: {}, effectiveDamage: {}, kills: {}, deckOutDeaths: {} }
  const limitDraws: LimitDrawCounts = { rounds: 0, turns: 0 }
  let matches = 0, surrendered = 0, pveMatches = 0, humanWins = 0, earlyExcluded = 0
  const groups = []
  for (const mode of Object.keys(matchStatisticModes) as MatchStatisticMode[]) {
    if (filter.mode !== 'all' && filter.mode !== mode) continue
    for (const type of Object.keys(matchStatisticTypes) as MatchStatisticType[]) {
      if (filter.type !== 'all' && filter.type !== type) continue
      let groupMatches = 0
      for (const [key, bucket] of Object.entries(snapshot.modes[mode]?.[type] ?? {})) {
        if (key !== 'played' && !filter.includeEarly && Number(key) < filter.earlyBefore) {
          earlyExcluded += bucket.matches
          continue
        }
        groupMatches += bucket.matches
        if (key !== 'played') surrendered += bucket.matches
        if (type === 'pve') { pveMatches += bucket.matches; humanWins += bucket.humanWins }
        merge(rounds, bucket.rounds)
        merge(healthGaps, bucket.healthGaps)
        merge(winnerHealth, bucket.winnerHealth)
        const recordedCombat = bucket.combat
        if (recordedCombat) for (const key of combatMetrics) merge(combat[key], recordedCombat[key])
        limitDraws.rounds += bucket.limitDraws?.rounds ?? 0
        limitDraws.turns += bucket.limitDraws?.turns ?? 0
      }
      if (groupMatches) groups.push({ mode, type, count: groupMatches })
      matches += groupMatches
    }
  }
  return {
    matches, earlyExcluded, groups, limitDraws,
    surrender: distribution({ 0: matches - surrendered, 1: surrendered }),
    humanWin: distribution({ 0: pveMatches - humanWins, 1: humanWins }),
    healthGap: distribution(healthGaps), winnerHealth: distribution(winnerHealth), rounds: distribution(rounds),
    combat: combatMetrics.map(key => ({ key, label: combatMetricNames[key], values: distribution(combat[key]) })),
  }
}

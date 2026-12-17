import { battleCatalog } from '../src/data/collection'
import { matchSurrenderRewardRound, validRewardRound } from '../src/data/matchRewards'
import { isMatchStatistics, matchStatisticModes, matchStatisticTypes, summarizeMatchStatistics } from '../src/data/onlineMatchStatistics'
import { displayCardName } from '../src/ui/cardLanguage'
import { displayKeyword } from '../src/ui/KeywordReference'
import { characterKeywordList } from '../src/ui/keywords'
import { illustratedUnits } from '../src/ui/unitArt'
import { currentMissions, missionById } from '../src/data/missions'
import { calculateRating, placement, rankedTiers, type RatingSnapshot } from '../src/data/rank'

export function missionTesterView(input: Parameters<typeof currentMissions>[0], now: number) {
  const state = currentMissions(input, now)
  const active = [state.daily, ...state.weekly].filter((id): id is string => id !== null)
  const itemView = (id: string) => ({ id, name: missionById.get(id)?.name ?? id })
  return { active: active.map(itemView), available: [...missionById.values()]
    .filter(item => !active.includes(item.id) && (item.kind === 'daily' ? !state.daily : state.weekly.includes(null)))
    .map(item => itemView(item.id)) }
}

export function ratingTesterView(input: Record<string, unknown>) {
  if (input.operation === 'catalogue') return { tiers: rankedTiers.map(tier => tier.name), placements: placement.matches }
  const readRating = (raw: unknown): RatingSnapshot => {
    const data = raw as Partial<RatingSnapshot> | undefined
    const points = data?.points
    const matches = data?.placementMatches
    const wins = data?.placementWins
    if (typeof points !== 'number' || !Number.isSafeInteger(points) || points < 0 || points > 1_000_000_000 ||
        typeof matches !== 'number' || !Number.isInteger(matches) || matches < 0 || matches > placement.matches ||
        typeof wins !== 'number' || !Number.isInteger(wins) || wins < 0 || wins > matches) throw Error('排位试算参数无效。')
    return { points, placementMatches: matches, placementWins: wins }
  }
  const self = readRating(input.self)
  const opponent = readRating(input.opponent)
  const outcome = input.outcome
  if (outcome !== 'win' && outcome !== 'loss' && outcome !== 'draw') throw Error('请选择模拟胜负。')
  return { self: calculateRating(self, opponent, outcome, 'rank-simulation', 0),
    opponent: calculateRating(opponent, self, outcome === 'win' ? 'loss' : outcome === 'loss' ? 'win' : 'draw', 'rank-simulation', 0) }
}

export function matchStatisticsView(snapshot: unknown, filter: Record<string, unknown> = {}) {
  if (!isMatchStatistics(snapshot)) throw Error('无法读取此统计文件，请选择导出的联机对局统计 JSON。')
  const mode = typeof filter.mode === 'string' && Object.hasOwn(matchStatisticModes, filter.mode)
    ? filter.mode as keyof typeof matchStatisticModes : 'all'
  const type = typeof filter.type === 'string' && Object.hasOwn(matchStatisticTypes, filter.type)
    ? filter.type as keyof typeof matchStatisticTypes : 'all'
  const requestedRound = Number(filter.earlyBefore)
  const earlyBefore = validRewardRound(requestedRound) ? requestedRound : matchSurrenderRewardRound
  const summary = summarizeMatchStatistics(snapshot, { mode, type, earlyBefore, includeEarly: filter.includeEarly === true })
  return {
    snapshot, modes: matchStatisticModes, types: matchStatisticTypes, earlyBefore, summary,
    metrics: [
      { label: '主动投降率', values: summary.surrender, percentage: true },
      { label: '玩家对 AI 胜率', values: summary.humanWin, percentage: true },
      { label: '对局最高牌手生命差', values: summary.healthGap },
      { label: '获胜方剩余生命', values: summary.winnerHealth },
      { label: '结束轮数', values: summary.rounds },
      ...summary.combat.map(metric => ({ ...metric, showTotal: true })),
    ],
  }
}

export function keywordPreviewCatalogue() {
  return { keywords: characterKeywordList.map(keyword => ({ ...displayKeyword(keyword), id: keyword.id })),
    units: illustratedUnits.flatMap(id => battleCatalog.units[id]
      ? [{ id, name: displayCardName(battleCatalog.units[id].name, id) }] : []) }
}

export function matchStatisticsResetMode(mode: unknown) {
  if (mode === 'all') return undefined
  if (typeof mode !== 'string' || !Object.hasOwn(matchStatisticModes, mode)) throw Error('请选择要清空的对局统计模式。')
  return mode
}

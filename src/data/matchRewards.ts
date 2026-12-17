import type { OnlineMode } from './onlineProtocol'
import type { MatchOutcome } from './rank'
import { roundNumber, type GameState } from '../engine/model'

export const matchSurrenderRewardRound = 7

export function isVoluntarySurrender(event: GameState['history'][number]) {
  // The surrender button creates a root event. Vital Point's choice resolves inside its card effect.
  return event.type === 'PLAYER_DEATH' && event.parentId === null && event.result?.surrender === true
}

export function voluntarySurrender(state: Pick<GameState, 'history'>) {
  return state.history.some(isVoluntarySurrender)
}

export function eligibleMatchGold(state: Pick<GameState, 'turn' | 'round' | 'history'>, minimumRound = matchSurrenderRewardRound) {
  return roundNumber(state) >= minimumRound || !voluntarySurrender(state)
}

export type OutcomeGold = Record<MatchOutcome, number>
export const tierRewardModes = ['casual', 'ranked', 'arena', 'plaza', 'plazaArena'] as const
export const rewardOutcomes = ['win', 'loss', 'draw'] as const
export type MatchRewardMode = OnlineMode | 'plazaArena' | 'plazaActivity'
const activityRewardModes = ['activity', 'plazaActivity'] as const
export type MatchRewards = Record<typeof tierRewardModes[number] | typeof activityRewardModes[number] | 'localAi', OutcomeGold> &
  { plazaTipPercent: number; surrenderRewardRound: number }

const tierGold: OutcomeGold = { win: 70, loss: 50, draw: 60 }
const noGold: OutcomeGold = { win: 0, loss: 0, draw: 0 }
const uniformGold = (gold: number): OutcomeGold => ({ win: gold, loss: gold, draw: gold })
export const defaultMatchRewards: MatchRewards = {
  casual: tierGold, ranked: tierGold, plaza: tierGold, arena: noGold, plazaArena: noGold,
  localAi: { win: 200, loss: 100, draw: 150 }, activity: uniformGold(100), plazaActivity: uniformGold(100), plazaTipPercent: 10,
  surrenderRewardRound: matchSurrenderRewardRound,
}
export const maxMatchReward = 1_000_000
const storageKey = 'tsod.match-rewards'

function validPlazaTipPercent(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 100 && value === Number(value.toFixed(1))
}

export const validRewardRound = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1

export function validMatchRewards(value: unknown): value is MatchRewards {
  const rewards = value as Partial<MatchRewards> | null | undefined
  const validAmount = (amount: unknown) => typeof amount === 'number' && Number.isInteger(amount) && amount >= 0 && amount <= maxMatchReward
  return !!rewards && validPlazaTipPercent(rewards.plazaTipPercent) && validRewardRound(rewards.surrenderRewardRound) &&
    ([...tierRewardModes, ...activityRewardModes, 'localAi'] as const).every(mode =>
      rewardOutcomes.every(outcome => validAmount(rewards[mode]?.[outcome])))
}

export function readMatchRewards(storage: Pick<Storage, 'getItem'> = localStorage): MatchRewards {
  try {
    const saved: unknown = JSON.parse(storage.getItem(storageKey) ?? 'null')
    return normalizeMatchRewards(saved) ?? defaultMatchRewards
  } catch { return defaultMatchRewards }
}

export function normalizeMatchRewards(value: unknown): MatchRewards | undefined {
  if (!value || typeof value !== 'object') return
  const { activity = defaultMatchRewards.activity, plazaActivity = defaultMatchRewards.plazaActivity, ...rest } =
    value as Partial<Record<typeof activityRewardModes[number], unknown>>
  const rewards = { arena: defaultMatchRewards.arena, plazaArena: defaultMatchRewards.plazaArena,
    plazaTipPercent: defaultMatchRewards.plazaTipPercent, surrenderRewardRound: matchSurrenderRewardRound, ...rest,
    activity: typeof activity === 'number' ? uniformGold(activity) : activity,
    plazaActivity: typeof plazaActivity === 'number' ? uniformGold(plazaActivity) : plazaActivity }
  return validMatchRewards(rewards) ? rewards : undefined
}

export function writeMatchRewards(rewards: MatchRewards, storage: Pick<Storage, 'setItem'> = localStorage) {
  if (!validPlazaTipPercent(rewards.plazaTipPercent)) throw new Error('广场小费比例须为 0% 至 100%，最多一位小数。')
  if (!validRewardRound(rewards.surrenderRewardRound)) throw new Error('投降发奖轮数必须为正整数。')
  if (!validMatchRewards(rewards)) throw new Error('金币奖励须为 0 至 1,000,000 的整数。')
  storage.setItem(storageKey, JSON.stringify(rewards))
}

export function tierMatchGold(base: number, tierSum: number) {
  return Math.trunc(base * tierSum / 2)
}

export function onlineMatchGold(rewards: MatchRewards, mode: MatchRewardMode, outcome: MatchOutcome, tierSum: number, computer = false) {
  if (mode === 'activity') return rewards.activity[outcome] / (computer ? 2 : 1)
  if (mode === 'plazaActivity') return computer ? 0 : rewards.plazaActivity[outcome]
  if (mode === 'casual' || mode === 'arena') return tierMatchGold(rewards[mode][outcome], tierSum) / (computer ? 2 : 1)
  if (mode === 'ranked' || (mode === 'plaza' || mode === 'plazaArena') && !computer) {
    return tierMatchGold(rewards[mode][outcome], tierSum)
  }
  return 0
}

export function outcomeGoldText(gold: OutcomeGold) {
  return '胜利 ' + gold.win + ' · 失败 ' + gold.loss + ' · 平局 ' + gold.draw
}

export function tierGoldText(gold: OutcomeGold) {
  return '金币基数 · ' + outcomeGoldText(gold) + '。实际奖励为基数乘以双方奖励档位的平均值，向下取整。奖励档位为段位等级加 1，尚未定级为 1。'
}

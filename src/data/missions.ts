export type MissionKind = 'daily' | 'weekly'
export type MissionMetric = 'matches' | 'wins' | 'kills' | 'cards' | 'heroHeal' | 'heroDamage' | 'alliedHeal' | 'enemyDamage' |
  'destroyed' | 'left' | 'transformed' | 'deckOut' | 'energy' | 'audio' | 'nonAudio' | 'types'
type CountedMetric = Exclude<MissionMetric, 'types'>
export type MissionActivity = Record<CountedMetric, number> & { types: number }
export type MissionDefinition = { id: string; kind: MissionKind; name: string } &
  ({ metric: MissionMetric; target: number; test?: never } | { test: true; metric?: never; target?: never })
export type MissionState = {
  day: string; week: string; daily: string | null; weekly: [string | null, string | null, string | null]; replaced: boolean
  progress: Record<string, number>
}

const daily: readonly [CountedMetric | 'types', number, string][] = [
  ['matches', 2, '完成 2 场对局'], ['wins', 1, '获得 1 场胜利'], ['kills', 8, '消灭 8 个敌方随从'],
  ['cards', 10, '使用 10 张牌'], ['heroHeal', 10, '己方牌手获得 10 点治疗'],
  ['heroDamage', 40, '敌方牌手受到 40 点伤害'], ['destroyed', 1, '见证 1 张牌被销毁'],
  ['left', 1, '见证 1 个随从退场'], ['energy', 50, '消耗 50 点能量'], ['types', 3, '使用三类游戏牌'],
]
const weekly: readonly [CountedMetric, number, string][] = [
  ['matches', 8, '完成 8 场对局'], ['wins', 4, '获得 4 场胜利'], ['kills', 32, '消灭 32 个敌方随从'],
  ['cards', 40, '使用 40 张牌'], ['heroHeal', 40, '己方牌手获得 40 点治疗'],
  ['heroDamage', 160, '敌方牌手受到 160 点伤害'], ['alliedHeal', 160, '己方角色获得 160 点治疗'],
  ['enemyDamage', 540, '敌方角色受到 540 点伤害'], ['destroyed', 4, '见证 4 张牌被销毁'],
  ['left', 4, '见证 4 个随从退场'], ['transformed', 1, '见证 1 个随从变身'], ['deckOut', 1, '见证 1 名牌手抽空牌堆而死'],
  ['energy', 200, '消耗 200 点能量'], ['audio', 40, '使用 40 张音轨牌'], ['nonAudio', 10, '使用 10 张非音轨牌'],
]
const defaultMissionGold = { daily: 100, weekly: 150 }
export const formalMissions: readonly MissionDefinition[] = (['daily', 'weekly'] as const).flatMap(kind =>
  (kind === 'daily' ? daily : weekly).map(([metric, target, name]) => ({ id: kind + '-' + metric, kind, metric, target, name })))
const testMissions: readonly MissionDefinition[] = (['daily', 'weekly'] as const).flatMap(kind =>
  (kind === 'daily' ? ['A', 'B'] : ['A', 'B', 'C', 'D']).map(letter => ({
    id: 'test-' + kind + '-' + letter, kind, name: (kind === 'daily' ? '每日' : '每周') + '测试任务 ' + letter, test: true,
  })))
export const missionById = new Map([...formalMissions, ...testMissions].map(mission => [mission.id, mission]))
export type MissionRewards = Readonly<Partial<Record<string, number>>>
export const maxMissionReward = 1_000_000
const missionRewardsKey = 'tsod.mission-rewards'

export function validMissionRewards(value: unknown): value is MissionRewards {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.entries(value).every(([id, gold]) => {
    const mission = missionById.get(id)
    return !!mission && !mission.test && typeof gold === 'number' && Number.isInteger(gold) && gold >= 0 && gold <= maxMissionReward
  })
}

export function readMissionRewards(storage?: Pick<Storage, 'getItem'>): MissionRewards | undefined {
  try {
    const saved: unknown = JSON.parse((storage ?? localStorage).getItem(missionRewardsKey) ?? 'null')
    return validMissionRewards(saved) ? saved : undefined
  } catch { return undefined }
}

export function writeMissionRewards(rewards: MissionRewards, storage: Pick<Storage, 'setItem'> = localStorage) {
  if (!validMissionRewards(rewards)) throw new Error('任务金币奖励须为 0 至 1,000,000 的整数。')
  storage.setItem(missionRewardsKey, JSON.stringify(rewards))
}

export function missionReward(mission: MissionDefinition, rewards?: MissionRewards) {
  return mission.test ? 0 : rewards?.[mission.id] ?? defaultMissionGold[mission.kind]
}

export const missionCardTypes = { audio: 1, image: 2, cipher: 4, plugin: 8 } as const
const allCardTypes = Object.values(missionCardTypes).reduce((mask, bit) => mask | bit, 0)

const dayMs = 86_400_000
const beijingOffset = 8 * 3_600_000
const dateKey = (start: number) => new Date(start).toISOString().slice(0, 10)
export function missionPeriods(time: number) {
  const localDay = Math.floor((time + beijingOffset) / dayMs) * dayMs
  const daysSinceMonday = (new Date(localDay).getUTCDay() + 6) % 7
  return { day: dateKey(localDay), week: dateKey(localDay - daysSinceMonday * dayMs),
    nextDay: localDay + dayMs - beijingOffset }
}

export function readMissions(value: unknown): MissionState | undefined {
  if (!value || typeof value !== 'object') return
  const saved = value as Partial<MissionState>
  if (typeof saved.day !== 'string' || typeof saved.week !== 'string') return
  const missionId = (id: unknown, kind: MissionKind) =>
    typeof id === 'string' && missionById.get(id)?.kind === kind ? id : null
  const weekly = Array.isArray(saved.weekly) ? saved.weekly : []
  const progress = Object.fromEntries(Object.entries(saved.progress ?? {}).filter(([id, value]) =>
    missionById.has(id) && Number.isSafeInteger(value) && value > 0))
  return { day: saved.day, week: saved.week, daily: missionId(saved.daily, 'daily'),
    weekly: [missionId(weekly[0], 'weekly'), missionId(weekly[1], 'weekly'), missionId(weekly[2], 'weekly')],
    replaced: saved.replaced === true, progress }
}

export function currentMissions(saved: MissionState | undefined, time: number, offset = 0): MissionState {
  const { day, week } = missionPeriods(time)
  const sameDay = saved?.day === day
  const sameWeek = saved?.week === week
  const dayIndex = Math.floor((time + beijingOffset) / dayMs)
  const weekIndex = Math.floor((dayIndex + 3) / 7)
  // Stable across reloads and across tabs before the first save of a period.
  const choose = (kind: MissionKind, index: number) => {
    const pool = formalMissions.filter(mission => mission.kind === kind)
    return pool[((index % pool.length) + pool.length) % pool.length]?.id ?? null
  }
  return { day, week, daily: sameDay ? saved.daily : choose('daily', dayIndex + offset),
    weekly: sameWeek ? saved.weekly : [choose('weekly', weekIndex + offset), choose('weekly', weekIndex + offset + 5), choose('weekly', weekIndex + offset + 10)],
    replaced: sameDay && saved.replaced,
    progress: Object.fromEntries(Object.entries(saved?.progress ?? {}).filter(([id]) =>
      missionById.get(id)?.kind === 'daily' ? sameDay : sameWeek)) }
}

export function missionProgress(state: MissionState, mission: MissionDefinition) {
  const value = state.progress[mission.id] ?? 0
  return mission.metric === 'types' ? Math.min(mission.target, Object.values(missionCardTypes).filter(bit => (value & bit) !== 0).length) : value
}

export function applyMissionActivity(state: MissionState, activity: MissionActivity, rewards?: MissionRewards) {
  const progress = { ...state.progress }
  let gold = 0
  for (const id of new Set([state.daily, ...state.weekly])) {
    const mission = id && missionById.get(id)
    if (!mission || mission.test || missionProgress(state, mission) >= mission.target) continue
    const old = progress[mission.id] ?? 0
    const gained = activity[mission.metric]
    if (!gained) continue
    progress[mission.id] = mission.metric === 'types' ? (old | gained) & allCardTypes : Math.min(mission.target, old + gained)
    if (missionProgress({ ...state, progress }, mission) >= mission.target) gold += missionReward(mission, rewards)
  }
  return { missions: { ...state, progress }, gold }
}

export function replacementOptions(state: MissionState, id: string | null) {
  const active = [state.daily, ...state.weekly]
  const existing = id && active.includes(id) && missionById.get(id)
  if (!existing || state.replaced) return []
  if (!existing.test && missionProgress(state, existing) >= existing.target) return []
  return (existing.test ? testMissions : formalMissions).filter(item => item.kind === existing.kind && !active.includes(item.id) &&
    (item.test || missionProgress(state, item) < item.target))
}

export function replaceMission(state: MissionState, id: string, random = Math.random): MissionState {
  if (state.replaced) throw new Error('今日的任务替换次数已用完。')
  const options = replacementOptions(state, id)
  if (!options.length) throw new Error('该任务当前无法替换。')
  const replacement = options[Math.floor(random() * options.length)].id
  const progress = { ...state.progress }
  delete progress[id]
  if (state.daily === id) return { ...state, daily: replacement, replaced: true, progress }
  const weekly: MissionState['weekly'] = [...state.weekly]
  weekly[weekly.indexOf(id)] = replacement
  return { ...state, weekly, replaced: true, progress }
}

export function grantMission(state: MissionState, id: string): MissionState {
  const mission = missionById.get(id)
  if (!mission) throw new Error('找不到选定的任务。')
  if (mission.kind === 'daily') {
    if (state.daily) throw new Error('请先清空每日任务位置。')
    return { ...state, daily: id }
  }
  const index = state.weekly.indexOf(null)
  if (index < 0 || state.weekly.includes(id)) throw new Error('每周任务位置已满或已拥有该任务。')
  const weekly: MissionState['weekly'] = [...state.weekly]
  weekly[index] = id
  return { ...state, weekly }
}

export function removeMission(state: MissionState, id: string): MissionState {
  if (state.daily === id) return { ...state, daily: null }
  const weekly: MissionState['weekly'] = [...state.weekly]
  const index = weekly.indexOf(id)
  if (index < 0) throw new Error('当前没有该任务。')
  weekly[index] = null
  return { ...state, weekly }
}

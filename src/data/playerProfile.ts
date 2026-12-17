import { emptyRank, recordMatchStats, type MatchOutcome, type RankStats } from './rank'
import { readAudioPreferences, type AudioPreferences } from './audioPreferences'
import { queueModeName } from './onlineProtocol'

export const profileModes = ['casual', 'ranked', 'plaza', 'activity', 'arena', 'ai'] as const
export type ProfileMode = typeof profileModes[number]
export const profileModeName: Record<ProfileMode, string> = { ...queueModeName, plaza: '广场', ai: '训练模式' }
export type MatchFormat = '1v1' | '2v2'
export type PersonalMatch = { id: string; time: number; outcome: MatchOutcome; mode: ProfileMode | 'local-ai' | 'local-duel' | 'online' | 'online-ai'; format?: MatchFormat; durationMs?: number; goldAwarded?: number }
export type Achievement = { id: string; name: string }
type ModeRecord = { stats: RankStats; recent: PersonalMatch[]; totalBattleMs: number }
type ModeFormats = Partial<Record<MatchFormat, ModeRecord>> & { unclassified?: { played: number; totalBattleMs: number } }
export type PlayerProfile = { nickname: string; recent: PersonalMatch[]; achievements: Achievement[];
  onboarding?: 'nickname' | 'tutorial-choice' | 'complete'; totalBattleMs: number; audio?: AudioPreferences; avatarSkin?: string;
  byMode?: Partial<Record<ProfileMode, ModeRecord>>; byFormat?: Partial<Record<ProfileMode, ModeFormats>> }
export const defaultProfile: PlayerProfile = { nickname: '本地玩家', recent: [], achievements: [], totalBattleMs: 0 }
export const nicknameLimit = 24
const validDuration = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

export function formatBattleDuration(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1000)
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds % 3600 / 60)
  return (hours ? hours + ' 小时 ' : '') + (hours || minutes ? minutes + ' 分 ' : '') + seconds % 60 + ' 秒'
}

export function onboardingStep(profile?: PlayerProfile) {
  if (profile?.onboarding === 'complete') return
  if (profile?.onboarding === 'tutorial-choice') return 'tutorial-choice'
  if (!profile || profile.onboarding === 'nickname' || profile.nickname === defaultProfile.nickname) return 'nickname'
}

export function readPlayerProfile(value: unknown): PlayerProfile {
  if (!value || typeof value !== 'object') return defaultProfile
  const saved = value as Partial<PlayerProfile>
  return {
    nickname: typeof saved.nickname === 'string' && saved.nickname.trim()
      ? saved.nickname.trim().slice(0, nicknameLimit) : defaultProfile.nickname,
    recent: Array.isArray(saved.recent) ? saved.recent.filter(match => typeof match?.id === 'string' &&
      Number.isFinite(match.time) && Math.abs(match.time) <= 8.64e15 &&
      (match.mode === 'local-ai' || match.mode === 'local-duel' || match.mode === 'online' || match.mode === 'online-ai' ||
        profileModes.includes(match.mode as ProfileMode)) &&
      (match.outcome === 'win' || match.outcome === 'draw' || match.outcome === 'loss')).slice(0, 10)
      .map(({ durationMs, ...match }) => validDuration(durationMs) ? { ...match, durationMs } : match) : [],
    achievements: Array.isArray(saved.achievements) ? saved.achievements.filter(item =>
      typeof item?.id === 'string' && typeof item.name === 'string' && item.name.trim()) : [],
    totalBattleMs: validDuration(saved.totalBattleMs) ? saved.totalBattleMs : 0,
    ...(saved.audio && { audio: readAudioPreferences(saved.audio) }),
    ...(typeof saved.avatarSkin === 'string' && { avatarSkin: saved.avatarSkin }),
    ...((saved.onboarding === 'nickname' || saved.onboarding === 'tutorial-choice' || saved.onboarding === 'complete') && { onboarding: saved.onboarding }),
  }
}

export function recordPersonalMatch(profile: PlayerProfile, match: PersonalMatch): PlayerProfile {
  const previous = profile.totalBattleMs ?? 0
  return { ...profile, recent: [match, ...profile.recent].slice(0, 10),
    totalBattleMs: Math.min(Number.MAX_SAFE_INTEGER, previous + (match.durationMs ?? 0)) }
}

export function recordModeMatch(profile: PlayerProfile, mode: ProfileMode, match: PersonalMatch, ranked: RankStats) {
  const previous = profile.byMode?.[mode]
  const baseline = mode === 'ranked' ? ranked : previous?.stats ?? emptyRank
  return { ...profile, byMode: { ...profile.byMode, [mode]: {
    stats: recordMatchStats(baseline, match.outcome),
    recent: [match, ...(previous?.recent ?? [])].slice(0, 10),
    totalBattleMs: Math.min(Number.MAX_SAFE_INTEGER, (previous?.totalBattleMs ?? 0) + (match.durationMs ?? 0)),
  } } }
}

const formatOf = (match: PersonalMatch): MatchFormat => match.format ?? (match.id.startsWith('online-team-') ? '2v2' : '1v1')

function appendFormat(formats: ModeFormats, match: PersonalMatch): ModeFormats {
  const format = formatOf(match)
  const previous = formats[format]
  return { ...formats, [format]: {
    stats: recordMatchStats(previous?.stats ?? emptyRank, match.outcome),
    recent: [match, ...(previous?.recent ?? [])].slice(0, 10),
    totalBattleMs: Math.min(Number.MAX_SAFE_INTEGER, (previous?.totalBattleMs ?? 0) + (match.durationMs ?? 0)),
  } }
}

export function profileMatchFormats(profile: PlayerProfile, mode: ProfileMode): ModeFormats {
  const saved = profile.byFormat?.[mode]
  if (saved) return saved
  const aggregate = profile.byMode?.[mode]
  const recent = aggregate?.recent ?? profile.recent.filter(match => match.mode === (mode === 'ai' ? 'online-ai' : mode))
  const formats = [...recent].reverse().reduce(appendFormat, {})
  const unclassified = { played: Math.max(0, (aggregate?.stats.played ?? 0) - recent.length),
    totalBattleMs: Math.max(0, (aggregate?.totalBattleMs ?? 0) - recent.reduce((sum, match) => sum + (match.durationMs ?? 0), 0)) }
  return unclassified.played || unclassified.totalBattleMs ? { ...formats, unclassified } : formats
}

export function recordFormatMatch(profile: PlayerProfile, mode: ProfileMode, match: PersonalMatch): PlayerProfile {
  return { ...profile, byFormat: { ...profile.byFormat, [mode]: appendFormat(profileMatchFormats(profile, mode), match) } }
}

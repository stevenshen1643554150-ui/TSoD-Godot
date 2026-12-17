export const trainingCardStatSources = ['training-heavy', 'training-medium', 'training-light'] as const
export const onlineCardStatModes = {
  ranked: { pvp: 'ranked-human' },
  casual: { pvp: 'casual-human', pve: 'casual-ai' },
  arena: { pvp: 'arena-human', pve: 'arena-ai' },
  activity: { pvp: 'activity-human', pve: 'activity-ai' },
  'plaza-classic': { pvp: 'plaza-human', pve: 'plaza-ai', bots: 'plaza-bots' },
  'plaza-arena': { pvp: 'plaza-arena-human', pve: 'plaza-arena-ai', bots: 'plaza-arena-bots' },
  'plaza-activity': { pvp: 'plaza-activity-human', pve: 'plaza-activity-ai', bots: 'plaza-activity-bots' },
} as const
export type OnlineCardStatMode = keyof typeof onlineCardStatModes
type SourceForMode<Mode extends OnlineCardStatMode> = typeof onlineCardStatModes[Mode][keyof typeof onlineCardStatModes[Mode]]
export type OnlineCardStatSource = { [Mode in OnlineCardStatMode]: SourceForMode<Mode> }[OnlineCardStatMode]
export type CardStatSource = typeof trainingCardStatSources[number] | OnlineCardStatSource

export type CardMatchSample = {
  seats: { won: boolean; included: string[]; played: [id: string, round: number][] }[]
}

export type CardStatRow = {
  seats: number
  included: number
  includedWins: number
  played: number
  playedWins: number
  firstRoundSum: number
}

export type CardStatistics = Partial<Record<CardStatSource, { seats: number; cards: Record<string, CardStatRow> }>>

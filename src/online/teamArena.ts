import type { ArenaMove } from '../data/onlineProtocol'
import type { DeckList } from '../engine/deck'
import type { DuelPlayerId, PlayerId } from '../engine/events'
import { teamOf, teamSeats, teammateOf } from '../engine/teamBattle'
import { advanceArenaDraft, arenaFinished, arenaView, createArenaDraft, draftMove, type ArenaDraft } from './arena'

type LaneDrafts = readonly [ArenaDraft, ArenaDraft]
const laneOf = (seat: PlayerId) => seat === 'p1' || seat === 'p2' ? 0 : 1
const draftSeatOf = (seat: PlayerId): DuelPlayerId => teamOf(seat) === 'A' ? 'p1' : 'p2'

export function createTeamArena(seed: () => number, now: number, draftMs: number, prohibited?: readonly string[]): LaneDrafts {
  return [createArenaDraft(seed(), now, draftMs, prohibited), createArenaDraft(seed(), now, draftMs, prohibited)]
}

export function teamArenaView(drafts: LaneDrafts, seat: PlayerId, now: number) {
  const ally = teammateOf(seat)
  const allyDraft = drafts[laneOf(ally)]
  const id = draftSeatOf(ally)
  return {
    view: arenaView(drafts[laneOf(seat)], draftSeatOf(seat), now),
    lanesReady: drafts.map(arenaFinished),
    seat: draftSeatOf(seat),
    teammate: { units: allyDraft.lineup[id] ?? allyDraft.units[id], cards: allyDraft.cards[id] },
  }
}

export function teamArenaSpectatorUnits(drafts: LaneDrafts, seat: PlayerId) {
  return [...drafts[laneOf(seat)].units[draftSeatOf(seat)]]
}

export function moveInTeamArena(drafts: LaneDrafts, seat: PlayerId, move: ArenaMove, now: number, draftMs: number) {
  return draftMove(drafts[laneOf(seat)], draftSeatOf(seat), move, now, draftMs)
}

export function advanceTeamArena(drafts: LaneDrafts, now: number, draftMs: number, allComputer = false) {
  let moved = false
  for (const draft of drafts) {
    if (advanceArenaDraft(draft, now, draftMs, allComputer ? 'both' : undefined, allComputer)) moved = true
  }
  return moved
}

export function teamArenaDecks(drafts: LaneDrafts): Record<PlayerId, DeckList> | undefined {
  if (!drafts.every(arenaFinished)) return
  const entries = teamSeats.map(seat => {
    const draft = drafts[laneOf(seat)]
    const id = draftSeatOf(seat)
    return [seat, { units: draft.lineup[id] ?? draft.units[id], cards: draft.cards[id] }]
  })
  return Object.fromEntries(entries) as Record<PlayerId, DeckList>
}

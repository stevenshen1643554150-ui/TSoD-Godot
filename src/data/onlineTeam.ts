import type { Action, GameState } from '../engine/model'
import type { DuelPlayerId, PlayerId } from '../engine/events'
import type { PresentationStep } from '../ui/presentation/records'
import type { ArenaDraftView, ArenaMove, ArenaSpectatorDraft, RoomIdentity, SpectatorOpeningView } from './onlineProtocol'

export const teamModes = ['ai', 'casual', 'ranked', 'arena', 'activity'] as const
export type TeamMode = typeof teamModes[number]
export type TeamInvitation = { party: string; from: string; fromName?: string; mode: TeamMode; at: number }

export type TeamRequest =
  | { command: 'team-status' | 'team-leave' | 'team-cancel-queue' }
  | { command: 'team-create'; mode: TeamMode }
  | { command: 'team-invite'; friend: string }
  | { command: 'team-join'; party: string }
  | { command: 'team-ready'; deckId?: string; identity?: RoomIdentity }
  | { command: 'team-start'; deckId?: string; identity?: RoomIdentity; aiPartner?: true; allowComputer?: true }
  | { command: 'team-draft'; room: string; move: ArenaMove }
  | { command: 'team-act'; room: string; revision: number; action: Action }
  | { command: 'team-poll'; room: string; revision: number }
  | { command: 'team-watch'; room: string; revision: number }
  | { command: 'team-result'; room: string }
  | { command: 'team-replay' | 'team-watch-replay'; room: string }

export type TeamLobbyView = {
  invitations: TeamInvitation[]
  serverTime?: number
  party?: { id: string; mode: TeamMode; host: string; members: { username: string; ready: boolean }[]; joinedAt?: number }
  room?: string
}

export type TeamRoomView = {
  seat: PlayerId
  mode: TeamMode
  revision: number
  deadline?: number
  introUntil: number
  serverTime: number
  names: Record<PlayerId, string>
  skins: Record<PlayerId, string>
  controllers: Record<PlayerId, 'human' | 'ai'>
  spectator?: true
  spectatorNames?: readonly string[]
  spectatorOpening?: SpectatorOpeningView
  spectatorVisibility?: 'full'
  spectatorOpeningVisibility?: 'full'
  spectatorDraft?: ArenaSpectatorDraft
  actingSeat?: PlayerId
  actions: Action[]
  game?: GameState
  steps: PresentationStep[]
  draft?: { view: ArenaDraftView; seat: DuelPlayerId; names: Record<DuelPlayerId, string>; lanesReady: boolean[];
    teammate: { units: string[]; cards: string[] } }
}

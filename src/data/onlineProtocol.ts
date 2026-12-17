import type { DeckList } from '../engine/deck'
import type { TutorialMilestone } from './tutorial'
import type { TutorialStage } from './tutorialCourse'
import type { AiAdvice } from '../engine/ai'
import type { ChallengeReward } from './challengeRewards'
import type { Challenge } from './challenges'
import type { DuelPlayerId, PlayerId, SeatMap } from '../engine/events'
import type { Action, Card, GameState } from '../engine/model'
import type { PresentationStep } from '../ui/presentation/records'
import type { RatingResult } from './rank'
import type { PlazaActor, PlazaArea, PlazaEntrance, PlazaPoint, PlazaTableGame, PlazaTableMode } from './plazaLayout'
import type { FourSymbolAction } from './fourSymbols'
import type { BluffAction } from './bluffCards'
import type { HarborAction } from './harborSignals'
import type { RoundTableAction, RoundTableSetup } from './roundTable'
import type { PlayerTitle } from './playerTitles'
import type { PositionForecast } from '../engine/positionForecast'
import type { FrameId } from './playerCosmetics'

export type RoomIdentity = { name: string; skin: string; deck: DeckList; tier: number }
export type RoomTicket = { room: string; token: string; seat: DuelPlayerId }
export const queueModes = ['casual', 'ranked', 'activity', 'arena'] as const
export type QueueMode = typeof queueModes[number]
export const queueModeName: Record<QueueMode, string> = { casual: '匹配', ranked: '排位', activity: '活动', arena: '传统' }
export const casualComputerWaitMs = 10_000
export const matchIntroMs = 5_000
export type TrainingTurnOrder = 'first' | 'second'
export type ActiveOnlineQueue = { mode: QueueMode; joinedAt: number; serverTime: number; allowComputer?: true }
export type OnlineMode = QueueMode | 'plaza' | 'ai' | 'tutorial' | 'challenge'
export type SpectatorVisibility = 'full' | 'player' | 'public'
export type FriendMatch = { room: string; mode: OnlineMode; seat: PlayerId; table?: number; needsWager?: boolean; opponent: boolean; team?: true }
export type FriendWatchView = { room: string; view: RoomView } | { waiting: 'match' | 'wager' }
export type TeamFriendWatchView = { room: string; view: import('./onlineTeam').TeamRoomView; team: true }
  | Extract<FriendWatchView, { waiting: string }>
export type OnlineFriend = { username: string; name: string; skin: string; avatarFrame?: FrameId } & (
  { relation: 'friend'; online: boolean; match?: FriendMatch } |
  { relation: 'incoming' | 'outgoing'; online?: never; match?: never }
)
export type FriendRequestNotice = { username: string; name: string; at: number; kind?: 'accepted' }
export type OnlineTurn = 'opening' | 'your-turn' | 'opponent-turn'
export type OnlineCountdown = { deadline: number; serverTime: number }
export type QueueOpponentStats = { rank: number | null; winRate: number | null; title?: PlayerTitle; avatarFrame?: FrameId }
export type OnlinePlayerProfileTarget = { actorId: string } | { friend: string }
export type OnlinePlayerProfile = QueueOpponentStats & {
  username: string; name: string; skin: string; online: boolean; relation: OnlineFriend['relation'] | null
}
export type QueueMatchPlayer = QueueOpponentStats & { name: string; skin: string; computer?: true }
export type MatchIntroContext = { source: 'queue'; mode: QueueMode } | { source: 'plaza'; tableName: string } |
  { source: 'challenge'; kind: Challenge['kind']; title: string }
export type MatchIntro = OnlineCountdown & MatchIntroContext & { self: QueueMatchPlayer;
  opponent: QueueMatchPlayer; first: boolean; spectator?: true }
export type ActiveOnlineMatch = { ticket: RoomTicket; turn?: OnlineTurn; mode?: OnlineMode; countdown?: OnlineCountdown;
  awaitingChoice?: boolean; returnToPlaza?: boolean; queueMatched?: true; matchIntro?: MatchIntro }
export function onlineTurn(game: GameState, seat: PlayerId): OnlineTurn {
  if (game.opening) return 'opening'
  return (game.pendingTurnStart?.playerId ?? game.active) === seat ? 'your-turn' : 'opponent-turn'
}
export type PlazaWager = { side: DuelPlayerId; amount: number }
export type PlazaNotice = { room: string; payout: number; outcome: 'win' | 'loss' | 'refund' | 'tip'; at?: number; reason?: 'hot-patch' }
export type PlazaTable = PlazaPoint & { id: number; playing: boolean; ai?: boolean; team?: boolean; teamRoom?: string; mode?: PlazaTableMode; game?: PlazaTableGame; gamePlayers?: number; locked?: boolean; seats: Partial<Record<PlayerId,
  { name: string; skin?: string; ready: boolean; arriving?: boolean; ai?: boolean; guestId?: string; guestDeckId?: string; actorId?: string
    spontaneous?: true; waitingForPlayer?: true }>>
  match?: { room: string; open: boolean; secondsToClose?: number; own?: PlazaWager; totals: SeatMap<number>; round: number
    tipPercent?: number
    players?: SeatMap<{ hp: number; deck: number }> }
  gameSeats?: (null | { name: string; skin: string; arriving?: boolean; actorId?: string })[]
  gameCapacity?: number
  canRejoinGame?: boolean
}
export type ActivePlazaGame = { table: number; game?: PlazaTableGame; round: number; yourTurn: boolean; finished: boolean }
export type PlazaView = { tables: PlazaTable[]; actors: PlazaActor[]; self?: string; serverTime: number
  selfActor?: string
  onlinePlayers?: number
  plazaPlayers?: number
  entrances: Record<PlazaEntrance, PlazaPoint>
  returnedToTable?: number
  ownGameTable?: number
  activeGame?: ActivePlazaGame
  watchApproach?: { room: string; ready: boolean }
  own?: { table: number; seat: PlayerId; ticket?: RoomTicket } }
export type MatchQueueView = { count: number; queued: boolean; queue?: ActiveOnlineQueue; ticket?: RoomTicket; matchIntro?: MatchIntro }
export type OnlineFrame = {
  revision: number; game: GameState; steps: PresentationStep[]; decision: DuelPlayerId
  spectatorOpening?: SpectatorOpeningView
  positionForecast?: PositionForecast
  cipher?: { cause: string; target: string; targetsByOption?: Record<string, string> }
  waitingForOpponentCipher?: true
  challengeReward?: ChallengeReward
  tutorialAdvice?: AiAdvice[]
  tutorialProgress?: TutorialMilestone[]
  tutorialCursor?: number
}
export type MatchIncident = { compensation?: number; settled: boolean }
export type RoomView = {
  acceptedAction?: string
  handledMs?: number
  names: SeatMap<string>; skins: SeatMap<string>; revision: number
  titles?: Partial<Record<PlayerId, PlayerTitle>>
  avatarFrames?: Partial<Record<PlayerId, FrameId>>
  mode?: OnlineMode
  plazaMode?: PlazaTableMode
  returnToPlaza?: boolean
  spectatorSeat?: PlayerId
  spectatorVisibility?: SpectatorVisibility
  spectatorNames?: string[]
  spectatorClone?: { bodyTable?: number; returned?: true }
  fullReplay?: { approved: boolean; available: boolean }
  frame?: OnlineFrame; deadline?: number; waitingForPlayback: boolean; serverTime: number
  remainingMs: number
  cipherRemainingMs?: number
  inspectionClock?: { remainingMs: number; limitMs: number }
  disconnect?: { seats: PlayerId[]; deadline: number; serverTime: number }
  mutedCipherIds?: readonly string[]
  computer?: boolean
  computerSeats?: readonly PlayerId[]
  tutorial?: boolean
  tutorialStage?: TutorialStage
  tutorialCleared?: boolean
  tutorialSaving?: boolean
  tutorialReward?: ChallengeReward
  challenge?: boolean
  challengeId?: string
  draft?: ArenaDraftView
  spectatorDraft?: ArenaSpectatorDraft
  drafting?: boolean
  draftResult?: ArenaDraftResult
  settlingDraft?: true
  ratingResult?: RatingResult
  matchGold?: number
  coachAdvice?: AiAdvice[]
  incident?: MatchIncident
  matchIntro?: MatchIntro
}
export type ArenaMove = { kind: 'ban' | 'pick' | 'card'; step: number; id: string } | { kind: 'order'; units: string[] }
export type ArenaSpectatorDraft = { seat: PlayerId; name: string; units: readonly string[] }[]
export type SpectatorOpeningView = Partial<Record<PlayerId, {
  confirmed: boolean
  groups: { size: number; cards?: readonly Card[]; selected?: true }[]
}>>
export type ArenaDraftResult = { winner: DuelPlayerId | null; forfeits: DuelPlayerId[]; reason: 'surrender' | 'disconnect' }
export type ArenaDraftView = { packs: string[]; pool: string[]; banned: string[]; units: SeatMap<string[]>;
  step: number; action: 'ban' | 'pick' | 'card'; actor?: PlayerId; deadline?: number; serverTime: number; revealUntil: number;
  unitStep?: { total: 1 | 2; completed: number };
  cards: string[]; offers: string[]; opponentCount: number }
export type RoomRequest =
  | { command: 'poll'; ticket: RoomTicket; revision: number; coach?: boolean; catchUp?: boolean; promptComputer?: true }
  | { command: 'ready'; ticket: RoomTicket; revision: number }
  | { command: 'present'; ticket: RoomTicket; revision: number }
  | { command: 'away'; ticket: RoomTicket; revision: number }
  | { command: 'match-status' }
  | { command: 'act'; ticket: RoomTicket; revision: number; action: Action; actionId?: string; catchUp?: boolean }
  | { command: 'replay'; ticket: RoomTicket }
  | { command: 'full-replay'; ticket: RoomTicket }
  | { command: 'share-full-replay'; ticket: RoomTicket; approved: boolean }
  | { command: 'plaza' }
  | { command: 'plaza-leave' }
  | { command: 'plaza-portal'; mode: QueueMode }
  | { command: 'plaza-move'; point: PlazaPoint }
  | { command: 'plaza-area'; area: PlazaArea }
  | { command: 'plaza-approach-table'; table: number }
  | PlazaGameRequest
  | { command: 'plaza-invite'; actorId?: string }
  | { command: 'plaza-cancel-invite' }
  | { command: 'plaza-change-guest-deck'; guestId: string; deckId: string; deck?: DeckList }
  | { command: 'sit'; table: number; seat: PlayerId; name: string }
  | { command: 'stand' | 'unprepare' }
  | { command: 'prepare'; identity: RoomIdentity }
  | { command: 'queue-status' | 'dequeue'; mode?: QueueMode }
  | { command: 'enqueue'; identity: RoomIdentity; mode?: QueueMode; allowComputer?: boolean }
  | { command: 'arena-move'; ticket: RoomTicket; move: ArenaMove }
  | { command: 'start-activity'; identity: RoomIdentity; opponent: RoomIdentity }
  | { command: 'start-arena-ai'; identity: RoomIdentity }
  | { command: 'start-ai'; identity: RoomIdentity; opponent: RoomIdentity; turnOrder?: TrainingTurnOrder }
  | { command: 'start-tutorial'; name: string; stage?: TutorialStage }
  | { command: 'challenges' }
  | { command: 'start-challenge'; id: string; name: string; identity?: RoomIdentity }
  | { command: 'reset-challenge'; ticket: RoomTicket; revision: number }
  | { command: 'leave-challenge'; ticket: RoomTicket }
  | { command: 'ai-status' }
  | { command: 'leave-ai'; ticket: RoomTicket }
  | { command: 'bet'; room: string; side: DuelPlayerId; amount: number }
  | { command: 'watch'; room: string; revision: number; catchUp?: boolean }
  | { command: 'plaza-approach-watch'; room: string }
  | { command: 'plaza-watch-return'; room: string }
  | { command: 'watch-replay'; room: string }

export type PlazaGameRequest =
  | { command: 'plaza-game'; table: number; operation: 'join' | 'reclaim' | 'poll' | 'leave' | 'away' | 'resume' | 'surrender' | 'start' |
    'watch' | 'watch-poll' | 'leave-watch' }
  | { command: 'plaza-game'; table: number; operation: 'invite'; actorId?: string }
  | { command: 'plaza-game'; table: number; operation: 'dismiss'; seat: number }
  | { command: 'plaza-game'; table: number; operation: 'round-table-setup'; setup: RoundTableSetup }
  | { command: 'plaza-game'; table: number; operation: 'act'; revision: number; action: FourSymbolAction | BluffAction | HarborAction | RoundTableAction }


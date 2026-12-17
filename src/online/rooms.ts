import { battleCatalog, sampleDeck } from '../data/collection'
import { casualComputerWaitMs, onlineTurn, matchIntroMs, queueModes } from '../data/onlineProtocol'
import type { ActiveOnlineMatch, ActiveOnlineQueue, ArenaDraftResult, FriendMatch, FriendWatchView, MatchQueueView, OnlineFrame, OnlineMode, PlazaNotice, PlazaView, PlazaWager, MatchIntro, MatchIntroContext, QueueMode, QueueOpponentStats, RoomIdentity, RoomRequest, RoomTicket, RoomView } from '../data/onlineProtocol'
import { teamSeats } from '../engine/teamBattle'
import { createTeamRoomService } from './teamRooms'
import type { TeamLobbyView, TeamRequest, TeamRoomView } from '../data/onlineTeam'
import { buildReplay, type MatchReplay, type ReplayTape } from '../data/matchReplay'
import type { EventChainReport } from '../data/bugReports'
import { onlineCardStatModes, type CardMatchSample, type OnlineCardStatSource } from '../data/cardStatistics'
import { defaultPlayerSkin, publishedPlayerSkins, registeredPlayerSkin } from '../data/playerSkins'
import { publishedContent, publishedMatchRewards } from '../data/publishedContent'
import { eligibleMatchGold, isVoluntarySurrender, normalizeMatchRewards, voluntarySurrender, type MatchRewardMode } from '../data/matchRewards'
import type { MatchStatisticMode, MatchStatisticSample, MatchStatisticType } from '../data/onlineMatchStatistics'
import { defaultGameHallWalkers, defaultPlazaDwell, defaultPlazaEntrances, defaultPlazaLayout, gameHallEntrance, gameHallExit, plazaGuestDeckPrice, plazaPoint, plazaSeatPosition, plazaTableApproach, plazaTableName, validPlazaLayout, type PlazaLayout, type PlazaPoint, type PlazaVisitor } from '../data/plazaLayout'
import { publishedExampleDecks } from '../data/exampleDecks'
import type { SavedDeck } from '../data/localDecks'
import type { PlayerSkinRegistry } from '../data/playerSkins'
import { plazaBetMs, plazaStepMs } from '../data/plaza'
import { plazaWagerPayouts } from './plazaWagers'
import { defaultActivity, validActivity, type ActivityConfig } from '../data/activity'
import type { ChallengeReward } from '../data/challengeRewards'
import { newCardPlaySegment } from '../data/economy'
import { bannedDeckCards, publishedRestrictions, type ContentRestrictions } from '../data/contentRestrictions'
import { challengeLevels, challengeOpponentSkin, clearedChallenge, isPuzzle, startChallenge, validateChallengePages, validateChallenges,
  visibleChallengeMap, type Challenge, type ChallengeMapView } from '../data/challenges'
import { tutorialProgress } from '../data/tutorial'
import { clearedTutorialStage, createTutorialStage, isGuidedTutorial, isTutorialStage, readTutorialStage, tutorialCourseAllows, tutorialCourseCursor,
  tutorialCourseDecks, tutorialOpponent, type TutorialStage } from '../data/tutorialCourse'
import { nicknameLimit } from '../data/playerProfile'
import type { PlayerTitle } from '../data/playerTitles'
import type { FrameId } from '../data/playerCosmetics'
import { noteForecast, type ForecastMilestones } from '../data/forecastMilestones'
import { forecastPosition } from '../engine/positionForecast'
import { emptyRating, rankOf, ratingSnapshot, type RatingResult, type RatingSnapshot } from '../data/rank'
import { chooseMatchAiAction } from '../engine/matchAi'
import { decisionOwner, explainAiActions, type AiAdvice } from '../engine/ai'
import { createLiveAiSearchWindow } from '../engine/aiTurnSearch'
import { aiDeckSignature, createAiExperience } from '../engine/aiExperience'
import { collectCardMatch } from '../engine/cardStatistics'
declare const __TSOD_AI_EXPERIENCE__: unknown
import { deckErrors } from '../engine/deck'
import { act, createOpeningMatch } from '../engine/game'
import { openingFirstSeat } from '../engine/setup'
import { controlledSide, lanes, roundNumber, type Action, type GameState } from '../engine/model'
import { continuesInspection, declineCipherOption, isWaitingOnOpponentCipher, timedTurnView, timeoutViewOption } from '../engine/view'
import { isDuelPlayerId, type DuelPlayerId, type GameEvent, type PlayerId, type SeatMap } from '../engine/events'
import { cipherPrompt } from '../ui/battleVisibility'
import { createPresentationRecorder, type PresentationStep } from '../ui/presentation/records'
import { defaultTurnTimes, rewindTurnTime, timeForTurn } from '../ui/turnClock'
import { aiPlayerName } from '../ui/playerSkins'
import { projectOnlineGame, projectOnlineSteps, projectSpectatorGame, projectSpectatorOpening, projectSpectatorSteps } from './projection'
import { incidentCompensation, selectActivityOpponent, selectExampleOpponent, validatePublishedContent as validateAccountContent } from './accountData'
import { advanceArenaDraft, arenaFinished, arenaView, createArenaDraft, draftMove, type ArenaDraft } from './arena'
import { createPlazaPresence, plazaAiSeatAfterGame } from './plazaPresence'
import { createPlazaGames, type PlazaGameView } from './plazaGames'
import { collectMatchCombatStatistics } from './matchStatistics'
import { availableBotDecks, availableBotSkins, buildPlazaGuests, orderPlazaGuests, type PlazaQueueEntry } from '../data/plazaQueue'
import { recentPercentile, unlimitedServer, type MatchLoad, type ServerLimits } from '../data/serverLoad'
export { eligibleActivityResult } from '../data/activity'
export { awardIncidentCompensation, dismissIncidentNotice, hasAcceptedOnlineTest, recordOnlineTutorialCompletion, settleHotPatchAccount } from './accountData'
export { accountView, administerOnlineAccount, changeAccount, cleanOnlineMatchHistory, newOnlineAccount, onlinePlayerName, queueOpponentStats, selectRoomIdentity, selectExampleOpponent,
  selectActivityOpponent, selectArenaIdentity, recordOnlineResult, recordOnlineChallengeClear, recordOnlineChallengePlay, ratingForAccount,
  placePlazaWager, settlePlazaWager, chargePlazaGuestDeck, collectOnlineArcade, onlineArcadeDeadline, missionActivity, onlineProfileAvatar, AccountDataError } from './accountData'

declare const __TSOD_RELEASE_CHALLENGES__: unknown
declare const __TSOD_RELEASE_CHALLENGE_PAGES__: unknown
const configuredChallenges = typeof __TSOD_RELEASE_CHALLENGES__ === 'undefined' ? [] : __TSOD_RELEASE_CHALLENGES__
const configuredChallengePages = typeof __TSOD_RELEASE_CHALLENGE_PAGES__ === 'undefined' ? undefined : __TSOD_RELEASE_CHALLENGE_PAGES__
export function validatePublishedContent() {
  validateAccountContent()
  if (publishedContent?.activity && !validActivity(publishedContent.activity)) throw new RoomError('活动配置无效。')
  if (publishedContent?.arenaTrainingOpen !== undefined && typeof publishedContent.arenaTrainingOpen !== 'boolean') throw new RoomError('传统人机开关有误。')
  if (publishedContent?.matchRewards !== undefined && !normalizeMatchRewards(publishedContent.matchRewards)) throw new RoomError('对局金币奖励配置无效。')
  if (publishedContent?.activity?.open) selectActivityOpponent()
  if (publishedContent?.plaza !== undefined && !validPlazaLayout(publishedContent.plaza)) throw new RoomError('广场布局无效。')
  validateChallenges(configuredChallenges, battleCatalog, validateChallengePages(configuredChallengePages))
}

type Seat = { token: string; identity: RoomIdentity; account?: string; title?: PlayerTitle; avatarFrame?: FrameId; returnedToPlaza?: true; portalOrigin?: PlazaPoint }
type PlazaBody = { room: string; table?: number; point: PlazaPoint }
type SpectatorAudience = PlayerId | 'full' | 'public'
type RoomSettlement = Partial<Record<PlayerId, RatingResult>> & { matchGold?: Partial<Record<PlayerId, number>> }
type Room = {
  code: string
  kind: OnlineMode
  seats: Partial<Record<PlayerId, Seat>>; game?: GameState; revision: number; updatedAt: number
  awaySeats: Set<PlayerId>
  newCardTime?: Partial<Record<PlayerId, { since?: number; elapsed: number; acted: boolean }>>
  forecasts?: SeatMap<ForecastMilestones>
  acceptedActions?: Partial<Record<PlayerId, Set<string>>>
  ratingSnapshots?: SeatMap<RatingSnapshot>
  ratingResults?: Partial<Record<PlayerId, RatingResult>>
  matchGold?: Partial<Record<PlayerId, number>>
  finishedAt?: number
  incident?: { report: EventChainReport; compensation: number }
  coach?: { state: GameState; advice: AiAdvice[] }
  aiLearning?: Partial<Record<PlayerId, ReturnType<ReturnType<typeof createAiExperience>['start']>>>
  randomAiExperience?: true
  cardStats?: { source: OnlineCardStatSource; collector: ReturnType<typeof collectCardMatch> }
  matchHealthGap?: number
  frames: { revision: number; viewers: SeatMap<OnlineFrame>; spectators?: Partial<Record<SpectatorAudience, OnlineFrame>> }[]
  waitingSince?: number; deadline?: number; remaining: number; start?: number; recorded?: boolean
  cipherDeadline?: number
  viewDeadline?: number
  viewRemaining?: number
  aiAfter?: number
  wagers?: Map<string, PlazaWager>
  remainingBets?: Map<string, PlazaNotice>
  bettingDeadline?: number
  bettingClosed?: boolean
  openingRevisions?: SeatMap<number>
  recording?: ReplayTape
  challenge?: Challenge
  tutorialStage?: TutorialStage
  tutorialReward?: ChallengeReward
  challengeSeed?: number
  draft?: ArenaDraft
  draftResult?: ArenaDraftResult
  activity?: ActivityConfig
  computer?: PlayerId
  automated?: boolean
  releaseAiSteps?: number
  releaseAiRefund?: boolean
  watchedUntil?: number
  spectatorAudienceUntil?: Partial<Record<SpectatorAudience, number>>
  spectatorMainSeats?: Map<string, PlayerId>
  replayApprovals?: Set<PlayerId>
  plazaTable?: Table
  lastSeen?: Partial<Record<PlayerId, number>>
  disconnectPausedAt?: number
  disconnectedResult?: true
  queueMatched?: true
  firstSeat: PlayerId
  intro?: { context: MatchIntroContext; deadline: number; profiles: SeatMap<MatchIntro['opponent']> }
}
type TableSeat = { account?: string; name: string; skin?: string; identity?: RoomIdentity; walker?: string; overrideDeckId?: string
  arrival?: number; spontaneous?: true; waitUntil?: number }
type Table = PlazaLayout['tables'][number] & { seats: Partial<Record<PlayerId, TableSeat>>; room?: string; teamRoom?: string; nextGuestCheck?: number }
const seatsAtTable = (table: Table): readonly PlayerId[] => table.team ? teamSeats : ['p1', 'p2']

export class RoomError extends Error {}

const roomLifetime = 4 * 60 * 60 * 1000
const plazaWatchPresenceMs = 45_000
const playbackLimit = 25_000
const inactivePracticeOnRelease = 90_000
const releaseAiBatchMs = 80
const releaseAiStepLimit = 1200
const historyLimit = 12
const connectionQuietMs = 12_000
const disconnectGraceMs = 120_000
const turnLimit = (turn: number) => timeForTurn(publishedContent?.times ?? defaultTurnTimes, turn) * 1000
const otherSeat = (seat: PlayerId): DuelPlayerId => seat === 'p1' ? 'p2' : 'p1'
function onlineDecision(game: GameState): DuelPlayerId {
  const seat = decisionOwner(game)
  if (!isDuelPlayerId(seat)) throw new RoomError('无效的联机对局席位。')
  return seat
}
const isPractice = (room: Room) => !!room.computer
const matchEnded = (room: Room) => !!room.draftResult || room.game?.phase === 'ended'
const tableMode = (table: Table) => table.mode ?? 'classic'
const usesDraft = (room: Room) => room.kind === 'arena' || room.plazaTable?.mode === 'arena'
function statisticMode(room: Room): MatchStatisticMode | undefined {
  if (room.kind === 'tutorial' || room.kind === 'challenge') return
  if (room.kind === 'plaza') return `plaza-${room.plazaTable ? tableMode(room.plazaTable) : 'classic'}`
  return room.kind
}
const matchHealthGap = (game: Pick<GameState, 'players'>) =>
  Math.abs(Math.max(0, game.players.p1.health) - Math.max(0, game.players.p2.health))
const statisticType = (room: Room): MatchStatisticType => room.automated ? 'bots' : room.computer ? 'pve' : 'pvp'
const resultMode = (room: Room) => room.kind === 'plaza' && room.computer ? 'ai' : room.kind
function rewardModeOf(room: Room): MatchRewardMode {
  if (room.kind === 'plaza' && !room.computer) {
    if (room.plazaTable?.mode === 'arena') return 'plazaArena'
    if (room.plazaTable?.mode === 'activity') return 'plazaActivity'
  }
  return resultMode(room)
}

function identityOf(value: unknown, registry = publishedPlayerSkins): RoomIdentity {
  const entry = value as Partial<RoomIdentity> | undefined
  const name = typeof entry?.name === 'string' ? entry.name.trim() : ''
  if (!name || name.length > nicknameLimit) throw new RoomError('请填写有效的牌手昵称。')
  const deck = entry?.deck
  if (!deck || !Array.isArray(deck.units) || !Array.isArray(deck.cards) || deck.units.length !== 3 ||
      deck.cards.length !== 20 || [...deck.units, ...deck.cards].some(id => typeof id !== 'string' || id.length > 80)) {
    throw new RoomError('需要选择一套完整套牌。')
  }
  const error = deckErrors(battleCatalog, deck)[0]
  if (error) throw new RoomError(error)
  const tier = entry?.tier
  if (typeof tier !== 'number' || !Number.isInteger(tier) || tier < 1 || tier > 9) throw new RoomError('牌手段位无效。')
  return { name, skin: registeredPlayerSkin(entry?.skin, registry), deck: { units: deck.units, cards: deck.cards }, tier }
}

function actionOf(value: unknown, team = false): Action {
  const action = value as Partial<{ type: Action['type']; unitId: string; cardId: string; targetId: string;
    playerId: PlayerId; lane: typeof lanes[number]; optionId: string; ask: boolean; muteCipherWave: true; direction: -1 | 1; approve: boolean;
    group: number }> | undefined
  const id = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length < 256
  switch (action?.type) {
    case 'END_TURN': return { type: action.type }
    case 'REDRAW_OPENING': case 'KEEP_OPENING':
      if (action.group === undefined || Number.isInteger(action.group) && action.group >= 0 && action.group < 3) {
        return { type: action.type, ...(action.group !== undefined && { group: action.group }) }
      }
      break
    case 'SURRENDER': if (action.playerId === 'p1' || action.playerId === 'p2') return { type: action.type, playerId: action.playerId }; break
    case 'REQUEST_TEAM_SURRENDER':
      if (team && action.playerId && teamSeats.includes(action.playerId)) return { type: action.type, playerId: action.playerId }
      break
    case 'TEAM_SURRENDER':
      if (team && action.playerId && teamSeats.includes(action.playerId) && typeof action.approve === 'boolean') {
        return { type: action.type, playerId: action.playerId, approve: action.approve }
      }
      break
    case 'PASS_CARD': if (team && id(action.cardId)) return { type: action.type, cardId: action.cardId }; break
    case 'SWAP':
      if (team && id(action.unitId) && (action.direction === -1 || action.direction === 1)) return { type: action.type, unitId: action.unitId, direction: action.direction }
      if (!team && (action.lane === 'left' || action.lane === 'right')) return { type: action.type, lane: action.lane }
      break
    case 'ENTER': if (id(action.unitId) && action.lane && lanes.includes(action.lane)) return { type: action.type, lane: action.lane, unitId: action.unitId }; break
    case 'ATTACK': case 'ACTIVE_SKILL': if (id(action.unitId)) return { type: action.type, unitId: action.unitId }; break
    case 'ACTIVE_IMAGE': if (id(action.cardId)) return { type: action.type, cardId: action.cardId }; break
    case 'PLAY_CARD': if (id(action.cardId) && (action.targetId === undefined || id(action.targetId))) {
      return { type: action.type, cardId: action.cardId, targetId: action.targetId }
    } break
    case 'SET_CIPHER_PROMPT':
      if (action.playerId && (team ? teamSeats.includes(action.playerId) : action.playerId === 'p1' || action.playerId === 'p2') &&
          id(action.cardId) && typeof action.ask === 'boolean') {
        return { type: action.type, playerId: action.playerId, cardId: action.cardId, ask: action.ask }
      }
      break
    case 'CHOOSE_OPTION':
      if (id(action.optionId) && (action.muteCipherWave === undefined || action.muteCipherWave === true)) {
        return { type: action.type, optionId: action.optionId, ...(action.muteCipherWave && { muteCipherWave: true }) }
      }
      break
  }
  throw new RoomError('不支持此联网指令。')
}

export const parseTeamAction = (value: unknown) => actionOf(value, true)
export { createTeamRoomService } from './teamRooms'
export const teamActivityConfig = publishedContent?.activity ?? defaultActivity
export function selectTeamOpponent() {
  const examples = publishedExampleDecks.filter(deck => !bannedDeckCards(deck, publishedRestrictions.cards).length)
  const deck = examples[Math.floor(Math.random() * examples.length)]
  if (!deck) throw new RoomError('没有可用于 2v2 的人机套牌。')
  return selectExampleOpponent(deck.id)
}

export function createRoomService({ key, seed, clock = Date.now, readRating, onFinish, onArenaDraftFinish, onAbort, onBet, onPayout, onChallengeClear, onChallengePlay, onTutorialComplete, readTutorialProgress, executeAction = act,
  readQueueStats, onCardStatistics, onMatchStatistics, matchIntroDuration = matchIntroMs,
  challenges = configuredChallenges, challengePages = configuredChallengePages, activity = publishedContent?.activity ?? defaultActivity,
  arenaAiOpen = publishedContent?.arenaTrainingOpen ?? true,
  plazaTipPercent = publishedMatchRewards.plazaTipPercent,
  surrenderRewardRound = () => publishedMatchRewards.surrenderRewardRound,
  plaza = publishedContent?.plaza ?? defaultPlazaLayout, plazaRandom = Math.random, onGuestDeckChange,
  plazaExamples = publishedExampleDecks, plazaSkins = publishedPlayerSkins, plazaRestrictions = publishedRestrictions,
  serverLimits = () => unlimitedServer, serverPressure = () => false, botSearchDepth = () => 0, onlinePlaza, onlineConnections = false,
  requirePlazaApproach = true, liveAiExperience, onAiExperienceChanged, sampleAiExperience = () => Math.random() < .2,
  plazaTeamService }: {
  key: () => string; seed: () => number; clock?: () => number
  readRating?: (account: string) => RatingSnapshot
  readQueueStats?: (account: string, mode: QueueMode | 'plaza') => QueueOpponentStats & { avatarSkin?: string }
  matchIntroDuration?: number
  onCardStatistics?: (source: OnlineCardStatSource, sample: CardMatchSample) => void
  onMatchStatistics?: (sample: MatchStatisticSample) => void
  onFinish?: (code: string, game: GameState, seats: SeatMap<string | undefined>, start: number, end: number,
    tierSum: number, mode: OnlineMode, ratings?: SeatMap<RatingSnapshot>, computer?: boolean, rewardMode?: MatchRewardMode,
    newCardPlayMs?: Partial<Record<PlayerId, number>>, forecasts?: SeatMap<ForecastMilestones>) => boolean | RoomSettlement
  onArenaDraftFinish?: (code: string, result: ArenaDraftResult, seats: SeatMap<string | undefined>, start: number, end: number,
    tierSum: number, mode: 'arena' | 'plaza' | 'ai', computer: boolean, rewardMode: MatchRewardMode) => boolean | RoomSettlement
  onAbort?: (report: EventChainReport, accounts: string[], compensation: number) => boolean
  executeAction?: typeof act
  onBet?: (account: string, room: string, wager: PlazaWager) => void
  onPayout?: (account: string, notice: PlazaNotice) => boolean
  onChallengeClear?: (account: string, id: string, reward?: ChallengeReward) => ChallengeReward | undefined
  onChallengePlay?: (account: string, attempt: string, elapsedMs: number, outcome: 'win' | 'loss' | 'draw', forecast?: ForecastMilestones) => boolean
  onTutorialComplete?: (account: string, stage: TutorialStage) => boolean | { granted?: ChallengeReward }
  readTutorialProgress?: (account: string) => unknown
  challenges?: unknown
  challengePages?: unknown
  activity?: ActivityConfig
  arenaAiOpen?: boolean
  plazaTipPercent?: number
  surrenderRewardRound?: () => number
  plaza?: PlazaLayout
  plazaRandom?: () => number
  plazaExamples?: readonly SavedDeck[]
  plazaSkins?: PlayerSkinRegistry
  plazaRestrictions?: ContentRestrictions
  onGuestDeckChange?: (account: string, price: number) => void
  serverLimits?: () => ServerLimits
  serverPressure?: () => boolean
  botSearchDepth?: () => number
  onlinePlaza?: () => boolean
  onlineConnections?: boolean
  requirePlazaApproach?: boolean
  liveAiExperience?: unknown
  onAiExperienceChanged?: () => void
  sampleAiExperience?: () => boolean
  plazaTeamService?: () => ReturnType<typeof createTeamRoomService> | undefined
}) {
  const pages = validateChallengePages(challengePages)
  const levels = validateChallenges(challenges, battleCatalog, pages)
  const rooms = new Map<string, Room>()
  const localPlazaTeams = !plazaTeamService && plaza.tables.some(table => table.team) ? createTeamRoomService({
    key, seed, clock, activity, bot: selectTeamOpponent, areFriends: () => false, blocked: () => false,
    parseAction: parseTeamAction, onFinish: () => true, onBet, onPayout, plazaTipPercent, surrenderRewardRound,
  }) : undefined
  const teamPlaza = () => plazaTeamService?.() ?? localPlazaTeams
  const aiExperience = createAiExperience(liveAiExperience,
    typeof __TSOD_AI_EXPERIENCE__ === 'undefined' ? undefined : __TSOD_AI_EXPERIENCE__)
  const learningDecks = new Set(plazaExamples.map(aiDeckSignature))
  const plazaWatchers = new Map<string, { room: string; table: number; point: PlazaPoint; arrival: number; expires: number
    visibleUntil?: number; visitor: PlazaVisitor; body?: PlazaBody }>()
  const activeRooms = new Map<string, RoomTicket>()
  const portalOrigins = new Map<string, { mode: QueueMode; point: PlazaPoint; visitor: PlazaVisitor }>()
  const participants = ['p1', 'p2'] as const
  if (!validPlazaLayout(plaza)) throw new RoomError('广场布局无效。')
  const tables: Table[] = plaza.tables.filter(table => !table.game).map(table => ({ ...table, seats: {} }))
  const eligibleDecks = availableBotDecks(plazaExamples, plazaRestrictions)
  const botSkins = availableBotSkins(plazaSkins, plazaRestrictions)
  const exampleById = new Map(eligibleDecks.map(deck => [deck.id, deck]))
  let aiQueue = orderPlazaGuests(buildPlazaGuests(plazaSkins, plazaRestrictions, eligibleDecks.length > 0), plaza.queueOrder)
  const plazaPresence = createPlazaPresence({
    counts: { square: plaza.walkers, 'game-hall': plaza.gameHallWalkers ?? defaultGameHallWalkers },
    dwell: plaza.dwell ?? defaultPlazaDwell, random: plazaRandom,
    avatar: used => {
      return aiQueue.find(item => !used.has(item.skin))
    },
    departed: id => {
      const index = aiQueue.findIndex(item => item.skin === id)
      if (index >= 0) aiQueue.push(...aiQueue.splice(index, 1))
    },
  })
  const plazaGames = createPlazaGames(plaza, plazaRandom, plazaPresence, message => { throw new RoomError(message) })

  function plazaQueue(): PlazaQueueEntry[] {
    const statuses = plazaPresence.guestStatuses()
    return aiQueue.map(guest => ({ ...guest, status: statuses.get(guest.skin) ?? 'waiting' }))
  }

  function setPlazaQueue(order: string[]) {
    const active = plazaPresence.guestStatuses()
    const waiting = orderPlazaGuests(aiQueue.filter(guest => !active.has(guest.skin)), order)
    let index = 0
    aiQueue = aiQueue.map(guest => active.has(guest.skin) ? guest : waiting[index++])
    return plazaQueue()
  }
  const queues: Record<QueueMode, Map<string, { identity: RoomIdentity; joinedAt: number; allowComputer?: true }>> =
    { casual: new Map(), ranked: new Map(), activity: new Map(), arena: new Map() }
  let draining = false
  let freeSeatingActive = false
  let backgroundAiThrottled = false
  let nextBackgroundStep = 0
  let backgroundCursor = 0
  const actionSamples: { at: number; value: number }[] = []
  const aiSamples: { at: number; value: number }[] = []
  const networkSamples: typeof actionSamples = []
  const playbackSamples: typeof actionSamples = []
  const addSample = (samples: typeof actionSamples, value: number) => {
    samples.push({ at: clock(), value })
    if (samples.length > 128) samples.shift()
  }
  const countTime = (samples: typeof actionSamples, started: number) => addSample(samples, performance.now() - started)
  function recordLinkDiagnostics(rtt: unknown, frames: unknown) {
    if (typeof rtt === 'number' && Number.isFinite(rtt) && rtt >= 0 && rtt <= 30_000) addSample(networkSamples, rtt)
    if (typeof frames === 'number' && Number.isSafeInteger(frames) && frames >= 0 && frames <= 1024) addSample(playbackSamples, frames)
  }
  const unattendedAiTable = (room: Room, now: number) => room.automated && room.plazaTable &&
    !room.wagers?.size && (room.watchedUntil ?? -Infinity) < now

  function automatedHasAudience(room: Room, now: number) {
    return !!onlinePlaza || plazaPresence.hasVisitors() || !!room.wagers?.size || (room.watchedUntil ?? 0) >= now
  }

  function matchLoad(): MatchLoad {
    const teamLoad = teamPlaza()?.load()
    let active = plazaGames.countActive() + (teamLoad?.active ?? 0)
    let aiTables = teamLoad?.aiTables ?? 0
    let pausedAiTables = 0
    const now = clock()
    for (const room of rooms.values()) if (!matchEnded(room)) {
      if (room.automated && !automatedHasAudience(room, now)) { pausedAiTables++; continue }
      active++
      if (room.automated) aiTables++
    }
    return { active, aiTables, pausedAiTables, queued: Object.values(queues).reduce((sum, queue) => sum + queue.size, teamLoad?.queued ?? 0),
      settlementP95Ms: recentPercentile(actionSamples, now), aiDecisionP95Ms: recentPercentile(aiSamples, now), backgroundAiThrottled,
      networkRttP95Ms: recentPercentile(networkSamples, now), playbackBacklogP95: recentPercentile(playbackSamples, now) }
  }

  function hasRoomCapacity(automated = false) {
    if (serverPressure()) return false
    const { maxMatches, maxAiTables } = serverLimits()
    if (maxMatches === null && (!automated || maxAiTables === null)) return true
    const { active, aiTables } = matchLoad()
    return (maxMatches === null || active < maxMatches) && (!automated || maxAiTables === null || aiTables < maxAiTables)
  }

  function spectatorFrame(room: Room, audience: SpectatorAudience, steps: PresentationStep[]): OnlineFrame {
    const game = room.game!
    const openingAudience = usesDraft(room) ? 'public' : audience
    return { revision: room.revision, decision: onlineDecision(game),
      game: projectSpectatorGame(game, audience, false, true, !!game.opening && openingAudience === 'public'),
      steps: game.opening ? [] : projectSpectatorSteps(steps, audience, false, true),
      spectatorOpening: projectSpectatorOpening(game, openingAudience) }
  }

  function publish(room: Room, steps: PresentationStep[], challengeReward?: ChallengeReward) {
    const game = room.game!
    const decision = onlineDecision(game)
    const revision = ++room.revision
    const frame = (seat: DuelPlayerId): OnlineFrame => {
      const viewer = controlledSide(game, seat)
      const visibleGame = projectOnlineGame(game, seat, false, true)
      const positionForecast = room.forecasts && room.seats[seat]?.account && game.phase !== 'ended'
        ? forecastPosition(visibleGame, battleCatalog, viewer) : undefined
      if (positionForecast && room.forecasts) noteForecast(room.forecasts[seat], positionForecast.chance)
      return {
        revision, decision: game.opening ? viewer : decision, game: visibleGame, ...(positionForecast && { positionForecast }),
        steps: projectOnlineSteps(steps, seat, false, true),
        ...(viewer === 'p1' && challengeReward && { challengeReward }),
        ...(viewer === 'p1' && room.tutorialStage === 5 && {
          tutorialAdvice: explainAiActions(game, battleCatalog, viewer), tutorialProgress: tutorialProgress(game),
        }),
        ...(viewer === 'p1' && isGuidedTutorial(room.tutorialStage) && { tutorialCursor: tutorialCourseCursor(room.tutorialStage, game) }),
        ...(isWaitingOnOpponentCipher(game, viewer) && { waitingForOpponentCipher: true }),
        cipher: game.pendingChoice?.owner === viewer ? cipherPrompt(game, game.pendingChoice, battleCatalog,
          { p1: room.seats[controlledSide(game, 'p1')]!.identity.name, p2: room.seats[controlledSide(game, 'p2')]!.identity.name }) : undefined,
      }
    }
    const now = clock()
    const spectators = Object.fromEntries((Object.keys(room.spectatorAudienceUntil ?? {}) as SpectatorAudience[])
      .filter(audience => room.spectatorAudienceUntil![audience]! > now)
      .map(audience => [audience, spectatorFrame(room, audience, steps)]))
    room.frames.push({ revision, viewers: { p1: frame('p1'), p2: frame('p2') }, spectators })
    if (room.frames.length > historyLimit) room.frames.shift()
    room.waitingSince = game.phase === 'ended' || game.opening ? undefined : clock()
  }

  function perform(room: Room, action: Action, openingSeat?: PlayerId, learningSeat?: PlayerId, humanSeat?: PlayerId) {
    const game = room.game!
    if (room.incident) return
    if (humanSeat === 'p1' && !tutorialCourseAllows(room.tutorialStage, game, action)) {
      throw new RoomError('请先完成史蒂文提示的教学步骤。')
    }
    const recorder = game.opening && openingSeat ? undefined : createPresentationRecorder(game, battleCatalog)
    const collector = room.cardStats?.collector
    let gap = room.matchHealthGap
    const trackGap = gap !== undefined && action.type !== 'DISCONNECT_FORFEIT'
    const mayResolveSurrender = trackGap && (action.type === 'SURRENDER' || game.eventQueue.some(event =>
      event.type === 'PLAYER_DEATH' && event.parentId === null && event.payload.surrender === true))
    let surrendered = false
    const started = performance.now()
    const turnRemainingMs = isPractice(room) ? undefined
      : room.deadline === undefined ? room.remaining : Math.max(0, room.deadline - clock())
    const result = executeAction(game, battleCatalog, action, undefined, collector || trackGap ? Object.assign((state: Readonly<GameState>, event: Readonly<GameEvent>) => {
      recorder?.observe(state, event)
      collector?.observe(state, event)
      if (trackGap && gap !== undefined && !surrendered) {
        // A queued surrender can finish during a later action, such as answering a pending view.
        surrendered = mayResolveSurrender && (isVoluntarySurrender(event) || state.eventQueue.some(pending =>
          pending.type === 'PLAYER_DEATH' && pending.parentId === null &&
          pending.payload.surrender === true && pending.context.healthBeforeSurrender !== undefined))
        if (!surrendered) gap = Math.max(gap, matchHealthGap(state))
      }
    }, { combatLog: !!recorder }) : recorder?.observe, { pauseForHandoff: true, openingSeat, turnRemainingMs })
    countTime(actionSamples, started)
    collector?.settleAction(result.ok)
    if (!result.ok) {
      if (!result.incident) throw new RoomError(result.error)
      const { partial, steps, limit, chain } = result.incident
      const { p1, p2 } = room.seats as SeatMap<Seat>
      const report: EventChainReport = { version: 1, id: room.code, time: room.finishedAt = clock(), mode: room.kind,
        names: { p1: p1.identity.name, p2: p2.identity.name }, skins: { p1: p1.identity.skin, p2: p2.identity.skin },
        turn: partial.turn, action, openingSeat, before: game, partial, steps, limit, chain, tape: room.recording }
      const mode = rewardModeOf(room)
      room.incident = { report, compensation: onAbort ? incidentCompensation(mode, p1.identity.tier + p2.identity.tier, !!room.computer) : 0 }
      room.recorded = false
      room.deadline = room.cipherDeadline = room.viewDeadline = room.aiAfter = room.disconnectPausedAt = undefined
      room.bettingClosed = true
      room.game = { ...partial, phase: 'ended', winner: null, eventsHalted: true, pendingChoice: undefined, opening: undefined,
        pendingTurnStart: undefined, pendingTurnAdvance: undefined, pendingDefeats: undefined,
        eventStack: [], eventQueue: [], history: game.history, eventTrace: game.eventTrace }
      delete room.matchHealthGap
      recallPlazaBodies(room)
      publish(room, [])
      settleBets(room, room.code)
      settleMatch(room)
      return
    }
    if (humanSeat && game.phase !== 'ended' && !room.awaySeats.has(humanSeat)) {
      const time = room.newCardTime?.[humanSeat]
      if (time) {
        const now = clock()
        time.elapsed += newCardPlaySegment(time.since, now)
        time.since = now
        time.acted = true
      }
    }
    const challenger = room.seats.p1?.account
    const reward = room.challenge && challenger && game.phase !== 'ended' && clearedChallenge(result.state)
      ? onChallengeClear?.(challenger, room.challenge.id, room.challenge.reward) : undefined
    if (room.deadline !== undefined) room.remaining = Math.max(0, room.deadline - clock())
    if (room.viewDeadline !== undefined) room.viewRemaining = Math.max(0, room.viewDeadline - clock())
    if (!result.state.opening) {
      if (game.opening || action.type === 'BEGIN_TURN' || result.state.turn !== game.turn) {
        room.remaining = turnLimit(result.state.turn)
        room.viewRemaining = undefined
      }
      room.deadline = undefined
    }
    const nextView = timedTurnView(result.state.pendingChoice, result.state.active)
    const previousView = timedTurnView(game.pendingChoice, game.active)
    if (!isPractice(room) && nextView && (!previousView || nextView.eventId !== previousView.eventId)) {
      room.remaining = Math.max(room.remaining, turnLimit(1))
    }
    const rewind = recorder?.steps.flatMap(step => step.cues).find(cue => cue.kind === 'rewind-clear')
    if (rewind) room.remaining = rewindTurnTime(rewind.value, turnLimit(1), turnLimit(result.state.turn))
    // Keep timed subpages on the same deadline, including during client playback acknowledgement.
    const sameInspection = nextView && previousView && result.state.turn === game.turn && result.state.active === game.active &&
      continuesInspection(previousView, nextView, result.state.history)
    room.viewDeadline = sameInspection && room.viewDeadline !== undefined ? room.viewDeadline
      : !isPractice(room) && nextView && room.viewRemaining === 0 ? clock() : undefined
    room.cipherDeadline = undefined
    room.game = result.state
    if (trackGap && gap !== undefined) room.matchHealthGap = surrendered ? gap : Math.max(gap, matchHealthGap(room.game))
    if (learningSeat) room.aiLearning?.[learningSeat]?.played(game, learningSeat, action, result.state)
    if (room.game.phase === 'ended') {
      if (onMatchStatistics && game.phase !== 'ended' && !room.game.eventsHalted && !room.releaseAiRefund &&
          action.type !== 'DISCONNECT_FORFEIT' && room.matchHealthGap !== undefined) {
        const mode = statisticMode(room)
        const human = !room.automated && room.computer ? controlledSide(room.game, otherSeat(room.computer)) : undefined
        if (mode) onMatchStatistics({ mode, type: statisticType(room),
          round: Math.max(1, roundNumber(room.game)), surrendered: voluntarySurrender(room.game),
          healthGap: room.matchHealthGap,
          winnerHealth: room.game.winner ? Math.max(0, room.game.players[room.game.winner].health) : undefined,
          humanWon: human ? room.game.winner === human : undefined, ...collectMatchCombatStatistics(room.game) })
      }
      delete room.matchHealthGap
      if (room.cardStats && game.phase !== 'ended' && !game.opening && !room.game.eventsHalted && !room.releaseAiRefund &&
          action.type !== 'DISCONNECT_FORFEIT') {
        onCardStatistics?.(room.cardStats.source, room.cardStats.collector.finish(room.game.winner))
      }
      delete room.cardStats
      if (room.randomAiExperience && game.phase !== 'ended' && !room.game.eventsHalted && !room.releaseAiRefund &&
          action.type !== 'SURRENDER' && action.type !== 'DISCONNECT_FORFEIT' && sampleAiExperience()) {
        const countedDecks = new Set<string>()
        for (const side of participants) {
          const learning = room.aiLearning?.[side]
          if (!learning) continue
          const signature = aiDeckSignature(room.seats[side]!.identity.deck)
          if (!learningDecks.has(signature)) continue
          learning.finish(room.game.winner === null ? .5 : Number(room.game.winner === side),
            countedDecks.has(signature) ? 'same-game' : 'count')
          countedDecks.add(signature)
        }
        if (countedDecks.size) onAiExperienceChanged?.()
      }
      room.finishedAt ??= clock()
      recallPlazaBodies(room)
    }
    if (room.kind === 'plaza' && !room.bettingClosed) {
      room.bettingClosed = result.state.history.filter(event => event.type === 'TURN_END' &&
        event.payload.advanceTurn && event.status === 'resolved').length >= 4
    }
    room.recording?.actions.push(action)
    room.recording?.openingSeats?.push(openingSeat)
    publish(room, recorder?.steps ?? [], reward)
    if (isPractice(room)) room.aiAfter = clock() + (room.automated ? plazaStepMs : 350)
    if (openingSeat && room.openingRevisions) room.openingRevisions[openingSeat] = room.revision
  }

  function start(room: Room, code: string) {
    if (room.kind === 'ranked') {
      const snapshot = (seat: PlayerId) => {
        const account = room.seats[seat]?.account
        return ratingSnapshot(account && readRating ? readRating(account) : emptyRating)
      }
      room.ratingSnapshots = { p1: snapshot('p1'), p2: snapshot('p2') }
    }
    const now = clock()
    if (!usesDraft(room) || room.start === undefined) room.start = now
    if (room.kind === 'challenge') room.recorded = !onChallengePlay
    room.newCardTime = room.automated || room.kind === 'tutorial' ? undefined
      : Object.fromEntries(participants.filter(seat => room.seats[seat]?.account).map(seat => [seat, {
        since: room.awaySeats.has(seat) ? undefined : now, elapsed: 0, acted: false,
      }]))
    room.finishedAt = undefined
    room.updatedAt = now
    room.game = room.challenge ? startChallenge(room.challenge, battleCatalog, room.challengeSeed ??= seed(), room.seats.p1!.identity.deck, true)
      : room.tutorialStage ? createTutorialStage(room.tutorialStage, true)
      : createOpeningMatch(battleCatalog, { p1: room.seats.p1!.identity.deck, p2: room.seats.p2!.identity.deck }, seed(),
        { simultaneous: true, activityRule: room.activity?.rule, firstSeat: room.firstSeat, groupedOpening: true })
    room.game.id = 'online-' + code + (room.challenge ? '-' + room.revision : '')
    room.forecasts = !room.automated && room.kind !== 'tutorial' && !room.game.puzzle && (onFinish || onChallengePlay)
      ? { p1: {}, p2: {} } : undefined
    const mode = statisticMode(room)
    if (onMatchStatistics && mode) room.matchHealthGap = matchHealthGap(room.game)
    if (onCardStatistics) {
      const byType: Partial<Record<MatchStatisticType, OnlineCardStatSource>> | undefined =
        mode && mode !== 'ai' ? onlineCardStatModes[mode] : undefined
      const source = (room.kind === 'ranked' || room.kind === 'casual') && !room.queueMatched ? undefined : byType?.[statisticType(room)]
      if (source) room.cardStats = { source, collector: collectCardMatch({
        p1: room.seats.p1!.identity.deck, p2: room.seats.p2!.identity.deck,
      }) }
    }
    if (room.kind !== 'challenge' && room.kind !== 'tutorial' && room.activity?.rule !== 'controlSwap') {
      room.aiLearning = {}
      for (const side of participants) {
        // Unregistered decks may use shared experience. Only registered examples commit results.
        if (room.automated || room.computer === side) {
          room.aiLearning[side] = aiExperience.start(room.seats[side]!.identity.deck)
        }
      }
    }
    room.recording = { initial: room.game, actions: [], openingSeats: [], pauseForHandoff: true }
    room.remaining = turnLimit(1)
    room.cipherDeadline = undefined
    room.viewDeadline = room.viewRemaining = undefined
    room.deadline = isPractice(room) ? undefined : now + room.remaining
    publish(room, [])
    room.openingRevisions = { p1: room.revision, p2: room.revision }
  }

  const randomFirstSeat = (): PlayerId => seed() % 2 ? openingFirstSeat : otherSeat(openingFirstSeat)

  function createMatch(kind: OnlineMode, p1: Omit<Seat, 'token'>, p2: Omit<Seat, 'token'>,
    { challenge, tutorialStage, plazaTable, fromQueue = false, firstSeat = openingFirstSeat, randomAiExperience }: {
      challenge?: Challenge; tutorialStage?: TutorialStage; plazaTable?: Table; fromQueue?: boolean; firstSeat?: PlayerId; randomAiExperience?: true
    } = {}) {
    const code = key()
    const computer = !p1.account ? 'p1' : !p2.account ? 'p2' : undefined
    const automated = !p1.account && !p2.account
    if (!hasRoomCapacity(automated)) throw new RoomError('服务器对局已满，请稍后再试。')
    const now = clock()
    const queueMode = fromQueue ? queueModes.find(mode => mode === kind) : undefined
    const statsFor = (player: Omit<Seat, 'token'>) =>
      player.account ? readQueueStats?.(player.account, queueMode ?? 'plaza') : undefined
    const p1Stats = statsFor(p1), p2Stats = statsFor(p2)
    const makeSeat = (player: Omit<Seat, 'token'>, stats: ReturnType<typeof statsFor>): Seat => {
      const portal = player.account ? portalOrigins.get(player.account) : undefined
      return { ...player, token: key(), title: stats?.title, avatarFrame: stats?.avatarFrame, ...(portal?.mode === kind && { portalOrigin: portal.point }) }
    }
    const room: Room = { code, kind, firstSeat, seats: { p1: makeSeat(p1, p1Stats), p2: makeSeat(p2, p2Stats) }, awaySeats: new Set(),
      revision: 0, frames: [], updatedAt: now, remaining: 0, recorded: automated || kind === 'challenge',
      challenge, tutorialStage, computer, automated, plazaTable, randomAiExperience,
      ...(onlineConnections && !automated && { lastSeen: { ...(p1.account && { p1: clock() }), ...(p2.account && { p2: clock() }) } }),
      ...(kind === 'plaza' && { wagers: new Map(), ...(automated && { bettingDeadline: now + plazaBetMs }) }),
      ...((kind === 'activity' || plazaTable?.mode === 'activity') && { activity }) }
    if (queueMode) room.queueMatched = true
    const introContext: MatchIntroContext | undefined = plazaTable ? { source: 'plaza', tableName: plazaTableName(plazaTable) }
      : queueMode ? { source: 'queue', mode: queueMode }
        : challenge ? { source: 'challenge', kind: challenge.kind, title: challenge.title } : undefined
    if (introContext && matchIntroDuration > 0) {
      const profile = ({ account, identity }: Omit<Seat, 'token'>, saved: ReturnType<typeof statsFor>): MatchIntro['opponent'] => {
        const { name, skin } = identity
        if (!account) return { name, skin, computer: true, rank: null, winRate: null }
        const { avatarSkin, ...stats } = saved ??
          { rank: rankOf(readRating?.(account) ?? emptyRating), winRate: null }
        return { name, skin: avatarSkin ?? (plazaTable ? plazaPresence.actor(account)?.skin : undefined) ?? skin, ...stats }
      }
      room.start = room.updatedAt + matchIntroDuration
      room.intro = { context: introContext, deadline: room.start, profiles: { p1: profile(p1, p1Stats), p2: profile(p2, p2Stats) } }
    }
    if (usesDraft(room)) {
      room.start = room.intro?.deadline ?? room.updatedAt
      try { room.draft = createArenaDraft(seed(), room.start, turnLimit(1), plazaTable ? plazaRestrictions.cards : undefined,
        computer && !automated ? otherSeat(computer) : undefined, room.firstSeat) }
      catch (error) { throw new RoomError(error instanceof Error ? error.message : '无法开始禁选。') }
    } else if (!room.intro) start(room, code)
    if (automated) room.aiAfter = (room.intro?.deadline ?? clock()) + plazaStepMs
    rooms.set(code, room)
    for (const seat of participants) {
      const player = room.seats[seat]!
      if (player.account) {
        activeRooms.set(player.account, { room: code, token: player.token, seat })
        const portal = portalOrigins.get(player.account)
        portalOrigins.delete(player.account)
        if (player.portalOrigin && portal) {
          if (!plazaPresence.actor(player.account)) plazaPresence.visit(player.account, portal.visitor, room.updatedAt, portal.point)
          plazaPresence.stop(player.account, room.updatedAt, player.portalOrigin)
        }
      }
    }
    return code
  }

  function advanceMatchIntro(room: Room, now: number) {
    if (!room.intro) return false
    if (now < room.intro.deadline) return true
    delete room.intro
    if (!room.draft) start(room, room.code)
    return false
  }

  function matchIntroFor(room: Room, viewer: PlayerId | 'public', now: number, watchedSeat: PlayerId = 'p1'): MatchIntro | undefined {
    const intro = room.intro
    if (!intro || now >= intro.deadline || viewer === 'public' && intro.context.source !== 'plaza') return
    const seat = viewer === 'public' ? watchedSeat : viewer
    return { ...intro.context, deadline: intro.deadline, serverTime: now, self: intro.profiles[seat],
      opponent: intro.profiles[otherSeat(seat)], first: seat === room.firstSeat, ...(viewer === 'public' && { spectator: true }) }
  }

  function ready(room: Room) {
    const game = room.game
    if (!game || room.waitingSince === undefined) return
    room.waitingSince = undefined
    if (game.pendingTurnStart) perform(room, { type: 'BEGIN_TURN' })
    else if (game.phase === 'action' && !isPractice(room)) {
      if (game.pendingChoice?.mode === 'cipher') room.cipherDeadline = clock() + turnLimit(1)
      else if (timedTurnView(game.pendingChoice, game.active)) room.viewDeadline ??= clock() + (room.viewRemaining ?? turnLimit(2))
      else if (!game.pendingChoice) room.deadline = clock() + room.remaining
    }
  }

  function expireView(room: Room, now: number) {
    if (room.viewDeadline === undefined || now < room.viewDeadline) return false
    const option = timeoutViewOption(room.game!.pendingChoice!)
    perform(room, { type: 'CHOOSE_OPTION', optionId: option.id })
    return true
  }

  function skipAbsentPlayback(room: Room) {
    const viewer = room.computer ? otherSeat(room.computer) : controlledSide(room.game, decisionOwner(room.game!))
    return room.awaySeats.has(viewer)
  }

  function bettingOpen(room: Room) {
    return !matchEnded(room) && (room.bettingDeadline !== undefined ? !draining && clock() < room.bettingDeadline : !room.bettingClosed)
  }

  function settleBets(room: Room, code: string) {
    if (!room.wagers?.size || !onPayout) return
    if (!room.remainingBets) {
      const winningSide = room.draftResult?.winner ?? room.game?.winner
      const eligible = room.game ? eligibleMatchGold(room.game, surrenderRewardRound()) : room.draftResult?.reason !== 'surrender'
      const winner = eligible && !room.releaseAiRefund && winningSide ? controlledSide(room.game, winningSide) : undefined
      const tipRecipient = winner && room.seats[winner]?.account
      room.remainingBets = plazaWagerPayouts(code, room.wagers, winner, plazaTipPercent, tipRecipient ? [tipRecipient] : [])
    }
    for (const [account, notice] of room.remainingBets) if (onPayout(account, notice)) room.remainingBets.delete(account)
  }

  function playComputer(room: Room, now: number, fastForward = false, extraSearch?: ReturnType<typeof createLiveAiSearchWindow>,
    prompted = false) {
    const game = room.game!
    const computer = room.automated ? (game.opening ? participants.find(seat => !game.opening?.kept?.[seat]) : decisionOwner(game))
      : room.computer && controlledSide(game, room.computer)
    if (!computer || game.phase === 'ended' || room.waitingSince !== undefined || !fastForward && !prompted && now < (room.aiAfter ?? 0)) return
    if (game.opening) {
      if (game.opening.kept?.[computer]) return
      const started = performance.now()
      const action = chooseMatchAiAction({ ...game, opening: { ...game.opening, playerId: computer } }, battleCatalog,
        { deck: room.seats[computer]?.identity.deck })
      countTime(aiSamples, started)
      perform(room, action?.type === 'REDRAW_OPENING' || action?.type === 'KEEP_OPENING' ? action : { type: 'KEEP_OPENING' }, computer)
    } else if (decisionOwner(game) === computer) {
      const learning = room.aiLearning?.[computer]
      const context = learning?.search(game, computer) ?? { deck: room.seats[computer]?.identity.deck }
      const liveSearch = !fastForward && !room.automated && extraSearch && !serverPressure() ? extraSearch() : undefined
      const started = performance.now()
      const action = chooseMatchAiAction(game, battleCatalog, { background: !!fastForward || !!room.automated, context: { ...context, liveSearch } })
      countTime(aiSamples, started)
      if (action) perform(room, action, undefined, computer)
    }
  }

  function closeRoom(code: string, room: Room) {
    for (const seat of Object.values(room.seats)) {
      if (seat.account && activeRooms.get(seat.account)?.room === code) {
        activeRooms.delete(seat.account)
        if (seat.portalOrigin) plazaPresence.recall(seat.account)
      }
    }
    rooms.delete(code)
  }

  const hasSettlement = (room: Room) => !!(onFinish || room.incident || room.draftResult && onArenaDraftFinish || room.challenge && onChallengePlay)
  const awaitingSettlement = (room: Room) => !matchEnded(room) || hasSettlement(room) && !room.recorded ||
    (room.remainingBets ? room.remainingBets.size > 0 : !!room.wagers?.size)

  function hotPatchTargets() {
    const targets = new Map<string, { interrupted: boolean; wagers: PlazaNotice[] }>()
    function target(account: string) {
      let entry = targets.get(account)
      if (!entry) targets.set(account, entry = { interrupted: false, wagers: [] })
      return entry
    }
    for (const [code, room] of rooms) {
      if (!matchEnded(room)) {
        for (const seat of Object.values(room.seats)) if (seat?.account) target(seat.account).interrupted = true
      }
      if (room.remainingBets) {
        for (const [account, notice] of room.remainingBets) target(account).wagers.push(notice)
      } else {
        for (const [account, wager] of room.wagers ?? [])
          target(account).wagers.push({ room: code, payout: wager.amount, outcome: 'refund' })
      }
    }
    for (const account of plazaGames.playingAccounts()) target(account).interrupted = true
    return [...targets]
  }

  function releaseMatchStatus() {
    const team = teamPlaza()?.releaseMatchStatus()
    const status = { playerMatches: plazaGames.countActive(true) + (team?.playerMatches ?? 0),
      aiMatches: plazaGames.countActive(false) + (team?.aiMatches ?? 0), aiSettlements: team?.aiSettlements ?? 0 }
    for (const room of rooms.values()) {
      if (!awaitingSettlement(room)) continue
      if (!room.automated) status.playerMatches++
      else if (matchEnded(room) || room.releaseAiRefund) status.aiSettlements++
      else status.aiMatches++
    }
    return status
  }

  function finishAutomatedForRelease(now: number, batchEnd: number) {
    for (const [code, room] of rooms) {
      if (!room.automated || matchEnded(room)) continue
      advanceMatchIntro(room, Math.max(now, room.intro?.deadline ?? now))
      while (!room.releaseAiRefund && !matchEnded(room) && performance.now() < batchEnd) {
        const revision = room.revision
        try {
          if (room.draft) {
            if (advanceArenaDraft(room.draft, now, turnLimit(1), 'both', true)) room.revision++
            finishDraft(code, room)
          } else {
            if (room.waitingSince !== undefined) ready(room)
            playComputer(room, now, true)
          }
        } catch (error) {
          console.error('Plaza AI release settlement:', code, error)
          room.releaseAiRefund = true
        }
        room.releaseAiSteps = (room.releaseAiSteps ?? 0) + 1
        if (!matchEnded(room) && (room.revision === revision || room.releaseAiSteps >= releaseAiStepLimit)) {
          room.releaseAiRefund = true
        }
      }
      if (room.releaseAiRefund) {
        settleBets(room, code)
        if (!room.remainingBets?.size) closeRoom(code, room)
      } else if (matchEnded(room)) settleBets(room, code)
      if (performance.now() >= batchEnd) break
    }
  }

  function finishDraft(code: string, room: Room) {
    const draft = room.draft!
    if (!arenaFinished(draft)) return
    for (const seat of participants) {
      room.seats[seat]!.identity.deck = { units: [...(draft.lineup[seat] ?? draft.units[seat])], cards: [...draft.cards[seat]] }
    }
    delete room.draft
    start(room, code)
  }

  function forfeitDraft(room: Room, forfeits: PlayerId[], reason: ArenaDraftResult['reason']) {
    delete room.draft
    room.draftResult = { winner: forfeits.length === 1 ? otherSeat(forfeits[0]) : null, forfeits: forfeits.filter(isDuelPlayerId), reason }
    room.finishedAt = clock()
    room.disconnectPausedAt = undefined
    room.revision++
    recallPlazaBodies(room)
    settleMatch(room)
  }

  function disconnected(room: Room, now: number, quietMs = connectionQuietMs) {
    return participants.filter(seat => room.lastSeen?.[seat] !== undefined && now - room.lastSeen[seat]! >= quietMs)
  }

  function pauseNewCardTime(room: Room, seat: PlayerId, now: number) {
    const time = room.newCardTime?.[seat]
    if (!time) return
    time.elapsed += newCardPlaySegment(time.since, now)
    time.since = undefined
  }

  function checkConnections(room: Room, now: number) {
    if (!room.lastSeen || matchEnded(room)) return false
    const expired = disconnected(room, now, disconnectGraceMs)
    if (expired.length) {
      if (room.draft) {
        forfeitDraft(room, expired, 'disconnect')
        return false
      }
      room.disconnectPausedAt = undefined
      perform(room, { type: 'DISCONNECT_FORFEIT', playerIds: expired.map(seat => controlledSide(room.game, seat)) })
      room.disconnectedResult = true
      return false
    }
    if (disconnected(room, now).length) {
      if (room.disconnectPausedAt === undefined) {
        room.disconnectPausedAt = now
        for (const seat of participants) pauseNewCardTime(room, seat, now)
      }
      return true
    }
    if (room.disconnectPausedAt !== undefined) {
      const waited = Math.max(0, now - room.disconnectPausedAt)
      for (const key of ['deadline', 'cipherDeadline', 'viewDeadline', 'aiAfter', 'waitingSince'] as const) {
        const time = room[key]
        if (time !== undefined) room[key] = time + waited
      }
      if (room.draft) {
        room.draft.revealUntil += waited
        for (const seat of participants) if (room.draft.deadlines[seat] !== undefined) room.draft.deadlines[seat]! += waited
      }
      room.disconnectPausedAt = undefined
      for (const seat of participants) {
        const time = room.newCardTime?.[seat]
        if (time && !room.awaySeats.has(seat)) time.since = now
      }
    }
    return false
  }

  function playerSeen(account: string) {
    plazaGames.touch(account, clock())
    if (portalOrigins.has(account)) plazaPresence.touch(account, clock())
    const ticket = activeRooms.get(account)
    if (!ticket) return
    const room = rooms.get(ticket.room)
    if (!room?.lastSeen || matchEnded(room)) return
    const now = clock()
    if (disconnected(room, now, disconnectGraceMs).length) { checkConnections(room, now); return }
    room.lastSeen[ticket.seat] = now
    checkConnections(room, now)
  }

  function settleMatch(room: Room) {
    if (!matchEnded(room) || room.recorded) return
    const p1 = room.seats.p1!
    const p2 = room.seats.p2!
    const seats = { p1: p1.account, p2: p2.account }
    const tierSum = p1.identity.tier + p2.identity.tier
    if (room.draftResult) {
      const result = onArenaDraftFinish?.(room.code, room.draftResult, seats, room.start!, room.finishedAt!, tierSum,
        room.kind === 'plaza' ? room.computer ? 'ai' : 'plaza' : 'arena', !!room.computer, rewardModeOf(room)) ?? true
      room.recorded = !!result
      if (typeof result === 'object') room.matchGold = result.matchGold
      return
    }
    if (room.incident) {
      const accounts = [p1.account, p2.account].filter((account): account is string => !!account)
      room.recorded = onAbort?.(room.incident.report, accounts, room.incident.compensation) ?? true
      return
    }
    if (room.tutorialStage) {
      const result = p1.account && room.game && clearedTutorialStage(room.tutorialStage, room.game)
        ? onTutorialComplete?.(p1.account, room.tutorialStage) ?? true : true
      room.recorded = !!result
      if (typeof result === 'object') room.tutorialReward = result.granted
      return
    }
    const finishedAt = room.finishedAt ??= clock()
    const newCardPlayMs = room.disconnectedResult || room.releaseAiRefund ? undefined : Object.fromEntries(participants.map(side => {
      const time = room.newCardTime?.[controlledSide(room.game, side)]
      return [side, time?.acted ? time.elapsed + newCardPlaySegment(time.since, finishedAt) : 0]
    }))
    if (room.challenge) {
      const state = room.game!
      const elapsed = newCardPlayMs?.p1
      const outcome = state.winner === null ? 'draw' : state.winner === 'p1' ? 'win' : 'loss'
      room.recorded = elapsed && p1.account && eligibleMatchGold(state, surrenderRewardRound())
        ? onChallengePlay?.(p1.account, state.id, elapsed, outcome, room.forecasts?.p1) ?? true : true
      return
    }
    if (!onFinish) return
    const playingAccounts = { p1: seats[controlledSide(room.game, 'p1')], p2: seats[controlledSide(room.game, 'p2')] }
    const forecasts = room.forecasts && { p1: room.forecasts[controlledSide(room.game, 'p1')], p2: room.forecasts[controlledSide(room.game, 'p2')] }
    const result = onFinish(room.code, room.game!, playingAccounts, room.start!, finishedAt,
      tierSum, resultMode(room), room.ratingSnapshots, !!room.computer, rewardModeOf(room), newCardPlayMs, forecasts)
    room.recorded = !!result
    if (typeof result === 'object') {
      room.ratingResults = result
      room.matchGold = result.matchGold
    }
  }

  function tick() {
    const now = clock()
    plazaGames.tick(now, draining)
    for (const [account, approach] of plazaWatchers) if (approach.expires <= now) {
      plazaWatchers.delete(account)
    }
    if (!draining) {
      for (const mode of queueModes) matchQueuedPlayers(mode)
      matchQueuedComputer(now)
    }
    updatePlaza(now)
    const extraSearch = createLiveAiSearchWindow(botSearchDepth())
    const background = serverPressure() && !draining ? [...rooms.values()].filter(room => !matchEnded(room) && unattendedAiTable(room, now)) : []
    backgroundAiThrottled = background.length > 0
    const backgroundTurn = backgroundAiThrottled && now >= nextBackgroundStep ? background[backgroundCursor++ % background.length] : undefined
    if (backgroundTurn) nextBackgroundStep = now + 650
    for (const [code, room] of rooms) {
      const inactive = now - room.updatedAt
      if (inactive > roomLifetime || (draining && isPractice(room) && !room.automated && room.game?.phase !== 'ended' &&
        inactive >= inactivePracticeOnRelease)) {
        closeRoom(code, room)
        continue
      }
      if (advanceMatchIntro(room, now) || checkConnections(room, now)) continue
      if (backgroundAiThrottled && unattendedAiTable(room, now) && !matchEnded(room) && room !== backgroundTurn) continue
      if (room.draft) {
        if (room.automated && (room.releaseAiSteps !== undefined || !automatedHasAudience(room, now))) continue
        advanceArenaDraft(room.draft, now, turnLimit(1), room.automated ? 'both' : room.computer)
        finishDraft(code, room)
        if (room.draft) continue
      }
      if (matchEnded(room)) settleBets(room, code)
      settleMatch(room)
      if (room.draftResult) continue
      if (room.automated && (room.releaseAiSteps !== undefined || !automatedHasAudience(room, now))) continue
      if (room.waitingSince !== undefined && (room.automated ? now >= (room.aiAfter ?? 0)
        : skipAbsentPlayback(room) || now - room.waitingSince >= playbackLimit)) ready(room)
      if (room.cipherDeadline !== undefined && now >= room.cipherDeadline) {
        perform(room, { type: 'CHOOSE_OPTION', optionId: declineCipherOption })
      }
      expireView(room, now)
      if (room.deadline !== undefined && now >= room.deadline) {
        if (room.game?.opening) {
          for (const seat of participants) {
            if (room.game.opening && !room.game.opening.kept?.[seat]) perform(room, { type: 'KEEP_OPENING' }, seat)
          }
        } else perform(room, { type: 'END_TURN' })
      }
      playComputer(room, now, false, extraSearch)
    }
    if (draining) {
      localPlazaTeams?.drain()
      if (!releaseMatchStatus().playerMatches) {
        const batchEnd = performance.now() + releaseAiBatchMs
        finishAutomatedForRelease(now, batchEnd)
        teamPlaza()?.finishAutomatedForRelease(now, batchEnd, releaseAiStepLimit)
      }
    }
    localPlazaTeams?.tick(now)
    for (const table of tables) {
      if (table.teamRoom && teamPlaza()?.plazaEnded(table.teamRoom)) {
        table.teamRoom = undefined
        for (const seat of teamSeats) {
          const occupant = table.seats[seat]
          if (occupant?.walker) {
            if (plazaPresence.completeGame(occupant.walker)) plazaPresence.resumeWalking(occupant.walker, now)
            else plazaPresence.releaseWalker(occupant.walker, now)
          } else if (occupant?.account) plazaPresence.seat(occupant.account, undefined, now)
        }
        table.seats = {}
      }
      if (!table.room) continue
      const room = rooms.get(table.room)
      if (!room || (matchEnded(room) && !room.remainingBets?.size)) {
        clearFinishedTable(table, now, room)
        table.room = undefined
      }
    }
  }

  function view(room: Room, viewer: PlayerId | 'public', after: number, audience?: SpectatorAudience, watchedSeat?: PlayerId, catchUp = false): RoomView {
    if (viewer !== 'public' && !room.draftResult) settleMatch(room)
    const frame = room.frames.find(item => item.revision > after) ?? room.frames.at(-1)
    const first = room.frames[0]?.revision ?? 0
    const missed = catchUp || after < first - 1
    const selectedFrame = missed || room.incident ? room.frames.at(-1) : frame
    const selected = viewer === 'public' ? selectedFrame?.spectators?.[audience ?? 'public'] : selectedFrame?.viewers[viewer]
    const now = clock()
    const intro = matchIntroFor(room, viewer, now, watchedSeat)
    const clockAt = room.disconnectPausedAt ?? now
    const absent = room.disconnectPausedAt === undefined ? [] : disconnected(room, now)
    const playingSide = viewer === 'public' ? undefined : controlledSide(room.game, viewer)
    const watchesInspection = viewer === 'public' && room.game && (
      audience === 'full' || (audience === 'p1' || audience === 'p2') && controlledSide(room.game, audience) === room.game.active)
    const finishedLesson = !!room.tutorialStage && !!room.game && clearedTutorialStage(room.tutorialStage, room.game)
    return { revision: room.revision, serverTime: now, mode: room.kind,
      ...(room.plazaTable && { plazaMode: tableMode(room.plazaTable) }),
      ...(room.draftResult && { draftResult: room.draftResult }),
      ...(intro && { matchIntro: intro }),
      ...(room.draft && !room.intro && { drafting: true }),
      ...(viewer === 'public' && room.draft && !room.intro && { spectatorDraft: participants.map(seat => ({
        seat, name: room.seats[seat]!.identity.name, units: [...room.draft!.units[seat]],
      })) }),
      ...(room.incident && { incident: { settled: !!room.recorded,
        ...(viewer !== 'public' && room.seats[viewer]?.account && { compensation: room.incident.compensation }) } }),
      names: { p1: room.seats.p1?.identity.name ?? '玩家一', p2: room.seats.p2?.identity.name ?? '等待加入' },
      ...((room.seats.p1?.title || room.seats.p2?.title) && { titles: { p1: room.seats.p1?.title, p2: room.seats.p2?.title } }),
      ...((room.seats.p1?.avatarFrame || room.seats.p2?.avatarFrame) && { avatarFrames: { p1: room.seats.p1?.avatarFrame, p2: room.seats.p2?.avatarFrame } }),
      skins: { p1: room.seats.p1?.identity.skin ?? defaultPlayerSkin, p2: room.seats.p2?.identity.skin ?? defaultPlayerSkin },
      waitingForPlayback: room.waitingSince !== undefined, deadline: absent.length ? undefined : room.deadline,
      ...(absent.length && { disconnect: { seats: absent, deadline: Math.min(...absent.map(seat => room.lastSeen![seat]! + disconnectGraceMs)), serverTime: now } }),
      computer: isPractice(room), computerSeats: participants.filter(seat => room.seats[seat] && !room.seats[seat].account),
      tutorial: room.kind === 'tutorial', challenge: room.kind === 'challenge',
      ...(room.tutorialStage && { tutorialStage: room.tutorialStage,
        tutorialCleared: finishedLesson && !!room.recorded, tutorialSaving: finishedLesson && !room.recorded,
        ...(viewer === 'p1' && room.tutorialReward && { tutorialReward: room.tutorialReward }) }),
      ...(room.challenge && { challengeId: room.challenge.id }),
      remainingMs: room.deadline === undefined ? room.remaining : Math.max(0, room.deadline - clockAt),
      ...(room.game?.pendingChoice?.mode === 'cipher' && !isPractice(room) && {
        cipherRemainingMs: room.cipherDeadline === undefined ? turnLimit(1) : Math.max(0, room.cipherDeadline - clockAt),
      }),
      ...(room.game && (playingSide === room.game.active || watchesInspection) && !isPractice(room) && timedTurnView(room.game.pendingChoice, room.game.active) && {
        inspectionClock: { remainingMs: room.viewDeadline === undefined ? room.viewRemaining ?? turnLimit(2) : Math.max(0, room.viewDeadline - clockAt),
          limitMs: turnLimit(2) },
      }),
      ...(playingSide && viewer !== 'public' && { mutedCipherIds: room.game?.players[playingSide].mutedCipherIds ?? [],
        ...(room.draftResult && !room.recorded && { settlingDraft: true as const }),
        ...(room.seats[viewer]?.portalOrigin && { returnToPlaza: true }),
        ratingResult: room.ratingResults?.[playingSide],
        matchGold: room.matchGold?.[playingSide],
        ...(!room.incident && room.game?.phase === 'ended' && room.seats.p1?.account && room.seats.p2?.account && { fullReplay: {
          approved: !!room.replayApprovals?.has(viewer), available: room.replayApprovals?.size === 2,
        } }),
        ...(room.draft && !room.intro && { draft: { ...arenaView(room.draft, viewer, clockAt), ...(absent.length && { deadline: undefined }) } }) }),
      frame: selected && selected.revision !== after ? { ...selected, ...(missed && { steps: [] }) } : undefined,
    }
  }

  function authenticate(ticket: RoomTicket | undefined, account: string) {
    if (!ticket || (ticket.seat !== 'p1' && ticket.seat !== 'p2') || typeof ticket.room !== 'string' || typeof ticket.token !== 'string') {
      throw new RoomError('房间凭证无效。')
    }
    const room = rooms.get(ticket.room)
    if (!room || room.seats[ticket.seat]?.token !== ticket.token || room.seats[ticket.seat]?.account !== account) {
      throw new RoomError('房间不存在或凭证已失效。')
    }
    return room
  }

  function resume(account: string, kind?: Room['kind']): RoomTicket | undefined {
    const ticket = activeRooms.get(account)
    if (!ticket) return
    const room = rooms.get(ticket.room)
    if (room && !room.incident && (!matchEnded(room) || !room.disconnectedResult && room.game?.puzzle?.result === 'failed' ||
      (room.kind === 'ranked' && !!onFinish && !room.recorded)) && (!kind || room.kind === kind)) return ticket
  }

  function activeMatch(account: string): ActiveOnlineMatch | undefined {
    const ticket = resume(account)
    if (!ticket) return
    const room = rooms.get(ticket.room)!
    const side = controlledSide(room.game, ticket.seat)
    const turn = room.game ? onlineTurn(room.game, side) : 'opening'
    const countdown = room.disconnectPausedAt === undefined && turn === 'your-turn' && room.deadline !== undefined
      ? { deadline: room.deadline, serverTime: clock() } : undefined
    const awaitingChoice = room.game?.pendingChoice?.owner === side
    const intro = matchIntroFor(room, ticket.seat, clock())
    return { ticket, mode: room.kind, turn, ...(room.seats[ticket.seat]?.portalOrigin && { returnToPlaza: true }),
      ...(room.queueMatched && { queueMatched: true }), ...(intro && { matchIntro: intro }),
      ...(countdown && { countdown }), ...(awaitingChoice && { awaitingChoice }) }
  }

  function seatAtTable(account: string) {
    for (const table of tables) {
      const seat = seatsAtTable(table).find(side => table.seats[side]?.account === account)
      if (seat) return { table, seat }
    }
  }

  function leaveWaitingAreas(account: string) {
    for (const queue of Object.values(queues)) queue.delete(account)
    plazaWatchers.delete(account)
    clearPlazaReturn(account)
    leavePlaza(account)
  }

  function clearPlazaReturn(account: string) {
    portalOrigins.delete(account)
    const ticket = activeRooms.get(account)
    const player = ticket && rooms.get(ticket.room)?.seats[ticket.seat]
    if (player) player.returnedToPlaza = true
  }

  function recallPlazaBodies(room: Room) {
    for (const player of Object.values(room.seats)) {
      if (player.account && (room.kind === 'plaza' || player.portalOrigin)) {
        plazaPresence.recall(player.account)
        plazaPresence.touch(player.account, clock())
      }
    }
  }

  function hasPlazaSettlementBody(account: string, now: number) {
    const ticket = activeRooms.get(account)
    const room = ticket && rooms.get(ticket.room)
    return !!(ticket && room?.plazaTable && room.finishedAt !== undefined && !room.disconnectedResult &&
      !room.seats[ticket.seat]?.returnedToPlaza && now - room.finishedAt < disconnectGraceMs)
  }

  function activePlazaBody(account: string): PlazaBody | undefined {
    const ticket = activeRooms.get(account)
    const room = ticket && rooms.get(ticket.room)
    if (!ticket || !room || matchEnded(room)) return
    const table = room.plazaTable
    if (table) return { room: ticket.room, table: table.id, point: plazaSeatPosition(table, ticket.seat) }
    const point = room.seats[ticket.seat]?.portalOrigin
    if (point) return { room: ticket.room, point }
  }

  function returnFromPlazaMatch(account: string) {
    const ticket = activeRooms.get(account)
    if (!ticket) return
    const room = rooms.get(ticket.room)
    const player = room?.seats[ticket.seat]
    if (room && player?.portalOrigin && !player.returnedToPlaza && matchEnded(room)) {
      player.returnedToPlaza = true
      return { spawn: player.portalOrigin }
    }
    if (!room?.plazaTable || !matchEnded(room) || !player || player.returnedToPlaza) return
    player.returnedToPlaza = true
    return { table: room.plazaTable.id, spawn: plazaSeatPosition(room.plazaTable, ticket.seat) }
  }

  function releaseInvite(table: Table, seat: PlayerId, now: number, dismissed = false) {
    const walker = table.seats[seat]?.walker
    if (walker) {
      plazaPresence.resumeWalking(walker, now, undefined, dismissed)
      delete table.seats[seat]
    }
  }

  function leavePlaza(account: string) {
    if (!plazaWatchers.get(account)?.visibleUntil) plazaWatchers.delete(account)
    if (plazaGames.playing(account)) {
      plazaPresence.recall(account)
      return
    }
    plazaGames.leave(account, clock())
    plazaPresence.leave(account)
    const at = seatAtTable(account)
    if (at && !at.table.room && !at.table.teamRoom) stand(account, at.table, at.seat)
  }

  function renewPlazaWatch(account: string, room: string, now = clock()) {
    const watch = plazaWatchers.get(account)
    if (!watch?.visibleUntil || watch.room !== room || watch.expires <= now) return
    watch.visibleUntil = now + plazaWatchPresenceMs
    watch.expires = now + roomLifetime
    if (plazaPresence.actor(account)) {
      plazaPresence.touch(account, now)
      return
    }
    const body = activePlazaBody(account)
    plazaPresence.visit(account, watch.visitor, now, body?.point ?? watch.body?.point ?? watch.point)
    if (body) {
      if (body.table !== undefined) plazaPresence.seat(account, body.point, now)
      plazaPresence.split(account, now, body.point)
      plazaPresence.stop(account, now, watch.point)
    }
  }

  function stand(account: string, table: Table, seat: PlayerId) {
    const now = clock()
    const neighbor = otherSeat(seat)
    const guest = table.seats[neighbor]
    if (guest?.waitUntil === undefined) releaseInvite(table, neighbor, now)
    else delete guest.overrideDeckId
    if (table.seats[seat]?.arrival !== undefined) plazaPresence.stop(account, now)
    delete table.seats[seat]
    plazaPresence.seat(account, undefined, now)
  }

  const tableLocked = (table: Table) => table.mode === 'activity' && (!activity.open || !eligibleDecks.length)
  const plazaMode = (account: string) => {
    const seated = seatAtTable(account)
    return seated && tableMode(seated.table)
  }

  function startTable(table: Table) {
    if (table.team) {
      if (draining || tableLocked(table) || table.teamRoom || !teamSeats.every(seat => {
        const member = table.seats[seat]
        return !!member?.identity && member.arrival === undefined
      }) || !hasRoomCapacity(table.ai === true)) return
      const identities = Object.fromEntries(teamSeats.map(seat => {
        const member = table.seats[seat]!
        const identity = member.identity!
        return [seat, member.walker && eligibleDecks.length ? { ...identity,
          deck: eligibleDecks[Math.floor(plazaRandom() * eligibleDecks.length)] } : identity]
      })) as Record<PlayerId, RoomIdentity>
      const accounts = Object.fromEntries(teamSeats.map(seat => [seat, table.seats[seat]!.account ?? null])) as Record<PlayerId, string | null>
      table.teamRoom = teamPlaza()?.startPlaza(table.mode === 'arena' ? 'arena' : table.mode === 'activity' ? 'activity' : 'casual', accounts, identities)
      return
    }
    const { p1, p2 } = table.seats
    if (draining || tableLocked(table) || table.room || !p1?.identity || !p2?.identity || p1.arrival !== undefined || p2.arrival !== undefined ||
      !hasRoomCapacity(!p1.account && !p2.account)) return
    const participant = (seat: PlayerId, player: typeof p1 & { identity: RoomIdentity }) => {
      const identity = player.identity
      if (player.walker && table.mode !== 'arena' && !player.overrideDeckId) {
        return { identity: { ...identity, deck: eligibleDecks[Math.floor(plazaRandom() * eligibleDecks.length)] } }
      }
      if (table.mode !== 'activity') return { account: player.account, identity }
      const deck = eligibleDecks[seat === 'p1' ? 0 : 1] ?? eligibleDecks[0]
      return { account: player.account, identity: { ...identity, deck } }
    }
    table.room = createMatch('plaza', participant('p1', { ...p1, identity: p1.identity }), participant('p2', { ...p2, identity: p2.identity }),
      { plazaTable: table, firstSeat: randomFirstSeat(),
        ...(tableMode(table) === 'classic' && !p1.account && !p2.account && p1.walker && p2.walker &&
          !p1.overrideDeckId && !p2.overrideDeckId && { randomAiExperience: true }) })
    delete table.nextGuestCheck
  }

  function clearFinishedTable(table: Table, now: number, room?: Room) {
    const completed = !!room && matchEnded(room)
    const winner = room?.draftResult?.winner ?? room?.game?.winner
    const sleep = table.ai && onlinePlaza?.() === false
    table.seats = Object.fromEntries(participants.flatMap(seat => {
      const player = table.seats[seat]
      if (!player) return []
      if (player.account) {
        plazaPresence.recall(player.account)
        plazaPresence.seat(player.account, undefined, now)
      }
      if (!player.walker) return []
      const canPlayAgain = !completed || plazaPresence.completeGame(player.walker)
      if (sleep) { plazaPresence.returnToQueue(player.walker); return [] }
      const disposition = table.ai && completed ? plazaAiSeatAfterGame(seat, winner, canPlayAgain)
        : !canPlayAgain ? 'exit' : table.ai && seat === 'p2' ? 'stay' : 'roam'
      if (disposition === 'exit') plazaPresence.releaseWalker(player.walker, now)
      else if (disposition === 'stay') {
        const nextSeat = !completed || winner ? 'p1' : seat
        if (nextSeat !== seat) plazaPresence.moveSeatedWalker(player.walker, plazaSeatPosition(table, nextSeat), now)
        return [[nextSeat, player]]
      } else plazaPresence.resumeWalking(player.walker, now, table.ai && completed && seat === winner ? table.id : undefined)
      return []
    }))
  }

  function assignGuest(table: Table, seat: PlayerId, now: number, actorId?: string,
    kind: 'invite' | 'autonomous' | 'reassign' = 'invite', solo = false) {
    const invited = plazaPresence.invite(plazaSeatPosition(table, seat), now, table.id, actorId, kind)
    if (!invited) return false
    const { actor, arrival } = invited
    const { name, skin } = actor
    table.seats[seat] = { name, skin, walker: actor.id, arrival,
      identity: { name, skin, deck: eligibleDecks[0], tier: 1 },
      ...(kind === 'autonomous' && { spontaneous: true }), ...(solo && { waitUntil: arrival + 15_000 + plazaRandom() * 15_000 }) }
    return true
  }

  function recallWaitingGuest(table: Table, seat: PlayerId, now: number) {
    for (const waiting of tables) {
      if (waiting.ai || waiting.room || waiting.team) continue
      const previousSeat = participants.find(side => waiting.seats[side]?.waitUntil !== undefined && !waiting.seats[otherSeat(side)])
      const walker = previousSeat && waiting.seats[previousSeat]?.walker
      if (walker && assignGuest(table, seat, now, walker, 'reassign')) {
        delete waiting.seats[previousSeat]
        return
      }
    }
  }

  function updateFreeSeats(now: number, active: boolean) {
    const empty: Table[] = []
    for (const table of tables) {
      if (table.ai || table.room || table.team) continue
      const only = participants.find(seat => table.seats[seat] && !table.seats[otherSeat(seat)])
      const occupant = only && table.seats[only]
      if (only && occupant && occupant.waitUntil !== undefined && (!active || occupant.waitUntil <= now)) {
        releaseInvite(table, only, now)
      }
      if (!active || tableLocked(table)) { delete table.nextGuestCheck; continue }
      if (occupant?.account && occupant.arrival === undefined && only) tryAutoSeat(table, otherSeat(only), now)
      else if (freeSeatingActive && !table.seats.p1 && !table.seats.p2) empty.push(table)
      else delete table.nextGuestCheck
    }
    for (const table of empty) tryAutoSeat(table, 'p1', now, true)
  }

  function tryAutoSeat(table: Table, seat: DuelPlayerId, now: number, solo = false) {
    table.nextGuestCheck ??= now + 6000 + plazaRandom() * 8000
    if (now < table.nextGuestCheck) return
    delete table.nextGuestCheck
    if (plazaRandom() < .65) assignGuest(table, seat, now, undefined, 'autonomous', solo)
  }

  function updatePlaza(now: number) {
    const open = onlinePlaza?.()
    plazaPresence.tick(now, leavePlaza, open, account => {
      return (plazaWatchers.get(account)?.visibleUntil ?? 0) > now || plazaGames.watching(account, now) ||
        plazaGames.playing(account) || !!activePlazaBody(account) || hasPlazaSettlementBody(account, now)
    })
    for (const table of [...tables].sort((a, b) => Number(!!a.team) - Number(!!b.team))) {
      if (table.room || table.teamRoom) continue
      if (open === false && table.ai) {
        for (const seat of seatsAtTable(table)) {
          const guest = table.seats[seat]?.walker
          if (guest) plazaPresence.returnToQueue(guest)
        }
        table.seats = {}
        continue
      }
      for (const seat of seatsAtTable(table)) {
        const player = table.seats[seat]
        if (player?.arrival === undefined || now < player.arrival) continue
        if (draining) {
          if (player.account !== undefined) stand(player.account, table, seat)
          else releaseInvite(table, seat, now)
        }
        else {
          delete player.arrival
          if (player.account !== undefined) {
            plazaPresence.seat(player.account, plazaSeatPosition(table, seat), now)
            freeSeatingActive = true
          }
          else if (player.walker) plazaPresence.seatWalker(player.walker)
          if (!table.ai) startTable(table)
        }
      }
      if (!draining && !tableLocked(table) && table.ai && (open ?? plazaPresence.hasVisitors()) && hasRoomCapacity(true)) {
        const vacancies = seatsAtTable(table).filter(seat => !table.seats[seat])
        if (!table.team || plazaPresence.availableWalkers(table.id) >= vacancies.length) for (const seat of vacancies) {
          if (!assignGuest(table, seat, now) && !table.team) recallWaitingGuest(table, seat, now)
        }
        startTable(table)
      } else if (!table.ai) startTable(table)
    }
    const active = !draining && open !== false && plazaPresence.hasVisitors()
    if (!active) freeSeatingActive = false
    updateFreeSeats(now, active)
  }

  function plazaView(account: string, returnedToTable?: number): PlazaView {
    const at = seatAtTable(account)
    const approach = plazaWatchers.get(account)
    const now = clock()
    return { actors: plazaPresence.view(account), self: plazaPresence.controlled(account)?.id, selfActor: plazaPresence.actor(account)?.id,
      serverTime: now, entrances: plaza.entrances ?? defaultPlazaEntrances,
      ...(returnedToTable !== undefined && { returnedToTable }),
      ...(approach && !approach.visibleUntil && approach.expires > now && (!approach.body || resume(account)?.room === approach.body.room) &&
        { watchApproach: { room: approach.room, ready: approach.arrival <= now } }),
      ownGameTable: plazaGames.membership(account)?.id,
      activeGame: plazaGames.active(account),
      tables: [...tables.map(table => ({ id: table.id, x: table.x, y: table.y, ai: table.ai, mode: table.mode, team: table.team,
        teamRoom: table.teamRoom, locked: tableLocked(table) || undefined,
        playing: !!(table.room || table.teamRoom), seats: Object.fromEntries(
      seatsAtTable(table).flatMap(seat => {
        const player = table.seats[seat]
        return player ? [[seat, { name: player.name, skin: player.skin, ready: !!player.identity && player.arrival === undefined,
          arriving: player.arrival !== undefined, ai: !!player.walker,
          actorId: player.account ? plazaPresence.actor(player.account)?.id : undefined,
          ...(player.spontaneous && { spontaneous: true }),
          ...(player.waitUntil !== undefined && !table.seats[otherSeat(seat)] && { waitingForPlayer: true }),
          ...(!table.team && at?.table === table && seat !== at.seat && player.walker && !table.room &&
            { guestId: player.walker, guestDeckId: tableMode(table) === 'classic' ? player.overrideDeckId : undefined }) }]] : []
      }),
    ), match: table.room ? publicTable(table.room, account) : table.teamRoom ? teamPlaza()?.plazaBetting(table.teamRoom, account) : undefined })), ...plazaGames.view(account)], ...(at && { own: { table: at.table.id, seat: at.seat,
      ticket: at.table.room ? resume(account, 'plaza') : undefined } }) }
  }

  function publicTable(code: string, account: string) {
    const room = rooms.get(code)!
    const game = room.game
    const totals = { p1: 0, p2: 0 }
    for (const wager of room.wagers!.values()) totals[wager.side] += wager.amount
    const player = (seat: PlayerId) => {
      const side = game!.players[controlledSide(game, seat)]
      return { hp: side.health, deck: side.deck.length }
    }
    const tipPercent = participants.some(seat => room.seats[seat]?.account) ? plazaTipPercent : 0
    return { room: code, open: bettingOpen(room), own: room.wagers!.get(account), totals, tipPercent,
      ...(room.bettingDeadline !== undefined && { secondsToClose: Math.max(0, Math.ceil((room.bettingDeadline - clock()) / 1000)) }),
      round: game ? game.round ?? Math.ceil(game.turn / 2) : 0, ...(game && { players: { p1: player('p1'), p2: player('p2') } }) }
  }

  function friendMatch(account: string, friend: string): FriendMatch | undefined {
    const ticket = resume(friend)
    const room = ticket && rooms.get(ticket.room)
    if (!ticket || !room || room.intro?.context.source === 'queue') return
    return { room: room.code, mode: room.kind, seat: controlledSide(room.game, ticket.seat), opponent: resume(account)?.room === room.code,
      ...(room.plazaTable && { table: room.plazaTable.id, needsWager: bettingOpen(room) && !room.wagers?.has(account) }) }
  }

  function watchFriend(account: string, friend: string, code: string, revision: number, catchUp = false): RoomView {
    const room = rooms.get(code)
    const seat = room && participants.find(side => room.seats[side]?.account === friend)
    if (!room || !seat || room.intro) throw new RoomError('好友的对局已结束或无法观战。')
    if (participants.some(side => room.seats[side]?.account === account)) throw new RoomError('无法观战你参与的对局。')
    if (room.kind === 'plaza') throw new RoomError('请前往广场的牌桌观战。')
    return friendSpectatorView(room, account, seat, revision, catchUp)
  }

  function friendSpectatorView(room: Room, account: string, seat: PlayerId, revision: number, catchUp: boolean) {
    if (room.kind === 'ranked') return spectatorView(room, 'public', revision, seat, catchUp)
    const seats = room.spectatorMainSeats ??= new Map()
    const previous = seats.get(account)
    if (previous && previous !== seat) throw new RoomError('这场对局已经选定主视角，可继续观战原来的牌手。')
    seats.set(account, seat)
    return spectatorView(room, seat, revision, seat, catchUp)
  }

  function followFriend(account: string, friend: string, code: string, revision: number, catchUp = false): FriendWatchView {
    const candidate = rooms.get(code)
    const previous = candidate && participants.some(side => candidate.seats[side]?.account === friend) ? candidate : undefined
    const active = activeRooms.get(friend)
    const next = active && rooms.get(active.room)
    // Let the viewer receive the previous result before moving to the next room.
    const room = previous && matchEnded(previous) && revision < previous.revision ? previous : next ?? previous
    const seat = room && participants.find(side => room.seats[side]?.account === friend)
    if (!room || !seat || room.intro?.context.source === 'queue' ||
        participants.some(side => room.seats[side]?.account === account)) return { waiting: 'match' }
    if (room.kind === 'plaza' && bettingOpen(room) && !room.wagers?.has(account)) return { waiting: 'wager' }
    const after = room.code === code ? revision : -1
    if (room.kind === 'plaza') {
      const now = clock()
      const approach = plazaWatchers.get(account)
      if (approach?.room === room.code && approach.arrival <= now && approach.expires > now) {
        approach.visibleUntil ??= now + plazaWatchPresenceMs
        renewPlazaWatch(account, room.code, now)
      }
      room.watchedUntil = now + 12_000
      return { room: room.code, view: spectatorView(room, 'public', after, seat, catchUp) }
    }
    // The existing intro and draft projections keep private information out of public views.
    return { room: room.code, view: room.intro
      ? spectatorView(room, 'public', after, seat, catchUp)
      : friendSpectatorView(room, account, seat, after, catchUp) }
  }

  function spectatorView(room: Room, audience: SpectatorAudience, revision: number, seat?: PlayerId, catchUp = false): RoomView {
    const audiences = room.spectatorAudienceUntil ??= {}
    audiences[audience] = clock() + 12_000
    const base = view(room, 'public', revision, audience, seat, catchUp)
    const frame = base.frame ?? (room.game && room.revision !== revision ? spectatorFrame(room, audience, []) : undefined)
    return { ...base, frame, ...(seat && { spectatorSeat: controlledSide(frame?.game ?? room.game, seat) }),
      spectatorVisibility: audience === 'full' || audience === 'public' ? audience : 'player' }
  }

  function queueView(account: string, mode: QueueMode): MatchQueueView {
    const queue = queues[mode]
    const entry = queue.get(account)
    const ticket = resume(account, mode)
    const room = ticket && rooms.get(ticket.room)
    const matchIntro = room ? matchIntroFor(room, ticket.seat, clock()) : undefined
    return { count: queue.size, queued: !!entry, ...(entry && { queue: queueState(mode, entry) }),
      ticket, ...(matchIntro && { matchIntro }) }
  }

  function matchQueuedPlayers(mode: QueueMode) {
    const queue = queues[mode]
    while (queue.size >= 2 && hasRoomCapacity()) {
      const [[first, firstEntry], [second, secondEntry]] = [...queue]
      createMatch(mode, { account: first, identity: firstEntry.identity }, { account: second, identity: secondEntry.identity }, { fromQueue: true })
      queue.delete(first)
      queue.delete(second)
    }
  }

  function matchQueuedComputer(now: number) {
    const queue = queues.casual
    if (queue.size !== 1 || !eligibleDecks.length || !botSkins.length) return
    const [account, entry] = queue.entries().next().value!
    if (!entry.allowComputer || now - entry.joinedAt < casualComputerWaitMs || !hasRoomCapacity()) return
    const deck = eligibleDecks[seed() % eligibleDecks.length]
    const skin = botSkins[seed() % botSkins.length].id
    createMatch('casual', { account, identity: entry.identity },
      { identity: { name: aiPlayerName(skin, plazaSkins), skin, deck, tier: 1 } },
      { fromQueue: true, firstSeat: randomFirstSeat(), randomAiExperience: true })
    queue.delete(account)
  }

  function queueState(mode: QueueMode, { joinedAt, allowComputer }: { joinedAt: number; allowComputer?: true }): ActiveOnlineQueue {
    return { mode, joinedAt, serverTime: clock(), ...(allowComputer && { allowComputer }) }
  }

  function activeQueue(account: string): ActiveOnlineQueue | undefined {
    for (const mode of queueModes) {
      const entry = queues[mode].get(account)
      if (entry) return queueState(mode, entry)
    }
  }

  function replayFor(room: Room, code: string, audience: SpectatorAudience) {
    if (room.incident) throw new RoomError('对局异常中止，故障录像仅供开发测试查看。')
    if (room.game?.phase !== 'ended' || !room.recording) throw new RoomError('对局结算后才能下载录像。')
    const { names, skins } = view(room, 'public', room.revision)
    const replay = buildReplay(room.recording, battleCatalog, { id: 'online-' + code,
      savedAt: clock(), names, skins, title: names.p1 + ' 对阵 ' + names.p2 }, audience === 'full' ? undefined : audience === 'public'
      ? { audience, game: state => projectSpectatorGame(state, audience, true), steps: steps => projectSpectatorSteps(steps, audience, true) }
      : { audience, game: state => projectOnlineGame(state, audience, true, true),
        steps: steps => projectOnlineSteps(steps, audience, true, true) })
    if (replay.frames.at(-1)?.board.winner !== room.game.winner || replay.frames.at(-1)?.board.phase !== 'ended') {
      throw new RoomError('本局录像无法复现结算。')
    }
    return replay
  }

  function handle(request: RoomRequest, account: string, progress: readonly string[] = [], visitor?: PlazaVisitor): RoomView | PlazaView | PlazaGameView | MatchQueueView | MatchReplay | ActiveOnlineMatch | ChallengeMapView | null {
    if (!request || typeof request !== 'object') throw new RoomError('请求格式无效。')
    if (request.command === 'plaza-game') {
      const now = clock()
      plazaGames.tick(now, draining)
      const actor = plazaPresence.actor(account)
      const atGameTable = (table: PlazaPoint, current = actor) => {
        const point = plazaTableApproach(table)
        return current?.area === 'game-hall' && current.motion.end <= now && Math.hypot(current.motion.to.x - point.x, current.motion.to.y - point.y) < .04
      }
      const view = plazaGames.handle(request, account, visitor ?? actor, now, table => {
        return !draining && !seatAtTable(account) && !resume(account) &&
          !Object.values(queues).some(queue => queue.has(account)) && atGameTable(table)
      }, () => !draining && hasRoomCapacity(), table => atGameTable(table, plazaPresence.controlled(account)))
      if (view) plazaPresence.touch(account, now)
      return view
    }
    if (plazaGames.membership(account) && (['sit', 'enqueue', 'start-arena-ai', 'start-activity', 'start-ai',
      'start-tutorial', 'start-challenge', 'plaza-portal'].includes(request.command) ||
      ['plaza-move', 'plaza-approach-table', 'plaza-area'].includes(request.command) && !plazaGames.anchor(account)?.away)) {
      throw new RoomError('请先离开当前游戏桌。')
    }
    const returning = visitor && request.command === 'plaza' ? returnFromPlazaMatch(account) : undefined
    const body = visitor && request.command === 'plaza' ? activePlazaBody(account) : undefined
    if (visitor && request.command !== 'plaza-watch-return') {
      const now = clock()
      const joined = !plazaPresence.actor(account)
      const game = plazaGames.anchor(account)
      plazaPresence.visit(account, visitor, now, game?.point ?? body?.point ?? returning?.spawn ?? portalOrigins.get(account)?.point)
      const at = seatAtTable(account)
      if (game) {
        if (joined) plazaPresence.seat(account, game.point, now, 'game-hall')
        if (game.away && request.command === 'plaza') plazaPresence.split(account, now, game.point)
      }
      if (joined && at && at.table.seats[at.seat]?.arrival === undefined)
        plazaPresence.seat(account, plazaSeatPosition(at.table, at.seat), now)
      if (body) plazaPresence.split(account, now, body.point)
      if (at) Object.assign(at.table.seats[at.seat]!, visitor)
      updatePlaza(now)
    }
    if (request.command === 'plaza-approach-watch') {
      const room = rooms.get(request.room)
      const table = room?.plazaTable
      if (!room || !table || table.room !== room.code || matchEnded(room)) throw new RoomError('这场对局已离开牌桌。')
      if (resume(account)?.room === room.code) throw new RoomError('无法观战你正在参与的对局。')
      const seated = seatAtTable(account)
      if (seated && !seated.table.room) throw new RoomError('请先从当前牌桌起立。')
      if (bettingOpen(room) && !room.wagers?.has(account)) throw new RoomError('请先下注，或等待收盘。')
      const now = clock()
      const point = plazaTableApproach(table)
      const body = activePlazaBody(account)
      const game = plazaGames.anchor(account)
      if (body) plazaPresence.split(account, now, body.point)
      else if (game?.away) plazaPresence.split(account, now, game.point)
      else plazaPresence.recall(account)
      plazaPresence.travel(account, 'square', gameHallEntrance, now)
      const arrival = plazaPresence.move(account, point, now)
      const actor = plazaPresence.controlled(account)
      if (arrival === undefined || !actor) throw new RoomError('请先进入广场。')
      plazaWatchers.set(account, { room: room.code, table: table.id, point, arrival, expires: arrival + 30_000,
        visitor: { name: actor.name, skin: actor.skin }, body })
      return plazaView(account)
    }
    if (request.command === 'plaza-watch-return') {
      const approach = plazaWatchers.get(account)
      if (approach?.room === request.room && (approach.visibleUntil || approach.body)) {
        plazaWatchers.delete(account)
        const { body } = approach
        const now = clock()
        const activeBody = activePlazaBody(account)
        if (body && !activeBody) plazaPresence.recall(account)
        if (visitor) {
          const joined = !plazaPresence.actor(account)
          plazaPresence.visit(account, visitor, now, activeBody?.point ?? body?.point ?? approach.point)
          if (joined && activeBody?.table !== undefined) plazaPresence.seat(account, activeBody.point, now)
          if (activeBody) plazaPresence.split(account, now, activeBody.point)
          else if (body?.table !== undefined) plazaPresence.seat(account, undefined, now)
        }
        return plazaView(account, activeBody ? approach.table : body?.table ?? approach.table)
      }
      return plazaView(account)
    }
    if (request.command === 'match-status') return activeMatch(account) ?? null
    if (request.command === 'start-arena-ai') {
      if (!arenaAiOpen) throw new RoomError('传统人机尚未开放。')
      if (draining || resume(account) || seatAtTable(account) || Object.values(queues).some(queue => queue.has(account))) {
        throw new RoomError('请先离开当前桌席、对局或队列。')
      }
      const identity = identityOf(request.identity)
      const player = { account, identity }
      const opponent = { identity: { ...identity, name: aiPlayerName(defaultPlayerSkin, publishedPlayerSkins), skin: defaultPlayerSkin, tier: 1 } }
      if (seed() % 2) createMatch('arena', player, opponent)
      else createMatch('arena', opponent, player)
      return { ticket: resume(account, 'arena'), count: 0, queued: false }
    }
    if (request.command === 'start-activity') {
      if (!activity.open) throw new RoomError('人机活动尚未开放。')
      if (draining || resume(account) || seatAtTable(account) || Object.values(queues).some(queue => queue.has(account))) {
        throw new RoomError('请先离开当前桌席、对局或队列。')
      }
      createMatch('activity', { account, identity: identityOf(request.identity) }, { identity: identityOf(request.opponent) },
        { firstSeat: randomFirstSeat() })
      return { ticket: resume(account, 'activity'), count: 0, queued: false }
    }
    if (request.command === 'challenges') return visibleChallengeMap(challengeLevels(levels, publishedRestrictions, progress, publishedPlayerSkins, pages), pages)
    if (request.command === 'start-challenge') {
      if (draining) throw new RoomError('服务器正在等待已有对局结束，更新后可开始新对局。')
      if (resume(account) || seatAtTable(account) || Object.values(queues).some(queue => queue.has(account))) {
        throw new RoomError('请先离开当前桌席、对局或队列。')
      }
      const level = levels.find(item => item.id === request.id)
      if (!level) throw new RoomError('该挑战关卡不存在。')
      const info = challengeLevels(levels, publishedRestrictions, progress).find(item => item.id === level.id)!
      if (info.locked) throw new RoomError('通过前置关卡「' + info.prerequisiteTitle + '」后解锁。')
      if (info.blocked) throw new RoomError('本关套牌含暂时禁止使用的牌。')
      const empty = { units: [], cards: [] }
      const player = level.kind === 'duel' ? identityOf(request.identity)
        : { name: request.name, skin: defaultPlayerSkin, deck: level.kind === 'fixed' ? level.player : empty, tier: 1 }
      if (bannedDeckCards(player.deck, publishedRestrictions.cards).length) throw new RoomError('所选套牌含暂时禁止使用的牌。')
      const aiSkin = challengeOpponentSkin(level, publishedRestrictions)
      const opponent = { name: aiPlayerName(aiSkin, publishedPlayerSkins), skin: aiSkin,
        deck: isPuzzle(level) ? empty : level.opponent, tier: 1 }
      const code = createMatch('challenge', { account, identity: player }, { identity: opponent },
        { challenge: level, firstSeat: isPuzzle(level) ? level.scene.firstSeat ?? openingFirstSeat : openingFirstSeat })
      const intro = matchIntroFor(rooms.get(code)!, 'p1', clock())
      return { ticket: resume(account, 'challenge'), count: 0, queued: false, ...(intro && { matchIntro: intro }) }
    }
    if (draining && (request.command === 'enqueue' || request.command === 'sit' || request.command === 'prepare' ||
      request.command === 'plaza-invite' || request.command === 'plaza-change-guest-deck')) {
      throw new RoomError('服务器正在等待已有对局结束，更新后可开始新对局。')
    }
    if (request.command === 'queue-status' || request.command === 'dequeue' || request.command === 'enqueue') {
      const mode = request.mode ?? 'casual'
      if (!queueModes.includes(mode)) throw new RoomError('对局队列无效。')
      const queue = queues[mode]
      if (request.command === 'queue-status') return queueView(account, mode)
      if (request.command === 'dequeue') {
        queue.delete(account)
        return queueView(account, mode)
      }
      if (request.command !== 'enqueue') throw new RoomError('不支持此操作。')
      if (mode === 'activity' && !activity.open) throw new RoomError('玩家对战活动尚未开放。')
      if (seatAtTable(account) || resume(account, 'plaza')) throw new RoomError('请先从广场起立。')
      if (queue.has(account)) return queueView(account, mode)
      if (resume(account, mode)) throw new RoomError('请从右下角回到对局。')
      if (resume(account) || Object.values(queues).some(other => other.has(account))) throw new RoomError('请先离开当前对局或队列。')
      queue.set(account, { identity: identityOf(request.identity), joinedAt: clock(),
        ...(mode === 'casual' && request.allowComputer === true && { allowComputer: true as const }) })
      matchQueuedPlayers(mode)
      return queueView(account, mode)
    }
    if (request.command === 'ai-status' || request.command === 'start-ai' || request.command === 'start-tutorial') {
      const mode = request.command === 'start-tutorial' ? 'tutorial' : 'ai'
      const ticket = resume(account, mode)
      if (request.command === 'ai-status') return { ticket, count: 0, queued: false }
      if (ticket) throw new RoomError('请从右下角回到对局。')
      if (draining) throw new RoomError('服务器正在等待已有对局结束，更新后可开始新对局。')
      if (resume(account) || seatAtTable(account) || Object.values(queues).some(queue => queue.has(account))) {
        throw new RoomError('请先离开当前桌席、对局或队列。')
      }
      if (request.command === 'start-tutorial') {
        const stage = request.stage ?? 1
        if (!isTutorialStage(stage) || stage > readTutorialStage(readTutorialProgress?.(account)) + 1) {
          throw new RoomError('通过前置教学关卡后解锁。')
        }
        const learner = identityOf({ name: request.name, skin: defaultPlayerSkin, deck: tutorialCourseDecks.p1, tier: 1 })
        const opponent = tutorialOpponent(stage, 'Daniel')
        const skin = registeredPlayerSkin(opponent.skin, publishedPlayerSkins)
        const instructor = { name: aiPlayerName(skin, publishedPlayerSkins), skin, deck: opponent.deck, tier: 1 }
        createMatch(mode, { account, identity: learner }, { identity: instructor }, { tutorialStage: stage })
      } else {
        if (request.turnOrder !== undefined && request.turnOrder !== 'first' && request.turnOrder !== 'second') {
          throw new RoomError('训练先后手设置无效。')
        }
        const firstSeat = request.turnOrder === 'second' ? otherSeat(openingFirstSeat) : openingFirstSeat
        createMatch(mode, { account, identity: identityOf(request.identity) }, { identity: identityOf(request.opponent) }, { firstSeat })
      }
      return { ticket: resume(account, mode), count: 0, queued: false }
    }
    if (request.command === 'watch' || request.command === 'watch-replay' || request.command === 'bet') {
      const room = rooms.get(request.room)
      if (!room && request.command === 'bet') {
        try {
          if (teamPlaza()?.placeBet(request.room, account, request.side, request.amount)) return plazaView(account)
        } catch (error) {
          throw new RoomError(error instanceof Error ? error.message : '下注失败。')
        }
      }
      if (room?.kind !== 'plaza') throw new RoomError('这场广场对局已不在牌桌上。')
      if (request.command === 'watch-replay') return replayFor(room, request.room, room.automated ? 'full' : 'public')
      const open = bettingOpen(room)
      if (request.command === 'watch') {
        const wager = room.wagers!.get(account)
        if (resume(account)?.room === room.code) throw new RoomError('无法观战你正在参与的对局。')
        if (open && !wager) throw new RoomError('下注后可在收盘前观战。')
        const approach = plazaWatchers.get(account)
        const now = clock()
        if (requirePlazaApproach && (!approach || approach.room !== room.code || approach.arrival > now || approach.expires <= now))
          throw new RoomError('请先走到牌桌旁再观战。')
        if (approach?.room === room.code) {
          approach.visibleUntil ??= now + plazaWatchPresenceMs
          renewPlazaWatch(account, room.code, now)
        }
        room.watchedUntil = now + 12_000
        const spectator = spectatorView(room, room.automated ? 'full' : 'public', request.revision, wager?.side, request.catchUp === true)
        const body = approach?.body
        const returned = body && activePlazaBody(account)?.room !== body.room
        return { ...spectator,
          ...(body && { spectatorClone: { bodyTable: body.table, ...(returned && { returned: true }) } }) }
      }
      if (!open || !onBet || !participants.includes(request.side) || Object.values(room.seats).some(seat => seat.account === account)) {
        throw new RoomError('这场对局当前无法下注。')
      }
      const previous = room.wagers!.get(account)
      if (previous && previous.side !== request.side) throw new RoomError('本局只能向同一位牌手追加下注。')
      const wager = { side: request.side, amount: request.amount }
      const amount = (previous?.amount ?? 0) + wager.amount
      if (!Number.isSafeInteger(wager.amount) || wager.amount < 1 || !Number.isSafeInteger(amount)) throw new RoomError('请输入有效的整数金币。')
      onBet(account, request.room, wager)
      room.wagers!.set(account, { ...wager, amount })
      return plazaView(account)
    }
    if (request.command === 'plaza') return plazaView(account, returning?.table)
    if (request.command === 'plaza-area') {
      if (request.area !== 'square' && request.area !== 'game-hall') throw new RoomError('广场区域无效。')
      const now = clock()
      if (seatAtTable(account) && !plazaPresence.controlled(account)?.clone ||
        !plazaPresence.travel(account, request.area, request.area === 'game-hall' ? gameHallExit : gameHallEntrance, now)) {
        throw new RoomError('请先从当前牌桌起立。')
      }
      plazaWatchers.delete(account)
      updatePlaza(now)
      return plazaView(account)
    }
    if (request.command === 'plaza-portal') {
      const actor = plazaPresence.actor(account)
      if (!actor || actor.area === 'game-hall' || seatAtTable(account) || resume(account) || Object.values(queues).some(queue => queue.has(account)) || !queueModes.includes(request.mode)) {
        throw new RoomError('请先走到当前模式的传送门旁。')
      }
      const now = clock()
      const point = actor.motion.to
      const portal = (plaza.entrances ?? defaultPlazaEntrances)[request.mode]
      if (actor.motion.end > now || Math.hypot(point.x - portal.x, point.y - portal.y) > .24) {
        throw new RoomError('请先走到当前模式的传送门旁。')
      }
      portalOrigins.set(account, { mode: request.mode, point, visitor: { name: actor.name, skin: actor.skin, cosmetics: actor.cosmetics } })
      return null
    }
    if (request.command === 'plaza-leave') {
      plazaWatchers.delete(account)
      const body = activePlazaBody(account)
      if (body && body.table === undefined) {
        plazaPresence.recall(account)
        return null
      }
      const portal = portalOrigins.get(account)
      if (!portal || !queues[portal.mode].has(account)) clearPlazaReturn(account)
      leavePlaza(account)
      return null
    }
    if (request.command === 'plaza-approach-table') {
      const target = plaza.tables.find(table => table.id === request.table)
      if (!target) throw new RoomError('牌桌不存在。')
      const seated = seatAtTable(account)
      if (seated && !seated.table.room) throw new RoomError('请先从当前牌桌起立。')
      const ticket = resume(account)
      const body = activePlazaBody(account)
      const now = clock()
      if (body) plazaPresence.split(account, now, body.point)
      const area = target.game ? 'game-hall' : 'square'
      plazaPresence.travel(account, area, target.game ? gameHallExit : gameHallEntrance, now)
      const arrival = plazaPresence.move(account, plazaTableApproach(target), now)
      if (arrival === undefined) throw new RoomError('请先进入广场。')
      plazaWatchers.delete(account)
      if (!ticket && !Object.values(queues).some(queue => queue.has(account))) portalOrigins.delete(account)
      return plazaView(account)
    }
    if (request.command === 'plaza-move') {
      if (!plazaPoint(request.point)) throw new RoomError('广场移动位置无效。')
      const at = seatAtTable(account)
      const clone = plazaPresence.controlled(account)?.clone
      if (!clone && (at || activePlazaBody(account))) throw new RoomError('请先离开当前桌席或对局。')
      const now = clock()
      plazaWatchers.delete(account)
      if (!Object.values(queues).some(queue => queue.has(account)) && !resume(account)) portalOrigins.delete(account)
      if (at && !clone) plazaPresence.seat(account, undefined, now)
      plazaPresence.move(account, request.point, now)
      return plazaView(account)
    }
    if (request.command === 'sit') {
      const table = tables.find(item => item.id === request.table)
      if (!table || !seatsAtTable(table).includes(request.seat)) throw new RoomError('桌号或座位无效。')
      if (tableLocked(table)) throw new RoomError('活动桌当前未开放。')
      if (table.ai || table.seats[request.seat] || table.room || table.teamRoom) throw new RoomError('这个座位已被占用。')
      if (seatAtTable(account) || resume(account) || Object.values(queues).some(queue => queue.has(account))) throw new RoomError('请先离开当前桌席、对局或匹配队列。')
      const now = clock()
      plazaWatchers.delete(account)
      plazaPresence.travel(account, 'square', gameHallEntrance, now)
      const position = plazaSeatPosition(table, request.seat)
      const arrival = plazaPresence.move(account, position, now)
      table.seats[request.seat] = { account, name: request.name, ...visitor,
        ...(arrival !== undefined && arrival > now && { arrival }) }
      if (arrival === now) {
        plazaPresence.seat(account, position, now)
        freeSeatingActive = true
      }
      return plazaView(account)
    }
    if (request.command === 'plaza-invite' || request.command === 'plaza-cancel-invite' || request.command === 'plaza-change-guest-deck') {
      const at = seatAtTable(account)
      if (!at || at.table.team || at.table.room || at.table.seats[at.seat]?.arrival !== undefined) throw new RoomError('请先在空桌入座。')
      const opponent = otherSeat(at.seat)
      if (request.command === 'plaza-cancel-invite') {
        const guest = at.table.seats[opponent]
        if (guest?.spontaneous && guest.arrival !== undefined) throw new RoomError('请等人机入座后再请离。')
        releaseInvite(at.table, opponent, clock(), true)
      } else if (request.command === 'plaza-change-guest-deck') {
        if (tableMode(at.table) !== 'classic') throw new RoomError('此桌的套牌由模式决定。')
        const guest = at.table.seats[opponent]
        if (!guest?.walker || guest.walker !== request.guestId || !guest.identity || !onGuestDeckChange) {
          throw new RoomError('当前没有可更换套牌的受邀人机。')
        }
        const deckId = request.deckId
        if (typeof deckId !== 'string' || !deckId) throw new RoomError('请选择可对战的套牌。')
        const proposed = exampleById.get(deckId) ?? request.deck
        const { deck } = identityOf({ ...guest.identity, deck: proposed }, plazaSkins)
        if (bannedDeckCards(deck, plazaRestrictions.cards).length) throw new RoomError('这套套牌当前不可用。')
        if (deckId === guest.overrideDeckId) return plazaView(account)
        onGuestDeckChange(account, plazaGuestDeckPrice)
        guest.identity = { ...guest.identity, deck: { units: deck.units, cards: deck.cards } }
        guest.overrideDeckId = deckId
      } else {
        if (at.table.seats[opponent]) throw new RoomError('对面的座位已被占用。')
        if (request.actorId !== undefined && typeof request.actorId !== 'string') throw new RoomError('请选择有效的人机。')
        if (!assignGuest(at.table, opponent, clock(), request.actorId)) throw new RoomError('目前没有可邀请的人机。')
      }
      return plazaView(account)
    }
    if (request.command === 'stand' || request.command === 'unprepare' || request.command === 'prepare') {
      const at = seatAtTable(account)
      if (!at || at.table.room || at.table.teamRoom) throw new RoomError('当前无法更改座位或准备状态。')
      if (request.command !== 'stand' && at.table.seats[at.seat]?.arrival !== undefined) throw new RoomError('请到达座位后再准备。')
      if (request.command === 'stand') stand(account, at.table, at.seat)
      else if (request.command === 'unprepare') delete at.table.seats[at.seat]!.identity
      else if (request.command === 'prepare') {
        const p = at.table.seats[at.seat]!
        if (tableLocked(at.table)) throw new RoomError('活动桌当前未开放。')
        p.identity = identityOf(tableMode(at.table) === 'classic' ? request.identity : { ...request.identity, deck: sampleDeck }, plazaSkins)
        startTable(at.table)
      }
      return plazaView(account)
    }
    if (request.command !== 'poll' && request.command !== 'ready' && request.command !== 'act' &&
        request.command !== 'replay' && request.command !== 'full-replay' && request.command !== 'share-full-replay' &&
        request.command !== 'leave-ai' && request.command !== 'away' &&
        request.command !== 'present' && request.command !== 'reset-challenge' && request.command !== 'leave-challenge' &&
        request.command !== 'arena-move') throw new RoomError('不支持此操作。')
    const room = authenticate(request.ticket, account)
    room.updatedAt = clock()
    const seat = request.ticket.seat
    const actionId = request.command === 'act' ? request.actionId : undefined
    if (actionId !== undefined && (typeof actionId !== 'string' || !/^[a-f0-9]{32}$/.test(actionId))) throw new RoomError('无效的操作编号。')
    const actView = (revision: number, catchUp: boolean | undefined) => ({
      ...view(room, seat, revision, undefined, undefined, catchUp === true), ...(actionId && { acceptedAction: actionId }),
    })
    if (request.command === 'act' && actionId && room.acceptedActions?.[seat]?.has(actionId)) return actView(request.revision, request.catchUp)
    const acceptAction = (revision: number, catchUp: boolean | undefined) => {
      if (actionId) {
        const seats = room.acceptedActions ??= {}
        const accepted = seats[seat] ??= new Set()
        accepted.add(actionId)
        if (accepted.size > 64) accepted.delete(accepted.values().next().value!)
      }
      return actView(revision, catchUp)
    }
    if (room.plazaTable && matchEnded(room) && !room.seats[seat]?.returnedToPlaza &&
        (request.command === 'poll' || request.command === 'present' || request.command === 'ready')) {
      plazaPresence.touch(account, room.updatedAt)
    }
    const side = controlledSide(room.game, seat)
    if (advanceMatchIntro(room, room.updatedAt)) {
      if (request.command === 'present' || request.command === 'poll' || request.command === 'ready') return view(room, seat, request.revision)
      throw new RoomError(room.queueMatched ? '已找到对局，请等待开局。' : '对局即将开始，请等待入场。')
    }
    if (room.draftResult && (request.command === 'act' || request.command === 'arena-move' || request.command === 'ready')) {
      return view(room, seat, room.revision)
    }
    if (request.command === 'arena-move') {
      if (room.disconnectPausedAt !== undefined) return view(room, seat, -1)
      if (!request.move || typeof request.move !== 'object') throw new RoomError('无效的禁选操作。')
      if (!room.draft) {
        if (room.game && usesDraft(room)) return view(room, seat, -1)
        throw new RoomError('禁选环节已结束。')
      }
      const now = clock()
      const move = request.move
      if (!['ban', 'pick', 'order', 'card'].includes(move.kind)) throw new RoomError('无效的禁选操作。')
      advanceArenaDraft(room.draft, now, turnLimit(1), room.computer)
      if (!draftMove(room.draft, seat, move, now, turnLimit(1))) {
        const current = arenaView(room.draft, seat, now)
        if (move.kind === 'order' || move.kind === current.action && move.step === current.step) {
          throw new RoomError('该选项已失效，请查看当前禁选进度。')
        }
      }
      finishDraft(request.ticket.room, room)
      return view(room, seat, -1)
    }
    if (room.draft && request.command === 'act') {
      const action = actionOf(request.action)
      if (action.type !== 'SURRENDER' || action.playerId !== seat) throw new RoomError('请先完成禁选。')
      forfeitDraft(room, [seat], 'surrender')
      return acceptAction(request.revision, request.catchUp)
    }
    if (request.command === 'reset-challenge' || request.command === 'leave-challenge') {
      if (room.kind !== 'challenge' || seat !== 'p1') throw new RoomError('此操作仅可用于自己的挑战。')
      if (request.command === 'leave-challenge') {
        if (!room.incident) closeRoom(request.ticket.room, room)
        return null
      }
      if (room.incident) return view(room, seat, request.revision)
      if (draining || activeRooms.get(account)?.room !== request.ticket.room) throw new RoomError('此时无法重置关卡。')
      if (request.revision !== room.revision) return view(room, seat, request.revision)
      room.frames = []
      start(room, request.ticket.room)
      return view(room, seat, request.revision)
    }
    if (request.command === 'away' || request.command === 'present') {
      if (request.command === 'away') {
        room.awaySeats.add(seat)
        pauseNewCardTime(room, seat, clock())
      }
      else {
        room.awaySeats.delete(seat)
        const time = room.newCardTime?.[seat]
        if (time && room.disconnectPausedAt === undefined) time.since ??= clock()
        if (activePlazaBody(account)?.room === room.code) plazaPresence.recall(account)
      }
      return view(room, seat, request.revision)
    }
    if (request.command === 'leave-ai') {
      if (room.kind !== 'ai') throw new RoomError('此操作仅可用于人机练习。')
      const current = view(room, seat, room.revision)
      if (room.game?.phase !== 'ended') closeRoom(request.ticket.room, room)
      return current
    }
    if (request.command === 'replay') {
      return replayFor(room, request.ticket.room, seat)
    }
    if (request.command === 'share-full-replay' || request.command === 'full-replay') {
      if (room.incident || room.game?.phase !== 'ended' || !room.seats.p1?.account || !room.seats.p2?.account)
        throw new RoomError('双人对局结算后才可公开完整录像。')
      if (request.command === 'full-replay') {
        if (room.replayApprovals?.size !== 2) throw new RoomError('需要双方同意才能下载完整录像。')
        return replayFor(room, request.ticket.room, 'full')
      }
      if (typeof request.approved !== 'boolean') throw new RoomError('请选择是否同意公开完整录像。')
      const approvals = room.replayApprovals ??= new Set()
      if (request.approved) approvals.add(seat)
      else approvals.delete(seat)
      return view(room, seat, room.revision)
    }
    if (request.command === 'poll' || room.incident) {
      if (request.command === 'poll' && request.promptComputer === true && !room.incident && !room.draft &&
        !room.draftResult && room.game && room.computer && room.computer !== seat && !room.automated &&
        room.disconnectPausedAt === undefined && request.revision === room.revision) {
        playComputer(room, room.updatedAt, false, createLiveAiSearchWindow(botSearchDepth()), true)
      }
      const result = view(room, seat, request.revision, undefined, undefined, request.command === 'poll' && request.catchUp === true)
      if (request.command === 'poll' && request.coach === true && room.computer && room.computer !== seat &&
          room.kind !== 'tutorial' && room.game && room.game.phase !== 'ended' && room.waitingSince === undefined &&
          (request.revision === room.revision || result.frame?.revision === room.revision)) {
        const coach = room.coach?.state === room.game ? room.coach : {
          state: room.game, advice: explainAiActions(room.game, battleCatalog, side),
        }
        room.coach = coach
        result.coachAdvice = coach.advice
      }
      return result
    }
    if (room.disconnectPausedAt !== undefined && (request.command === 'ready' || request.command === 'act' && request.action?.type !== 'SURRENDER')) {
      return view(room, seat, request.revision)
    }
    if (request.command === 'act') {
      const action = actionOf(request.action)
      if (action.type === 'SET_CIPHER_PROMPT') {
        if (action.playerId !== side || !room.game) throw new RoomError('只能设置己方已布置的密文。')
        if (!tutorialCourseAllows(room.tutorialStage, room.game, action)) throw new RoomError('请先完成史蒂文提示的教学步骤。')
        const result = act(room.game, battleCatalog, action)
        if (!result.ok) throw new RoomError(result.error)
        room.game = result.state
        room.recording?.actions.push(action)
        room.recording?.openingSeats?.push(undefined)
        return acceptAction(request.revision, request.catchUp)
      }
      if (action.type === 'SURRENDER') {
        if (action.playerId !== side) throw new RoomError('只能提交自己的投降。')
        perform(room, action)
        return acceptAction(request.revision, request.catchUp)
      }
      if (room.game?.opening && (action.type === 'REDRAW_OPENING' || action.type === 'KEEP_OPENING')) {
        if (room.deadline !== undefined && clock() >= room.deadline) {
          tick()
          return view(room, seat, request.revision)
        }
        if (!Number.isInteger(request.revision) || request.revision < room.openingRevisions![seat] || request.revision > room.revision) {
          throw new RoomError('起手牌已更新，请等待同步。')
        }
        perform(room, action, seat, undefined, seat)
        return acceptAction(request.revision, request.catchUp)
      }
    }
    if (request.command === 'ready' && request.revision !== room.revision) return view(room, seat, request.revision)
    if (!room.game || request.revision !== room.revision) throw new RoomError('对局已更新，请等待同步。')
    const decision = decisionOwner(room.game)
    if (request.command === 'ready') {
      if (side === decision || isPractice(room)) ready(room)
    } else {
      const action = actionOf(request.action)
      if (side !== decision || room.waitingSince !== undefined) {
        throw new RoomError('请等待对方行动或结算动画结束。')
      }
      if (room.cipherDeadline !== undefined && clock() >= room.cipherDeadline) {
        perform(room, { type: 'CHOOSE_OPTION', optionId: declineCipherOption })
        return view(room, seat, request.revision)
      }
      if (expireView(room, clock())) return view(room, seat, request.revision)
      perform(room, action, undefined, undefined, seat)
      return acceptAction(request.revision, request.catchUp)
    }
    return view(room, seat, request.revision)
  }
  return { handle, tick, activeMatch, activeQueue, leaveWaitingAreas, plazaMode, plazaQueue, setPlazaQueue, matchLoad, hasRoomCapacity, recordLinkDiagnostics, releaseMatchStatus, playerSeen, friendMatch, watchFriend, followFriend,
    handlePlazaTeam: (request: TeamRequest, account: string): TeamLobbyView | TeamRoomView | MatchReplay => {
      const service = teamPlaza()
      if (!service) throw new RoomError('当前无法使用广场 2v2。')
      return service.handle(request, account)
    },
    hotPatchTargets, plazaPlayerAccounts: plazaPresence.playerAccounts, plazaProfileAccount: plazaPresence.otherVisitor,
    aiExperienceSnapshot: () => aiExperience.snapshot(),
    renewPlazaWatch,
    playingPlazaGame: plazaGames.playing, activePlazaGame: plazaGames.active,
    watchingPlazaGame: (account: string) => plazaGames.watching(account, clock()),
    hasRoom: (code: string) => rooms.has(code), drain: () => { draining = true },
    hasUnsettledAccountMatch: (account: string) => [...rooms.values()].some(room =>
      (room.remainingBets ?? room.wagers)?.has(account) || Object.values(room.seats).some(seat => seat.account === account) &&
      (!matchEnded(room) || !room.recorded && hasSettlement(room) ||
        !!room.wagers?.size && !room.remainingBets)),
    hasUnsettledMatches: () => plazaGames.countActive() > 0 ||
      [...rooms.values()].some(awaitingSettlement) || (teamPlaza()?.hasUnsettledMatches() ?? false) }
}

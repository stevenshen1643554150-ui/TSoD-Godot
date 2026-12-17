import { useBattleMenu, useDragMotion, useDragPreview } from './battleInteraction'
import { useBattleArt } from './battleWarmup'
import { CipherMuteOverlay } from './CipherMuteOverlay'
import { TeamDescriptionContext } from './CollectionDetails'
import { usePageLayer } from './pageLayer'
import { Spark } from './themes/Spark'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { animationSpeedFactors, type AnimationSpeed } from '../data/animationSpeed'
import { LifeChange } from './starTable/LifeChange'
import { StarTable } from './starTable/StarTable'
import type { TeamRoomView } from '../data/onlineTeam'
import { buildReplay, type MatchReplay, type ReplayTape } from '../data/matchReplay'
import { chooseMatchAiAction } from '../engine/matchAi'
import { decisionOwner } from '../engine/ai'
import { createAiExperience } from '../engine/aiExperience'
import { currentAttack, currentAttackLimit } from '../engine/auras'
import { validate } from '../engine/actions'
import { handPlayHighlight } from './handPlayHighlight'
import type { GameEvent, PlayerId } from '../engine/events'
import { act, createTeamMatch, legalActions } from '../engine/game'
import { currentHealthValue, laneName, lanes, maxHealthValue, roundNumber, statLabel, type Action, type Card, type Catalog, type Unit } from '../engine/model'
import { ownerOfUnit, teamOf, teamSeatLabels, teamSeats, teammateOf, unitAtSeat } from '../engine/teamBattle'
import { declineCipherOption, timedTurnView, viewOperation, visibleViewOptions } from '../engine/view'
import type { SavedDeck } from '../data/localDecks'
import { BattleIcon, ConcealedUnitIcon } from './BattleIcon'
import { BattleLogMaterial } from './BattleLogMaterial'
import { BattleResultPhoto } from './BattleResultPhoto'
import { BurdenStrip } from './BurdenStrip'
import { battleCardBounds, crossedDragThreshold, dragCardCenter, handFanAngle, releaseOffset, swapDropRect, teamEdgeSwapRect, teamUnitDragAction, type BattleRelease } from './battleGestures'
import { BattleDropGuides, aboveHandDropRect, dropViewport, intersectDropRect, type DropGuide } from './BattleDropGuides'
import { battleOutcomeRows, createLogTokenizer, damageLogCard, damageLogImpacts, damageLogKind, describeDamageLog, describeLogEvent, indexLogEvents, isBattleLogRow, isLogInspection, logCardOf, logImpacts, logPilePlacement, logTurnOwners, logTurnTint, logUnitOf, openingHandLogIds, defaultHiddenLogTypes, type LogKind } from './battleLog'
import { BattleLogFace } from './BattleLogFace'
import { BattleLogOverlay } from './BattleLogOverlay'
import { OpeningHandGroups, SpectatorOpeningHands } from './OpeningHandGroups'
import { displayCardDescription, displayCardName } from './cardLanguage'
import { displayBattlePlayerName, displaySkinName } from './displayNames'
import { DisplayCardArt, GameCardPicture, cardGlyph, previewOfCard, unitPreviewDetails, unitStateLabel, useBattleCardPreview } from './CardPreview'
import { LinkedCardDescription } from './CollectionDetails'
import { displayKeyword, KeywordReference } from './KeywordReference'
import { CardPileWindow, DiscardButton, discardContents } from './DiscardPile'
import { DeckPeek } from './DeckPeek'
import { CharacterAttackBadges, CharacterKeywordAuras, CharacterKeywordLayers, CharacterStatusBadges } from './CharacterKeywordLayers'
import { DraggedUnitFace } from './DraggedUnitFace'
import { UnitStats } from './PrintedStat'
import { UnitActionControls, UnitActionLabel, UnitAttackCount } from './UnitActionControls'
import { StatusStrip, UnitSidebar } from './UnitSidebar'
import { t, useLanguage } from './language'
import { MatchOutro } from './MatchOutro'
import { MusicPlayerButton } from './MusicPlayer'
import { ReplayExport } from './ReplayLibrary'
import { TeamMatchIntro } from './TeamMatchIntro'
import { PlayerSkinAvatar } from './PlayerSkin'
import { SpectatorRoster } from './SpectatorRoster'
import { AnimationSpeedControl } from './presentation/AnimationSpeedControl'
import type { PlayerSkins } from './playerSkins'
import { BattleEffects, BattleHealthEdge, BattlefieldRewindVisual, CardShowcase, ControlSwapVisual, DiceRollVisual, skinTakeoverOf, SurrenderVisual, useBattlePlayback } from './presentation/playback'
import { createPresentationRecorder, handSlot, portraitAnchor, zone, type PresentationStep } from './presentation/records'
import { SpectatorTurnNotice } from './SpectatorTurnNotice'
import { OperationLimitNotice } from './OperationLimitNotice'
import { finishPhoto, retainFinishMoments } from './presentation/finishPhoto'
import { UnitArt } from './unitArt'
import { unitArtworkId } from './unitArtworkId'
import { playerDetails, unitDetails } from './unitDetails'
import { useLandscapeViewport } from './useLandscapeViewport'
import { useBattleLogScroll } from './useBattleLogScroll'
import { useKeywordAnimationClock } from './useKeywordAnimationClock'
import { ViewOptionArt } from './ViewOptionArt'
import { readTeamTraining } from './teamTrainingStorage'
import { readTurnTimes, rewindTurnTime, timeForTurn, useTurnClock } from './turnClock'
import { useCountdownTick } from './useCountdownTick'
import './local-team-battle.css'

export type LocalTeamSetup = {
  fullField?: boolean
  decks: Record<PlayerId, SavedDeck>
  skins: PlayerSkins
  controllers: Record<PlayerId, 'human' | 'ai'>
  seed: number
}

const critical = ['stun', 'silence', 'sleep', 'block', 'taunt']
const teamA = ['p1', 'p3'] as const
const teamB = ['p2', 'p4'] as const
const aVsB = [teamA, teamB] as const
const bVsA = [teamB, teamA] as const
type DragOrigin = { kind: 'hand' | 'unit'; id: string; position?: number }
type TeamPreview = { origin: TeamDrag; x: number; y: number; returnTo?: { x: number; y: number; scale: number } }
type TeamDrag = DragOrigin & { source: HTMLButtonElement; pointer: number; startX: number; startY: number; box: DOMRect; moved: boolean }

const touchPortrait = '(any-pointer: coarse) and (orientation: portrait)'

function useTeamPortrait() {
  const [blocked, setBlocked] = useState(false)
  useLayoutEffect(() => {
    const portrait = window.matchMedia(touchPortrait)
    const sync = () => setBlocked(portrait.matches)
    sync()
    portrait.addEventListener('change', sync)
    return () => portrait.removeEventListener('change', sync)
  }, [])
  return blocked
}

type TeamBattleProps = {
  catalog: Catalog; speed: AnimationSpeed; onExit: () => void; headerControls?: ReactNode; hiddenLogTypes?: LogKind[]
} & ({ setup: LocalTeamSetup; remote?: never } | {
  setup?: never
  remote: { view: TeamRoomView & { game: NonNullable<TeamRoomView['game']> }; sending: boolean; send: (action: Action) => void;
    error?: string; downloadReplay?: () => Promise<MatchReplay>; replay?: boolean; effectPreview?: boolean; onPlaybackChange?: (busy: boolean) => void }
})

export function LocalTeamBattle({ catalog, setup, speed: preferredSpeed, onExit, remote, headerControls, hiddenLogTypes = defaultHiddenLogTypes }: TeamBattleProps) {
  const language = useLanguage()
  const [speedOverride, setSpeedOverride] = useState<AnimationSpeed>()
  const speed = speedOverride ?? preferredSpeed
  const presentation = useBattlePlayback(speed, !!remote?.view.spectator && remote.view.spectatorVisibility !== 'full')
  const { root, playback, showcase, attackPoses } = presentation
  const motion = useDragMotion<TeamPreview>(speed === 'off')
  const busy = presentation.busy || !!motion.landing
  const { bind: bindPreview, renderPreview, dismissHover } = useBattleCardPreview()
  const dock = useRef<HTMLDivElement>(null)
  useLandscapeViewport(root)
  useKeywordAnimationClock(root)
  const [liveGame, setGame] = useState(() => remote?.view.game ?? createTeamMatch(catalog, setup!.decks, setup!.seed, true, undefined, true, setup!.fullField))
  const controllers = remote?.view.controllers ?? setup!.controllers
  const skins = remote?.view.skins ?? setup!.skins
  const playerName = (id: PlayerId) => displayBattlePlayerName(
    remote?.view.names[id] ?? displaySkinName(skins[id]), skins[id], undefined, controllers[id] === 'ai')
  const names = useMemo(() => ({ p1: playerName('p1'), p2: playerName('p2'), p3: playerName('p3'), p4: playerName('p4') }), [remote?.view.names, skins, controllers, language])
  const spectating = !!remote?.view.spectator
  const fullSpectator = spectating && remote?.view.spectatorVisibility === 'full'
  const liveSpectating = spectating && !remote?.replay
  const spectatorMode = remote?.view.mode === 'arena' ? '广场传统' : remote?.view.mode === 'activity' ? '广场活动' : '广场经典'
  const exitLabel = t(remote?.replay ? '返回回放' : liveSpectating ? '返回广场' : '返回大厅')
  const [localViewer, setViewer] = useState<PlayerId>(() => teamSeats.find(id => controllers[id] === 'human') ?? 'p1')
  const viewer = remote?.view.seat ?? localViewer
  const portraitBlocked = useTeamPortrait()
  const frame = playback && (presentation.boardStep ?? playback.step).frame
  const game = useMemo(() => motion.landing?.state ?? (frame && liveGame.phase !== 'setup'
    ? { ...liveGame, ...frame, phase: 'action' as const, winner: null, pendingChoice: undefined, opening: undefined }
    : liveGame), [motion.landing, frame, liveGame])
  const teammate = teammateOf(viewer)
  const [selected, select] = useState<string>()
  const [cardId, selectCard] = useState<string>()
  const [details, setDetails] = useState<{ unit: string } | { card: Card }>()
  const [hiddenChoice, setHiddenChoice] = useState<string>()
  const [log, showLog] = useState(false)
  const [selectedLog, setSelectedLog] = useState<number>()
  const recording = useRef<ReplayTape>({ initial: liveGame, actions: [], openingSeats: [] })
  const finishMoments = useRef<PresentationStep[]>([])
  const tokenizeLog = useMemo(() => createLogTokenizer([
    ...Object.values(catalog.cards), ...Object.values(catalog.units),
  ].map(definition => definition.name)), [catalog])
  const logIndex = useMemo(() => indexLogEvents(game.history), [game.history])
  const outcome = useMemo(() => battleOutcomeRows(logIndex, new Set(hiddenLogTypes)), [logIndex, hiddenLogTypes])
  const damageKind = useMemo(() => damageLogKind(new Set(hiddenLogTypes)), [hiddenLogTypes])
  const logTurnOwner = useMemo(() => logTurnOwners(game.history, game.active), [game.history, game.active])
  const activeLog = selectedLog === undefined ? undefined : logIndex.events.get(selectedLog)
  const activeDamage = selectedLog === undefined ? undefined : outcome.rows.get(selectedLog)
  const logViewer = (event: GameEvent): PlayerId | undefined => spectating ? undefined :
    teamOf(event.playerId) === teamOf(viewer) ? event.playerId : viewer
  const activeLogViewer = activeLog ? logViewer(activeLog) : undefined
  const activeArtwork = useMemo(() => {
    if (!activeLog) return
    const card = activeDamage ? damageLogCard(activeLog, activeDamage.action, activeLogViewer, catalog, fullSpectator)
      : logCardOf(activeLog, activeLogViewer, catalog, fullSpectator)
    const kind = activeDamage ? activeDamage.kind ?? damageKind : describeLogEvent(activeLog, activeLogViewer, names, catalog, fullSpectator)?.kind
    const definition = card && catalog.cards[card.definitionId]
    if (card && kind && definition) return { card: definition, action: card.action, kind, owner: activeLog.playerId }
  }, [activeLog, activeDamage, activeLogViewer, catalog, damageKind, names, fullSpectator])
  const activeLogImpacts = useMemo(() => {
    if (!activeLog) return []
    const anchors = new Set<string>(teamSeats)
    for (const player of Object.values(game.players)) for (const unit of player.units) {
      if (unit.status !== 'NOT_DEPLOYED' || fullSpectator || (!spectating && teamOf(player.id) === teamOf(viewer))) anchors.add(unit.id)
    }
    return activeDamage ? damageLogImpacts(activeDamage, anchors) : logImpacts(logIndex, activeLog.id, activeLogViewer, anchors, fullSpectator)
  }, [activeLog, activeDamage, activeLogViewer, logIndex, game.players, spectating, fullSpectator, viewer])
  const [openPile, setOpenPile] = useState<PlayerId | 'removed'>()
  const [error, setError] = useState('')
  const menuRef = useBattleMenu(selected ?? cardId, () => {
    select(undefined)
    selectCard(undefined)
    setError('')
  })
  const [actionCount, setActionCount] = useState(0)
  const teamExperience = useRef<ReturnType<typeof createAiExperience>>(undefined)

  function renderLogEntry(item: GameEvent) {
    const damage = outcome.rows.get(item.id)
    if (item.type === 'RECEIVE_DAMAGE' && (!damage || !damageKind)) return null
    const view = logViewer(item)
    const labels = names
    const card = damage ? damageLogCard(item, damage.action, view, catalog, fullSpectator) : logCardOf(item, view, catalog, fullSpectator)
    const kind = damage?.kind ?? damageKind
    const row = damage && kind ? { kind,
      text: describeDamageLog(damage, kind, labels, game, catalog, view, fullSpectator, card) }
      : !item.rewound && describeLogEvent(item, view, labels, catalog, fullSpectator)
    if (!row || hiddenLogTypes.includes(row.kind)) return null
    const text = tokenizeLog(row.text, labels).map(part => part.reference ? displayCardName(part.reference) : part.text).join('')
    return <li key={item.id} className="log-visual-row" data-log-kind={row.kind}
      data-log-selected={selectedLog === item.id || undefined}
      onMouseEnter={() => setSelectedLog(item.id)}
      onMouseLeave={() => setSelectedLog(current => current === item.id ? undefined : current)}
      onFocus={() => setSelectedLog(item.id)} onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setSelectedLog(current => current === item.id ? undefined : current)
      }}>
      <button type="button" className="log-entry-icon" data-action-ui title={text} aria-label={text}
        onClick={() => setSelectedLog(item.id)}>
        <BattleLogFace collapsed={!log} event={item} damage={damage} kind={row.kind} card={card} unitId={logUnitOf(item, game, view, fullSpectator)} reveal={fullSpectator}
          catalog={catalog} placement={logPilePlacement(item)} state={game} viewer={view} skins={skins}
          turnTint={logTurnTint(game, viewer, logTurnOwner.get(item.id) ?? game.active)} preview={selectedLog === item.id} />
      </button>
    </li>
  }
  useEffect(() => {
    if (!setup || !Object.values(setup.controllers).includes('ai')) return
    let active = true
    void readTeamTraining().then(saved => {
      if (active && saved) teamExperience.current = createAiExperience(saved.experience)
    }).catch(() => undefined)
    return () => { active = false }
  }, [setup])
  const [confirmExit, setConfirmExit] = useState(false)
  const [introDone, setIntroDone] = useState(() => !!remote && remote.view.serverTime >= remote.view.introUntil)
  const finishIntro = useCallback(() => setIntroDone(true), [])
  const [outroDone, setOutroDone] = useState(false)
  const showIntro = !remote?.replay && speed !== 'off' && !!liveGame.opening && !introDone
  const gesture = useRef<TeamDrag | null>(null)
  const ignoreClick = useRef(false)
  const [dragState, setDragged] = useState<TeamPreview>()
  const dragged = motion.landing?.visual ?? dragState
  const dragging = !!dragged && !dragged.returnTo
  useDragPreview(motion, dragging && !motion.landing)
  const remoteRevision = useRef(remote?.view.revision ?? 0)
  const pendingSteps = useRef<PresentationStep[]>([])
  const remoteView = remote?.view
  useLayoutEffect(() => {
    if (!remoteView) return
    if (remoteView.revision > remoteRevision.current || remote?.replay && remoteView.revision !== remoteRevision.current) {
      remoteRevision.current = remoteView.revision
      if (remote?.replay && !remoteView.steps.length) {
        pendingSteps.current = []
        presentation.skip()
      }
      if (remoteView.game.phase !== 'setup') {
        pendingSteps.current.push(...remoteView.steps)
        finishMoments.current = retainFinishMoments(finishMoments.current, remoteView.steps)
      }
      setGame(remoteView.game)
    }
    if (!busy && pendingSteps.current.length) presentation.play(pendingSteps.current.splice(0), remoteView.seat, true, fullSpectator)
  }, [remoteView, remote?.replay, fullSpectator, busy, presentation.play, presentation.skip])
  const reportPlayback = remote?.onPlaybackChange
  useEffect(() => { reportPlayback?.(busy) }, [busy, reportPlayback])
  const synchronized = !remote || !remote.sending && remote.view.serverTime >= remote.view.introUntil && remote.view.revision === remoteRevision.current
  const turnOwner = remoteView?.actingSeat ?? decisionOwner(liveGame)
  const actingPlayer = game.phase === 'action' ? (playback ? game.active : turnOwner) : undefined
  const humanViewer = !spectating && controllers[viewer] === 'human'
  const openingHumans = liveGame.opening ? teamSeats.filter(id => controllers[id] === 'human' && !liveGame.opening?.kept?.[id]) : []
  const nextViewer = remote ? undefined : liveGame.opening
    ? openingHumans.some(id => teamOf(id) === teamOf(viewer)) ? viewer : openingHumans[0]
    : controllers[turnOwner] === 'human' ? turnOwner : undefined
  const handoff = !busy && liveGame.phase !== 'ended' && nextViewer !== undefined && nextViewer !== viewer ? nextViewer : undefined
  const computerSeat = remote ? undefined : liveGame.opening
    ? teamSeats.find(id => controllers[id] === 'ai' && !liveGame.opening?.kept?.[id])
    : controllers[turnOwner] === 'ai' ? turnOwner : undefined
  const canAct = synchronized && !showIntro && !busy && !handoff && humanViewer && liveGame.phase !== 'ended' && turnOwner === viewer
  const remoteActions = remoteView?.actions
  const controlActions = useMemo(() => canAct ? remoteActions ?? legalActions(liveGame, catalog) : [], [canAct, catalog, liveGame, remoteActions])
  const [turnTimes] = useState(readTurnTimes)
  const [rewoundClock, setRewoundClock] = useState<{ key: string; eventId: number; initialMs: number }>()
  const turnKey = `${liveGame.id}:${liveGame.turn}:${liveGame.active}`
  const rewindClock = rewoundClock?.key === turnKey ? rewoundClock : undefined
  const clockKey = `${turnKey}:${rewindClock?.eventId ?? ''}`
  const localTimed = !remote && !liveGame.opening && liveGame.phase === 'action' && controllers[liveGame.active] === 'human'
  const clockRunning = localTimed && canAct && liveGame.active === viewer && !portraitBlocked && !confirmExit &&
    !liveGame.pendingChoice && !liveGame.teamSurrender
  const { seconds, pagePaused, remainingMs } = useTurnClock(clockKey, timeForTurn(turnTimes, liveGame.turn), clockRunning,
    'hidden', () => commit({ type: 'END_TURN' }), { initialMs: rewindClock?.initialMs })
  const urgentTurn = clockRunning && !pagePaused && seconds >= 1 && seconds <= 10
  useCountdownTick(clockKey, seconds, urgentTurn)

  function settle(action: Action, release?: BattleRelease, openingSeat?: PlayerId) {
    const recorder = liveGame.opening && openingSeat ? undefined : createPresentationRecorder(liveGame, catalog)
    const result = act(liveGame, catalog, action, undefined, recorder?.observe, {
      openingSeat, turnRemainingMs: localTimed ? remainingMs.current() : undefined,
    })
    if (result.ok) {
      recording.current.actions.push(action)
      recording.current.openingSeats!.push(openingSeat)
      finishMoments.current = retainFinishMoments(finishMoments.current, recorder?.steps)
      if (recorder) motion.afterLanding(() => presentation.play(recorder.steps.map(step => ({ ...step, cues: step.cues.map(cue =>
        cue.owner === teammate && cue.cardReveal === 'owner' ? { ...cue, cardReveal: 'everyone' as const } : cue) })),
        viewer, true, false, release))
      const rewind = recorder?.steps.flatMap(step => step.cues).find(cue => cue.kind === 'rewind-clear')
      if (rewind) {
        const { id, turn, active } = result.state
        setRewoundClock({ key: `${id}:${turn}:${active}`, eventId: rewind.eventId,
          initialMs: rewindTurnTime(rewind.value, turnTimes.first * 1000, timeForTurn(turnTimes, turn) * 1000) })
      }
      setGame(result.state)
    }
    return result
  }

  function commit(action: Action, release?: BattleRelease, openingSeat?: PlayerId) {
    if (action.type === 'CHOOSE_OPTION' && liveGame.pendingChoice?.owner !== viewer) return
    const requestSurrender = action.type === 'REQUEST_TEAM_SURRENDER' && humanViewer && action.playerId === viewer
    const preference = action.type === 'SET_CIPHER_PROMPT' && humanViewer && action.playerId === viewer
    if (remote) {
      if (!synchronized || showIntro || busy || (liveGame.opening ? openingSeat !== viewer || liveGame.opening.kept?.[viewer] : !canAct && !requestSurrender && !preference)) return
      remote.send(action)
      selectCard(undefined)
      select(undefined)
      return
    }
    if (showIntro || busy || handoff || (liveGame.opening ? !openingSeat || controllers[openingSeat] !== 'human' ||
      teamOf(openingSeat) !== teamOf(viewer) : !canAct && !requestSurrender && !preference)) return
    const result = settle(action, release, openingSeat)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setError('')
    selectCard(undefined)
    select(undefined)
  }

  const settleRef = useRef(settle)
  const promptComputer = useRef<() => void>(undefined)
  useLayoutEffect(() => { settleRef.current = settle })
  useEffect(() => {
    if (showIntro || busy || handoff || confirmExit || liveGame.phase === 'ended' || !computerSeat) return
    const advance = () => {
      promptComputer.current = undefined
      const aiGame = liveGame.opening ? { ...liveGame, opening: { ...liveGame.opening, playerId: computerSeat } } : liveGame
      const actions = legalActions(aiGame, catalog)
      const fallback = actions.find(action => action.type === 'END_TURN') ?? actions[0]
      let action = actions.find(move => move.type === 'TEAM_SURRENDER' && move.approve === true)
      if (!action && actionCount < 24) {
        try {
          const deck = setup!.decks[computerSeat]
          const context = liveGame.controlSwapped ? undefined : teamExperience.current?.start(deck).search(aiGame, computerSeat) ?? { deck }
          action = chooseMatchAiAction(aiGame, catalog, { context })
        }
        catch { action = actions.find(option => option.type === 'ENTER') }
      }
      for (const candidate of [action, fallback]) {
        if (!candidate) continue
        const result = settleRef.current(candidate, undefined, liveGame.opening ? computerSeat : undefined)
        if (result.ok) {
          setActionCount(!liveGame.opening && result.state.turn === liveGame.turn ? actionCount + 1 : 0)
          return
        }
      }
      setError(t('AI 无法继续结算。'))
    }
    const next = window.setTimeout(advance, 350)
    promptComputer.current = () => { window.clearTimeout(next); advance() }
    return () => { window.clearTimeout(next); promptComputer.current = undefined }
  }, [actionCount, busy, catalog, computerSeat, confirmExit, handoff, liveGame, setup, showIntro])

  const me = game.players[viewer]
  useBattleArt(liveGame, catalog, viewer, fullSpectator ? teamSeats : spectating ? [] : [viewer, teammate],
    !spectating, remote?.view.spectatorOpeningVisibility === 'full' ? remote.view.spectatorOpening : undefined)
  const partner = game.players[teammate]
  const takeover = skinTakeoverOf(playback)
  const handMovement = playback?.step.cues.find(cue => cue.handMotion?.direction === 'in' ||
    (cue.kind === 'card' && cue.handMotion?.direction === 'out'))
  const movingSlot = handMovement?.handMotion && handSlot(handMovement.owner, handMovement.handMotion.index)
  const selectedCard = me.hand.find(card => card.id === cardId)
  const aimingCard = !dragged?.returnTo && dragged?.origin.kind === 'hand' ? dragged.origin.id : cardId
  const plays = (id: string | undefined) => controlActions.flatMap(action => action.type === 'PLAY_CARD' && action.cardId === id ? [action] : [])
  const cardActions = plays(aimingCard)
  const dragHand = dragged?.origin.kind === 'hand' ? me.hand.find(card => card.id === dragged.origin.id) : undefined
  const supportDrop = !dragged?.returnTo && dragHand && cardActions.some(action => !action.targetId) ? catalog.cards[dragHand.definitionId]?.type : undefined
  const pending = game.pendingChoice
  const currentChoice = liveGame.pendingChoice
  const choiceKey = currentChoice && JSON.stringify([viewer, currentChoice.owner, currentChoice.mode,
    currentChoice.eventId ?? currentChoice.options.map(option => option.id), currentChoice.title])
  const choiceHidden = choiceKey !== undefined && hiddenChoice === choiceKey
  const showChoice = !pending || remote?.replay || showIntro || busy || handoff ? undefined
    : spectating ? fullSpectator ? timedTurnView(pending, game.active) : undefined
    : pending.owner === viewer || pending.owner === teammate ? pending : undefined
  const ownsChoice = !spectating && showChoice?.owner === viewer
  useEffect(() => { setHiddenChoice(previous => previous === choiceKey ? previous : undefined) }, [choiceKey])
  const teamVote = game.teamSurrender
  const voteRequest = { type: 'TEAM_SURRENDER', playerId: viewer } as const
  const surrenderRequest = { type: 'REQUEST_TEAM_SURRENDER', playerId: viewer } as const
  const surrenderQueued = liveGame.queuedTeamSurrenders?.includes(viewer)
  const surrenderLabel = t(surrenderQueued ? '将在你的下个回合发起投降' : '投降')
  const canRequestVote = synchronized && !showIntro && !busy && validate(liveGame, catalog, surrenderRequest).ok
  const opening = game.opening
  const { limit, ...logScroll } = useBattleLogScroll(!opening)
  const openingLogIds = useMemo(() => openingHandLogIds(game.history), [game.history])
  const logOrder = useMemo(() => outcome.placements.size ? [...game.history].sort((a, b) =>
    (outcome.placements.get(a.id) ?? a.id) - (outcome.placements.get(b.id) ?? b.id)) : game.history, [game.history, outcome])
  const liveLogRows = useMemo(() => {
    const rows: ReactNode[] = []
    for (let index = logOrder.length - 1; index >= 0 && rows.length < limit; index--) {
      const item = logOrder[index]
      if (outcome.suppressed.has(item.id) || !isBattleLogRow(item, openingLogIds) ||
          !(outcome.rows.has(item.id) || item.message || item.skillLog || isLogInspection(item))) continue
      const row = renderLogEntry(item)
      if (row) rows.push(row)
    }
    return rows.reverse()
  }, [logOrder, limit, openingLogIds, outcome, damageKind, hiddenLogTypes, viewer, spectating, fullSpectator,
    catalog, game, names, tokenizeLog, selectedLog, log, skins, logTurnOwner])
  const canInspectUnit = (unit: Unit, owner: PlayerId) => unit.status !== 'NOT_DEPLOYED' || fullSpectator ||
    (!spectating && teamOf(owner) === teamOf(viewer))
  const detailsOwner = details && 'unit' in details ? ownerOfUnit(game, details.unit) : undefined
  const detailsUnit = detailsOwner && details && 'unit' in details
    ? detailsOwner.units.find(unit => unit.id === details.unit && canInspectUnit(unit, detailsOwner.id)) : undefined
  const detailsCard = details && 'card' in details ? catalog.cards[details.card.definitionId] : undefined
  useLayoutEffect(() => {
    if (details && !detailsUnit && !detailsCard) setDetails(undefined)
  }, [details, detailsUnit, detailsCard])
  const winner = game.phase === 'ended' ? game.winner ? (teamOf(game.winner) === teamOf(viewer) ? t('获胜') : t('战败')) : t('平局') : undefined
  const photo = useMemo(() => liveGame.phase === 'ended' && !remote?.replay
    ? { ...finishPhoto(liveGame, finishMoments.current), viewer } : undefined, [liveGame, viewer, remote?.replay])
  const alliedSeats = teamOf(viewer) === 'A' ? teamA : teamB
  const enemySeats = alliedSeats === teamA ? teamB : teamA
  const turnText = game.phase === 'setup' ? t('起手牌') : game.phase === 'ended' ? t('已结束')
    : game.active === viewer && humanViewer ? t('你的回合') : t('{player}的回合', { player: names[game.active] })
  usePageLayer('rotate', portraitBlocked)
  const portraitNotice = portraitBlocked && createPortal(
    <div className="team-rotate-notice" role="status">
      <svg viewBox="0 0 160 160" aria-hidden="true" fill="none" stroke="currentColor">
        <circle cx="80" cy="80" r="77" opacity=".22" strokeDasharray="1 5" />
        <path d="M25 57a60 60 0 0 1 77-33l-4-10m4 10-10 5M135 103a60 60 0 0 1-77 33l4 10m-4-10 10-5" strokeWidth="2" strokeLinecap="round" />
        <g className="team-rotate-device">
          <rect x="26" y="49" width="108" height="62" rx="9" strokeWidth="2.5" />
          <path d="M33 74v12M127 76v8" strokeWidth="3" strokeLinecap="round" />
          <path d="M80 56l7 17 17 7-17 7-7 17-7-17-17-7 17-7Z" fill="currentColor" />
          <path d="M80 68l12 12-12 12-12-12Z" fill="#152236" />
        </g>
      </svg>
      <span>{t('请使用横屏')}</span>
    </div>, document.body)
  const cardName = (card: Card) => displayCardName(catalog.cards[card.definitionId].name, card.definitionId)
  const unitName = (unit: Unit) => displayCardName(catalog.units[unit.definitionId].name, unit.definitionId)
  const targetCard = (id: string) => cardActions.find(action => action.targetId === id)
  const inspectCard = (card: Card) => setDetails({ card })
  const hoverCard = (card: Card) => bindPreview(card.id, previewOfCard(catalog.cards[card.definitionId], undefined, card))
  const playable = canAct && game.phase === 'action' && !pending && !teamVote && !confirmExit && !details

  useLayoutEffect(() => {
    if (!motion.landing && dragged?.returnTo && (!playable || speed === 'off' || !dragged.origin.source.isConnected)) setDragged(undefined)
  }, [dragged, playable, speed, game])

  function chooseHand(card: Card) {
    dismissHover()
    const options = plays(card.id)
    if (playable && card.id === cardId) {
      const immediate = options.find(action => !action.targetId)
      if (immediate) commit(immediate)
      return
    }
    select(undefined)
    selectCard(card.id)
    setError(playable && !options.length ? validate(game, catalog, { type: 'PLAY_CARD', cardId: card.id }).reason : '')
  }

  function beginDrag(event: PointerEvent<HTMLButtonElement>, origin: DragOrigin) {
    if (!playable || !event.isPrimary || event.button !== 0) return
    const box = battleCardBounds(event.currentTarget)
    if (dragged?.returnTo) setDragged(undefined)
    motion.begin({ x: box.left + box.width / 2, y: box.top + box.height / 2 })
    gesture.current = { ...origin, source: event.currentTarget, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, box, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    const origin = gesture.current
    if (!origin || origin.pointer !== event.pointerId || (!origin.moved && !crossedDragThreshold(origin, event))) return
    if (!origin.moved) {
      setError('')
      origin.moved = true
      select(undefined)
      selectCard(undefined)
    }
    const center = dragCardCenter({ x: event.clientX, y: event.clientY }, {
      x: origin.startX - origin.box.left - origin.box.width / 2,
      y: origin.startY - origin.box.top - origin.box.height / 2,
    })
    motion.move(center)
    if (dragged?.origin !== origin) setDragged({ origin, ...center })
  }

  function returnDrag(visual = dragged) {
    if (!visual || speed === 'off' || !visual.origin.source.isConnected) return
    const box = battleCardBounds(visual.origin.source)
    if (!box.width || !box.height || !visual.origin.box.width) return
    const offset = releaseOffset(motion.latest.current, box)
    setDragged({ ...visual, ...motion.latest.current, returnTo: {
      x: -offset.x, y: -offset.y, scale: box.width / visual.origin.box.width,
    } })
  }

  function finishDrag(event: PointerEvent<HTMLElement>) {
    const origin = gesture.current
    if (!origin || origin.pointer !== event.pointerId) return
    gesture.current = null
    setDragged(undefined)
    if (!origin.moved && !crossedDragThreshold(origin, event)) return
    ignoreClick.current = true
    if (!playable || !root.current) return
    if (event.type !== 'pointerup') return returnDrag()
    const point = { x: event.clientX, y: event.clientY }
    const center = dragCardCenter(point, releaseOffset({ x: origin.startX, y: origin.startY }, origin.box))
    motion.land({ origin, ...center }, game, center)
    const drop = document.elementFromPoint(point.x, point.y)
    if (origin.kind === 'hand') {
      if (drop?.closest('[data-team-pass-target]')) {
        commit({ type: 'PASS_CARD', cardId: origin.id })
        return
      }
      const handTop = root.current.querySelector('.team-bottom')?.getBoundingClientRect().top
      if (handTop === undefined || point.y >= handTop) return returnDrag({ origin, ...center })
      const target = drop?.closest<HTMLElement>('[data-team-drop-target]')?.dataset.teamDropTarget
      const options = plays(origin.id)
      const action = options.find(option => option.targetId && option.targetId === target)
        ?? (!drop?.closest('.team-hand') && drop?.closest('.team-battlefield') ? options.find(option => !option.targetId) : undefined)
      if (action) commit(action, { action: 'PLAY_CARD', cardId: origin.id, ...center,
        width: origin.box.width, height: origin.box.height })
      else {
        returnDrag({ origin, ...center })
        if (options.some(option => option.targetId)) selectCard(origin.id)
      }
      return
    }
    const unit = me.units.find(item => item.id === origin.id)
    const ally = root.current.querySelector('.team-board-row.ally')?.getBoundingClientRect()
    const enemy = root.current.querySelector('.team-board-row.enemy')?.getBoundingClientRect()
    if (!unit || origin.position === undefined || !ally || !enemy) return
    const slot = drop?.closest<HTMLElement>('[data-team-position]')
    const half = drop?.closest<HTMLElement>('.enemy [data-team-half]')?.dataset.teamHalf
    const position = slot?.dataset.teamPosition
    const action = teamUnitDragAction(unit, origin.position, point, {
      midfield: (ally.top + enemy.bottom) / 2, friendlyBottom: ally.bottom,
      originBounds: origin.box,
      destination: slot && position !== undefined ? { position: Number(position), bounds: slot.getBoundingClientRect() } : undefined,
      enemyHalf: half === undefined ? undefined : Number(half),
    })
    if (action?.type === 'ATTACK' || action?.type === 'SWAP' || action?.type === 'ACTIVE_SKILL') {
      const release = { unitId: unit.id, ...center }
      commit(action, action.type === 'ATTACK' ? { ...release, action: action.type, pointer: point } : { ...release, action: action.type })
    } else if (action) commit(action)
    else returnDrag({ origin, ...center })
  }

  function measureDropGuides(): DropGuide[] {
    const board = root.current
    const origin = dragged?.origin
    if (!board || !origin || !playable) return []
    const guides: DropGuide[] = []
    if (origin.kind === 'hand') {
      const actions = plays(origin.id)
      const battlefield = board.querySelector('.team-battlefield')
      const handTop = board.querySelector('.team-bottom')?.getBoundingClientRect().top
      if (handTop !== undefined) {
        if (actions.some(action => !action.targetId) && battlefield) {
          guides.push({ bounds: aboveHandDropRect(battlefield.getBoundingClientRect(), handTop), action: 'play' })
        }
        const targets = new Set(actions.map(action => action.targetId))
        for (const element of board.querySelectorAll<HTMLElement>('[data-team-drop-target]')) {
          if (element.getClientRects().length && targets.has(element.dataset.teamDropTarget) && element.dataset.teamDropTarget) {
            guides.push({ bounds: aboveHandDropRect(element.getBoundingClientRect(), handTop), action: 'play' })
          }
        }
      }
      const teammateHand = board.querySelector('[data-team-pass-target]')
      if (teammateHand && validate(liveGame, catalog, { type: 'PASS_CARD', cardId: origin.id }).ok) {
        guides.push({ bounds: teammateHand.getBoundingClientRect(), action: 'pass' })
      }
      return guides
    }

    const unit = me.units.find(item => item.id === origin.id)
    const position = origin.position
    const ally = board.querySelector('.team-board-row.ally')?.getBoundingClientRect()
    const enemy = board.querySelector('.team-board-row.enemy')?.getBoundingClientRect()
    if (!unit || position === undefined || !ally || !enemy) return guides
    const midfield = (ally.top + enemy.bottom) / 2
    const viewport = dropViewport()
    const friendlyField = { ...viewport, top: midfield, bottom: ally.bottom }
    const rules = { midfield, friendlyBottom: ally.bottom, originBounds: origin.box }
    const half = Math.floor(position / lanes.length)
    const enemyHalf = board.querySelector('.enemy [data-team-half="' + half + '"]')?.getBoundingClientRect()
    const forward = teamUnitDragAction(unit, position, { x: 0, y: midfield - 1 }, { ...rules, enemyHalf: half })
    if (enemyHalf && forward && validate(liveGame, catalog, forward).ok) {
      guides.push({ bounds: intersectDropRect(enemyHalf, { ...viewport, bottom: midfield }),
        action: forward.type === 'ATTACK' ? 'attack' : unit.status === 'DORMANT' ? 'wake' : 'enter' })
    }
    if (validate(liveGame, catalog, { type: 'ACTIVE_SKILL', unitId: unit.id }).ok) {
      guides.push({ bounds: { ...viewport, top: ally.bottom }, action: 'ability' })
    }
    const edge = teamEdgeSwapRect(position, origin.box, viewport.right)
    if (edge && validate(liveGame, catalog, { type: 'SWAP', unitId: unit.id, direction: position % lanes.length === 0 ? -1 : 1 }).ok) {
      guides.push({ bounds: intersectDropRect(edge, friendlyField), action: 'swap' })
    }
    for (const slot of board.querySelectorAll<HTMLElement>('[data-team-position]')) {
      if (!slot.getClientRects().length) continue
      const bounds = slot.getBoundingClientRect()
      const action = teamUnitDragAction(unit, position, { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 },
        { ...rules, destination: { position: Number(slot.dataset.teamPosition), bounds } })
      if (action?.type === 'SWAP' && validate(liveGame, catalog, action).ok) {
        guides.push({ bounds: intersectDropRect(swapDropRect(bounds), friendlyField), action: 'swap' })
      }
    }
    return guides
  }

  function actionMenu(unit: Unit) {
    const moves: { action: Extract<Action, { type: 'ATTACK' | 'ENTER' | 'SWAP' | 'ACTIVE_SKILL' }>; label: string; sound: string }[] = [
      { action: { type: 'ATTACK', unitId: unit.id }, label: '攻击', sound: 'attack' },
      { action: { type: 'ENTER', unitId: unit.id, lane: unit.lane }, label: unit.status === 'DORMANT' ? '提前唤醒' : '入场', sound: 'enter' },
      { action: { type: 'ACTIVE_SKILL', unitId: unit.id }, label: '技能', sound: 'skill' },
    ]
    const button = ({ action, label, sound }: typeof moves[number], compact = false) => {
      const verdict = validate(game, catalog, action)
      return <button key={label} type="button" className={compact ? 'team-direction' : undefined}
        aria-label={compact ? t(label) : undefined} title={compact ? t(label) : undefined}
        data-click-sound={verdict.ok ? sound : 'blocked'} aria-disabled={!verdict.ok}
        onClick={() => verdict.ok ? commit(action) : setError(verdict.reason)}>
        <UnitActionLabel action={action.type} label={label} direction={action.type === 'SWAP' && 'direction' in action ? action.direction : undefined} />
        {action.type === 'ATTACK' && <UnitAttackCount used={unit.attacks} limit={currentAttackLimit(game, catalog, me.id, unit)} />}
        <small>{verdict.ok ? t('{cost} 能量', { cost: verdict.cost }) : t(verdict.reason)}</small>
      </button>
    }
    return <UnitActionControls className="team-unit-drawer">
      {button(moves[0])}
      {button(moves[1])}
      <div className="team-swaps">
        {([-1, 1] as const).map(direction => button({ action: { type: 'SWAP', direction, unitId: unit.id },
          label: direction === -1 ? '← 向左换位' : '向右换位 →', sound: 'swap' }, true))}
      </div>
      {button(moves[2])}
    </UnitActionControls>
  }

  function renderHand(ally: boolean, starting = false, enemy?: PlayerId) {
    const player = enemy ? game.players[enemy] : ally ? partner : me
    const readOnly = starting || spectating || !!enemy || ally
    const hidden = !fullSpectator && (spectating || !!enemy)
    const human = controllers[player.id] === 'human'
    const label = spectating || enemy ? t(starting ? '{player}的起手牌' : '{player}的手牌', { player: names[player.id] })
      : starting ? t('{player}的起手牌', { player: names[player.id] + ' · ' + t(ally ? '队友' : '你') })
        : t(ally ? '队友手牌' : '你的手牌')
    const offers = starting && !spectating ? opening?.offers?.[player.id] : undefined
    if (offers) return <OpeningHandGroups key={player.id} title={label} offers={offers} catalog={catalog} preview={bindPreview} reserveLayout
      speed={remoteView?.deadline !== undefined && remoteView.deadline - remoteView.serverTime <= 1000 ? 'off' : speed}
      busy={!synchronized || remote?.sending} onAction={human && (!remote || !ally) && !opening?.kept?.[player.id] ?
        action => { commit(action, undefined, player.id) } : undefined} />
    return <section key={player.id} className="team-hand" aria-label={label} data-team-pass-target={ally && !spectating && !starting || undefined}
      data-team-pass-ready={ally && !dragged?.returnTo && dragged?.origin.kind === 'hand' &&
        validate(liveGame, catalog, { type: 'PASS_CARD', cardId: dragged.origin.id }).ok || undefined}>
      {starting && <strong>{label}</strong>}
      <div className="team-hand-items" data-battle-anchor={zone(player.id, 'hand')}>{player.hand.map((card, index) => {
        const fan = starting ? undefined : { '--hand-fan-angle': handFanAngle(index, player.hand.length) } as CSSProperties
        if (hidden || !catalog.cards[card.definitionId]) return <div key={card.id} className="team-hand-card">
          <span className="team-concealed-hand card-back" style={fan} data-battle-hand-slot={handSlot(player.id, index)}
            data-card-in-motion={movingSlot === handSlot(player.id, index) || undefined}>◇<span className="stock-rim" aria-hidden="true" /></span>
        </div>
        const definition = catalog.cards[card.definitionId]
        const focused = !readOnly && card.id === cardId
        const preview = starting ? hoverCard(card) : bindPreview(card.id, previewOfCard(definition, undefined, card))
        const highlight = handPlayHighlight(!readOnly && playable ? liveGame : undefined, catalog, card)
        return <div key={card.id} className="team-hand-card"><button type="button" className={'card card-surface ' + definition.type + (focused ? ' selected' : '')}
          aria-label={cardName(card)} data-card-tone={definition.type} data-action-ui data-click-sound={definition.type}
          data-battle-anchor={card.id} data-battle-hand-slot={handSlot(player.id, index)}
          data-hand-hover-card={!starting || undefined}
          data-hand-brush-sound={!ally && !starting && !dragged && movingSlot !== handSlot(player.id, index) || undefined}
          data-playable={highlight}
          data-card-in-motion={movingSlot === handSlot(player.id, index) || undefined}
          data-hand-draggable={!readOnly && playable || undefined} aria-pressed={readOnly ? undefined : focused} aria-expanded={!readOnly ? focused : undefined}
          data-team-dragged={dragged?.origin.id === card.id || undefined}
          {...preview}
          style={fan}
          onPointerDown={event => {
            preview.onPointerDown?.(event)
            if (!readOnly) beginDrag(event, { kind: 'hand', id: card.id })
          }}
          onContextMenu={event => { event.preventDefault(); inspectCard(card) }}
          onClick={() => readOnly ? inspectCard(card) : chooseHand(card)}>
          <span className="stock-rim" aria-hidden="true" />
          <span className="hand-glyph card-art"><GameCardPicture cardId={definition.id} glyph={cardGlyph[definition.type]} /></span>
          {card.phantom && <span className="hand-phantom-mist" aria-hidden="true"><i /></span>}
        </button>
        </div>
      })}</div>
      {starting && opening && (opening.kept?.[player.id] ? <p role="status">{t('起手牌已确认')}</p> : human && (!remote || !ally) ? <>
        <p>{t('剩余重抽机会 {count} 次', { count: opening.redrawsLeft[player.id] })}</p>
        <div className="opening-actions">
          <button className="lobby-button" disabled={!synchronized || !opening.redrawsLeft[player.id]}
            onClick={() => commit({ type: 'REDRAW_OPENING' }, undefined, player.id)}>{t('重抽全部手牌')}</button>
          <button className="primary" disabled={!synchronized} onClick={() => commit({ type: 'KEEP_OPENING' }, undefined, player.id)}>{t('保留起手牌')}</button>
        </div>
      </> : <p role="status">{t(human ? '等待队友确认' : '等待 AI 选择')}</p>)}
    </section>
  }

  // A menu, hover, or clock change does not change board statistics.
  const readings = useMemo(() => {
    const units = new Map<Unit, { info: ReturnType<typeof unitDetails>; attack: ReturnType<typeof statLabel>; keywords: ReturnType<typeof unitDetails>['keywords'] }>()
    const players = new Map<PlayerId, ReturnType<typeof playerDetails>>()
    for (const owner of Object.values(game.players)) {
      players.set(owner.id, playerDetails(owner, game, catalog))
      for (const unit of owner.units) {
        if (!canInspectUnit(unit, owner.id)) continue
        const info = unitDetails(unit, game, catalog, viewer)
        const keywords = [...info.keywords].sort((a, b) => Number(critical.includes(b.id)) - Number(critical.includes(a.id)))
        units.set(unit, { info, keywords, attack: statLabel(currentAttack(game, owner, unit, catalog)) })
      }
    }
    return { players, units }
  }, [game, catalog, viewer, spectating, fullSpectator, language])

  function unitTile(unit: Unit, onOurTeam: boolean, position: number) {
    const owner = ownerOfUnit(game, unit.id)!
    const hidden = unit.status === 'NOT_DEPLOYED' && !fullSpectator && (spectating || !onOurTeam)
    const name = hidden ? t('未入场随从') : unitName(unit)
    const reading = hidden ? undefined : readings.units.get(unit)
    const info = reading?.info
    const keyStates = reading?.keywords ?? []
    const selectTarget = targetCard(unit.id)
    const own = owner.id === viewer
    const moving = dragged?.origin.id === unit.id
    const open = own && playable && !aimingCard && unit.id === selected
    const canDrag = own && playable && !aimingCard
    const def = hidden ? undefined : catalog.units[unit.definitionId]
    const preview = info && bindPreview(unit.id, unit.id)
    const pose = attackPoses.get(unit.id)
    const offset = pose?.phase === 'contact' ? pose : pose?.release
    return <article key={unit.id} className="slot-wrap team-unit-slot" aria-label={teamSeatLabels[owner.id] + ' · ' + name}
      data-team-position={onOurTeam ? position : undefined} data-battle-lane={lanes[position % lanes.length]}>
      <div className="slot team-slot">
      <div data-team-owner={owner.id} data-team-drop-target={unit.id} data-battle-anchor={unit.id} data-unit-status={hidden ? undefined : unit.status} data-card-tone={def?.appearance}
        data-unit-lane={unit.lane} data-team-controlled={own && humanViewer && game.active === viewer && game.phase === 'action' && !busy || undefined}
        data-attack-pose={pose?.phase} data-release-windup={pose?.phase === 'windup' && !!pose.release || undefined}
        data-contact-ms={pose?.phase === 'contact' ? pose.contactAt : undefined}
        style={offset ? { '--attack-x': offset.x + 'px', '--attack-y': offset.y + 'px' } as CSSProperties : undefined}
        data-team-dragged={moving || undefined} data-unit-concealed={hidden || undefined}
        className={'unit-card team-unit ' + (hidden ? 'concealed-unit' : 'card-surface') + (open ? ' selected' : '') + (selectTarget ? ' target' : '')}>
        <span className="team-owner-rim" aria-hidden="true" />
        {!hidden && <><canvas className="table-piece" aria-hidden="true" /><span className="piece-foil" aria-hidden="true"><span className="piece-hit-light" /></span></>}
        {keyStates.length > 0 && <CharacterKeywordAuras piece keywords={keyStates} aimingCard={!!aimingCard}>
          <CharacterAttackBadges keywords={keyStates} />
        </CharacterKeywordAuras>}
        <button className="slot-hit team-unit-main" aria-label={name} data-action-ui
          data-click-sound={selectTarget ? 'confirm' : 'unit'} data-unit-draggable={canDrag || undefined}
          {...preview}
          aria-expanded={own ? open : undefined} onPointerDown={event => {
            preview?.onPointerDown?.(event)
            if (canDrag) beginDrag(event, { kind: 'unit', id: unit.id, position })
          }}
          onClick={() => {
            if (selectTarget) commit(selectTarget)
            else if (aimingCard) setError(t('请选择高亮的目标。'))
            else if (own && playable) { dismissHover(); setError(''); select(open ? undefined : unit.id) }
            else if (!hidden) setDetails({ unit: unit.id })
          }} />
        {hidden ? <ConcealedUnitIcon /> : <div className="portrait card-art team-unit-art" aria-hidden="true">
            <UnitArt unitId={unitArtworkId(unit, { state: game, catalog })} surface="board" onTable fallback={name} />
            {keyStates.length > 0 && <CharacterKeywordLayers keywords={keyStates} frenzyReady={info?.frenzyReady} showBadges={false} />}
            {unit.status === 'DORMANT' && <span className="unit-sleep-count">{unit.sleep}</span>}
        </div>}
        {!hidden && <div className="team-unit-caption">
          <UnitStats attack={reading?.attack ?? '—'}
            health={statLabel(currentHealthValue(unit)) + '/' + statLabel(maxHealthValue(unit))} />
        </div>}
        {!hidden && unit.plugin && <span className="unit-plugin" data-battle-anchor={unit.plugin.card.id}
          data-unit-targeting={!!aimingCard || selectTarget || undefined} tabIndex={0}
          aria-label={cardName(unit.plugin.card) + ' · ' + t('插件耐久') + ' ' + (unit.plugin.durability ?? '∞')}
          {...hoverCard(unit.plugin.card)}>
          <GameCardPicture cardId={unit.plugin.card.definitionId} glyph={cardGlyph.plugin} />
          <small>{unit.plugin.durability ?? '∞'}</small>
        </span>}
        {!hidden && <button className="team-unit-status" data-action-ui aria-label={t('查看随从状态')} aria-haspopup="dialog"
          onPointerEnter={preview?.onPointerEnter} onPointerLeave={preview?.onPointerLeave}
          onClick={() => { dismissHover(); setDetails({ unit: unit.id }) }}>
          {keyStates.length > 0 && <CharacterStatusBadges keywords={keyStates.slice(0, 3)} />}
          {info?.marks && <span title={t('印记')}>◆{info.marks.count}</span>}
          {keyStates.length > 3 ? <span>+{keyStates.length - 3}</span> : keyStates.length === 0 && !info?.marks && !unit.plugin ? '⋯' : null}
        </button>}
      </div>
      {info && <div className="team-unit-info" data-action-ui data-team-drop-target={unit.id} onClick={event => {
        if (!(event.target instanceof Element) || event.target.closest('button, a')) return
        if (selectTarget) commit(selectTarget)
        else if (!aimingCard) setDetails({ unit: unit.id })
      }}>
        <UnitSidebar unit={unit} laneLabel={t(laneName[unit.lane] + '路')} details={info} catalog={catalog} />
      </div>}
      </div>
    </article>
  }

  function renderTeam(ids: readonly PlayerId[], ally: boolean) {
    const side = ally ? 'ally' : 'enemy'
    const label = spectating ? t('{team} 队', { team: teamOf(ids[0]) }) : t(ally ? '己方' : '敌方')
    return <section className={'team-board-row battle-row ' + side + (ally ? ' friendly-row' : ' enemy-row')} aria-label={label}
      data-attacking-row={ids.some(id => game.players[id].units.some(unit => attackPoses.has(unit.id))) || undefined}>
      {ids.map((id, index) => {
        const player = game.players[id]
        const image = player.image
        const discard = discardContents(player.discard)
        const status = readings.players.get(id)!
        const target = targetCard(id)
        const changingSkin = takeover?.cue.owner === id ? takeover : undefined
        return <div key={id} className={'team-half ' + (index ? 'right' : 'left')} data-team-half={index} data-team-seat={id} data-battle-seat={id}>
          <aside className="team-attachments support-zone">
            <div className="team-image" aria-label={t('影像')} data-battle-anchor={zone(id, 'image')}
              data-support-drop={id === viewer && supportDrop === 'image' || undefined}>{image && <button className="image-button card-surface"
              aria-label={t('{card} · {count} 耐久', { card: cardName(image.card), count: image.durability ?? '∞' })}
              {...hoverCard(image.card)}
              data-battle-anchor={image.card.id}
              data-card-tone="image"
              data-action-ui onClick={() => {
                dismissHover()
                const activate = controlActions.find(action => action.type === 'ACTIVE_IMAGE' && action.cardId === image.card.id)
                if (activate && cardId === image.card.id) commit(activate)
                else {
                  select(undefined)
                  selectCard(activate ? image.card.id : undefined)
                  if (!activate) inspectCard(image.card)
                }
              }}>
              <GameCardPicture cardId={image.card.definitionId} glyph={cardGlyph.image} />
              <span className="durability"><b>{image.durability ?? '∞'}</b><span>{t('耐久')}</span></span>
              <strong className="support-image-name" title={cardName(image.card)}>{cardName(image.card)}</strong>
            </button>}</div>
            <div className="team-ciphers"><ol aria-label={t('密文')} className="cipher-slots" data-battle-anchor={zone(id, 'cipher')}>{Array.from({ length: 4 }, (_, position) => {
              const card = player.ciphers[position]
              const inspect = card && (fullSpectator || ally && !spectating) ? hoverCard(card) : undefined
              const toggle = id === viewer && humanViewer && !remote?.replay && game.phase === 'action'
              const muted = toggle && card && (remote?.view.game ?? liveGame).players[id].mutedCipherIds?.includes(card.id)
              return <li key={position} className={card ? 'occupied card-surface' : undefined} data-empty={!card || undefined}
                onPointerEnter={inspect?.onPointerEnter} onPointerLeave={inspect?.onPointerLeave}
                data-support-drop={id === viewer && supportDrop === 'cipher' && position === player.ciphers.length || undefined}
                data-card-tone={card ? 'cipher' : undefined} data-cipher-visible={card && (fullSpectator || ally && !spectating) || undefined} data-battle-anchor={card?.id}>
                {card && inspect ? <button aria-label={toggle ? t('询问「{card}」', { card: cardName(card) }) : cardName(card)}
                  className={toggle ? 'cipher-card-toggle' : undefined} aria-pressed={toggle ? !muted : undefined}
                  disabled={toggle && (!synchronized || busy || !!handoff || showIntro)}
                  {...inspect} onPointerEnter={undefined} onPointerLeave={undefined}
                  data-action-ui onClick={() => toggle ? commit({ type: 'SET_CIPHER_PROMPT', playerId: viewer, cardId: card.id, ask: !!muted }) : inspectCard(card)}>
                  <GameCardPicture cardId={card.definitionId} glyph={cardGlyph.cipher} />
                  {muted && <CipherMuteOverlay />}
                </button> : card ? <BattleIcon name="lock" /> : undefined}
              </li>
            })}</ol></div>
          </aside>
          <div className="team-half-board">
            <div className={'player-panel team-commander ' + (ally ? 'friendly-hud' : 'enemy-hud') + (target ? ' target' : '') + (actingPlayer === id ? ' active' : '')}
              data-team-owner={id} data-team-drop-target={id}>
              <div className="hero-id hero-heading" data-skin-takeover={changingSkin ? '' : undefined}
                data-portrait-defeat={(busy || game.phase === 'ended') && presentation.fallen?.has(id) || undefined}
                style={changingSkin ? { '--takeover-time': changingSkin.duration + 'ms' } as CSSProperties : undefined}>
                <button className="team-avatar hero-target" aria-label={teamSeatLabels[id] + ' · ' + names[id]} data-action-ui
                  aria-current={actingPlayer === id || undefined} data-team-acting={actingPlayer === id || undefined}
                  onClick={() => { if (target) commit(target); else if (aimingCard) setError(t('请选择高亮的目标。')) }}>
                  <PlayerSkinAvatar skin={player.battleSkin ?? skins[id]} className="crest" battleAnchor={portraitAnchor(id)}>
                    <CharacterKeywordAuras keywords={status.keywords} aimingCard={!!aimingCard} />
                    <CharacterAttackBadges keywords={status.keywords} />
                    <CharacterKeywordLayers keywords={status.keywords} />
                  </PlayerSkinAvatar>
                  {actingPlayer === id && <span className="team-acting-badge" aria-hidden="true">▶</span>}
                </button>
                <div className="team-hero-summary">
                  <strong className="hero-label" title={names[id]}>
                    {spectating ? names[id] : <>
                      {t(id === viewer ? '你' : id === partner.id ? '队友' : '敌方')}
                      <span className="team-seat-name">{names[id]}</span>
                    </>}
                  </strong>
                </div>
              </div>
              <div className="team-hud-resources">
                <div className="team-resource-overview">
                  <div className="team-player-values">
                    <dl className="team-piles">
                      <DeckPeek player={player} viewer={viewer} catalog={catalog} ownerName={names[id]} />
                      <div className="hero-pile">
                        <dt><DiscardButton owner={id} ownerName={names[id]} cards={discard} catalog={catalog}
                          onOpen={() => setOpenPile(id)} /></dt>
                        <dd>{discard.length}</dd>
                      </div>
                    </dl>
                    <span title={t('手牌')}><BattleIcon name="hand" /><span className="sr-only">{t('手牌')} </span><b>{player.hand.length}</b></span>
                  </div>
                  <div className="energy-burden">
                    <span className="hero-energy" role="meter" aria-valuemin={0} aria-valuemax={Math.max(1, player.energyCap, player.energy)}
                      aria-valuenow={player.energy} aria-valuetext={player.energy + '/' + player.energyCap}
                      data-battle-anchor={zone(id, 'energy')} aria-label={t('能量')}>
                      <span className="hero-energy-cells" aria-hidden="true">{Array.from({ length: Math.min(player.energyCap, 15) },
                        (_, cell) => <i key={cell} data-filled={cell < player.energy || undefined} />)}</span>
                      <span className="hero-energy-label" aria-hidden="true"><b>{player.energy}</b>/{player.energyCap}</span>
                    </span>
                    <BurdenStrip player={player} state={game} catalog={catalog} name={names[id]} />
                  </div>
                </div>
                <div className="hero-life team-player-hp" data-critical={player.health <= player.maxHealth / 4 || undefined} role="meter" aria-valuemin={0} aria-valuemax={player.maxHealth}
                  aria-valuenow={Math.max(0, Math.min(player.maxHealth, player.health))} aria-label={teamSeatLabels[id] + ' ' + t('生命')}>
                  <span className="hero-life-label"><BattleIcon name="heart" /><b>{Math.max(0, player.health)}</b>/{player.maxHealth}</span>
                  <span className="hero-life-space"><span className="hero-life-track" data-life-seat={player.id} style={{ '--lanterns': Math.max(1, player.maxHealth) } as CSSProperties}>
                    <i style={{ width: Math.max(0, Math.min(1, player.health / player.maxHealth)) * 100 + '%' }} />
                    <LifeChange seat={player.id} health={player.health} maximum={player.maxHealth} />
                  </span></span>
                </div>
              </div>
              <div className="team-status-slot">
                <StatusStrip details={status} name={names[id]} player showIcons />
              </div>
            </div>
            <div className="team-units">{lanes.map((lane, laneIndex) => {
              const unit = unitAtSeat(game, id, lane)
              return unit ? unitTile(unit, ally, index * lanes.length + laneIndex) : <div className="slot-wrap team-unit-slot empty-slot" data-battle-lane={lane} key={lane}>◇</div>
            })}</div>
          </div>
        </div>
      })}
    </section>
  }

  function endTurnButton() {
    return <button className="team-end-turn end-turn primary" type="button" data-action-ui data-click-sound="end-turn"
      data-urgent={urgentTurn || undefined} disabled={!canAct || !!pending || !!teamVote} onClick={() => commit({ type: 'END_TURN' })}>
      {t('结束回合')}<i className="end-turn-tick" data-even={seconds % 2 === 0 || undefined} aria-hidden="true" />
    </button>
  }

  const activeImage = me.image?.card.id === cardId ? me.image?.card : undefined
  const cardPrompt = !details && !pending && !dragged && (selectedCard ?? activeImage)
  const promptDefinition = cardPrompt && catalog.cards[cardPrompt.definitionId]
  const selectedUnit = playable && !aimingCard ? me.units.find(unit => unit.id === selected) : undefined
  const pass = selectedCard && !details && !pending && !teamVote && !confirmExit && !winner && !showIntro && !busy
    ? { type: 'PASS_CARD', cardId: selectedCard.id } as const : undefined
  const passVerdict = pass && validate(liveGame, catalog, pass)
  function readPreviewUnit(key: string) {
    const owner = ownerOfUnit(game, key)
    const hovered = owner?.units.find(unit => unit.id === key)
    if (!owner || !hovered || !canInspectUnit(hovered, owner.id)) return
    return unitPreviewDetails(hovered, teamOf(owner.id) !== teamOf(viewer), catalog,
      unitDetails(hovered, game, catalog, viewer), owner, game)
  }
  const dragUnit = dragged?.origin.kind === 'unit' ? me.units.find(unit => unit.id === dragged.origin.id) : undefined
  const awaitingOutro = !!winner && !remote?.replay && speed !== 'off' && !outroDone
  const showOutro = awaitingOutro && !busy
  const showResult = !!winner && !remote?.replay && !awaitingOutro && !busy
  const downloadReplay = remote ? remote.downloadReplay : () => {
    const replay = buildReplay(recording.current, catalog, { id: 'team-' + liveGame.id, savedAt: Date.now(),
      title: '2v2 · ' + [names.p1, names.p3, names.p2, names.p4].join(' · '), names, skins })
    const final = replay.frames.at(-1)?.board
    if (final?.phase !== 'ended' || final.winner !== liveGame.winner || final.randomState !== liveGame.randomState) {
      throw new Error(t('本局录像无法复现结算。'))
    }
    return replay
  }
  const matchTeams = alliedSeats === teamA ? aVsB : bVsA
  const resultSkins = Object.fromEntries(Object.values(game.players).map(player => [player.id, player.battleSkin ?? skins[player.id]])) as PlayerSkins
  if (showResult) return <><main className="game team-battle team-settlement" ref={root} inert={portraitBlocked}>
    <header className="team-top masthead">
      <div className="wordmark"><span aria-hidden="true"><Spark /></span><h1>{t('次元召唤')}</h1><small>2v2</small></div>
      <div className="team-header-actions"><MusicPlayerButton />{headerControls}</div>
    </header>
    <div className="team-settlement-content">
      <section data-outcome={game.winner ? (teamOf(game.winner) === teamOf(viewer) ? 'win' : 'loss') : 'draw'} className="intermission match-result team-match-result" aria-live="polite" aria-labelledby="team-result-title">
        <span className="intermission-mark" aria-hidden="true"><Spark /></span>
        <h2 id="team-result-title">{winner}</h2>
        {photo && <BattleResultPhoto photo={photo} catalog={catalog} skins={skins} names={names} />}
        <div className="match-result-actions">
          {downloadReplay && <ReplayExport downloadOnly create={downloadReplay} />}
          <button type="button" className="lobby-button quiet" data-click-sound="back" onClick={onExit}
            disabled={remote?.sending}>{exitLabel}</button>
        </div>
      </section>
    </div>
  </main>{portraitNotice}</>
  if (handoff && !confirmExit) return <><main className="game team-battle" ref={root} inert={portraitBlocked}>
    <header className="team-top masthead"><div className="wordmark"><span><Spark /></span><h1>{t('次元召唤')}</h1><small>2v2</small></div>
      <button className="lobby-button quiet" onClick={onExit}>{t('返回大厅')}</button>
    </header>
    <section className="intermission turn-handoff">
      <h2>{t('等待交接')}</h2><p>{teamSeatLabels[handoff]}</p>
      <button className="primary" onClick={() => {
        setDetails(undefined)
        select(undefined)
        selectCard(undefined)
        setError('')
        setViewer(handoff)
      }}>{t('继续')}</button>
    </section>
  </main>{portraitNotice}</>
  const turnSeconds = winner ? undefined : remoteView?.deadline !== undefined
    ? Math.max(0, Math.ceil((remoteView.deadline - remoteView.serverTime) / 1000)) : localTimed ? seconds : undefined
  const clockPaused = localTimed ? !clockRunning || pagePaused : busy
  const turnControls = opening || (spectating && game.phase === 'setup') ? undefined
    : turnSeconds !== undefined ? 'timed' : humanViewer ? 'manual' : undefined
  return <TeamDescriptionContext.Provider value={!!liveGame.fullField}><main className="game team-battle" ref={root} data-battle-speed={speed} inert={showIntro || showOutro || portraitBlocked}
    data-team-controls={turnControls}
    style={{ '--battle-motion-factor': animationSpeedFactors[speed] } as CSSProperties}
    onPointerMove={moveDrag} onPointerUp={finishDrag} onPointerCancel={finishDrag}
    onLostPointerCapture={finishDrag} onPointerDownCapture={() => {
      ignoreClick.current = false
    }} onClickCapture={event => {
      if (ignoreClick.current && event.detail !== 0) { ignoreClick.current = false; event.stopPropagation(); return }
      if ((busy || presentation.heldEffect) && event.target instanceof Element &&
          !event.target.closest('.team-top button, .team-unit-status, [data-inspection-scrim], [role="dialog"]')) {
        event.preventDefault()
        event.stopPropagation()
        presentation.fastForward()
      } else if (event.target instanceof Element && !event.target.closest('button, a, input, [role="dialog"]')) {
        promptComputer.current?.()
      }
    }} onKeyDown={event => {
      if (event.key !== 'Escape') return
      setDragged(undefined)
      if (gesture.current?.moved) {
        ignoreClick.current = true
        returnDrag()
      }
      gesture.current = null
      if (details) setDetails(undefined)
      else if (confirmExit) setConfirmExit(false)
      else { select(undefined); selectCard(undefined) }
    }}>
    <header className="team-top masthead" data-team-spectating={liveSpectating || undefined}>
      <div className="wordmark"><span aria-hidden="true"><Spark /></span>
        <div><h1>{t('次元召唤')}</h1>
          {liveSpectating && <div className="spectator-mode">{t('观战 · {mode}', { mode: t(spectatorMode) })} · 2v2{fullSpectator && ' · ' + t('上帝视角')}</div>}
        </div>{!liveSpectating && <small>2v2</small>}
      </div>
      <div className="turn team-turn">
        <span>{t('第 {round} 轮', { round: roundNumber(game) })}{actingPlayer && actingPlayer !== game.active &&
          ' · ' + t('{player}正在操作', { player: names[actingPlayer] })}</span>
        <b title={turnText}>{turnText}</b>
      </div>
      <div className="team-header-actions">
      {humanViewer && <button className="lobby-button surrender-button team-surrender-button" type="button" data-action-ui
        disabled={!canRequestVote} aria-label={surrenderLabel}
        title={surrenderQueued || liveGame.active === viewer ? surrenderLabel : t('将在你的下个回合发起投降')}
        onClick={() => commit(surrenderRequest)}>
        <span className="team-toolbar-label">{surrenderLabel}</span><span className="team-toolbar-compact" aria-hidden="true">{surrenderQueued ? '◷' : '⚑'}</span>
      </button>}
      {liveSpectating && <SpectatorRoster names={remoteView?.spectatorNames ?? []} />}
      <KeywordReference className="lobby-button quiet battle-keywords" compact />
      <AnimationSpeedControl value={speed} onChange={value => {
        if (value === 'off') { pendingSteps.current = []; presentation.skip() }
        setSpeedOverride(value)
      }} />
      <button className="lobby-button quiet team-battle-exit" aria-label={exitLabel} title={exitLabel} onClick={() => {
        select(undefined)
        selectCard(undefined)
        if (liveSpectating || remote?.replay || game.phase === 'ended') onExit()
        else setConfirmExit(true)
      }}><span className="team-toolbar-label">{exitLabel}</span><span className="team-toolbar-compact" aria-hidden="true">←</span></button>
      <MusicPlayerButton />{headerControls}
      </div>
    </header>
    {spectating && !remote?.effectPreview && !showIntro && !showOutro && <SpectatorTurnNotice frame={game} names={names} />}
    <OperationLimitNotice key={liveGame.id} notice={liveGame.operationLimitNotice} names={names} />
    {showcase && <CardShowcase key={showcase.cue.eventId + ':' + showcase.cue.order} item={showcase} dock={dock.current} />}
    {!spectating && !portraitBlocked && game.phase === 'action' && <BattleHealthEdge health={me.health} />}
    <BattleEffects dock={dock} exchange={presentation.exchange} root={root.current} playback={playback ?? presentation.heldEffect} layer={presentation.effectsLayer}
      skins={skins} revealUnits={fullSpectator} teammate={teammate} spectating={spectating || portraitBlocked} />
    <DiceRollVisual playback={playback} names={names} />
    <SurrenderVisual playback={playback} names={names} />
    <ControlSwapVisual playback={playback} />
    <BattlefieldRewindVisual playback={playback} scene={root.current} />
    {spectating && game.phase === 'setup' ? <SpectatorOpeningHands
      hands={remote?.view.spectatorOpening ?? Object.fromEntries(teamSeats.map(seat => [seat, {
        confirmed: false, groups: [{ size: game.players[seat].hand.length }],
      }]))} seats={[...enemySeats, ...alliedSeats]}
      names={names}
      catalog={catalog} preview={bindPreview} full={remote?.view.spectatorOpeningVisibility === 'full'} />
    : opening ? <section className={'intermission opening-hand team-opening' + (opening.offers ? ' opening-group-screen' : '')} aria-label={t('起手牌')}>
      {turnSeconds !== undefined && <p aria-label={t('起手倒计时')}>{t('起手剩余 {seconds} 秒', { seconds: turnSeconds })}</p>}
      {renderHand(true, true)}
      {renderHand(false, true)}
      {error && <p className="team-error" role="alert">{t(error)}</p>}
    </section> : <>
    <div className="team-upper-hands team-fan-row">{enemySeats.map(id => renderHand(false, false, id))}</div>
    <div className="team-battlefield arena" data-warming-paused={busy || undefined}>
      <StarTable step={presentation.boardStep} allies={alliedSeats} players={Object.values(game.players)} />
      {renderTeam(enemySeats, false)}
      <div className="battle-event-rail">
        <button className="removed-zone lobby-button quiet" type="button" data-action-ui aria-haspopup="dialog" onClick={() => setOpenPile('removed')}
          title={t('移出对局') + ' ' + game.removedCards.length} aria-label={t('移出对局') + ' ' + game.removedCards.length}>
          <BattleLogMaterial name="exile" /><span aria-hidden="true">{game.removedCards.length}</span>
        </button>
        <div className="team-log" data-log-collapsed={!log || undefined}>
          <button className="log-toggle lobby-button quiet" aria-expanded={log} aria-controls="team-game-log-entries"
            title={t('对局日志')} aria-label={t('对局日志')} onClick={() => {
              showLog(!log)
              setSelectedLog(undefined)
            }}><BattleIcon name="eventLog" /></button>
          <aside id="team-game-log-entries" aria-label={t('对局日志')}><ol {...logScroll} tabIndex={0}>{liveLogRows}</ol></aside>
          <BattleLogOverlay board={root} impacts={activeLogImpacts} artwork={activeArtwork}
            actor={activeLog?.type === 'SYSTEM_ROLL_DICE' ? undefined : activeLog?.playerId} />
        </div>
      </div>
      {renderTeam(alliedSeats, true)}
    </div>
    {(cardPrompt && promptDefinition || selectedUnit || error) && <div ref={menuRef} className="team-action-details" data-action-ui>
      {selectedUnit && actionMenu(selectedUnit)}
      {cardPrompt && promptDefinition ? <aside className="team-target-hint drawer"
        data-action-ui aria-label={cardName(cardPrompt)} tabIndex={0}>
        <header><strong>{cardName(cardPrompt)}</strong>
          <button className="lobby-button quiet" onClick={() => inspectCard(cardPrompt)}>{t('查看')}</button>
          {activeImage && <button className="lobby-button quiet" onClick={() => { selectCard(undefined); setError('') }}>{t('取消')}</button>}
          {pass && <button type="button" className="lobby-button quiet" disabled={!playable || !passVerdict?.ok}
            title={passVerdict?.ok ? t('将此牌交给队友') : t(passVerdict?.reason ?? '')}
            onClick={() => commit(pass)}>{t('传递')}</button>}
        </header>
        {(playable || error) && <p className="team-target-instruction" role={error ? 'alert' : undefined}>
          {t(error || (activeImage ? '再次点击这张场上影像以释放。' : cardActions.some(action => action.targetId) ?
            '点击高亮目标，或拖到目标上松开。' : '再点此牌或拖出手牌区即可打出。'))}
        </p>}
      </aside> : error && <p className="team-error" role="alert">{t(error)}</p>}
    </div>}
    <footer className="team-bottom team-fan-row">
      {alliedSeats.map(id => renderHand(id !== viewer))}
      {turnControls && <aside className="team-turn-controls orders-footer" aria-label={t('回合操作')}>
        {turnSeconds !== undefined && <div className="turn-clock"
            style={{ '--last-ten': Math.max(0, Math.min(10, turnSeconds)) * 10 + '%' } as CSSProperties}
            aria-label={t('回合倒计时')} data-urgent={urgentTurn || undefined} data-paused={clockPaused || undefined}>
          <span>{t(localTimed && clockPaused ? '计时暂停' : '回合剩余')}</span><strong>{t('{seconds} 秒', { seconds: turnSeconds })}</strong>
        </div>}
        {humanViewer && endTurnButton()}
      </aside>}
    </footer>
    </>}
    {!dragged && !details && !confirmExit && !winner && !handoff && !showIntro &&
      renderPreview(readPreviewUnit)}
    {dragged && !motion.landing && !dragged.returnTo && <BattleDropGuides board={root.current} measure={measureDropGuides} />}
    {dragged && (dragUnit || dragHand) && <div ref={motion.ref} className={'hand-drag-preview card-surface' + (dragUnit ? ' unit-drag-preview' : '')}
      data-unit-status={dragUnit?.status} data-card-tone={dragUnit ? catalog.units[dragUnit.definitionId].appearance : catalog.cards[dragHand!.definitionId].type}
      data-returning={!!dragged.returnTo || undefined}
      onAnimationEnd={event => {
        if (event.target === event.currentTarget && event.animationName === 'hand-return' && dragged.returnTo) setDragged(undefined)
      }}
      aria-hidden="true" style={{ left: dragging ? 0 : dragged.x, top: dragging ? 0 : dragged.y, width: dragged.origin.box.width, height: dragged.origin.box.height,
        '--return-x': (dragged.returnTo?.x ?? 0) + 'px', '--return-y': (dragged.returnTo?.y ?? 0) + 'px',
        '--return-scale': dragged.returnTo?.scale ?? 1 } as CSSProperties}>
      {!dragUnit && <span className="stock-rim" aria-hidden="true" />}
      {dragUnit ? <DraggedUnitFace artId={unitArtworkId(dragUnit, { state: game, catalog })}
        status={dragUnit.status} sleep={dragUnit.sleep} attack={statLabel(currentAttack(game, me, dragUnit, catalog))}
        health={statLabel(currentHealthValue(dragUnit)) + '/' + statLabel(maxHealthValue(dragUnit))} />
        : <span className="hand-glyph card-art">
          <GameCardPicture cardId={dragHand!.definitionId} glyph={cardGlyph[catalog.cards[dragHand!.definitionId].type]} />
        </span>}
    </div>}
    {remote?.error && <p className="team-error" role="alert">{t(remote.error)}</p>}
    {openPile && !winner && !showIntro && (openPile === 'removed'
      ? <CardPileWindow catalog={catalog} removed={game.removedCards} names={names} onClose={() => setOpenPile(undefined)} />
      : <CardPileWindow catalog={catalog} ownerName={names[openPile]} cards={discardContents(game.players[openPile].discard)}
        onClose={() => setOpenPile(undefined)} />)}
    {teamVote && !confirmExit && !winner && !busy && (canAct ?
      <div className="team-scrim"><section className="team-popup" role="dialog" aria-modal="true" aria-labelledby="team-surrender-vote">
        <header><strong id="team-surrender-vote">{t('{seat} 发起了投降，是否同意？', { seat: names[teamVote.proposer] })}</strong></header>
        <button onClick={() => commit({ ...voteRequest, approve: false })}>{t('继续对局')}</button>
        <button className="surrender-button" onClick={() => commit({ ...voteRequest, approve: true })}>{t('同意投降')}</button>
      </section></div> : viewer === teamVote.proposer &&
      <p className="team-error" role="status">{t('等待队友确认投降…')}</p>)}
    {details && (!showChoice || choiceHidden) && !teamVote && !confirmExit && !winner && <div className="team-scrim" data-inspection-scrim="" onClick={() => setDetails(undefined)}>
      <section className="team-popup" role="dialog" aria-modal="true" aria-label={t('详情')} onClick={event => event.stopPropagation()}>
        <header><strong>{detailsCard ? displayCardName(detailsCard.name, detailsCard.id) : detailsUnit ? unitName(detailsUnit) : t('详情')}</strong><button onClick={() => setDetails(undefined)}>{t('关闭')}</button></header>
        {detailsCard && <>
          <DisplayCardArt className="preview-art" cardId={detailsCard.id} glyph={cardGlyph[detailsCard.type]} />
          <LinkedCardDescription text={detailsCard.description} id={detailsCard.id} />
        </>}
        {detailsUnit && (() => {
          const definition = catalog.units[detailsUnit.definitionId]
          const info = unitDetails(detailsUnit, game, catalog, viewer)
          return <><DisplayCardArt className="preview-art" unitId={unitArtworkId(detailsUnit, { state: game, catalog })} glyph="◇" />
            <p>{t(laneName[detailsUnit.lane] + '路')} · {unitStateLabel(detailsUnit)} · <BattleIcon name="attack" />
            {' ' + statLabel(currentAttack(game, ownerOfUnit(game, detailsUnit.id)!, detailsUnit, catalog))} · <BattleIcon name="health" />
            {' ' + statLabel(currentHealthValue(detailsUnit)) + '/' + statLabel(maxHealthValue(detailsUnit))}</p>
            <p>{displayCardDescription(definition.description ?? '', definition.id)}</p><ul>
            {info.keywords.map(item => {
              const { name, meaning } = displayKeyword(item)
              return <li key={item.id}><b>{name}</b> · {meaning}</li>
            })}
            {info.marks && <li>{t('印记')} {info.marks.count}{info.marks.limit === undefined ? '' : '/' + info.marks.limit}</li>}
            {detailsUnit.plugin && <li>{cardName(detailsUnit.plugin.card)} · {t('耐久')} {detailsUnit.plugin.durability}</li>}
            {[...info.influences, ...info.skillLimits].map((item, index) => <li key={index}>{displayCardName(t(item))}</li>)}
          </ul></>
        })()}
      </section>
    </div>}
    {confirmExit && <div className="team-scrim"><section className="team-popup" role="dialog" aria-modal="true">
      <header><strong>{t('返回大厅？')}</strong></header>
      <button onClick={() => setConfirmExit(false)}>{t('取消')}</button><button onClick={onExit}>{t('返回大厅')}</button>
    </section></div>}
    {showChoice && !teamVote && !confirmExit && (choiceHidden ? !details && !openPile &&
      <aside className="choice-resume" aria-label={t('挂起的选择')}>
        <button type="button" className="lobby-button accent choice-resume-button" data-action-ui onClick={() => setHiddenChoice(undefined)}>
          <BattleIcon name="eye" />
          {showChoice.mode === 'cipher' ? t('返回密文选择') : t('返回{type}选择', { type: t(viewOperation(showChoice)) })}
        </button>
      </aside> : <div className="team-scrim"><section className="team-popup" role="dialog" aria-modal="true" aria-labelledby="team-choice-title">
      <header>
        <strong id="team-choice-title">{t(displayCardName(showChoice.title), showChoice.titleValues)}</strong>
        <button className="lobby-button quiet" type="button" onClick={() => setHiddenChoice(choiceKey)}>{t('暂时隐藏')}</button>
      </header>
      {!ownsChoice && <p>{t(spectating ? '{player}选择' : '等待队友 {player} 选择', { player: names[showChoice.owner] })}</p>}
      <div className="team-choice">{visibleViewOptions(showChoice).filter(option => showChoice.mode !== 'cipher' || option.id !== declineCipherOption)
        .map(option => {
          const art = option.kind === 'card' ? <DisplayCardArt cardId={option.card.definitionId} glyph="◇" />
            : option.kind === 'text' ? <ViewOptionArt option={option} />
            : <UnitArt unitId={option.definitionId} surface="board" fallback={<ConcealedUnitIcon />} />
          const label = option.kind === 'card' ? cardName(option.card) : option.kind === 'text' ? t(option.label)
            : displayCardName(catalog.units[option.definitionId]?.name ?? option.id, option.definitionId)
          const content = <><span className="team-choice-art">{art}</span><strong className="view-option-label">{label}</strong></>
          return ownsChoice ? <button className="team-choice-option" key={option.id} disabled={!canAct}
            {...(option.kind === 'card' ? hoverCard(option.card) : undefined)}
            onClick={() => commit({ type: 'CHOOSE_OPTION', optionId: option.id })}>{content}</button>
            : <div className="team-choice-option" key={option.id} {...(option.kind === 'card' ? hoverCard(option.card) : undefined)}>{content}</div>
        })}</div>
      {ownsChoice && showChoice.mode === 'cipher' && <div className="choice-footer">
        <button disabled={!canAct} onClick={() => commit({ type: 'CHOOSE_OPTION', optionId: declineCipherOption })}>{t('放弃发动')}</button>
        <button disabled={!canAct} onClick={() => commit({ type: 'CHOOSE_OPTION', optionId: declineCipherOption, muteCipherWave: true })}>{t('本次事件链不再询问')}</button>
      </div>}
    </section></div>)}
  </main>
    <div className="battle-showcase-dock" data-team-showcase="" ref={dock} />
    {showIntro && <TeamMatchIntro teams={matchTeams} skins={skins} names={remoteView && names} controllers={controllers} first={liveGame.active}
      spectating={spectating} factor={animationSpeedFactors[speed]} finish={finishIntro} />}
    {showOutro && <MatchOutro winner={game.winner} viewer={viewer} names={names} skins={resultSkins}
      teams={matchTeams} factor={animationSpeedFactors[speed]} finish={() => setOutroDone(true)} />}
    {portraitNotice}
  </TeamDescriptionContext.Provider>
}

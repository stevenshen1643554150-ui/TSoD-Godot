import { createUnit } from '../engine/setup'
import { sameSide, teamSeatLabels } from '../engine/teamBattle'
import { controlledSide, eventsWithControl, other, type Card, type DeckNote, type EffectOrigin, type GameState, type Player } from '../engine/model'
import { publicDeckNotes } from '../engine/deckKnowledge'
import { isPlayerId, type GameEvent, type PlayerId } from '../engine/events'
import { timedTurnView, viewOptionRole, visibleViewOptions, type PendingView } from '../engine/view'
import { battleCatalog } from '../data/collection'
import type { SpectatorOpeningView } from '../data/onlineProtocol'
import { damageLogAction, damageLogCard, describeLogEvent, hasCardLogObject, isBattleOutcomeEvent, isHiddenLogSubject, isLogInspection, isOpeningHandLog, logCardOf, logEvents, logObjectCardOf, logPilePlacement, logTurnOwners, openingHandLogIds } from '../ui/battleLog'
import { seatNames, type PlayerNames } from '../ui/playerSkins'
import { showsMerlinAltArt } from '../ui/unitArtworkId'
import { cardShowcaseDisplay, type BattleFrame, type Cue, type PresentationStep } from '../ui/presentation/records'

const backs = (cards: readonly Card[], prefix: string) => cards.map((_, index) => ({
  id: 'hidden-' + prefix + '-' + index, definitionId: 'classic-01',
}))

function projectedPlayer({ mutedCipherIds, starPenalties, avalonMerlinLocks, merlinKnowledge, avalonOrKnightsPlayedTurn, ...player }: Player,
  turn: number, viewer?: PlayerId, full = false, spectator = false, allied = false, concealHand = false): Player {
  const own = full || allied || player.id === viewer
  const showsMerlin = player.units.some(unit => showsMerlinAltArt(unit, avalonOrKnightsPlayedTurn, turn))
  const stripIdentity = (notes?: DeckNote[]) => notes?.map(({ definitionId, uncertain }) => ({ definitionId, uncertain }))
  const viewedNotes = viewer && stripIdentity(player.deckKnowledge?.[viewer])
  const sharedNotes = spectator && !viewer && !full ? stripIdentity(publicDeckNotes(player)) : undefined
  const deckKnowledge = viewer && viewedNotes ? { [viewer]: viewedNotes }
    : full && player.deckKnowledge ? { p1: stripIdentity(player.deckKnowledge.p1), p2: stripIdentity(player.deckKnowledge.p2) }
      : sharedNotes?.length ? { p1: sharedNotes, p2: sharedNotes } : undefined
  return {
    ...player,
    deck: backs(player.deck, player.id + '-deck'),
    hand: own && !concealHand ? player.hand : backs(player.hand, player.id + '-hand'),
    ciphers: own ? player.ciphers : backs(player.ciphers, player.id + '-cipher'),
    ...(own && !spectator && mutedCipherIds && { mutedCipherIds }),
    ...((showsMerlin || own && !spectator) && avalonOrKnightsPlayedTurn !== undefined && { avalonOrKnightsPlayedTurn }),
    ...(!spectator && viewer && viewer !== player.id && avalonMerlinLocks && { avalonMerlinLocks }),
    deckKnowledge,
    starPenaltyActive: starPenalties?.length ? true : player.starPenaltyActive,
    diceRewards: own && !spectator ? player.diceRewards : undefined,
    units: player.units.map(({ infiltration, ...unit }) => {
      if (!own && unit.status === 'NOT_DEPLOYED') return createUnit(battleCatalog.units['classic-as'], unit.id, unit.order, unit.lane)
      const known = !spectator && viewer ? infiltration?.filter(effect => effect.playerId === viewer) : undefined
      return known?.length ? { ...unit, infiltration: known } : unit
    }),
  }
}

// These sources have already been revealed by the time they schedule a lasting effect.
const publicScheduledCards = new Set([
  'classic-15', 'knights-1', 'yuepunk-8', 'yuepunk-18', 'gods-1', 'gods-8', 'gods-13', 'gods-14', 'gods-16',
  'capital-1', 'capital-9', 'capital-18', 'avalon-1', 'wulin-20',
])
const publicScheduledOrigin = (origin?: EffectOrigin) => origin?.kind === 'card'
  ? publicScheduledCards.has(origin.definitionId)
  : origin?.definitionId === 'wulin-ronin'

const publicMessages = new Set<GameEvent['type']>([
  'TURN_START', 'TURN_END', 'PLAYER_DEATH', 'MATCH_RESULT', 'ROLL_DICE', 'SYSTEM_ROLL_DICE', 'SWAP_CONTROL', 'ENTER', 'DEATH', 'WAKE',
  'REMOVE_SLEEP', 'ADD_SLEEP', 'ADD_STUN', 'REMOVE_STUN', 'ATTACK', 'DEAL_DAMAGE', 'RECEIVE_DAMAGE',
  'HEAL', 'LOSE_HEALTH', 'SET_LOST_HEALTH', 'DAMAGE_GUARD', 'IMAGE_DECAY', 'IMAGE_DESTROY',
  'PLACE_IMAGE', 'PLUGIN_DESTROY', 'CIPHER_DESTROY', 'DISCARD', 'DISCARD_INSERT', 'CARD_DESTROY', 'CARD_REMOVE', 'PLAYER_SKIN_CHANGE',
  'BATTLEFIELD_REWIND',
])

function logFor(event: GameEvent, viewer: PlayerId | undefined, anchors: ReadonlySet<string>, reveal: boolean,
  openingHand: boolean, turnOwner: PlayerId, teamBattle?: true, damageAction?: GameEvent): GameEvent | undefined {
  const names: PlayerNames = teamBattle ? teamSeatLabels : seatNames
  const row = describeLogEvent(event, viewer, names, battleCatalog, reveal)
  if (!row) return
  const card = event.type === 'RECEIVE_DAMAGE' ? damageLogCard(event, damageAction, viewer, battleCatalog, reveal)
    : logCardOf(event, viewer, battleCatalog, reveal)
  const objectCard = openingHand ? undefined : logObjectCardOf(event, viewer, battleCatalog, reveal)
  const objectAudience = objectCard && (logObjectCardOf(event, undefined, battleCatalog) ? 'public' : viewer ?? 'full')
  const concealedPlay = event.type === 'PLAY_CARD' && !card && event.result?.cardType === 'cipher' && viewer !== event.playerId && !reveal
  const subjects = card || event.type === 'RECEIVE_DAMAGE' ? event.logSubjects?.map(subject => isHiddenLogSubject(subject, viewer, reveal)
    ? { id: '', owner: subject.owner, lane: subject.lane, concealed: true } : subject) : undefined
  const changes = (event.logChanges ?? event.skillLog?.changes)?.filter(change =>
    anchors.has(change.subject.id) && !isHiddenLogSubject(change.subject, viewer, reveal))
  const source = event.logSource ?? event.skillLog?.source
  const logSource = source && !isHiddenLogSubject(source, viewer, reveal) ? source : undefined
  const damage = event.type === 'RECEIVE_DAMAGE' || event.type === 'DEAL_DAMAGE'
  const placement = logPilePlacement(event)
  const value = damage || event.type === 'HEAL' || event.type === 'LOSE_HEALTH' || event.type === 'SET_LOST_HEALTH'
  const allowed = publicMessages.has(event.type) || !!event.skillLog ||
    (row.kind === 'IMAGE_ACTIVATE' && !!event.message) ||
    (event.type === 'CIPHER_TRIGGER' && !!event.message) ||
    (event.type === 'PLAY_CARD' && (!!card || event.playerId === viewer || event.result?.cardType !== 'cipher'))
  const message = allowed ? row.text : event.type === 'PLAY_CARD' && event.result?.cardType === 'cipher'
    ? names[event.playerId] + '使用了一张密文'
    : names[event.playerId] + ' · ' + logEvents[row.kind][0]
  return {
    id: event.id, sequence: event.sequence, type: event.type, playerId: event.playerId, parentId: event.parentId, turnOwner,
    stage: event.stage, position: event.position, status: event.status, rewound: event.rewound, handledTriggers: [],
    sourceId: event.type === 'ROLL_DICE' ? event.playerId : event.type === 'SYSTEM_ROLL_DICE' || event.type === 'SWAP_CONTROL' ? 'system'
      : anchors.has(event.sourceId) ? event.sourceId : '',
    targets: concealedPlay ? [] : event.targets.filter(id => anchors.has(id)),
    context: { ...(damageAction && { logDamageActionId: damageAction.id }),
      ...(card && event.type === 'PLAY_CARD' && { replacedPlay: !!event.context.replacedPlay,
      avalonNullified: !!event.context.avalonNullified, invalidTarget: !!event.context.invalidTarget }),
      ...(isLogInspection(event) && { logInspection: true }),
      ...(objectCard && { logVisibleCardObject: objectCard.id, logCardObjectAudience: objectAudience }),
      ...(!card && event.type === 'CARD_EFFECT' && hasCardLogObject(event, row.kind) && { logHiddenCardObject: true }),
      ...(event.type === 'ROLL_DICE' && typeof event.context.logRollerSkin === 'string' && { logRollerSkin: event.context.logRollerSkin }) },
    payload: { ...(row.kind === 'IMAGE_ACTIVATE' && { imageTrigger: true }), ...(damage && { damageSource: event.payload.damageSource }),
      ...(placement && { placement }), ...(openingHand && { openingHand: true }) },
    ...(event.type === 'PLAY_CARD' && typeof event.result?.cardType === 'string' && { result: { cardType: event.result.cardType } }),
    ...(card && { logCard: card }),
    ...(logSource && { logSource }),
    ...(subjects?.length && { logSubjects: subjects }),
    ...(changes?.length && { logChanges: changes }),
    ...(value && typeof event.settledValue === 'number' && { settledValue: event.settledValue }),
    ...((event.type === 'ROLL_DICE' || event.type === 'SYSTEM_ROLL_DICE') && typeof event.result?.points === 'number'
      ? { result: { points: event.result.points }, settledValue: event.settledValue } : {}),
    ...((event.type === 'SWAP_CONTROL' || event.type === 'BATTLEFIELD_REWIND') && typeof event.result?.controlSwapped === 'boolean' &&
      { result: { controlSwapped: event.result.controlSwapped } }),
    ...(event.type === 'MATCH_RESULT' && event.result?.disconnectForfeits ? { result: { disconnectForfeits: event.result.disconnectForfeits } } : {}),
    ...(event.type === 'MATCH_RESULT' && (event.result?.turnLimit === 'rounds' || event.result?.turnLimit === 'turns') &&
      { result: { turnLimit: event.result.turnLimit } }),
    message,
  }
}

function hiddenUnits(frame: BattleFrame, viewer?: PlayerId) {
  return new Set(Object.values(frame.players).filter(player => !viewer || !sameSide(frame, player.id, viewer))
    .flatMap(player => player.units.filter(unit => unit.status === 'NOT_DEPLOYED').map(unit => unit.id)))
}

function projectFrame(frame: BattleFrame, viewer?: PlayerId, replay = false, audience?: PlayerId | 'full' | 'public',
  followControl = false, concealHands = false): BattleFrame {
  const full = audience === 'full'
  const hidden = audience && !full ? hiddenUnits(frame, viewer) : undefined
  const history: GameEvent[] = []
  const players = Object.values(frame.players)
  const anchors = new Set<string>(players.flatMap(player => [player.id, ...player.units.map(unit => unit.id)]))
  const anchorsFor = (seat?: PlayerId) => {
    if (full) return anchors
    const secret = hiddenUnits(frame, seat)
    return new Set([...anchors].filter(id => !secret.has(id)))
  }
  const visibleAnchors = Object.fromEntries(players.map(player => [player.id, anchorsFor(player.id)]))
  const publicAnchors = anchorsFor()
  const controller = followControl && viewer ? controlledSide(frame, viewer) : undefined
  const events = replay ? frame.history : frame.history.slice(-160)
  let damageIndex: { events: Map<number, GameEvent> } | undefined
  const openingIds = openingHandLogIds(frame.history)
  const turnOwners = events[0] && !events[0].turnOwner ? logTurnOwners(frame.history, frame.active) : undefined
  for (const { event, swapped } of eventsWithControl(events, frame.controlSwapped)) {
    if (!hidden || !hidden.has(event.sourceId) && !event.targets.some(target => hidden.has(target))) {
      const logViewer = controller ? swapped ? other(controller) : controller : viewer
      const allyEvent = logViewer && sameSide(frame, event.playerId, logViewer)
      const visible = logFor(event, allyEvent ? event.playerId : logViewer,
        logViewer ? visibleAnchors[logViewer] : publicAnchors, full, openingIds.has(event.id) || isOpeningHandLog(event),
        event.turnOwner ?? turnOwners?.get(event.id) ?? frame.active, frame.teamBattle,
        isBattleOutcomeEvent(event)
          ? damageLogAction(damageIndex ??= { events: new Map(frame.history.map(item => [item.id, item])) }, event) : undefined)
      if (visible) history.push(visible)
    }
  }
  return {
    players: Object.fromEntries(players.map(player => [player.id, projectedPlayer(player, frame.turn, viewer, full, !!audience,
      !!viewer && sameSide(frame, player.id, viewer), concealHands)])) as GameState['players'],
    turn: frame.turn, round: frame.round, active: frame.active, controlSwapped: frame.controlSwapped,
    ...(frame.teamBattle && { teamBattle: frame.teamBattle }),
    removedCards: frame.removedCards,
    history,
    turnEndEffects: frame.turnEndEffects.filter(effect => full || effect.playerId === viewer || effect.recurring || publicScheduledOrigin(effect.origin)),
    timedEffects: frame.timedEffects?.filter(effect => full || effect.playerId === viewer || effect.kind === 'delayedPlayerDeath' || publicScheduledOrigin(effect.origin)),
  }
}

function visibleChoice(choice: PendingView): PendingView {
  return {
    title: choice.title, titleValues: choice.titleValues, mode: choice.mode, owner: choice.owner, page: 0, seenCards: [], continuation: { kind: 'none' },
    eventId: choice.eventId,
    sharesInspectionClock: choice.sharesInspectionClock,
    options: visibleViewOptions(choice).map(({ effects: _effects, ...option }) => ({
      ...option, role: viewOptionRole(choice, option),
    })),
  }
}

export function projectSpectatorGame(state: GameState, audience: PlayerId | 'full' | 'public', replay = false, followControl = false,
  concealHands = false): GameState {
  const viewer = audience === 'p1' || audience === 'p2' ? followControl ? controlledSide(state, audience) : audience : undefined
  const frame = projectFrame(state, viewer, replay, audience, followControl, concealHands)
  const inspection = !replay && !concealHands && !state.opening && state.phase === 'action' &&
    (audience === 'full' || viewer && sameSide(state, viewer, state.active)) &&
    timedTurnView(state.pendingChoice, state.active)
  const events = replay ? new Set(frame.history.map(event => event.id)) : undefined
  return {
    ...frame, ...(state.fullField && { fullField: true }), id: state.id, phase: state.phase, winner: state.winner, pendingTurnStart: state.pendingTurnStart, eventsHalted: state.eventsHalted,
    ...(state.operationLimitNotice && { operationLimitNotice: state.operationLimitNotice }),
    ...(inspection && { pendingChoice: visibleChoice(inspection) }),
    puzzle: state.puzzle, activityRule: state.activityRule, randomState: 0, eventQueue: [], eventStack: [],
    eventTrace: events ? state.eventTrace.flatMap(({ sourceId: _source, before: _before, after: _after, ...trace }) =>
      trace.kind !== 'value' && events.has(trace.eventId) ? [trace] : []) : [],
  }
}

export function projectSpectatorOpening(state: GameState, audience: PlayerId | 'full' | 'public'): SpectatorOpeningView | undefined {
  const { opening } = state
  if (!opening) return
  const revealAllGroups = audience === 'full' && !!state.teamBattle
  return Object.fromEntries(Object.values(state.players).map(player => {
    const offers = opening.offers?.[player.id]
    const visible = audience === 'full' || audience === player.id
    const groups = (offers?.groups ?? [{ cards: player.hand }]).map(({ cards }, index) => {
      const selected = offers?.selected === index
      return { size: cards.length, ...(visible && (revealAllGroups || offers?.selected === undefined || selected) && { cards }),
        ...(visible && selected && { selected: true }) }
    })
    return [player.id, { confirmed: opening.kept?.[player.id] === true || offers?.selected !== undefined, groups }]
  }))
}

export function projectOnlineGame(state: GameState, seat?: PlayerId, replay = false, followControl = false): GameState {
  const viewer = followControl && seat ? controlledSide(state, seat) : seat
  const pending = state.cipherOffers ? viewer && state.cipherOffers[viewer] : state.pendingChoice
  const choice = viewer && pending && (pending.owner === viewer || !replay && sameSide(state, pending.owner, viewer))
    ? pending : undefined
  const frame = projectFrame(state, viewer, replay, undefined, followControl)
  const opening = viewer && state.opening
  const offers = opening && opening.offers
  const visibleEvents = replay ? new Set(frame.history.map(event => event.id)) : undefined
  const eventTrace = visibleEvents ? state.eventTrace.flatMap(({ sourceId: _source, before: _before, after: _after, ...trace }) =>
    trace.kind !== 'value' && visibleEvents.has(trace.eventId) ? [trace] : []) : []
  return {
    ...frame, id: state.id, phase: state.phase, winner: state.winner, opening: opening ? { ...opening,
      ...(offers && { offers: Object.fromEntries(Object.entries(offers)
        .filter(([id]) => isPlayerId(id) && (id === viewer || !replay && sameSide(state, id, viewer)))) }),
    } : undefined, eventsHalted: state.eventsHalted,
    ...(state.teamSurrender && viewer && sameSide(state, state.teamSurrender.proposer, viewer) && { teamSurrender: state.teamSurrender }),
    ...(viewer && state.queuedTeamSurrenders?.includes(viewer) && { queuedTeamSurrenders: [viewer] }),
    pendingTurnStart: state.pendingTurnStart, puzzle: state.puzzle, activityRule: state.activityRule, randomState: 0, eventQueue: [], eventTrace, eventStack: [],
    ...(state.operationLimitNotice && { operationLimitNotice: state.operationLimitNotice }),
    ...(choice && { pendingChoice: visibleChoice(choice) }),
  }
}

const publicCues = new Set(['attack-windup', 'attack-cancel', 'attack-return', 'attack', 'damage', 'heal', 'guard',
  'death', 'defeat', 'wake', 'enter', 'leave', 'swap', 'replace', 'artwork', 'surrender', 'draw', 'image', 'energy', 'sleep', 'dice',
  'discard', 'destroy', 'skin-takeover', 'control-swap-darken', 'control-swap-reveal', 'rewind-obscure', 'rewind-clear', 'area', 'fx'])

const isPublicCardCue = (cue: Cue) => cue.kind === 'card' && cue.cardReveal !== 'owner' && !!cue.display &&
  (cue.display.tone !== 'cipher' || cue.eventType === 'CIPHER_TRIGGER' || cue.cardReveal === 'everyone')

function projectReplacement(replacement: Cue['replacement'], viewer?: PlayerId): Cue['replacement'] {
  if (!replacement || replacement.owner === viewer) return replacement
  return {
    ...replacement,
    before: replacement.before.concealed ? { concealed: true } : replacement.before,
    after: replacement.after.concealed ? { concealed: true } : replacement.after,
  }
}

export function projectSpectatorSteps(steps: PresentationStep[], audience: PlayerId | 'full' | 'public', replay = false, followControl = false): PresentationStep[] {
  const seat = audience === 'p1' || audience === 'p2' ? audience : undefined
  const full = audience === 'full'
  return steps.map(({ frame, cues }) => {
    const viewer = followControl && seat ? controlledSide(frame, seat) : seat
    const hidden = full ? undefined : hiddenUnits(frame, viewer)
    return { frame: projectFrame(frame, viewer, replay, audience, followControl), cues: cues.flatMap(cue => {
      const publicDeparture = cue.kind === 'leave' && cue.replacement
      if (hidden && !publicDeparture && (hidden.has(cue.source) || cue.targets.some(target => hidden.has(target)))) return []
      const seesOwner = full || viewer === cue.owner
      const publicCard = isPublicCardCue(cue)
      if (!seesOwner && !publicCues.has(cue.kind) && !publicCard) return []
      const { result: _result, display: _display, label, replacement, ...rest } = cue
      const revealed = seesOwner || cue.kind === 'destroy' || cue.kind === 'discard' || publicCard
      return [{ ...rest, ...(revealed && { display: cardShowcaseDisplay(cue, viewer, full), label }),
        ...(replacement && { replacement: full ? replacement : projectReplacement(replacement, viewer) }),
        cardReveal: !seesOwner && cue.cardReveal === 'opponent' ? 'everyone' : cue.cardReveal,
      }]
    }) }
  })
}

export function projectOnlineSteps(steps: PresentationStep[], seat: PlayerId | undefined, replay = false, followControl = false): PresentationStep[] {
  return steps.map(({ frame, cues }) => {
    const viewer = followControl && seat ? controlledSide(frame, seat) : seat
    if (!viewer) {
      return { frame: projectFrame(frame, undefined, replay), cues: cues.filter(cue => publicCues.has(cue.kind) || isPublicCardCue(cue))
        .map(({ result: _result, display, label: _label, replacement, ...cue }) => ({
          ...cue, ...(replacement && { replacement: projectReplacement(replacement) }),
          ...((cue.kind === 'destroy' || cue.kind === 'discard' || cue.kind === 'card') && {
            display, cardReveal: cue.cardReveal === 'opponent' ? 'everyone' : cue.cardReveal,
          }),
        })) }
    }
    const allied = Object.values(frame.players).filter(player => sameSide(frame, player.id, viewer))
    const publicAnchors = new Set([
      ...Object.values(frame.players).flatMap(player => player.units.map(unit => unit.id)),
      ...allied.flatMap(player => [...player.hand, ...player.ciphers].map(card => card.id)),
      ...Object.values(frame.players).flatMap(player => player.image ? [player.image.card.id] : []),
    ])
    return { frame: projectFrame(frame, viewer, replay, undefined, followControl), cues: cues.map(({ result: _result, replacement, ...cue }) => {
      const allyCue = sameSide(frame, cue.owner, viewer)
      const seenBy = allyCue ? cue.owner : viewer
      const replacementViewer = replacement && sameSide(frame, replacement.owner, viewer) ? replacement.owner : viewer
      return {
        ...cue, source: cue.source === 'system' || publicAnchors.has(cue.source) ||
          /^(p[1-4])(?::|$)/.test(cue.source) ? cue.source : cue.owner,
        ...(replacement && { replacement: projectReplacement(replacement, replacementViewer) }),
        ...(cue.cardReveal === 'owner' ? { display: cardShowcaseDisplay(cue, seenBy) } : {}),
        ...(!allyCue && cue.display && (cue.handMotion?.direction === 'in' ||
          (cue.kind === 'discard' && !frame.players[cue.owner].discard.some(card => card.id === cue.source))) ? { display: undefined } : {}),
        ...(!allyCue && cue.kind === 'skill' && cue.display?.unitStatus === 'NOT_DEPLOYED'
          ? { display: undefined, label: undefined } : {}),
        ...(frame.teamBattle && allyCue && cue.cardReveal === 'owner' ? { cardReveal: 'everyone' as const } : {}),
      }
    }) }
  })
}

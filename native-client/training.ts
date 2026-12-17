import { battleCatalog as catalog, cardOptionArtwork, collection, collectionEntries, displayOptionArtwork, gameCardArt, sampleDeck } from '../src/data/collection'
import { decodeDeck, encodeNamedDeck } from '../src/data/deckCode'
import { buildReplay, type MatchReplay, type ReplayTape } from '../src/data/matchReplay'
import { publishedExampleDecks } from '../src/data/exampleDecks'
import { battleOnlyPlayerSkins, playerSkinArt, publishedPlayerSkins } from '../src/data/playerSkins'
import { challengeOpponentSkin, clearedChallenge, isPuzzle, startChallenge, type Challenge } from '../src/data/challenges'
import { publishedRestrictions } from '../src/data/contentRestrictions'
import { publishedContent } from '../src/data/publishedContent'
import { clearedTutorialStage, createTutorialStage, tutorialCourseAllows, tutorialCourseDecks, tutorialCourseStep,
  tutorialMap, tutorialOpponent, type TutorialStage } from '../src/data/tutorialCourse'
import { tutorialProgress } from '../src/data/tutorial'
import { getTutorialLesson } from '../src/ui/TutorialLesson'
import { handPlayHighlight } from '../src/ui/handPlayHighlight'
import { decisionOwner, validate } from '../src/engine/actions'
import { chooseAiAction, explainAiActions } from '../src/engine/ai'
import { createAiExperience } from '../src/engine/aiExperience'
import { deckErrors, type DeckList } from '../src/engine/deck'
import type { PlayerId } from '../src/engine/events'
import { act, createOpeningMatch, createTeamMatch, legalActions } from '../src/engine/game'
import { consecutiveOperationLimit, controlledSide, unitAt, type Action, type GameState } from '../src/engine/model'
import { teammateOf, teamSeatLabels, teamSeats, teamSwap } from '../src/engine/teamBattle'
import { forecastPosition, type PositionForecast } from '../src/engine/positionForecast'
import { declineCipherOption, isWaitingOnOpponentCipher, timedTurnView, timeoutViewOption, visibleViewOptions } from '../src/engine/view'
import { createPresentationRecorder, withSweepFinishes, type PresentationStep } from '../src/ui/presentation/records'
import { explainHint } from '../src/ui/battleHints'
import { retainFinishMoments } from '../src/ui/presentation/finishPhoto'
import { normalizeEffectAssignments, type EffectAssignments } from '../src/ui/presentation/visualEffects'
import { isConcealedUnit } from '../src/ui/battleVisibility'
import { defaultTurnTimes, rewindTurnTime, timeForTurn } from '../src/ui/turnClock'
import { illustratedUnits, unitArtUrl } from '../src/ui/unitArt'
import { battleLog, defaultHiddenLogTypes, logFilters, normalizeHiddenLogTypes } from './log'
import { projectPresentationBatch } from './presentation'
import { basicChoiceArt, battleChoice, cardKinds, choiceArtId, glossary } from './battleDetails'
import { localSettlement } from './localMatchPresentation'
import { deckProblems, type NativeDeck } from './deckLibrary'
import { boardSeats, defaultNames, describeCard, describeOpening, duelSeats, laneNames, projectBoard } from './boardProjection'

const defaultDeckId = 'native-sample'
const nativeEffectAssignments = normalizeEffectAssignments(publishedContent?.effectAssignments ?? {})
const examples = new Map([
  [defaultDeckId, { ...sampleDeck, id: defaultDeckId, name: '基础训练套牌' }],
  ...publishedExampleDecks.filter(deck => deckErrors(catalog, deck).length === 0)
    .map(deck => [deck.id, deck] as const),
])
export const artwork = Object.fromEntries([
  ...new Set([...Object.keys(catalog.units), ...illustratedUnits]),
].map(id => [id, unitArtUrl(id) ?? collectionEntries.get(id)?.art]).concat(
  Object.keys(catalog.cards).map(id => [id, gameCardArt(id)]),
  basicChoiceArt,
  battleOnlyPlayerSkins.map(skin => ['battle-skin-' + skin.id, playerSkinArt(skin.id)]),
  publishedPlayerSkins.map(skin => ['skin-' + skin.id, playerSkinArt(skin.id, publishedPlayerSkins)]),
  Object.keys(catalog.cards).flatMap(id => cardOptionArtwork(id)
    .map(option => [choiceArtId(option.artwork), displayOptionArtwork(option.artwork)])),
))
for (const card of collection) artwork[card.id] ??= card.art

type TrainingDeck = DeckList & { id: string; name: string; skin?: string }
type Controllers = Record<PlayerId, 'human' | 'ai'>
type Campaign = { kind: 'challenge'; level: Challenge; deck: TrainingDeck; trial?: boolean } | { kind: 'tutorial'; stage: TutorialStage }
const defaultControllers: Controllers = { p1: 'human', p2: 'ai', p3: 'ai', p4: 'ai' }
const initialDecks = (): Record<PlayerId, TrainingDeck> =>
  ({ p1: examples.get(defaultDeckId)!, p2: examples.get(defaultDeckId)!, p3: examples.get(defaultDeckId)!, p4: examples.get(defaultDeckId)! })

const describeDeck = ({ id, name, units, cards, skin }: TrainingDeck) => ({
  id, name, units: units.map(id => ({ art: id, name: catalog.units[id].name })),
  ...(skin && { skin }),
  code: encodeNamedDeck({ units, cards, name }),
  cards: [...new Set(cards)].map(id => ({
    art: id, name: catalog.cards[id].name, kind: cardKinds[catalog.cards[id].type],
    count: cards.filter(card => card === id).length,
  })),
})

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]

export function createTrainingSession(fixedSeed?: number) {
  let effectAssignments = nativeEffectAssignments
  let aiExperience: Partial<Record<'solo' | 'team', ReturnType<typeof createAiExperience>>> = {}
  let seed = fixedSeed ?? newSeed()
  let decks = initialDecks()
  let controllers = { ...defaultControllers }
  let viewer: PlayerId = 'p1'
  let mode: 'solo' | 'team' = 'solo'
  let campaign: Campaign | undefined
  let readThrough = 0
  let reviewIndex: number | undefined
  let matchId = crypto.randomUUID()
  let startedAt = Date.now()
  let firstSeat: 'p1' | 'p2' = 'p1'
  const start = () => campaign?.kind === 'tutorial' ? createTutorialStage(campaign.stage)
    : campaign?.kind === 'challenge' ? startChallenge(campaign.level, catalog, seed, campaign.deck)
    : mode === 'team' ? createTeamMatch(catalog, decks, seed, true, undefined, true)
    : createOpeningMatch(catalog, { p1: decks.p1, p2: decks.p2 }, seed, { firstSeat, groupedOpening: true })
  let state = start()
  let tape: ReplayTape = { initial: state, actions: [], openingSeats: [] }
  let replay: MatchReplay | undefined
  let finishMoments: PresentationStep[] = []
  let revision = 0
  let turnRestore: { revision: number; remainingMs: number } | undefined
  let forecast: { revision: number; viewer: PlayerId; result: PositionForecast } | undefined
  let hidden = defaultHiddenLogTypes
  let presentation: ReturnType<typeof serialize> = []
  const names = () => mode === 'solo' && controllers.p1 === 'human' && controllers.p2 === 'ai' ? defaultNames
    : { ...Object.fromEntries(boardSeats(state).map(seat => [seat,
      (mode === 'team' ? teamSeatLabels[seat] : seat === 'p1' ? '玩家一' : '玩家二') + (controllers[seat] === 'ai' ? '（AI）' : '')])),
      draw: '平局' } as typeof defaultNames
  const perspective = () => controlledSide(state, viewer)
  const humanAt = (seat: PlayerId) => controllers[controlledSide(state, seat)] === 'human'
  const acting = () => {
    if (state.teamBattle && state.opening?.kept) {
      const pending = teamSeats.filter(seat => !state.opening!.kept![seat])
      return pending.find(humanAt) ?? pending[0] ?? decisionOwner(state)
    }
    return decisionOwner(state)
  }
  const handoff = () => state.phase !== 'ended' && humanAt(acting()) && acting() !== perspective() ? acting() : undefined
  const humanTurn = () => state.phase !== 'ended' && humanAt(acting()) && !handoff()
  const lesson = () => campaign?.kind === 'tutorial' ? tutorialCourseStep(campaign.stage, state, readThrough, undefined, reviewIndex) : undefined
  const available = () => {
    if (!humanTurn()) return []
    const step = lesson()
    if (step && !step.action) return []
    const actions = actionsFor(acting())
    const stage = campaign?.kind === 'tutorial' ? campaign.stage : undefined
    return stage ? actions.filter(action => tutorialCourseAllows(stage, state, action)) : actions
  }
  const actionsFor = (seat: PlayerId) => legalActions(state.opening && state.opening.playerId !== seat
    ? { ...state, opening: { ...state.opening, playerId: seat } } : state, catalog)

  function reset(next: GameState) {
    state = next
    viewer = boardSeats(state).find(seat => controllers[seat] === 'human') ?? 'p1'
    tape = { initial: state, actions: [], openingSeats: [] }
    replay = undefined
    readThrough = 0
    reviewIndex = undefined
    matchId = crypto.randomUUID()
    turnRestore = undefined
    startedAt = Date.now()
    finishMoments = []
    revision++
    presentation = []
  }

  function resolveDeck(input: unknown, allowImport: boolean, personal: readonly NativeDeck[]): TrainingDeck {
    if (typeof input !== 'string' || input.length > 1024) throw Error('请选择可用的训练套牌。')
    const example = examples.get(input)
    if (example) return example
    if (input.startsWith('personal-')) {
      const saved = personal.find(deck => deck.id === input)
      if (!saved) throw Error('这套个人套牌已删除或不可用。')
      const problems = deckProblems(saved)
      if (problems.length) throw Error(problems.join(' '))
      return saved
    }
    if (!allowImport) throw Error('请选择可用的对手套牌。')
    const deck = decodeDeck(input)
    return { ...deck, id: 'imported', name: deck.name ?? '导入的套牌' }
  }

  function targetName(id: string) {
    const seats = boardSeats(state)
    const playerNames = names()
    if (seats.includes(id as PlayerId)) return playerNames[id as PlayerId]
    return seats.flatMap(seat => state.players[seat].units.flatMap(unit => unit.id === id
      ? [playerNames[seat] + '·' + laneNames[unit.lane] + ' ' + (isConcealedUnit(unit, seat !== perspective())
        ? '未入场随从' : catalog.units[unit.definitionId].name)] : []))[0] ?? id
  }

  function actionLabel(action: Action): string {
    const target = 'targetId' in action && action.targetId ? ' → ' + targetName(action.targetId) : ''
    switch (action.type) {
      case 'PLAY_CARD': return '使用' + target
      case 'ACTIVE_IMAGE': return '发动影像'
      case 'ENTER': return (state.players[state.active].units.find(unit => unit.id === action.unitId)?.status === 'DORMANT'
        ? '提前唤醒' : '入场') + ' · ' + laneNames[action.lane]
      case 'ATTACK': return '攻击' + target
      case 'SWAP': return '换位' + (action.lane ? ' · ' + laneNames[action.lane] : action.direction < 0 ? ' · 向左' : ' · 向右')
      case 'TEAM_SURRENDER': return action.approve ? '同意投降' : '继续对局'
      case 'ACTIVE_SKILL': return '发动技能'
      case 'KEEP_OPENING': return '保留起手牌'
      case 'REDRAW_OPENING': return '重抽起手牌'
      case 'END_TURN': return '结束回合'
      case 'BEGIN_TURN': return '开始回合'
      case 'CHOOSE_OPTION': {
        const option = state.pendingChoice && visibleViewOptions(state.pendingChoice).find(option => option.id === action.optionId)
        if (!option) return '继续'
        if (option.kind === 'text') return option.label
        if (option.kind === 'unit') return catalog.units[option.definitionId].name
        return catalog.cards[option.card.definitionId].name
      }
      default: return action.type
    }
  }

  function opponentSkin() {
    return campaign?.kind === 'challenge' ? challengeOpponentSkin(campaign.level, publishedRestrictions)
      : campaign?.kind === 'tutorial' ? tutorialOpponent(campaign.stage, 'Daniel').skin : undefined
  }

  function board(state: GameState) {
    const skin = opponentSkin()
    const avatars = Object.fromEntries(boardSeats(state).flatMap(seat => decks[seat]?.skin ? [[seat, 'skin-' + decks[seat].skin]] : []))
    if (skin) avatars.p2 = 'skin-' + skin
    return projectBoard(state, { viewer: controlledSide(state, viewer), names: names(), blind: !!handoff(), avatars,
      openInformation: boardSeats(state).every(seat => controllers[seat] === 'ai'), revealTeammateHand: true })
  }

  function serialize(steps: PresentationStep[]) {
    const frames = withSweepFinishes(steps)
    return projectPresentationBatch(frames, perspective(), false, boardSeats(state).every(seat => controllers[seat] === 'ai'))
      .map((step, index) => ({ ...step, board: board({ ...state, ...frames[index].frame }) }))
  }

  function snapshot(includePresentation = false) {
    const viewerSeat = perspective()
    const player = state.players[viewerSeat]
    const playerNames = names()
    const opening = handoff() ? undefined : state.opening?.offers?.[viewerSeat]
    const active = humanTurn() && state.phase === 'action' && !state.pendingChoice
    const showForecast = mode === 'solo' && !campaign && !handoff() && state.phase === 'action'
    if (showForecast && (forecast?.revision !== revision || forecast.viewer !== viewerSeat)) {
      forecast = { revision, viewer: viewerSeat, result: forecastPosition(state, catalog, viewerSeat) }
    }
    const choices = active ? player.hand.map(card => {
      const attempt = validate(state, catalog, { type: 'PLAY_CARD', cardId: card.id })
      return [card.id, { reason: attempt.reason, needsTarget: !!attempt.candidates?.length,
        highlight: handPlayHighlight(state, catalog, card) }]
    }) : []
    const course = lesson()
    const freeLesson = campaign?.kind === 'tutorial' && campaign.stage === 5 && state.phase !== 'ended'
      ? getTutorialLesson({ state, catalog, completed: tutorialProgress(state), available: humanTurn() }) : undefined
    const campaignView = campaign?.kind === 'challenge'
      ? { kind: 'challenge', id: campaign.level.id, title: campaign.level.title, goal: state.puzzle?.goal, trial: campaign.trial,
        damage: state.puzzle?.goal === 'survive' ? state.puzzle.damage : undefined }
      : campaign?.kind === 'tutorial'
        ? { kind: 'tutorial', id: String(campaign.stage), title: tutorialMap(0, 'Daniel').levels[campaign.stage - 1].title } : undefined
    return {
      ...board(state), revision, seed, turn: state.turn, phase: state.phase, ourDecision: humanTurn(),
      turnClock: !campaign && state.phase !== 'ended' && boardSeats(state).some(humanAt) ? {
        key: `${matchId}:${state.turn}:${state.active}`, limitMs: timeForTurn(defaultTurnTimes, state.turn) * 1000,
        restore: turnRestore, local: true,
      } : undefined,
      extraTurns: state.players[state.active].extraTurns ?? 0,
      forecast: showForecast ? forecast?.result : undefined,
      round: state.round, active: state.active, winner: state.winner ? playerNames[state.winner] : '',
      settlement: localSettlement(state, catalog, playerNames, finishMoments, board, viewerSeat),
      choice: handoff() ? undefined : battleChoice(state, catalog, viewerSeat, playerNames),
      waitingForCipher: isWaitingOnOpponentCipher(state, viewerSeat), glossary,
      decks: Object.fromEntries(boardSeats(state).map(seat => [seat, { id: decks[seat].id, name: decks[seat].name }])),
      firstSeat, mode, controllers,
      operationNotice: state.operationLimitNotice && { ...state.operationLimitNotice, limit: consecutiveOperationLimit,
        name: playerNames[state.operationLimitNotice.playerId] },
      campaign: campaignView, lesson: course ? { ...course, reviewing: reviewIndex !== undefined }
        : freeLesson && { title: freeLesson.title, text: freeLesson.instruction, action: freeLesson.action, free: true },
      handoff: handoff() ? { seat: handoff(), name: playerNames[handoff()!] } : undefined,
      playVerdicts: Object.fromEntries(choices),
      opening: describeOpening(opening),
      teamOpening: opening && state.teamBattle ? describeOpening(state.opening?.offers?.[teammateOf(viewerSeat)]) : undefined,
      log: handoff() ? [] : battleLog(state, catalog, hidden, viewerSeat, playerNames),
      logFilters, hidden, presentation: includePresentation ? presentation : [],
      actions: available().map((action, index) => {
        const lane = 'lane' in action ? action.lane : undefined
        const unit = lane && unitAt(player, lane)
        const middle = unitAt(player, 'middle')
        const swap = action.type === 'SWAP' && 'direction' in action ? teamSwap(state, player, action.unitId, action.direction) : undefined
        return { index, type: action.type, label: actionLabel(action), cost: validate(state, catalog, action, state.opening ? acting() : undefined).cost,
          source: 'cardId' in action ? action.cardId : 'unitId' in action ? action.unitId
            : action.type === 'SWAP' ? unit && unit.id : '',
          sources: action.type === 'SWAP' ? [unit && unit.id, middle?.id].filter(Boolean) : [],
          lane, target: swap?.adjacent.id ?? ('targetId' in action ? action.targetId : undefined),
          group: 'group' in action ? action.group : undefined,
          optionId: action.type === 'CHOOSE_OPTION' ? action.optionId : undefined,
        }
      }),
    }
  }

  function apply(action: Action, openingSeat?: PlayerId, turnRemainingMs?: number) {
    const recorder = createPresentationRecorder(state, catalog, effectAssignments)
    const result = act(state, catalog, action, undefined, recorder.observe, { openingSeat, turnRemainingMs })
    if (!result.ok) throw Error(result.error)
    state = result.state
    reviewIndex = undefined
    tape.actions.push(action)
    tape.openingSeats!.push(openingSeat)
    finishMoments = retainFinishMoments(finishMoments, recorder.steps)
    revision++
    const rewound = recorder.steps.flatMap(step => step.cues).find(cue => cue.kind === 'rewind-clear')
    turnRestore = rewound ? {
      revision, remainingMs: rewindTurnTime(rewound.value, defaultTurnTimes.first * 1000,
        timeForTurn(defaultTurnTimes, state.turn) * 1000),
    } : undefined
    presentation = serialize(recorder.steps)
  }

  return {
    setEffectAssignments(assignments: EffectAssignments) { effectAssignments = assignments },
    snapshot,
    hints(expectedRevision: number) {
      const seat = perspective()
      if (expectedRevision !== revision || campaign?.kind === 'tutorial' || mode === 'team' || !humanTurn() ||
          handoff() || state.phase === 'ended' || isWaitingOnOpponentCipher(state, seat)) return []
      return explainAiActions(state, catalog, seat).slice(0, 2).map(advice => explainHint(advice, state, seat, catalog))
    },
    resolveDeckForPlaza(input: unknown, personal: readonly NativeDeck[] = []) {
      return resolveDeck(input ?? defaultDeckId, true, personal)
    },
    deckOptions: (personal: readonly NativeDeck[] = []) => [
      ...[...examples.values()].map(describeDeck),
      ...personal.filter(deck => deckProblems(deck).length === 0)
        .map(deck => ({ ...describeDeck(deck), personal: true })),
    ],
    inspectDeck(player: unknown, rival: unknown, personal: readonly NativeDeck[] = []) {
      return { p1: describeDeck(resolveDeck(player, true, personal)), p2: describeDeck(resolveDeck(rival, false, personal)) }
    },
    startMatch(expectedRevision: unknown, player: unknown, rival: unknown, first: unknown, personal: readonly NativeDeck[] = [],
      setup?: { mode?: unknown; decks?: unknown; controllers?: unknown }) {
      if (expectedRevision !== revision) throw Error('对局状态已变更，请重试。')
      if (first !== 'p1' && first !== 'p2') throw Error('请选择先手或后手。')
      if (setup?.mode !== undefined && setup.mode !== 'solo' && setup.mode !== 'team') throw Error('请选择可用的训练模式。')
      const nextMode = setup?.mode === 'team' ? 'team' : 'solo'
      const next = initialDecks()
      const nextControl = { ...defaultControllers }
      const selected = setup?.decks as Partial<Record<PlayerId, unknown>> | undefined
      const control = setup?.controllers as Partial<Record<PlayerId, unknown>> | undefined
      for (const seat of nextMode === 'team' ? teamSeats : duelSeats) {
        next[seat] = resolveDeck(selected?.[seat] ?? (seat === 'p1' ? player : rival), seat === 'p1', personal)
        const choice = control?.[seat] ?? defaultControllers[seat]
        if (choice !== 'human' && choice !== 'ai') throw Error('请选择真人或 AI。')
        nextControl[seat] = choice
      }
      const nextSeed = fixedSeed ?? newSeed()
      const nextState = nextMode === 'team' ? createTeamMatch(catalog, next, nextSeed, true, undefined, true)
        : createOpeningMatch(catalog, { p1: next.p1, p2: next.p2 }, nextSeed, { firstSeat: first, groupedOpening: true })
      decks = next
      mode = nextMode
      controllers = nextControl
      campaign = undefined
      seed = nextSeed
      firstSeat = first
      reset(nextState)
    },
    startTutorial(expectedRevision: unknown, stage: TutorialStage) {
      if (expectedRevision !== revision) throw Error('对局状态已变更，请重试。')
      const state = createTutorialStage(stage)
      campaign = { kind: 'tutorial', stage }
      mode = 'solo'
      controllers = { ...defaultControllers }
      decks = { ...initialDecks(), ...tutorialCourseDecks, p2: tutorialOpponent(stage, 'Daniel').deck }
      reset(state)
    },
    startChallenge(expectedRevision: unknown, level: Challenge, selected: unknown, personal: readonly NativeDeck[] = [], trial = false) {
      if (expectedRevision !== revision) throw Error('对局状态已变更，请重试。')
      const deck = level.kind === 'duel' ? resolveDeck(trial && !selected ? defaultDeckId : selected, true, personal)
        : level.kind === 'fixed' ? { ...level.player, id: level.id, name: level.title } : initialDecks().p1
      const nextSeed = fixedSeed ?? newSeed()
      const state = startChallenge(level, catalog, nextSeed, deck)
      campaign = { kind: 'challenge', level, deck, trial }
      mode = 'solo'
      controllers = { ...defaultControllers }
      decks = { ...initialDecks(), p1: deck, ...(!isPuzzle(level) &&
        { p2: { ...level.opponent, id: level.id, name: level.title } }) }
      seed = nextSeed
      reset(state)
    },
    lessonNavigation(expectedRevision: unknown, direction: unknown) {
      const step = lesson()
      if (expectedRevision !== revision || !step || (direction !== -1 && direction !== 1)) throw Error('当前教学提示已变更。')
      if (direction === -1) reviewIndex = Math.max(0, step.index - 1)
      else if (reviewIndex !== undefined) {
        const latest = tutorialCourseStep(campaign?.kind === 'tutorial' ? campaign.stage : undefined, state, readThrough)
        reviewIndex = latest && reviewIndex + 1 < latest.index ? reviewIndex + 1 : undefined
      } else if (!step.action) readThrough = step.index + 1
      revision++
    },
    result() {
      if (state.phase !== 'ended') return
      return { id: matchId, state, campaign, controller: perspective(), duration: Date.now() - startedAt,
        eligibleTraining: !campaign && boardSeats(state).filter(seat => controllers[seat] === 'human').length === 1,
        cleared: campaign?.kind === 'tutorial' ? clearedTutorialStage(campaign.stage, state)
          : campaign?.kind === 'challenge' && clearedChallenge(state) }
    },
    action(expectedRevision: unknown, index: unknown, muteCipherWave?: unknown, clockMs?: unknown) {
      if (expectedRevision !== revision || typeof index !== 'number' || !Number.isInteger(index)) throw Error('操作已过期。')
      const action = available()[index]
      if (!action) throw Error('这项操作当前不可用。')
      const currentMs = typeof clockMs === 'number' && Number.isFinite(clockMs) && !campaign
        ? Math.min(timeForTurn(defaultTurnTimes, state.turn) * 1000, Math.max(0, clockMs)) : undefined
      if (muteCipherWave === true) {
        if (action.type !== 'CHOOSE_OPTION' || action.optionId !== declineCipherOption) throw Error('当前操作不能暂停密文询问。')
        apply({ ...action, muteCipherWave: true }, undefined, currentMs)
      } else apply(action, state.teamBattle && state.opening ? acting() : undefined, currentMs)
    },
    setCipherPrompt(expectedRevision: unknown, id: unknown, ask: unknown) {
      if (expectedRevision !== revision || !humanTurn()) throw Error('请等待当前事件结算。')
      if (typeof id !== 'string' || typeof ask !== 'boolean') throw Error('密文设置无效。')
      apply({ type: 'SET_CIPHER_PROMPT', playerId: perspective(), cardId: id, ask })
    },
    expireChoice(expectedRevision: unknown) {
      if (expectedRevision !== revision || !humanTurn()) throw Error('当前选择已变更。')
      const choice = state.pendingChoice
      if (choice?.owner !== perspective()) throw Error('没有待处理的选择。')
      const optionId = choice.mode === 'cipher' ? declineCipherOption
        : timedTurnView(choice, state.active) ? timeoutViewOption(choice).id : undefined
      if (!optionId) throw Error('当前选择不计时。')
      apply({ type: 'CHOOSE_OPTION', optionId })
    },
    surrender(expectedRevision: unknown) {
      if (expectedRevision !== revision || state.phase === 'ended') throw Error('当前对局无法投降。')
      if (state.teamBattle) apply({ type: 'REQUEST_TEAM_SURRENDER', playerId: perspective() })
      else apply({ type: 'SURRENDER', playerId: viewer })
    },
    continueHandoff(expectedRevision: unknown) {
      const next = handoff()
      if (expectedRevision !== revision || !next) throw Error('当前无需交接。')
      viewer = controlledSide(state, next)
      revision++
    },
    exportReplay() {
      if (state.phase !== 'ended') throw Error('请在结算后保存录像。')
      if (!replay) {
        const skins = { p1: decks.p1.skin ?? 'Steven', p2: opponentSkin() ?? decks.p2.skin ?? 'Zack',
          p3: decks.p3.skin ?? 'Steven', p4: decks.p4.skin ?? 'Zack' }
        const recorded = buildReplay(tape, catalog, { id: crypto.randomUUID(), savedAt: Date.now(),
          title: decks.p1.name + ' 对阵 ' + decks.p2.name, names: names(), skins })
        const final = recorded.frames.at(-1)?.board
        if (final?.phase !== 'ended' || final.winner !== state.winner || final.randomState !== state.randomState ||
            JSON.stringify(final.players) !== JSON.stringify(state.players)) throw Error('录像未能复现本局结果。')
        replay = recorded
      }
      return replay
    },
    step() {
      if (state.phase === 'ended' || humanAt(acting())) return
      const seat = acting()
      const options = actionsFor(seat)
      const aiState = state.opening && state.opening.playerId !== seat ? { ...state, opening: { ...state.opening, playerId: seat } } : state
      const deck = decks[controlledSide(state, seat)]
      const search = !campaign ? aiExperience[mode]?.start(deck).search(aiState, seat) : undefined
      const action = chooseAiAction(aiState, catalog, undefined, false, search ?? { deck })
        ?? options.find(move => move.type === 'END_TURN' || (move.type === 'CHOOSE_OPTION' && move.optionId === 'cipher:decline'))
        ?? options[0]
      if (!action) throw Error('训练 AI 无法推进当前局面。')
      apply(action, state.teamBattle && state.opening ? seat : undefined)
    },
    setTrainingExperience(snapshot: Partial<Record<'solo' | 'team', unknown>> = {}) {
      aiExperience = { solo: snapshot.solo ? createAiExperience(snapshot.solo) : undefined,
        team: snapshot.team ? createAiExperience(snapshot.team) : undefined }
    },
    setLogFilters(value: unknown) {
      hidden = normalizeHiddenLogTypes(value)
    },
    restart() {
      reset(start())
    },
  }
}

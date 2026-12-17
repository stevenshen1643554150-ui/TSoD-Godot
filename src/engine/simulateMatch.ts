import { chooseAiAction, chooseTrainingAction, compactSimulationHistory, decisionOwner, type AiPolicy } from './ai'
import type { createAiExperience, TrainingTier } from './aiExperience'
import type { DeckList } from './deck'
import type { PlayerId, SeatMap } from './events'
import { act, createOpeningMatch, legalActions, type SettlementObserver } from './game'
import { isDerivedCard, matchTurnLimit, type Action, type Card, type Catalog, type GameState } from './model'
import { nextRandomState } from './setup'
import type { collectCardMatch } from './cardStatistics'

export const simulationTurnLimit = matchTurnLimit
export type SimulationStopReason = 'actions' | 'turns' | 'both' | 'no-action' | 'rejected' | 'event-chain'
export type SimulationStop = { reason: SimulationStopReason; actions: number; turn: number; actionLimit: number; detail?: string }
export type SimResult = { winner: PlayerId | null; finished: boolean; used: SeatMap<Set<string>>;
  drawn: SeatMap<Set<string>>; unfinished?: SimulationStop }
export type SimulationOptions = {
  searchOnly?: PlayerId
  explore?: PlayerId
  trainingTier?: TrainingTier
  trainingDepth?: number
  lookahead?: boolean
  evaluation?: PlayerId
  frozenOpponent?: { seat: PlayerId; experience: ReturnType<typeof createAiExperience> }
  observe?: (state: GameState, next: GameState, actor: PlayerId, action: Action) => void
  cardStats?: ReturnType<typeof collectCardMatch>
  thoroughSearch?: (actor: PlayerId, search: { explored: number; depth: number; limited: boolean }) => void
}

export function simulateMatch(catalog: Catalog, decks: SeatMap<DeckList>, policies: SeatMap<AiPolicy>,
  seed: number, trackUsage = false, actionLimit = 210, experience?: ReturnType<typeof createAiExperience>,
  options?: SimulationOptions): SimResult {
  let state = createOpeningMatch(catalog, decks, seed, { groupedOpening: true })
  let exploreSeed = seed ^ 12960797
  const learner = (seat: PlayerId) => {
    if (options?.frozenOpponent?.seat === seat) return options.frozenOpponent.experience.start(decks[seat])
    if (!options?.evaluation || options.evaluation === seat) return experience?.start(decks[seat],
      options?.explore === seat ? options.trainingTier ?? true : false)
  }
  const learning: SeatMap<ReturnType<typeof learner>> = { p1: learner('p1'), p2: learner('p2') }
  const used: SeatMap<Set<string>> = { p1: new Set(), p2: new Set() }
  const drawn: SeatMap<Set<string>> = { p1: new Set(), p2: new Set() }
  const originalCards = new Map(Object.entries(decks).flatMap(([seat, deck]) =>
    deck.cards.map((id, index) => [seat + '-card-' + index, id] as const)))
  const registered: SeatMap<Set<string>> = { p1: new Set([...decks.p1.units, ...decks.p1.cards]), p2: new Set([...decks.p2.units, ...decks.p2.cards]) }
  let actions = 0
  let failure: Pick<SimulationStop, 'reason' | 'detail'> | undefined
  for (; actions < actionLimit && state.phase !== 'ended' && !state.eventsHalted && state.turn <= simulationTurnLimit; actions++) {
    const actor = decisionOwner(state)
    const context = learning[actor]?.search(state, actor) ?? { deck: decks[actor] }
    const preference = context.preference
    const searchContext = {
      ...context, ignoreDiscoveredTactics: options?.searchOnly === actor, trainingDepth: options?.trainingDepth,
      preference: options?.explore === actor ? (move: Action, settled?: GameState, simulatedFrom?: GameState) => {
        exploreSeed = nextRandomState(exploreSeed)
        return (preference?.(move, settled, simulatedFrom) ?? 0) + (exploreSeed / 0x100000000 - .5) * 5
      } : preference,
    }
    let action = options?.thoroughSearch
      ? chooseTrainingAction(state, catalog, policies[actor], searchContext, result => options.thoroughSearch!(actor, result))
      : chooseAiAction(state, catalog, policies[actor], options?.lookahead ?? options?.trainingTier === 'medium', searchContext)
    if (!action) {
      failure = { reason: 'no-action' }
      break
    }
    if (trackUsage && action.type === 'KEEP_OPENING') {
      const chosen = state.opening?.offers?.[actor]?.groups[action.group ?? 0]?.cards ?? state.players[actor].hand
      for (const card of chosen) drawn[actor].add(card.definitionId)
    }
    const observe: SettlementObserver | undefined = trackUsage ? (current, record) => {
      options?.cardStats?.observe(current, record)
      if (record.status === 'skipped') return
      let definition: string | undefined
      if (record.type === 'HAND_INSERT' && record.payload.reason === 'draw' && record.result?.destination === 'hand' && typeof record.result.cardId === 'string') {
        const id = originalCards.get(record.result.cardId)
        if (id === record.result.originalDefinitionId && id) drawn[record.playerId].add(id)
      } else {
        let card: Card | undefined
        if (record.type === 'PLAY_CARD' && record.position === 0 && record.result?.cardType) {
          card = record.context.card as Card | undefined
        } else if (record.type === 'CARD_EFFECT' && record.position === 0 && record.message) {
          card = (record.payload.drawnCard ?? record.payload.viewedCard ?? record.payload.releasedCard) as Card | undefined
        } else if (record.type === 'PLACE_IMAGE' && record.message) {
          card = current.players[record.playerId].image?.card
        } else if (record.type === 'PLACE_CIPHER' && record.message) {
          const placed = record.payload.card as Card | undefined
          card = current.players[record.playerId].ciphers.find(card => card.id === placed?.id)
        }
        if (card && !isDerivedCard(card) && originalCards.get(card.id) === card.definitionId) definition = card.definitionId
      }
      if ((record.type === 'ENTER' || record.type === 'WAKE') && record.position === 0) {
        const unit = current.players[record.playerId].units.find(item => item.id === record.sourceId)
        if (unit?.status === 'ALIVE') definition = unit.definitionId
      }
      if (definition && registered[record.playerId].has(definition)) used[record.playerId].add(definition)
    } : options?.cardStats?.observe
    let result = act(state, catalog, action, undefined, observe)
    const firstIncident = result.ok ? undefined : result.incident
    if (!result.ok) {
      options?.cardStats?.settleAction(false)
      const alternatives = legalActions(state, catalog)
      const fallback = alternatives.find(option => option.type === 'END_TURN' ||
        (option.type === 'CHOOSE_OPTION' && option.optionId === 'cipher:decline')) ?? alternatives[0]
      if (fallback) {
        action = fallback
        result = act(state, catalog, fallback, undefined, observe)
      }
    }
    options?.cardStats?.settleAction(result.ok)
    if (!result.ok) {
      const incident = result.incident ?? firstIncident
      failure = incident ? { reason: 'event-chain', detail: '事件链达到 ' + incident.limit + ' 步' }
        : { reason: 'rejected', detail: result.error }
      break
    }
    options?.observe?.(state, result.state, actor, action)
    learning[actor]?.played(state, actor, action, result.state)
    state = result.state
    state.eventTrace = []
    state.history = compactSimulationHistory(state)
  }
  const finished = state.phase === 'ended' && !state.eventsHalted
  if (finished && !options?.evaluation) {
    for (const seat of ['p1', 'p2'] as const) {
      if (options?.frozenOpponent?.seat !== seat) learning[seat]?.finish(state.winner === null ? .5 : Number(state.winner === seat))
    }
  }
  if (finished) return { winner: state.winner, finished, used, drawn }
  const reason = state.eventsHalted ? 'event-chain' : actions >= actionLimit
    ? state.turn > simulationTurnLimit ? 'both' : 'actions' : 'turns'
  return { winner: null, finished, used, drawn, unfinished: { ...(failure ?? { reason }), actions, turn: state.turn, actionLimit } }
}

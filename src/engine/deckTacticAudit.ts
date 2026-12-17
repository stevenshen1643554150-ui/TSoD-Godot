import { validate } from './actions'
import { baselinePolicy, type AiPolicy } from './ai'
import type { createAiExperience, TrainingTier } from './aiExperience'
import { tacticNeedsCard } from './aiCombos'
import type { DeckList } from './deck'
import { analyzeDeckTactics, tacticPosition, type DeckTactic } from './deckTactics'
import type { PlayerId, SeatMap } from './events'
import { other, type Action, type Catalog, type GameState } from './model'
import { simulateMatch, type SimulationOptions, type SimulationStop } from './simulateMatch'
import { collectCardMatch } from './cardStatistics'
import type { CardMatchSample } from '../data/cardStatistics'

export type TacticTrace = {
  tactic: DeckTactic
  redraws: number
  seeks: number
  found: number
  holds: number
  executions: number
  repeats: number
  failure?: 'component' | 'unit' | 'threshold' | 'spent' | 'bootstrap' | 'deck' | 'interrupted' | 'empty-draw'
}

export type TacticMatch = {
  opponent: string
  seat: PlayerId
  seed: number
  mode: 'search' | 'analysis' | 'training' | 'evaluation'
  trainingTier?: TrainingTier
  result: 'win' | 'loss' | 'draw' | 'limit'
  unfinished?: SimulationStop
  traces: TacticTrace[]
  searchStats?: { decisions: number; limited: number; explored: number; maxDepth: number }
}
export type TacticUnfinished = SimulationStop & Pick<TacticMatch, 'opponent' | 'seat' | 'seed' | 'trainingTier'> & {
  phase: 'training' | 'evaluation'
}

export function auditTacticMatch(catalog: Catalog, deck: DeckList, opponent: DeckList & { name: string }, seat: PlayerId,
  seed: number, mode: TacticMatch['mode'], experience?: ReturnType<typeof createAiExperience>, policy: AiPolicy = baselinePolicy,
  opponentExperience?: ReturnType<typeof createAiExperience>, trainingTier?: TrainingTier, trainingDepth?: number): TacticMatch & { sample?: CardMatchSample } {
  const traces = analyzeDeckTactics(catalog, deck).map(tactic => ({
    report: { tactic, redraws: 0, seeks: 0, found: 0, holds: 0, executions: 0, repeats: 0 } as TacticTrace,
    hadCard: false, unitActive: false, threshold: false, started: false, empty: false, emptyDraw: false, lastRepeat: 0, streak: 0,
  }))
  const observe: NonNullable<SimulationOptions['observe']> = (state, next, actor, action) => {
    for (const trace of traces) {
      const { report } = trace
      const { tactic } = report
      const before = tacticPosition(tactic, state, seat)
      const after = tacticPosition(tactic, next, seat)
      trace.hadCard ||= before.copies > 0 || after.copies > 0
      trace.unitActive ||= before.available || after.available
      trace.threshold ||= !!after.unit && !after.unit.marks
      trace.empty ||= !before.own.deck.length || !after.own.deck.length
      if (trace.started && next.phase === 'ended' && next.winner !== seat) {
        trace.emptyDraw = next.history.slice(state.history.length).some(record =>
          record.type === 'DRAW' && record.playerId === seat && record.result?.emptyDeck === true)
      }
      if (actor !== seat) continue
      const played = action.type === 'PLAY_CARD' ? before.own.hand.find(card => card.id === action.cardId) : undefined
      const select = action.type === 'CHOOSE_OPTION' ? state.pendingChoice?.options.find(option => option.id === action.optionId) : undefined
      if (action.type === 'REDRAW_OPENING' && tacticNeedsCard(tactic, state, seat)) report.redraws++
      const wanted = tacticNeedsCard(tactic, state, seat)
      const usedSearch = played && catalog.cards[played.definitionId].effects.some(effect => effect.handler === 'draw' || effect.handler === 'offerDeckView')
      if (wanted && usedSearch) report.seeks++
      if (wanted && after.copies > before.copies && (usedSearch || select?.kind === 'card')) report.found++
      if (action.type === 'END_TURN' && before.copies > 0 &&
          (tactic.kind === 'refresh' ? !!before.unit?.marks : !before.own.extraTurns || before.own.deck.length > 1)) {
        const held = before.own.hand.find(card => card.definitionId === tactic.card)
        const use: Action | undefined = held && { type: 'PLAY_CARD', cardId: held.id,
          ...(tactic.kind === 'refresh' && { targetId: before.unit?.id }) }
        if (use && validate(state, catalog, use).ok) report.holds++
      }
      if (tactic.kind === 'refresh' && before.unit && !before.unit.marks && !after.unit &&
          state.pendingChoice?.continuation.kind === 'replaceUnit' && state.pendingChoice.continuation.targetId === before.unit.id) {
        report.executions++
      }
      if (tactic.kind === 'repeat' && played?.definitionId === tactic.card &&
          (after.own.pendingExtraTurns ?? 0) > (before.own.pendingExtraTurns ?? 0)) {
        trace.started = true
        if (before.own.extraTurns && !before.own.deck.length && after.own.deck.length === 1 &&
            after.own.deck[0].definitionId === tactic.card) {
          trace.streak = trace.lastRepeat === state.turn - 1 ? trace.streak + 1 : 1
          trace.lastRepeat = state.turn
          report.repeats = Math.max(report.repeats, trace.streak)
          if (trace.streak === 3) report.executions++
        }
      }
    }
  }
  const rival = other(seat)
  const lists = { [seat]: deck, [rival]: opponent } as SeatMap<DeckList>
  const cardStats = mode === 'training' ? collectCardMatch(lists) : undefined
  const searchStats = { decisions: 0, limited: 0, explored: 0, maxDepth: 0 }
  const thoroughSearch: SimulationOptions['thoroughSearch'] = trainingTier === 'heavy' ? (actor, search) => {
    if (actor !== seat) return
    searchStats.decisions++
    searchStats.limited += Number(search.limited)
    searchStats.explored += search.explored
    searchStats.maxDepth = Math.max(searchStats.maxDepth, search.depth)
  } : undefined
  const opponentModel = opponentExperience ?? (trainingTier ? experience : undefined)
  const result = simulateMatch(catalog, lists, { p1: policy, p2: policy }, seed, false, 240, experience, {
    searchOnly: mode === 'search' ? seat : undefined, explore: mode === 'training' ? seat : undefined,
    evaluation: mode === 'evaluation' ? seat : undefined,
    frozenOpponent: opponentModel && { seat: rival, experience: opponentModel }, observe, cardStats, thoroughSearch, trainingTier, trainingDepth,
  })
  return {
    opponent: opponent.name, seat, seed, mode, trainingTier, ...(thoroughSearch && { searchStats }),
    result: !result.finished ? 'limit' : result.winner === null ? 'draw' : result.winner === seat ? 'win' : 'loss',
    ...(result.unfinished && { unfinished: result.unfinished }),
    ...(result.finished && cardStats && { sample: cardStats.finish(result.winner) }),
    traces: traces.map(({ report, hadCard, unitActive, threshold, started, empty, emptyDraw }) => {
      if (!report.executions) report.failure = !hadCard ? 'component' : !unitActive ? 'unit' :
        report.tactic.kind === 'refresh' ? threshold ? 'spent' : 'threshold' :
          emptyDraw ? 'empty-draw' : !started ? 'bootstrap' : !empty ? 'deck' : 'interrupted'
      return report
    }),
  }
}

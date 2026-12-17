import { battleCatalog } from '../data/collection'
import { baselinePolicy, chooseAiAction, chooseTrainingAction, decisionOwner } from './ai'
import { aiDeckSignature, createAiExperience, type AiExperienceSnapshot, type TrainingTier } from './aiExperience'
import type { DeckList } from './deck'
import { act, createTeamMatch, legalActions } from './game'
import { nextRandomState } from './setup'
import { teamSeats, wonMatch } from './teamBattle'
import type { PlayerId } from './events'

export type TeamTrainingRequest = {
  deck: DeckList; pool: DeckList[]; seat: PlayerId; seed: number; experience?: AiExperienceSnapshot
  tier?: TrainingTier; depth?: number
}
export type TeamTrainingResult = { experience?: AiExperienceSnapshot; won: boolean; turns: number; elapsedMs: number }
export type TeamTrainingMessage = { type: 'game'; result: TeamTrainingResult } | { type: 'error'; message: string }

export function trainTeamMatch(request: TeamTrainingRequest): TeamTrainingResult {
  const experience = createAiExperience(request.experience)
  const started = performance.now()
  let seed = request.seed >>> 0
  const random = () => seed = nextRandomState(seed)
  const signature = aiDeckSignature(request.deck)
  const rivals = request.pool.filter(deck => aiDeckSignature(deck) !== signature)
  if (!rivals.length) throw new Error('至少需要另一套合法的示例套牌。')
  const pool = [...rivals]
  const decks = Object.fromEntries(teamSeats.map(seat => [seat, seat === request.seat ? request.deck
    : pool.length ? pool.splice(random() % pool.length, 1)[0] : rivals[random() % rivals.length]])) as Record<PlayerId, DeckList>
  const session = experience.start(request.deck, request.tier)
  let game = createTeamMatch(battleCatalog, decks, random(), true, undefined, true)
  let actionsThisTurn = 0
  for (let step = 0; game.phase !== 'ended' && step < 3_200; step++) {
    const seat = game.opening ? teamSeats.find(id => !game.opening?.kept?.[id])! : decisionOwner(game)
    const decision = game.opening ? { ...game, opening: { ...game.opening, playerId: seat } } : game
    const legal = legalActions(decision, battleCatalog)
    const fallback = legal.find(action => action.type === 'END_TURN' || action.type === 'KEEP_OPENING') ?? legal[0]
    const target = seat === request.seat
    const context = target ? { ...session.search(decision, seat), trainingDepth: request.depth } : { deck: decks[seat] }
    const action = actionsThisTurn >= 24 && fallback?.type === 'END_TURN' ? fallback
      : (target && request.tier === 'heavy' ? chooseTrainingAction(decision, battleCatalog, baselinePolicy, context)
        : chooseAiAction(decision, battleCatalog, baselinePolicy, target && request.tier === 'medium', context)) ?? fallback
    if (!action) throw new Error('2v2 训练找不到合法行动。')
    const result = act(game, battleCatalog, action, undefined, undefined, { openingSeat: game.opening ? seat : undefined })
    if (!result.ok) throw new Error(result.error)
    if (target && request.tier) session.played(decision, seat, action, result.state)
    actionsThisTurn = !game.opening && result.state.turn === game.turn ? actionsThisTurn + 1 : 0
    game = result.state
  }
  if (game.phase !== 'ended') throw new Error('训练达到行动上限，本局没有计入经验。')
  const won = wonMatch(game, request.seat)
  if (request.tier) session.finish(game.winner === null ? .5 : won ? 1 : 0)
  return { experience: request.tier ? experience.snapshot() : undefined, won, turns: game.turn,
    elapsedMs: Math.round(performance.now() - started) }
}

if (typeof self !== 'undefined' && typeof document === 'undefined') {
  self.addEventListener('message', (event: MessageEvent<TeamTrainingRequest>) => {
    try { self.postMessage({ type: 'game', result: trainTeamMatch(event.data) } satisfies TeamTrainingMessage) }
    catch (error) { self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) }) }
  })
}

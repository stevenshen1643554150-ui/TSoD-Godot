import type { EventInput, GameEvent, PlayerId } from './events'
import { isLiving, isLivingPlayer, lanes, other, type GameState, type Lane } from './model'
import { unitAtSeat } from './teamBattle'

type Position = { owner: PlayerId; lane?: Lane }
export type ChainTrail = { side: PlayerId; visited: readonly string[]; origin: Position }
export type SweepImpact = { owner: PlayerId; lane: Lane }
const transferredDamage = (impact: GameEvent) =>
  impact.damageOutcome?.infinite && !impact.damageOutcome.savedByTough
    ? { amount: 1, infiniteDamage: true } : { amount: impact.settledValue }

export function chainTransfer(state: GameState, impact: GameEvent, trail: ChainTrail): EventInput | undefined {
  const seated = (owner: PlayerId, order: readonly Lane[]): Position[] => order.map(lane => ({ owner, lane }))
  const enemy = other(trail.side)
  const order: Position[] = [{ owner: trail.side }, ...seated(trail.side, lanes), ...seated(enemy, [...lanes].reverse()), { owner: enemy }]
  const from = impact.targets[0]
  const index = order.findIndex(position => position.owner === trail.origin.owner && position.lane === trail.origin.lane)
  if (index < 0) return
  const candidates = [...order.slice(index + 1), ...order.slice(0, index)]
    .map(({ owner, lane }) => lane ? unitAtSeat(state, owner, lane) : state.players[owner])
  const next = candidates.find(character => character?.chain && !trail.visited.includes(character.id) &&
    ('units' in character ? isLivingPlayer(state, character.id) : isLiving(character)))
  if (!next) return
  return {
    type: impact.type, sourceId: impact.sourceId, playerId: impact.playerId, targets: [next.id],
    payload: { ...transferredDamage(impact), damageSource: impact.payload.damageSource, reflection: impact.payload.reflection,
      effectOrigin: impact.payload.effectOrigin, chainFrom: from, chainTrail: trail },
  }
}

export function sweepHits(state: GameState, impact: GameEvent, { owner, lane }: SweepImpact): EventInput[] {
  const index = lanes.indexOf(lane)
  return lanes.slice(Math.max(0, index - 1), index + 2).filter(neighbor => neighbor !== lane).flatMap(neighbor => {
    const target = unitAtSeat(state, owner, neighbor)
    return isLiving(target) ? [{
      type: 'DEAL_DAMAGE', sourceId: impact.sourceId, playerId: impact.playerId, targets: [target.id],
      payload: { ...transferredDamage(impact), damageSource: 'ATTACK_DAMAGE', sweepHit: true },
    }] : []
  })
}

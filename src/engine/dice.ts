import type { EventInput, PlayerId } from './events'
import type { Player } from './model'

export const diceSizes = [4, 6, 8, 12, 20] as const
export type DiceSize = typeof diceSizes[number]

export const defaultDiceSize: DiceSize = 6

// The event uses the turn's routing seat, but the roller is the system.
export const systemDieRoll = (turnSeat: PlayerId, size: DiceSize = defaultDiceSize): EventInput =>
  ({ type: 'SYSTEM_ROLL_DICE', playerId: turnSeat, sourceId: 'system', payload: { dieSize: size } })

export function dieSize(value: unknown): DiceSize {
  return diceSizes.find(size => size === value) ?? defaultDiceSize
}

export function diceWeightsFor(player: Player, size = dieSize(player.diceSize)) {
  const weights = Array.from({ length: size }, (_, index) => player.diceWeights?.[index] ?? 1)
  return weights.some(weight => weight > 0) ? weights : Array<number>(size).fill(1)
}

export function diceChances(player: Player, { includeZero = false } = {}) {
  const weights = diceWeightsFor(player)
  const total = weights.reduce((sum, value) => sum + value, 0)
  return weights.flatMap((weight, index) => (includeZero || weight > 0) && total > 0
    ? [{ face: index + 1, probability: weight / total }] : [])
}

export function weightedDieFace(weights: readonly number[], randomFraction: number) {
  let ticket = randomFraction * weights.reduce((sum, weight) => sum + weight, 0)
  for (const [index, weight] of weights.entries()) {
    if (ticket < weight) return index + 1
    ticket -= weight
  }
  throw new Error('骰子权重无有效点数。')
}

export function dieWeightsWithProbability(player: Player, face: number, probability: number) {
  const weights = diceWeightsFor(player)
  const oldWeight = weights[face - 1]
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  const others = total - oldWeight
  const target = total * probability
  const remaining = total - target
  return [...weights.map((weight, index) => index === face - 1 ? target
    : others > 0 ? (weight / others) * remaining : remaining / (weights.length - 1)),
  ...(player.diceWeights?.slice(weights.length) ?? [])]
}

export function weightHigherFaces(player: Player, face: number, size: DiceSize) {
  if (face >= size) return
  player.diceWeights = diceWeightsFor(player, size).map((weight, index) => weight + (index + 1 > face ? 1 : 0))
}

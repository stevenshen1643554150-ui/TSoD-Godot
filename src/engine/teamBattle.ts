import type { PlayerId } from './events'
import { charactersInResolutionOrder, lanes, other, type GameState, type Lane, type Player, type Unit } from './model'

export const teamSeats = ['p1', 'p2', 'p3', 'p4'] as const
export const teamSeatLabels = { p1: 'A1', p2: 'B1', p3: 'A2', p4: 'B2' }
export const teamTurnLimit = 120
export const teamLaneCount = lanes.length * 2
export const teamOf = (seat: PlayerId) => seat === 'p1' || seat === 'p3' ? 'A' : 'B'
export const teammateOf = (seat: PlayerId): PlayerId => ({ p1: 'p3', p2: 'p4', p3: 'p1', p4: 'p2' } as const)[seat]

export function sameSide(state: Pick<GameState, 'teamBattle'>, first: PlayerId, second: PlayerId) {
  return first === second || !!state.teamBattle && teamOf(first) === teamOf(second)
}

export function wonMatch(state: GameState | undefined, seat: PlayerId) {
  return state?.phase === 'ended' && state.winner !== null && sameSide(state, state.winner, seat)
}

type Board = Pick<GameState, 'players' | 'teamBattle'>
const effectBoards = new WeakMap<object, GameState>()
export const unscopedEffectState = (state: GameState) => effectBoards.get(state) ?? state

export function seatOfUnit(state: Board, unitId: string): PlayerId | undefined {
  return Object.values(state.players).find(player => Object.values(player.slots).includes(unitId))?.id
}

export function ownerOfUnit(state: Board, unitId: string) {
  return Object.values(state.players).find(player => player.units.some(unit => unit.id === unitId))
}

export function unitAtSeat(state: Board, seat: PlayerId, lane: Lane) {
  const player = state.players[seat]
  const id = player.slots[lane]
  return (state.teamBattle ? ownerOfUnit(state, id) : player)?.units.find(unit => unit.id === id)
}

export function halfOf(state: Partial<Board>, owner: PlayerId, sourceId?: string): PlayerId {
  const board = effectBoards.get(state) ?? state
  return board.teamBattle && board.players && sourceId ? seatOfUnit(board as Board, sourceId) ?? owner : owner
}

export function opponentOf(state: Partial<Board>, owner: PlayerId, sourceId?: string): PlayerId {
  return other(halfOf(state, owner, sourceId))
}

// An unqualified enemy group spans both halves in the full-field rules.
// Explicit counterparts keep using opponentOf(state, owner, unitId) for a
// minion, or opponentOf(state, owner) for the player regardless of movement.
export function enemySeats(state: GameState, owner: PlayerId, sourceId?: string): PlayerId[] {
  if (!state.teamBattle || !state.fullField) return [opponentOf(state, owner, sourceId)]
  return teamOf(owner) === 'A' ? ['p2', 'p4'] : ['p1', 'p3']
}

export function alliedPlayers(state: GameState, owner: PlayerId): Player[] {
  return state.teamBattle && state.fullField
    ? teamSeats.filter(id => sameSide(state, id, owner)).map(id => state.players[id])
    : [state.players[owner]]
}

export function enemyCharacters(state: GameState, owner: PlayerId, sourceId?: string) {
  if (!state.fullField) return charactersInResolutionOrder(state, opponentOf(state, owner, sourceId))
  return charactersInResolutionOrder(state).filter(id => {
    const player = state.players[id as PlayerId] ?? ownerOfUnit(state, id)
    return player && !sameSide(state, owner, player.id)
  })
}

export function teamSwap(state: Board, player: Player, unitId: string, direction: -1 | 1) {
  const own = player.units.find(unit => unit.id === unitId)
  const seat = own && seatOfUnit(state, unitId)
  if (!own || !seat || !state.teamBattle) return
  const ids = teamOf(player.id) === 'A' ? ['p1', 'p3'] as const : ['p2', 'p4'] as const
  const next = ids.findIndex(id => id === seat) * lanes.length + lanes.indexOf(own.lane) + direction
  const index = (next + teamLaneCount) % teamLaneCount
  const to = ids[index < lanes.length ? 0 : 1]
  const lane = lanes[index % 3]
  const adjacent = unitAtSeat(state, to, lane)
  if (adjacent) return { own, seat, adjacent, to, lane, aroundEdges: index !== next }
}

export function nextTeamTurn(state: GameState, current: PlayerId) {
  const index = teamSeats.indexOf(current)
  for (let step = 1; step <= teamSeats.length; step++) {
    const candidateIndex = (index + step) % teamSeats.length
    const candidate = teamSeats[candidateIndex]
    if (state.players[candidate].health > 0) return { candidate, newRound: candidateIndex <= index }
  }
  return { candidate: current, newRound: true }
}

export function unitsOnHalf(state: Board, seat: PlayerId): Unit[] {
  return lanes.flatMap(lane => unitAtSeat(state, seat, lane) ?? [])
}

// Effects still mutate their owner's resources, while unit searches use battlefield
// position. Do not retain this view across an event or include it in a snapshot.
export function scopedEffectState(state: GameState, owner: PlayerId, sourceId: string): GameState {
  if (!state.teamBattle || state.fullField) return state
  const half = halfOf(state, owner, sourceId)
  const foe = other(half)
  const view = (player: Player, seat: PlayerId) => new Proxy(player, {
    get(target, key, receiver) {
      if (key === 'units') return unitsOnHalf(state, seat)
      if (key === 'slots') return state.players[seat].slots
      return Reflect.get(target, key, receiver)
    },
  })
  const ownView = view(state.players[owner], half)
  const foeView = view(state.players[foe], foe)
  const players = new Proxy({ [owner]: ownView, [foe]: foeView }, {
    get(target, key, receiver) {
      if (typeof key === 'string' && !Object.hasOwn(target, key)) {
        return state.players[key as PlayerId]
      }
      return Reflect.get(target, key, receiver)
    },
  })
  const scoped = new Proxy(state, {
    get(target, key, receiver) {
      if (key === 'players') return players
      if (key === 'effectHalf') return { owner, seat: half }
      return Reflect.get(target, key, receiver)
    },
  })
  effectBoards.set(scoped, state)
  return scoped
}

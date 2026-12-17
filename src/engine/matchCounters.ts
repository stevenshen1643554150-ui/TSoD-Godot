import type { EventType, GameEvent, PlayerId } from './events'
import { usageCardTypes, usedDefinition } from './matchCardUsage'
import type { Catalog, GameState, MatchCounter, MatchCounterValues, PriorMatchCounters } from './model'

const actionCounters: Partial<Record<EventType, MatchCounter>> = {
  ATTACK: 'attack', SWAP: 'swap', ENTER: 'enter', WAKE: 'earlyWake', DRAW: 'draw',
  DISCARD: 'discard', CARD_DESTROY: 'destroy',
  IMAGE_DESTROY: 'dismantle', CIPHER_DESTROY: 'dismantle', PLUGIN_DESTROY: 'dismantle',
}
export const matchCounterKeys = new Set<string>([...usageCardTypes, ...Object.values(actionCounters)])

function countedAction(event: GameEvent): MatchCounter | undefined {
  if (event.rewound) return
  if (event.type === 'DRAW') {
    return event.result?.cardId !== undefined || (event.status === 'resolved' && event.context.avalonWorlds) ? 'draw' : undefined
  }
  if (event.status !== 'resolved') return
  if (event.type === 'WAKE' && !event.payload.early && !(Number(event.result?.remainingSleep) > 0)) return
  if (event.type === 'DISCARD' && event.payload.usedCardCleanup) return
  return actionCounters[event.type]
}

function increment(values: MatchCounterValues, key: MatchCounter) {
  values[key] = Math.min(Number.MAX_SAFE_INTEGER, (values[key] ?? 0) + 1)
}

export function snapshotMatchCounters(state: GameState, catalog: Catalog, seat: PlayerId): PriorMatchCounters {
  const prior = state.players[seat].priorMatchCounters
  const match = { ...prior?.match }
  const turn = prior?.turn?.index === state.turn ? { ...prior.turn.values } : {}
  const currentTurnStart = state.history.findLastIndex(event => event.type === 'TURN_START' && event.status === 'resolved' && !event.rewound)
  for (const [index, event] of state.history.entries()) {
    if (event.playerId !== seat) continue
    const action = countedAction(event)
    if (action) increment(match, action)
    if (index < currentTurnStart) continue
    const current = action ?? usedDefinition(event, seat, catalog)?.type
    if (current) increment(turn, current)
  }
  return {
    ...(Object.values(match).some(Boolean) && { match }),
    ...(Object.values(turn).some(Boolean) && { turn: { index: state.turn, values: turn } }),
  }
}

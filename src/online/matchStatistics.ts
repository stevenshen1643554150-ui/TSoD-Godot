import type { MatchCombatCounts, MatchStatisticSample } from '../data/onlineMatchStatistics'
import type { GameState } from '../engine/model'
import type { PlayerId } from '../engine/events'

export function collectMatchCombatStatistics(state: Pick<GameState, 'history'>): {
  combat: MatchCombatCounts; limitDraw: MatchStatisticSample['limitDraw']
} {
  const combat: MatchCombatCounts = { wakeups: 0, effectiveHealing: 0, effectiveDamage: 0, kills: 0, deckOutDeaths: 0 }
  const result = state.history.findLast(event => event.type === 'MATCH_RESULT' && event.status === 'resolved')
  const limit = result?.result?.turnLimit
  const causes = result?.result?.causes as Partial<Record<PlayerId, number>> | undefined
  for (const event of state.history) {
    if (event.rewound || event.status !== 'resolved') continue
    switch (event.type) {
      case 'WAKE':
        if (event.result?.status === 'ALIVE') combat.wakeups++
        break
      case 'HEAL':
        combat.effectiveHealing += Math.max(0, event.settledValue ?? 0)
        break
      case 'RECEIVE_DAMAGE': {
        const hit = event.damageOutcome
        if (hit) combat.effectiveDamage += Math.max(0, Math.min(hit.lifeLost, hit.healthBefore))
        break
      }
      case 'DEATH':
        if (event.result?.status === 'DORMANT') combat.kills++
        break
      case 'DRAW':
        if (event.result?.emptyDeck && causes?.[event.playerId] === event.id) combat.deckOutDeaths++
        break
    }
  }
  return { combat, limitDraw: limit === 'rounds' || limit === 'turns' ? limit : undefined }
}

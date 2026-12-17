import type { EventState, GameEvent } from './events'
import type { DamageSource } from './model'

export type DamageOutcome = {
  readonly eventId: number
  readonly sourceId: string
  readonly targetId: string
  readonly amount: number
  readonly damageSource?: DamageSource
  readonly healthBefore: number
  readonly healthAfterDamage: number
  readonly lifeLost: number
  readonly reflected: boolean
  readonly savedByTough: boolean
  readonly infinite?: true
  readonly infiniteHealth?: true
  readonly kill?: {
    readonly eventId: number
    readonly cause: 'lethalDamage' | 'attackExecution' | 'playerDefeat'
    readonly exact: boolean
  }
}

type History = Pick<EventState, 'history'>

// Old snapshots still have the applied values and the actual child death event.
export function damageOutcomeOf(state: History, impact?: GameEvent): DamageOutcome | undefined {
  if (!impact || impact.type !== 'RECEIVE_DAMAGE') return
  if (impact.damageOutcome) return impact.damageOutcome
  const { before, after, tough } = impact.result ?? {}
  if (typeof before !== 'number' || typeof after !== 'number' || impact.pendingValue === undefined) return
  const death = state.history.find(event => event.parentId === impact.id && event.status === 'resolved' &&
    (event.type === 'PLAYER_DEATH' || (event.type === 'DEATH' && event.result?.status === 'DORMANT')))
  const cause = death?.type === 'PLAYER_DEATH' ? 'playerDefeat' : after <= 0 ? 'lethalDamage' : 'attackExecution'
  return {
    eventId: impact.id, sourceId: impact.sourceId, targetId: impact.targets[0], amount: impact.pendingValue,
    damageSource: impact.payload.damageSource as DamageSource | undefined,
    healthBefore: before, healthAfterDamage: after, lifeLost: impact.settledValue ?? before - after,
    reflected: !!impact.payload.reflection, savedByTough: tough === true,
    ...(death && { kill: { eventId: death.id, cause, exact: after === 0 && impact.pendingValue === before } }),
  }
}

export function damageOutcomesOf(state: History, source: GameEvent): DamageOutcome[] {
  if (source.type === 'RECEIVE_DAMAGE') {
    if (source.context.replaced) {
      const redirected = state.history.find(event => event.type === 'RECEIVE_DAMAGE' && event.payload.replacesDamageId === source.id)
      return redirected ? damageOutcomesOf(state, redirected) : []
    }
    const hit = damageOutcomeOf(state, source)
    return hit ? [hit] : []
  }
  if (source.type !== 'ATTACK' && source.type !== 'DEAL_DAMAGE') return []
  if (source.type === 'DEAL_DAMAGE') {
    const impact = state.history.find(event => event.parentId === source.id && event.type === 'RECEIVE_DAMAGE' &&
      event.sourceId === source.sourceId)
    return impact ? damageOutcomesOf(state, impact) : []
  }
  return state.history.filter(event => event.parentId === source.id && (
    (event.type === 'DEAL_DAMAGE' && event.sourceId === source.sourceId && event.targets[0] === source.targets[0]) ||
    (event.type === 'RECEIVE_DAMAGE' && event.payload.reflection && event.targets[0] === source.sourceId)))
    .flatMap(event => damageOutcomesOf(state, event))
}

export function primaryAttackOutcome(state: History, attack?: GameEvent) {
  return attack?.type === 'ATTACK'
    ? damageOutcomesOf(state, attack).find(hit => !hit.reflected && hit.targetId === attack.targets[0]) : undefined
}

export function confirmDamageKill(state: History, impactId: unknown, targetId: string, eventId: number, playerDefeat = false) {
  const impact = state.history.find(event => event.id === impactId)
  const outcome = damageOutcomeOf(state, impact)
  if (!impact || !outcome || outcome.targetId !== targetId || outcome.kill) return
  const lethalDamage = outcome.healthBefore > 0 && outcome.healthAfterDamage <= 0
  if (playerDefeat && !lethalDamage) return
  impact.damageOutcome = {
    ...outcome,
    kill: { eventId, cause: playerDefeat ? 'playerDefeat' : lethalDamage ? 'lethalDamage' : 'attackExecution',
      exact: lethalDamage && outcome.healthAfterDamage === 0 &&
        (outcome.infinite || outcome.infiniteHealth ? !!outcome.infinite && !!outcome.infiniteHealth : outcome.amount === outcome.healthBefore) },
  }
  return impact
}

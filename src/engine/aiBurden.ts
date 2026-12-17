import { attackTargets, validate } from './actions'
import { directDamage } from './aiCombos'
import { cardDamageBonus, currentAttack, hasActiveCunning } from './auras'
import { legalActions } from './game'
import { commands, currentHealthValue, finiteEvaluation, isCardPlayFree, other, unitAt, type Action, type Catalog, type Command, type GameState } from './model'

function commandValue(state: GameState, catalog: Catalog, action: Extract<Action, { type: Command }>) {
  const player = state.players[state.active]
  const enemy = state.players[other(player.id)]
  if (action.type === 'ATTACK') {
    const unit = player.units.find(item => item.id === action.unitId)!
    const power = currentAttack(state, player, unit, catalog)
    const targets = attackTargets(state, player.id, unit, catalog)
    return targets.reduce((sum, target) => {
      const defenderOwner = state.players[target.playerId]
      if (!target.unitId) {
        const damage = defenderOwner.block || defenderOwner.damageImmune ? 0 : power
        return sum + (damage >= defenderOwner.health ? 100 : 2 + damage)
      }
      const defender = defenderOwner.units.find(item => item.id === target.unitId)
      if (!defender) return sum
      const damage = defender.block ? 0 : power !== Infinity && hasActiveCunning(state, catalog, defenderOwner.id, defender) ? Math.min(1, power) : power
      const health = currentHealthValue(defender)
      return sum + 1 + finiteEvaluation(Math.min(damage, health)) + (damage >= health ? 4 : 0)
    }, 0) / Math.max(1, targets.length)
  }
  if (action.type === 'PLAY_CARD') {
    if (isCardPlayFree(state, player, action.cardId, catalog)) return 0
    const card = player.hand.find(item => item.id === action.cardId)!
    const definition = catalog.cards[card.definitionId]
    const damage = directDamage(definition)
    if (damage > 0 && action.targetId === enemy.id && !enemy.block && !enemy.damageImmune && !enemy.cardImmune) {
      const total = damage + cardDamageBonus(state, player.id, catalog)
      return total >= enemy.health ? 100 : 4 + total
    }
    return action.targetId === player.id && player.health === player.maxHealth &&
      definition.effects.every(effect => effect.handler === 'heal') ? 0 : 6
  }
  if (action.type === 'ENTER') {
    const unit = player.units.find(item => item.id === action.unitId)!
    return 3 + unit.baseMaxHealth * .4 + Math.max(0, finiteEvaluation(currentAttack(state, player, unit, catalog))) * .4
  }
  if (!action.lane) return 2
  const middle = unitAt(player, 'middle')
  const side = unitAt(player, action.lane)
  if (!middle || !side) return 0
  return Math.max(2, ...[middle, side].map(unit => {
    if (!validate(state, catalog, { type: 'ATTACK', unitId: unit.id }).ok) return 2
    const lane = unit === middle ? side.lane : middle.lane
    const destination = attackTargets(state, player.id, { ...unit, lane }, catalog)
    return attackTargets(state, player.id, unit, catalog).every(target => target.unitId) &&
      destination.length === 1 && !destination[0].unitId ? 3 + Math.max(0, finiteEvaluation(currentAttack(state, player, unit, catalog))) * .65 : 2
  }))
}

export function preferredBurdenOption(state: GameState, catalog: Catalog) {
  const choice = state.pendingChoice
  const continuation = choice?.continuation
  if (!choice || continuation?.kind !== 'capitalChoice' || continuation.plan.choice !== 'burden') return
  const { from } = continuation.plan
  const player = state.players[choice.owner]
  const burden = player.burden
  if (choice.owner !== state.active || !player.energy) return from ? commands.find(command => command !== from) : 'pass'
  const projected = { ...state, pendingChoice: undefined, players: { ...state.players,
    [player.id]: { ...player, energy: Math.max(player.energy, ...commands.map(command => 2 ** burden[command])) } } }
  const demand = new Map<Command, number>()
  for (const action of legalActions(projected, catalog)) {
    if (action.type !== 'PLAY_CARD' && action.type !== 'ATTACK' && action.type !== 'ENTER' && action.type !== 'SWAP') continue
    const value = commandValue(projected, catalog, action)
    if (value > 0) demand.set(action.type, Math.max(value, demand.get(action.type) ?? 0))
  }
  const score = (allocation: typeof burden) => {
    let best = 0
    const options = [...demand].map(([command, value]) => ({ value, cost: 2 ** allocation[command] }))
    for (const [index, first] of options.entries()) {
      if (first.cost > player.energy) continue
      best = Math.max(best, first.value - first.cost * .05)
      for (const second of options.slice(index + 1)) {
        const cost = first.cost + second.cost
        if (cost <= player.energy) best = Math.max(best, first.value + second.value - cost * .05)
      }
    }
    return best
  }
  let best = from ? -Infinity : score(burden)
  let selected: string = 'pass'
  // Only reopen the first page when the proposed exchange strictly improves the usable actions.
  for (const [index, first] of (from ? [from] : commands).entries()) {
    const partners = from ? commands.filter(command => command !== from) : commands.slice(index + 1)
    for (const second of partners) {
      const value = score({ ...burden, [first]: burden[second], [second]: burden[first] })
      if (value <= best) continue
      best = value
      selected = from ? second : first
    }
  }
  return selected
}

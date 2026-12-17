import { attackTargets, decisionOwner } from './actions'
import { currentAttack, hasFrenzy, cardDamageBonus } from './auras'
import { merlinKnownCards } from './aiKnowledge'
import type { PlayerId } from './events'
import { act, legalActions } from './game'
import { ultimatumNextHealthCost, finiteEvaluation, isLiving, isStunned, other, type Action, type Catalog, type GameState } from './model'

// Only use public zones and cards the viewer actually saw. A pattern in spent
// cards is evidence of a threat, not permission to play a guessed hidden card.
export function readOpponent(state: GameState, catalog: Catalog, seat: PlayerId) {
  const foe = other(seat)
  const enemy = state.players[foe]
  const known = merlinKnownCards(state, seat)
  const seen = new Set(enemy.hand.filter(card => known.has(card.id)).map(card => card.id))
  const spent = [...enemy.discard, ...enemy.destroyed].filter(card => !card.phantom)
  let removal = 0, direct = 0, refill = 0
  for (const card of spent) {
    for (const e of catalog.cards[card.definitionId]?.effects ?? []) {
      if (e.handler === 'destroyUnit' || e.handler === 'stunOrDestroy' || e.handler === 'allCharacterDamage') removal++
      if (e.handler === 'playerCardDamage' || e.rule === 'assault') direct++
      if (e.handler === 'draw' || e.handler === 'filteredDraw') refill++
    }
  }
  const unseen = Math.max(0, enemy.hand.length - seen.size)
  const mass = Math.min(1, unseen / (spent.length + 4))
  const ambush = Math.min(5, direct * mass * 3)
  const disruption = Math.min(.65, removal * mass)
  const style = direct > removal && direct > refill ? 'burst' : removal > refill ? 'control' : refill ? 'draw' : 'unknown'
  return { seen, ambush, disruption, style }
}

function openDamage(state: GameState, catalog: Catalog, seat: PlayerId) {
  const player = state.players[seat]
  return player.units.reduce((sum, unit) => {
    if (!isLiving(unit) || isStunned(unit)) return sum
    const targets = attackTargets(state, seat, unit, catalog)
    if (!targets.length || targets.some(t => t.unitId)) return sum
    return sum + finiteEvaluation(currentAttack(state, player, unit, catalog)) * (hasFrenzy(state, catalog, seat, unit) ? 2 : 1)
  }, 0)
}

export function battlePlan(state: GameState, catalog: Catalog, seat: PlayerId) {
  const foe = other(seat)
  const own = state.players[seat], enemy = state.players[foe]
  const opponent = readOpponent(state, catalog, seat)
  const incoming = openDamage(state, catalog, foe)
  const pressure = incoming + opponent.ambush
  const risk = own.health <= pressure + 5
  const finish = enemy.health <= openDamage(state, catalog, seat) + 6
  const fatigue = enemy.deck.length <= 2 && own.deck.length > enemy.deck.length
  const combo = own.hand.length >= 2 && (cardDamageBonus(state, seat, catalog) > 0 ||
    own.hand.some(card => catalog.cards[card.definitionId].pluginUpgrade || catalog.cards[card.definitionId].type === 'image'))
  const conversion = ultimatumNextHealthCost(own)
  const route = risk ? 'defend' : fatigue ? 'outlast' : conversion && !finish ? 'combine' :
    finish || own.deck.length <= 2 ? 'race' : combo ? 'combine' : 'develop'
  function value(position: GameState) {
    const me = position.players[seat], them = position.players[foe]
    const hp = me.health - own.health
    const hit = enemy.health - them.health
    const sustain = Math.min(3, me.deck.length) - Math.min(3, own.deck.length)
    const growth = (me.cardDamageBonus ?? 0) - (own.cardDamageBonus ?? 0)
    const spent = own.hand.filter(card => !me.hand.some(c => c.id === card.id) &&
      catalog.cards[card.definitionId]?.effects.some(e => e.handler === 'playerCardDamage')).length
    const race = route === 'race' ? 1.15 : route === 'outlast' || route === 'combine' ? 0 : .42
    const survival = route === 'outlast' || route === 'defend' ? 1.1 : .22
    const pressureDelta = openDamage(position, catalog, foe) - incoming
    const healthCost = conversion
    const converted = healthCost && me.hand.filter(card => card.phantom &&
      own.hand.some(old => old.id === card.id && !old.phantom)).length
    // Price the short-lived opportunity to spend health instead of energy.
    // Count only affordable conversions, including the rising marginal cost.
    let uses = 0, life = own.health
    while (uses < converted && life > healthCost + uses) {
      life -= healthCost + uses
      uses++
    }
    return Math.min(12, uses * 3) + hit * race - (route === 'combine' && hit > 0 ? spent * 3 : 0) + hp * survival - pressureDelta * (risk ? .55 : .13) +
      sustain * (route === 'outlast' ? 3 : 1) + growth * (combo ? 1.2 : .4)
  }
  return { opponent, route, value }
}

// The caller supplies a masked simulation. Never act on newly sampled cards.
// Only actual rules resolve upkeep, additional turns, sleep and expiring buffs.
export function forecast(position: GameState, catalog: Catalog, seat: PlayerId,
  opponent: ReturnType<typeof readOpponent>, evaluate: (state: GameState) => number,
  ownCards: ReadonlySet<string>, maxSteps = 16) {
  let board = position, steps = 0, replies = 0
  const foe = other(seat)
  const end = () => {
    if (board.pendingChoice || board.phase === 'ended' || steps >= maxSteps) return false
    const result = act(board, catalog, { type: 'END_TURN' })
    steps++
    if (!result.ok || result.state.eventsHalted) return false
    board = result.state
    return true
  }
  const improve = (owner: PlayerId, width: number) => {
    if (board.phase === 'ended' || board.pendingChoice || board.opening || decisionOwner(board) !== owner) return false
    const known = owner === seat ? ownCards : opponent.seen
    const priority = (a: Action) => a.type === 'ATTACK' ? 4 : a.type === 'PLAY_CARD' ? 3 :
      a.type === 'ACTIVE_SKILL' || a.type === 'ACTIVE_IMAGE' ? 2 : a.type === 'ENTER' ? 1 : 0
    const moves = legalActions(board, catalog).filter(a => a.type === 'PLAY_CARD' ? known.has(a.cardId) :
      a.type === 'ATTACK' || a.type === 'ACTIVE_IMAGE' || a.type === 'ACTIVE_SKILL' || owner === seat && a.type === 'ENTER')
      .sort((a, b) => priority(b) - priority(a))
    const sign = owner === seat ? 1 : -1
    let best = board, score = sign * evaluate(board)
    for (const move of moves.slice(0, width)) {
      if (steps >= maxSteps) break
      const result = act(board, catalog, move)
      steps++
      if (!result.ok || result.state.eventsHalted || result.state.pendingChoice || result.state.turn !== board.turn) continue
      const utility = sign * evaluate(result.state)
      if (utility > score) { best = result.state; score = utility }
    }
    const changed = best !== board
    board = best
    return changed
  }
  if (board.active === seat && !end()) return { value: 0, steps, replies }
  if (board.active === foe) {
    for (const width of [4, 3]) if (!improve(foe, width)) break
    if (board.phase !== 'ended') end()
  }
  if (board.active === seat && board.phase !== 'ended') {
    for (const width of [4, 3]) {
      if (!improve(seat, width)) break
      replies++
    }
  }
  // An estimated win must never outrank a proven win, nor invalidate a forced defence.
  const value = board.phase === 'ended' ? board.winner === null ? 0 : board.winner === seat ? 16 : -20 :
    Math.max(-12, Math.min(12, evaluate(board) - evaluate(position))) * (1 - opponent.disruption * .5)
  return { value, steps, replies }
}

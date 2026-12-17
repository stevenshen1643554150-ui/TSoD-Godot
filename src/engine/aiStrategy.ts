import type { DeckList } from './deck'
import type { PlayerId } from './events'
import { currentAttack, cardDamageBonus } from './auras'
import { attackTargets } from './actions'
import { growsWhenHealed, healingGrowthSupport } from './deckSynergy'
import { isLiving, isSilenced, isStunned, other, finiteEvaluation, type Catalog, type CardDefinition,
  type GameState, type Card, type UnitDefinition, type Action } from './model'
import { remainingAiDeck } from './aiDeck'

// Classify effects, not card names or deck IDs. A support card can serve multiple engines.
function describe(card: CardDefinition) {
  const effects = card.effects
  const support = healingGrowthSupport(card)
  const canHitHero = card.targetRules !== 'none' && card.targetRules.side !== 'ally' &&
    card.targetRules.kind !== 'unit' && !card.targetRules.ownPlayerOnly
  const burn = effects.reduce((n, e) => n + (e.handler === 'playerCardDamage' &&
    (e.target === 'opponent' || e.target === 'selected' && canHitHero) ? e.amount ?? 0 : 0), 0)
  const draw = effects.reduce((n, e) => n + (e.handler === 'draw' ? e.amount ?? 1 :
    e.handler === 'offerDeckView' || e.handler === 'filteredDraw' ? 1 : 0), 0)
  const boost = effects.some(e => e.handler === 'modifyStats' && (e.stats?.attack ?? 0) > 0 && e.target === 'selected')
  const attack = effects.some(e => e.rule === 'assault')
  const removal = effects.some(e => e.handler === 'destroyUnit' || e.handler === 'stunOrDestroy')
  const discard = effects.some(e => e.rule === 'discardDeckTop' || e.rule === 'discardRandomHand')
  const swap = effects.some(e => e.handler === 'swapOtherUnits' || e.handler === 'onAlliedSwap')
  const sleep = effects.some(e => e.handler === 'reduceAllAlliedSleep' || e.gods === 'descend')
  return { card, burn, draw, boost, attack, removal, discard, swap, sleep, healing: support.healing }
}

type Role = ReturnType<typeof describe>

function supports(unit: UnitDefinition, role: Role) {
  const { card } = role
  if (role.healing && growsWhenHealed(unit)) return true
  if (role.burn && (unit.aura === 'firstCardDamage' || unit.aura === 'extraCardDamage')) return true
  if (card.type === 'cipher' && unit.aura === 'morganaCiphers') return true
  if (card.pluginUpgrade && (unit.aura === 'pietroPlugins' || unit.skills.active?.effects.some(e => e.wulin === 'smith'))) return true
  return unit.skills.passive?.some(trigger => {
    if (trigger.scope === 'opponent' || trigger.playedType && trigger.playedType !== card.type) return false
    switch (trigger.event) {
      case 'HEAL': return role.healing > 0 && !trigger.forPlayerOnly
      case 'DISCARD': return role.discard
      case 'SWAP': return role.swap
      case 'ATTACK': return role.attack || role.boost
      case 'DRAW': return role.draw > 0
      case 'PLACE_CIPHER': return card.type === 'cipher'
      case 'PLAY_CARD': return !!trigger.playedType
      case 'ENTER': return trigger.effect.rule === 'kai' && card.type === 'image'
      case 'WAKE': return role.sleep
      default: return false
    }
  }) ?? false
}

const cache = new WeakMap<Catalog, Map<string, ReturnType<typeof buildPlan>>>()
function buildPlan(catalog: Catalog, deck: DeckList) {
  const units = deck.units.map(id => catalog.units[id]).filter(Boolean)
  const roles = new Map([...new Set(deck.cards)].filter(id => catalog.cards[id]).map(id => {
    const role = describe(catalog.cards[id])
    return [id, { ...role, partners: units.filter(unit => supports(unit, role)).map(unit => unit.id) }] as const
  }))
  const reach = deck.cards.reduce((sum, id) => sum + (roles.get(id)?.burn ?? 0), 0)
  const pressure = deck.cards.filter(id => roles.get(id)?.attack || roles.get(id)?.boost).length
  function opening(cards: readonly Card[]) {
    const seen = new Set<string>()
    let value = 0
    for (const card of cards) {
      const role = roles.get(card.definitionId)
      if (!role) continue
      // Prefer a functional starting hand. Revival is a dead draw before the first death.
      const utility = Math.min(2.4, role.draw * 1.15) + Math.min(2.6, role.burn * .5) +
        Number(role.boost) * 1.25 + Number(role.attack) + Number(role.removal) * 1.3 +
        Math.min(1.6, role.partners.length * .85) - Number(role.sleep) * 1.7
      value += utility > 0 && seen.has(card.definitionId) ? utility * .5 : utility
      seen.add(card.definitionId)
    }
    return value
  }
  return { roles, reach, pressure, opening }
}

export function deckStrategy(catalog: Catalog, deck: DeckList) {
  let plans = cache.get(catalog)
  if (!plans) cache.set(catalog, plans = new Map())
  const key = JSON.stringify([deck.units, [...deck.cards].sort()])
  let plan = plans.get(key)
  if (!plan) {
    if (plans.size >= 256) plans.delete(plans.keys().next().value!)
    plan = buildPlan(catalog, deck)
    plans.set(key, plan)
  }
  return plan
}

// Recompute short-term priorities from known locations only. The deck multiset
// describes future support density, never the order or outcome of the next draw.
export function planTurn(state: GameState, catalog: Catalog, seat: PlayerId, deck: DeckList) {
  const plan = deckStrategy(catalog, deck)
  const own = state.players[seat]
  const foe = other(seat)
  const stock = remainingAiDeck(state, seat, deck)
  const engines = new Map<string, number>()
  const add = (id: string, weight: number) => {
    for (const partner of plan.roles.get(id)?.partners ?? []) engines.set(partner, (engines.get(partner) ?? 0) + weight)
  }
  for (const id of stock) add(id, Math.min(1, 3 / Math.max(1, stock.length)))
  for (const card of own.hand) add(card.definitionId, 1)
  const active = own.units.filter(unit => isLiving(unit) && !isSilenced(unit))
  const bonus = cardDamageBonus(state, seat, catalog)
  const burn = own.hand.map(card => plan.roles.get(card.definitionId)?.burn ?? 0).filter(Boolean).sort((a,b) => b-a)
  const potential = burn.slice(0, 2).reduce((sum, damage) => sum + damage, 0) + (burn.length ? bonus : 0)
  const exposed = active.reduce((sum, unit) => sum + (!isStunned(unit) &&
    attackTargets(state, seat, unit, catalog).some(t => !t.unitId) ? finiteEvaluation(currentAttack(state, own, unit, catalog)) : 0), 0)
  const race = state.players[foe].health <= potential + exposed + 6
  const attackWeight = race ? 1.1 : .35 + Math.min(.5, plan.reach / 50 + plan.pressure * .06)
  const smithReady = active.some(unit => catalog.units[unit.definitionId].skills.active?.effects.some(e => e.wulin === 'smith'))
  const eligible = own.hand.filter(card => catalog.cards[card.definitionId].pluginUpgrade).length
  function score(action: Action, after: GameState | undefined) {
    if (!after || after.turn !== state.turn || after.phase === 'ended' || action.type === 'END_TURN') return 0
    const next = after.players[seat]
    const damage = Math.max(0, state.players[foe].health - after.players[foe].health)
    // Attacks expire this turn. Damage cards can wait for an amplifier or a lethal window.
    let value = action.type === 'ATTACK' || race ? Math.min(9, damage) * attackWeight : 0
    for (const unit of next.units) {
      const wasAlive = active.some(old => old.id === unit.id)
      const nowAlive = isLiving(unit) && !isSilenced(unit)
      if (nowAlive !== wasAlive) value += (nowAlive ? 1 : -1) * Math.min(3, (engines.get(unit.definitionId) ?? 0) * 1.1)
    }
    if (action.type === 'ACTIVE_SKILL' && smithReady && eligible > 0) {
      const upgraded = own.hand.filter(card => {
        const upgrade = catalog.cards[card.definitionId].pluginUpgrade
        return upgrade && next.hand.some(item => item.id === card.id && item.definitionId === upgrade)
      }).length
      value += Math.min(4, upgraded * 2)
    }
    if (action.type === 'PLAY_CARD') {
      const card = own.hand.find(item => item.id === action.cardId)
      const role = card && plan.roles.get(card.definitionId)
      if (role?.burn && !damage && race && state.players[foe].health <= potential) value -= 2
      if (role?.draw && own.deck.length > 3 && own.hand.length < 5) value += Math.min(1.5, role.draw * .65)
    }
    if (action.type === 'CHOOSE_OPTION') {
      const chosen = state.pendingChoice?.options.find(item => item.id === action.optionId)
      if (chosen?.kind === 'card' && next.hand.some(card => card.id === chosen.card.id)) {
        const role = plan.roles.get(chosen.card.definitionId)
        if (role) value += Math.min(4, role.burn * (race ? .75 : .3) +
          Number(role.partners.some(id => active.some(unit => unit.definitionId === id))) * 1.5)
      }
    }
    return value
  }
  return { score, stock }
}

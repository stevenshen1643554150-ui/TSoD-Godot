import { auraOf, currentAttack, hasFrenzy, unitKeyword } from './auras'
import type { PlayerId } from './events'
import { burdenCost, finiteEvaluation, isCardPlayFree, lanes, maxHealthValue, nunchucksKind, other, unitAt,
  type CardDefinition, type Catalog, type GameState, type Lane, type Unit } from './model'

type Combatant = {
  lane: Lane; power: number; wakePower: number; health: number; maxHealth: number
  sleep: number; baseSleep: number; undeployed: boolean; stun: number; remaining: number
  block: boolean; evade: boolean; taunt: boolean; prudent: boolean; tough: boolean; cunning: boolean; immune: boolean; swings: number
  infiniteAttack: boolean; infiniteHealth: boolean
  nunchucks: ReturnType<typeof nunchucksKind>
}
type Move = { kind: 'heal' | 'damage' | 'destroy' | 'stunOrDestroy' | 'sweep' | 'wake' | 'delayDraw'; amount: number; draws: number; rules: CardDefinition['targetRules']; free: boolean }
type Side = {
  health: number; maxHealth: number; energy: number; cap: number; deck: number; hand: number; extra: number
  playCost: number; attackCost: number; enterCost: number; skipDraw: boolean; immune: boolean
  units: Combatant[]; moves: Move[]
}
type Outcome = { value: number; reason?: 'deck' | 'damage'; won?: boolean; turns: number }
export type PositionForecast = { chance: number; reasons: string[] }

function movesOf(definition: CardDefinition, free: boolean): Move[] {
  if (definition.type !== 'audio') return []
  const rules = definition.targetRules
  const draws = definition.effects.reduce((total, effect) => total + (effect.handler === 'draw' ? effect.amount ?? 1 : 0), 0)
  for (const effect of definition.effects) {
    const amount = effect.amount ?? 0
    const kind = (effect.handler === 'healAllies' || effect.handler === 'heal' && effect.target !== 'opponent') &&
        (rules === 'none' || rules.kind !== 'unit') ? 'heal'
      : ['playerCardDamage', 'damage'].includes(effect.handler) && (effect.target === 'selected' || effect.target === 'opponent') ? 'damage'
      : effect.handler === 'destroyUnit' ? 'destroy'
      : effect.handler === 'stunOrDestroy' ? 'stunOrDestroy'
      : effect.handler === 'allCharacterDamage' ? 'sweep'
      : effect.handler === 'wake' ? 'wake'
      : effect.handler === 'skipTurnDraw' && effect.target !== 'opponent' ? 'delayDraw' : undefined
    if (kind) return [{ kind, amount, draws, rules, free }]
  }
  return []
}

// Export only facts the selected player can observe. The forecast never runs the engine on the hidden state.
function knownSide(state: GameState, catalog: Catalog, viewer: PlayerId, id: PlayerId): Side {
  const player = state.players[id]
  const own = viewer === id
  function project(unit: Unit, lane: Lane): Combatant {
    const concealed = !own && unit.status === 'NOT_DEPLOYED'
    const awake = unit.status === 'ALIVE' && unit.currentHealth > 0
    const borsAuraOnEntry = !awake && catalog.units[unit.definitionId]?.aura === 'tauntCunning'
    const trait = (name: 'taunt' | 'evade' | 'prudent' | 'cunning' | 'cardImmune') =>
      !concealed && (unitKeyword(state, catalog, id, unit, name) || borsAuraOnEntry && (name === 'taunt' || name === 'cunning'))
    const infiniteAttack = !concealed && unit.infiniteAttack === 'infinite'
    const infiniteHealth = !concealed && !!unit.infiniteHealth
    const wakePower = concealed ? 3 : infiniteAttack ? finiteEvaluation(Infinity)
      : unit.infiniteAttack === 'zero' ? 0 : Math.max(0, unit.baseAttack + unit.permanentAttackModifier)
    const attack = awake ? Math.max(0, finiteEvaluation(currentAttack(state, player, unit, catalog))) : wakePower
    const power = awake && attack >= 1 && auraOf(catalog, unit) === 'attackAsDice' ? 3.5 : attack
    const maxHealth = concealed ? 8 : Math.max(1, finiteEvaluation(maxHealthValue(unit)))
    const swings = !concealed && hasFrenzy(state, catalog, id, unit) ? 2 : 1
    return {
      lane, power, wakePower, maxHealth, health: awake ? infiniteHealth ? maxHealth : unit.currentHealth : 0,
      infiniteAttack, infiniteHealth,
      sleep: unit.status === 'DORMANT' ? unit.sleep : 0,
      baseSleep: concealed ? 3 : Math.max(1, unit.baseSleep),
      undeployed: unit.status === 'NOT_DEPLOYED',
      stun: concealed ? 0 : unit.stun,
      remaining: awake && unit.enteredTurn !== state.turn && unit.attackLockedTurn !== state.turn ? Math.max(0, swings - unit.attacks) : 0,
      block: !concealed && !!unit.block, evade: trait('evade'), taunt: trait('taunt'), prudent: trait('prudent'),
      tough: !concealed && !!unit.tough, cunning: trait('cunning'), immune: trait('cardImmune'), swings,
      nunchucks: concealed ? undefined : nunchucksKind(unit.plugin?.card.definitionId),
    }
  }
  return {
    health: player.health, maxHealth: player.maxHealth, energy: player.energy, cap: player.energyCap,
    deck: player.deck.length, hand: player.hand.length, extra: own ? player.extraTurns ?? 0 : 0,
    playCost: own ? (player.freeAction ? 0 : burdenCost(player, 'PLAY_CARD')) : 1,
    attackCost: own ? (player.freeAction ? 0 : burdenCost(player, 'ATTACK')) : 1,
    enterCost: own ? burdenCost(player, 'ENTER') : 1,
    skipDraw: own && !!player.skipNextTurnDraw, immune: own && !!player.cardImmune,
    units: lanes.flatMap(lane => {
      const unit = unitAt(player, lane)
      return unit ? [project(unit, lane)] : []
    }),
    moves: own ? player.hand.flatMap(card => {
      const definition = catalog.cards[card.definitionId]
      return definition ? movesOf(definition, isCardPlayFree(state, player, card.id, catalog)) : []
    }) : [],
  }
}

const strength = (side: Side) => side.units.reduce((sum, unit) => {
  if (unit.health > 0) return sum + 2 + Math.min(11, unit.power) * .8 + Math.min(15, unit.health) * .42
  return sum + (unit.undeployed ? 1.6 : Math.max(0, 3.3 - unit.sleep)) * Math.min(1.4, .65 + unit.wakePower / 8)
}, 0)
function value(own: Side, foe: Side) {
  const lowHealth = (side: Side) => Math.max(0, 12 - side.health) * 1.25
  const drawReserve = (side: Side) => Math.min(10, side.deck) * .65 - Math.max(0, 4 - side.deck) * 1.5
  return (own.health - foe.health) * .78 - lowHealth(own) + lowHealth(foe) + strength(own) - strength(foe) +
    (own.hand - foe.hand) * .8 + drawReserve(own) - drawReserve(foe)
}
const wake = (unit: Combatant) => {
  unit.health = unit.maxHealth
  unit.power = unit.wakePower
  unit.sleep = 0
  unit.stun = 0
  unit.remaining = unit.swings
}
const cappedDamage = (unit: Combatant, amount: number) => amount === Infinity ? unit.health : unit.infiniteHealth ? 0
  : unit.cunning && unit.health >= unit.maxHealth ? Math.min(1, amount) : amount

function hit(unit: Combatant, amount: number) {
  if (unit.block) { unit.block = false; return }
  unit.health -= cappedDamage(unit, amount)
  if (unit.health > 0) return
  if (unit.tough) { unit.tough = false; unit.health = unit.infiniteHealth ? unit.maxHealth : 1; return }
  unit.health = 0
  unit.sleep = unit.baseSleep
}

function useKnownMove(player: Side, rival: Side) {
  const living = rival.units.filter(unit => unit.health > 0)
  const weakest = Math.min(rival.health, ...living.map(unit => unit.health))
  const allowTarget = (move: Move, target: 'player' | 'unit') =>
    move.rules === 'none' || (move.rules.kind === target || move.rules.kind === 'character') &&
    (move.kind === 'heal' || move.kind === 'wake' ? move.rules.side !== 'enemy' : move.rules.side !== 'ally')
  const danger = living.reduce((sum, unit) => sum + unit.power, 0)
  const options = player.moves.flatMap(move => {
    const cost = move.free ? 0 : player.playCost
    if (cost > player.energy || move.draws > player.deck) return []
    const allowFace = allowTarget(move, 'player') && !rival.immune &&
      (move.rules === 'none' || !move.rules.weakest || rival.health <= weakest)
    const enemyTargets = allowTarget(move, 'unit') ? living.filter(unit => !unit.immune &&
      (move.rules === 'none' || !move.rules.weakest || unit.health <= weakest)) : []
    const target = [...enemyTargets].sort((a, b) => b.power - a.power)[0]
    const sleeping = player.units.find(unit => !unit.undeployed && unit.health <= 0 && unit.sleep > 1)
    const heal = Math.min(move.amount, player.maxHealth - player.health)
    let gain = 0
    let apply = () => {}
    if (move.kind === 'heal' && allowTarget(move, 'player') && heal >= 2 && (danger > 0 || player.health < 14)) {
      gain = heal * (player.health <= danger + 7 ? 1.5 : .7)
      apply = () => { player.health += heal }
    } else if (move.kind === 'damage' && allowFace && move.amount >= rival.health) {
      gain = 100
      apply = () => { rival.health -= move.amount }
    } else if (move.kind === 'damage' && target && cappedDamage(target, move.amount) >= target.health && target.power > 1) {
      gain = 2 + target.power
      apply = () => hit(target, move.amount)
    } else if (move.kind === 'sweep' && (player.immune || move.amount < player.health)) {
      const falls = living.filter(unit => !unit.immune && !unit.block && !unit.tough && unit.health <= cappedDamage(unit, move.amount))
      const losses = player.units.filter(unit => unit.health > 0 && !unit.immune && !unit.block && !unit.tough && unit.health <= cappedDamage(unit, move.amount))
      gain = !rival.immune && move.amount >= rival.health ? 100 :
        falls.reduce((sum, unit) => sum + unit.power + 1, 0) - losses.reduce((sum, unit) => sum + unit.power + 1, 0)
      apply = () => {
        for (const side of [player, rival]) {
          if (!side.immune) side.health -= move.amount
          for (const unit of side.units) if (unit.health > 0 && !unit.immune) hit(unit, move.amount)
        }
      }
    } else if ((move.kind === 'destroy' || move.kind === 'stunOrDestroy') && target) {
      gain = target.power + 1
      apply = () => {
        if (move.kind === 'stunOrDestroy' && !target.stun) target.stun = 3
        else { target.health = 0; target.sleep = target.baseSleep }
      }
    } else if (move.kind === 'wake' && sleeping && allowTarget(move, 'unit')) {
      gain = 3 + sleeping.wakePower * .5
      apply = () => wake(sleeping)
    } else if (move.kind === 'delayDraw' && player.deck <= 1 && !player.skipDraw) {
      gain = 7
      apply = () => { player.skipDraw = true }
    }
    return gain > cost * .65 ? [{ move, cost, gain, apply }] : []
  }).sort((a, b) => b.gain - a.gain)
  const best = options[0]
  if (!best) return
  player.energy -= best.cost
  player.deck -= best.move.draws
  player.moves.splice(player.moves.indexOf(best.move), 1)
  best.apply()
}

function projectLine(own: Side, foe: Side, active: number, pressure: number, startTurn: boolean, drawOnStart: boolean) {
  const sides = structuredClone([own, foe])
  const initial = value(sides[0], sides[1])
  let index = active
  const result = (winner: number, reason: Outcome['reason'], turns: number): Outcome => {
    const won = winner === 0
    const margin = sides[winner].health >= 10 ? 6 : 0
    return { won, reason, turns, value: (won ? 1 : -1) * Math.max(20, 51 + margin - turns * 2.2) }
  }
  let near = initial
  for (let turn = 0; turn < 16; turn++) {
    const player = sides[index], rival = sides[1 - index]
    if (turn || startTurn) {
      if ((turn || drawOnStart) && !player.skipDraw && player.deck-- <= 0) return result(1 - index, 'deck', turn)
      player.skipDraw = false
      player.cap = Math.min(7, player.cap + 1)
      player.energy = player.cap
      player.playCost = player.attackCost = player.enterCost = 1
      for (const move of player.moves) move.free = false
      for (const unit of player.units) {
        if (!unit.undeployed && unit.health <= 0 && --unit.sleep <= 0) wake(unit)
        unit.remaining = unit.swings
      }
    }
    if (index === 0) useKnownMove(player, rival)
    if (rival.health <= 0) return result(index, 'damage', turn)
    const entering = player.units.filter(unit => unit.undeployed).sort((a, b) => b.wakePower - a.wakePower)[0]
    if (entering && player.energy >= player.enterCost) {
      player.energy -= player.enterCost
      entering.undeployed = false
      wake(entering)
      entering.remaining = 0
    }
    const attackers = player.units.filter(unit => unit.health > 0 && !unit.stun && unit.remaining > 0).sort((a, b) => b.power - a.power)
    for (const attacker of attackers) {
      for (let attack = 0; attack < attacker.remaining && attacker.health > 0 && attacker.power > 0; attack++) {
        const attackWaiver = attacker.block ? attacker.nunchucks : undefined
        const cost = attackWaiver ? 0 : player.attackCost
        if (player.energy < cost) break
        const guards = rival.units.filter(unit => unit.health > 0 && unit.taunt)
        const target = guards.length ? (guardFor(guards, attacker.power)) :
          rival.units.find(unit => unit.lane === attacker.lane && unit.health > 0 && !unit.evade)
        const damage = attacker.infiniteAttack ? Infinity : attacker.power * (index === 0 ? 1 : pressure)
        const counter = !target || attacker.prudent || target.stun ? 0 : target.infiniteAttack ? Infinity : target.power
        if (target && cappedDamage(attacker, counter) >= attacker.health &&
            cappedDamage(target, damage) < target.health && !attacker.block) break
        player.energy -= cost
        if (attackWaiver !== 'enhanced') player.attackCost = Math.max(1, player.attackCost * 2)
        if (!target) {
          rival.health = damage === Infinity ? 0 : rival.health - damage
          if (rival.health <= 0) return result(index, 'damage', turn)
        } else {
          hit(target, damage)
          if (counter > 0) hit(attacker, counter)
        }
      }
    }
    for (const side of sides) for (const unit of side.units) if (unit.stun > 0) unit.stun--
    if (turn === 3) near = value(sides[0], sides[1])
    if (player.extra > 0) player.extra--
    else index = 1 - index
  }
  return { value: .30 * initial + .48 * near + .22 * value(sides[0], sides[1]), turns: 16 }
}

function guardFor(guards: Combatant[], damage: number) {
  // A guarded attack may choose a different target in the real match.
  return guards.reduce((worst, unit) => Math.min(unit.health, cappedDamage(unit, damage)) + unit.power >
    Math.min(worst.health, cappedDamage(worst, damage)) + worst.power ? unit : worst)
}

export function forecastPosition(state: GameState, catalog: Catalog, viewer: PlayerId): PositionForecast {
  if (state.phase === 'ended') return { chance: state.winner === null ? 50 : state.winner === viewer ? 100 : 0,
    reasons: ['对局已结束'] }
  const own = knownSide(state, catalog, viewer, viewer)
  const foe = knownSide(state, catalog, viewer, other(viewer))
  const starting = (state.pendingTurnStart?.playerId ?? state.active) === viewer ? 0 : 1
  const startTurn = Boolean(state.opening) || state.phase === 'setup' || !!state.pendingTurnStart
  const drawOnStart = (state.pendingTurnStart?.turn ?? 0) > 1
  const withoutMoves = { ...own, moves: [] }
  const unassisted = [.8, 1, 1.25].map(pressure => projectLine(withoutMoves, foe, starting, pressure, startTurn, drawOnStart))
  const lines = own.moves.length ? [.8, 1, 1.25].map((pressure, index) => {
    const assisted = projectLine(own, foe, starting, pressure, startTurn, drawOnStart)
    return assisted.value > unassisted[index].value ? assisted : unassisted[index]
  }) : unassisted
  const nominal = lines[1]
  const score = (lines[0].value + nominal.value * 2 + lines[2].value) / 4 - Math.min(5, foe.hand) * .55
  const chance = Math.max(5, Math.min(95, Math.round(100 / (1 + Math.exp(-score / 25)))))
  const reasons: string[] = []
  if (nominal.reason === 'deck') reasons.push(nominal.won ? '对手预计先遇到空牌堆抽牌' : '己方预计先遇到空牌堆抽牌')
  else if (nominal.reason === 'damage') reasons.push(nominal.won ? '当前攻防存在取胜路线' : '当前攻防有被击败的风险')
  const waking = own.units.filter(unit => !unit.undeployed && unit.health <= 0 && unit.sleep <= 1).length
  if (waking) reasons.push('己方下次回合预计唤醒 ' + waking + ' 名随从')
  if (own.moves.length && nominal.value > unassisted[1].value + 2) {
    reasons.push('己方手牌改善了预测局势')
  }
  return { chance, reasons }
}

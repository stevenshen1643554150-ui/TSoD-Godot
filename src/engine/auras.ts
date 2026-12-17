import type { PlayerId } from './events'
import { attackOf, cipherLife, commands, effectiveBurdenCost, isLiving, isSilenced, lanes, maxHealthOf, originalHealthOf, roundNumber, unitAt, type Catalog, type GameState, type Player, type Unit, type UnitDefinition } from './model'
import { inactiveSkills, vivianeSilences } from './avalonEffects'
import { alliedPlayers, halfOf, opponentOf, scopedEffectState, unitAtSeat } from './teamBattle'

export function auraOf(catalog: Catalog, unit: Unit | undefined): UnitDefinition['aura'] {
  return isLiving(unit) && !isSilenced(unit) ? catalog.units[unit.definitionId]?.aura : undefined
}

export function auraSources(player: Player, catalog: Catalog, aura: NonNullable<UnitDefinition['aura']>) {
  return player.units.filter(unit => auraOf(catalog, unit) === aura)
}

export const guardsLowHealth = (player: Player, catalog: Catalog, unit: Unit | undefined) =>
  player.health <= 20 && auraOf(catalog, unit) === 'guardLowHealth'

export function preventsPlayBurden(player: Player, catalog: Catalog) {
  return player.burden.PLAY_CARD > 0 && auraSources(player, catalog, 'freezePlayBurden').length > 0
}

export function preventsSwapBurden(player: Player, catalog: Catalog) {
  return player.burden.SWAP > 0 && !!player.image && !!catalog.cards[player.image.card.definitionId]?.freezeSwapBurden
}

export function cardDamageBonus(state: GameState, playerId: PlayerId, catalog: Catalog) {
  const player = scopedEffectState(state, playerId, playerId).players[playerId]
  return (player.cardDamageBonus ?? 0) + 2 * auraSources(player, catalog, 'extraCardDamage').length +
    (!player.cardsUsedThisTurn ? 4 * auraSources(player, catalog, 'firstCardDamage').length : 0)
}

export function currentAttack(state: Pick<GameState, 'turn'>, player: Player, unit: Unit, catalog: Catalog) {
  if (unit.infiniteAttack) return attackOf(unit)
  const attack = auraOf(catalog, unit) === 'burdenAttack'
    ? commands.reduce((sum, command) => sum + effectiveBurdenCost(state, player, command), 0) : attackOf(unit)
  const warrenBonus = isLiving(unit) && auraSources(player, catalog, 'warrenNeighbors').length &&
    auraSources(player, catalog, 'phantomDebt').some(warren => Math.abs(lanes.indexOf(warren.lane) - lanes.indexOf(unit.lane)) === 1) ? 3 : 0
  const plugin = unit.plugin
  const blade = plugin?.card.definitionId === 'wulin-7.1' || plugin?.card.definitionId === 'wulin-7.2' ? plugin.durability ?? 0 : 0
  const holySword = plugin?.card.definitionId === 'knights-11.1' ? 2 : 0
  const total = attack + warrenBonus + (player.image ? catalog.cards[player.image.card.definitionId]?.allyAttackBonus ?? 0 : 0) +
    loyaltyBonus(player, unit, catalog) + blade + holySword
  return plugin?.card.definitionId === 'wulin-16' ? Math.min(3, total) : total
}

export function isAttackBelowRound(state: Pick<GameState, 'round' | 'turn'>, player: Player, unit: Unit, catalog: Catalog) {
  return currentAttack(state, player, unit, catalog) < roundNumber(state)
}

export function healthAura(state: GameState, catalog: Catalog, owner: PlayerId, unit: Unit) {
  if (unit.status !== 'ALIVE' || unit.infiniteHealth) return 0
  const rival = scopedEffectState(state, owner, unit.id).players[opponentOf(state, owner, unit.id)]
  const opposed = unitAt(rival, unit.lane)
  const player = state.players[owner]
  const evelyn = auraOf(catalog, opposed) === 'phantomDebt' ? -3 * auraSources(rival, catalog, 'evelynSupport').length : 0
  const morgana = auraOf(catalog, unit) === 'morganaCiphers' ? alliedPlayers(state, owner).reduce((sum, p) => sum + cipherLife(p, catalog), 0) : 0
  const armor = unit.plugin?.card.definitionId === 'wulin-7.2' ? unit.plugin.durability ?? 0 : 0
  const holySword = unit.plugin?.card.definitionId === 'knights-11.1' ? 2 : 0
  return evelyn + morgana + loyaltyBonus(state.players[halfOf(state, owner, unit.id)], unit, catalog) + armor + holySword
}

export function morganaArrivalAura(state: GameState, catalog: Catalog, owner: PlayerId, unit: Unit) {
  const enemy = scopedEffectState(state, owner, unit.id).players[opponentOf(state, owner, unit.id)]
  const opponent = state.fullField ? unitAtSeat(state, enemy.id, unit.lane) : unitAt(enemy, unit.lane)
  const projected: Unit = { ...unit, status: 'ALIVE', currentHealth: 1,
    silencedByViviane: vivianeSilences(enemy, unit, state) || undefined,
    silencedByPlugin: (isLiving(opponent) && opponent.plugin?.card.definitionId === 'wulin-4.1') || undefined }
  return healthAura(state, catalog, owner, projected)
}

export function morganaCanWake(state: GameState, catalog: Catalog, owner: PlayerId, unit: Unit) {
  return alliedPlayers(state, owner).some(p => cipherLife(p, catalog) > 0) &&
    originalHealthOf(unit) + morganaArrivalAura(state, catalog, owner, unit) > 0
}

export const hasLoyalty = (player: Player, unit: Unit, catalog: Catalog) =>
  unit.status === 'ALIVE' && player.image?.card.definitionId === 'avalon-16' && inactiveSkills(unit, catalog)

const loyaltyBonus = (player: Player, unit: Unit, catalog: Catalog) => hasLoyalty(player, unit, catalog) ? 2 : 0

export function hasFrenzy(state: GameState, catalog: Catalog, owner: PlayerId, unit: Unit) {
  if (unit.frenzy || unit.plugin?.card.definitionId === 'wulin-14.1') return true
  if (auraOf(catalog, unit) !== 'isolatedFrenzy') return false
  const index = lanes.indexOf(unit.lane)
  const seat = halfOf(state, owner, unit.id)
  return ![lanes[index - 1], lanes[index + 1]].some(lane => lane && isLiving(unitAtSeat(state, seat, lane)))
}

export function currentAttackLimit(state: GameState, catalog: Catalog, owner: PlayerId, unit: Unit) {
  const extra = unit.extraAttacks?.turn === state.turn ? unit.extraAttacks.count : 0
  return (hasFrenzy(state, catalog, owner, unit) ? 2 : 1) + extra
}

export function unitKeyword(state: GameState, catalog: Catalog, owner: PlayerId, unit: Unit,
  keyword: 'taunt' | 'cunning' | 'cardImmune' | 'tough' | 'evade' | 'prudent' | 'sweep' | 'keen') {
  if (unit[keyword]) return true
  if (!isLiving(unit)) return false
  const ownAura = auraOf(catalog, unit)
  // Scope lookups create proxy players in half-field matches. Most keyword
  // checks need only the minion itself.
  const royal = () => scopedEffectState(state, owner, unit.id).players[owner]
  const evelyn = unit.definitionId === 'capital-yilishabai' && auraSources(royal(), catalog, 'evelynSupport').length > 0
  const elizabeth = unit.definitionId === 'capital-yifulin' && auraSources(royal(), catalog, 'warrenNeighbors').length > 0
  const plugin = unit.plugin?.card.definitionId
  switch (keyword) {
    case 'prudent': return elizabeth || plugin === 'wulin-14' || plugin === 'wulin-14.1' ||
      unit.pellinoreKeywords?.turn === state.turn && unit.pellinoreKeywords.prudent
    case 'sweep': return plugin === 'wulin-16' || plugin === 'wulin-16.1' || unit.pellinoreKeywords?.turn === state.turn && unit.pellinoreKeywords.sweep
    case 'keen': return !!plugin && ownAura === 'pietroPlugins'
    case 'evade': return evelyn || state.timedEffects?.some(effect => effect.kind === 'evade' && effect.targetId === unit.id) || ownAura === 'alliedEvade' &&
      (state.fullField ? alliedPlayers(state, owner) : [royal()]).some(p => p.units.some(ally => ally !== unit && isLiving(ally)))
    case 'taunt': return ownAura === 'taunt' || ownAura === 'tauntCunning'
    case 'cunning': return elizabeth || ownAura === 'tauntCunning'
    case 'cardImmune':
      return plugin === 'knights-11.1' || evelyn || owner !== state.active &&
        auraSources(royal(), catalog, 'offTurnImmunity').some(source => source !== unit)
    case 'tough':
      return auraSources(royal(), catalog, 'attackTough').length > 0 &&
        state.eventStack.some(id => state.history.some(item => item.id === id && item.type === 'ATTACK' && item.sourceId === unit.id))
  }
}

export function hasActiveCunning(state: GameState, catalog: Catalog, owner: PlayerId, unit: Unit) {
  return isLiving(unit) && unit.currentHealth >= maxHealthOf(unit) && unitKeyword(state, catalog, owner, unit, 'cunning')
}

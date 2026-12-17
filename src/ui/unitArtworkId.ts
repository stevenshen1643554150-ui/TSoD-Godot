import { isAttackBelowRound } from '../engine/auras'
import { remielDeathSleepChange } from '../engine/godsEffects'
import { isLiving, isSilenced, originalHealthOf, type Catalog, type GameState, type Unit } from '../engine/model'

export function showsMerlinAltArt(unit: Unit, qualifyingTurn: number | undefined, turn: number) {
  return unit.definitionId === 'avalon-merlin' && qualifyingTurn === turn && isLiving(unit) && !isSilenced(unit) &&
    !!unit.marks && unit.marks.count < (unit.marks.limit ?? Infinity)
}

export function unitArtworkId(unit: Unit, battle?: { state: Pick<GameState, 'players' | 'round' | 'turn'>; catalog: Catalog }) {
  if (unit.definitionId === 'avalon-merlin' && battle) {
    const owner = Object.values(battle.state.players).find(player => player.units.some(entry => entry.id === unit.id))
    if (showsMerlinAltArt(unit, owner?.avalonOrKnightsPlayedTurn, battle.state.turn)) return 'avalon-merlin-art-2'
  }
  if (unit.definitionId === 'wulin-kamiizumi' && (unit.marks?.count ?? 0) > 3) return 'wulin-kamiizumi-art-2'
  if (unit.definitionId === 'constellations-sheshouzuo') {
    if (unit.sagittariusArtUnlocked) return 'constellations-sheshouzuo-art-3'
    if ((unit.marks?.count ?? 0) >= 4) return 'constellations-sheshouzuo-art-2'
  }
  if (unit.definitionId === 'constellations-tianchengzuo' && battle) {
    const owner = Object.values(battle.state.players).find(player => player.units.some(entry => entry.id === unit.id))
    if (owner?.cardsUsedThisTurn) return 'constellations-tianchengzuo-art-2'
  }
  if (unit.definitionId === 'constellations-chunvzuo') {
    const marks = unit.marks?.count ?? 0
    if (unit.virgoFinisherArt || marks >= 30) return unit.block ? 'constellations-chunvzuo-art-4' : 'constellations-chunvzuo-art-5'
    if (marks >= 6) return unit.block ? 'constellations-chunvzuo-art-2' : 'constellations-chunvzuo-art-3'
  }
  if (unit.definitionId === 'gods-shaliye' && !unit.marks) return 'gods-shaliye-art-2'
  if (unit.definitionId === 'gods-leimier' && battle && !isSilenced(unit)) {
    const { added, removed } = remielDeathSleepChange(battle.state, unit)
    if (removed >= unit.baseSleep + added) return 'gods-leimier-art-2'
  }
  if (unit.definitionId === 'gods-jiabailie' && battle) {
    const { state, catalog } = battle
    const player = Object.values(state.players).find(player => player.units.some(entry => entry.id === unit.id))
    return player && isAttackBelowRound(state, player, unit, catalog) ? 'gods-jiabailie-art-2' : unit.definitionId
  }
  if (unit.definitionId === 'gods-mijiale') {
    const stage = Math.min(4, Math.floor((unit.skillActivations ?? 0) / 3) + 1)
    return stage > 1 ? unit.definitionId + '-art-' + stage : unit.definitionId
  }
  if (unit.definitionId !== 'gods-2.1') return unit.definitionId
  const health = originalHealthOf(unit)
  if (health >= 20) return 'gods-2.1-art-4'
  if (health >= 15) return 'gods-2.1-art-3'
  if (health >= 10) return 'gods-2.1-art-2'
  return unit.definitionId
}

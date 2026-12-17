import type { CardDefinition, Effect, UnitDefinition } from './model'

export function growsWhenHealed(unit?: UnitDefinition) {
  return !!unit?.skills.passive?.some(trigger =>
    trigger.event === 'HEAL' && !trigger.forPlayerOnly && (trigger.selfTarget || trigger.godsGate === 'selfHeal') &&
    trigger.targetScope !== 'opponent' && trigger.effect.handler === 'modifyStats' &&
    trigger.effect.target === 'source' && trigger.effect.stats?.permanent &&
    (trigger.effect.stats.attack > 0 || trigger.effect.stats.health > 0))
}

type Support = { healing: number; field: number }

function addSupport(effect: Effect, target: CardDefinition['targetRules'], support: Support) {
  const allyUnit = target !== 'none' && target.side !== 'enemy' && target.kind !== 'player' &&
    target.unitState !== 'dormant'
  const enemyUnit = target !== 'none' && target.side !== 'ally' && target.kind !== 'player' &&
    target.unitState !== 'dormant'
  if (effect.handler === 'healAllies' || effect.handler === 'premeditation') support.healing += 2
  if (allyUnit && effect.target === 'selected') {
    if (effect.handler === 'heal' || effect.gods === 'relief' || effect.rule === 'grail') support.healing += 2
    if (effect.gods === 'scheduleRelief') support.healing += 3
  }
  if (effect.handler === 'allCharacterDamage' || effect.star === 'meteorShower') support.field += 3
  if (effect.handler === 'lowestEnemyDamage') support.field += 2
  if (enemyUnit && effect.target === 'selected' && (effect.handler === 'damage' || effect.handler === 'playerCardDamage' ||
    effect.star === 'meteorRoll' || effect.star === 'ember' || effect.potato === 'backlash')) support.field += 2
  if (effect.followUp) addSupport(effect.followUp, target, support)
}

export function healingGrowthSupport(card: CardDefinition): Support {
  const support: Support = { healing: 0, field: 0 }
  // Inspect resolved effects. A player's own healing does not feed an allied unit's growth trigger.
  const effects = new Set([...card.effects, ...(card.active?.effects ?? []), ...(card.onDraw ?? []),
    ...(card.onViewed ?? []), ...card.triggers.map(trigger => trigger.effect)])
  for (const effect of effects) addSupport(effect, card.targetRules, support)
  return support
}

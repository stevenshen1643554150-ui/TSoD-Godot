import type { CardDefinition, Catalog, Effect, Trigger, UnitDefinition } from '../engine/model'
import type { StarRule } from '../engine/starEffects'
import { derived, legacyCards, legacyUnits } from './legacyCollectionData'

const pack = 'constellations'
const star = (name: StarRule, extra: Partial<Effect> = {}): Effect => ({ handler: 'star', star: name, ...extra })
const trigger = (event: Trigger['event'], stage: 'when' | 'after' | 'post', effect: Effect,
  options: Partial<Trigger> = {}): Trigger => ({ scope: 'owner', ...options, event, stage, effect })
const unitTarget = { side: 'either', kind: 'unit', excludeImmune: true } as const
const select = { target: 'selected' } as const
type UnitRules = Pick<UnitDefinition, 'skills' | 'aura' | 'marks'>
const unitRules: Record<string, UnitRules> = {
  sheshouzuo: { marks: {}, skills: { passive: [trigger('SWAP', 'after', star('sagittarius'), { eligible: 'selfSwapped' })] } },
  mojiezuo: { skills: { passive: [trigger('DEATH', 'after', star('capricorn'), { selfTarget: true })] } },
  shuipingzuo: { marks: {}, skills: { passive: [
    trigger('HEAL', 'when', star('aquariusGain'), { scope: 'any', targetScope: 'owner' }),
    { event: 'RECEIVE_DAMAGE', stage: 'numeric', scope: 'any', targetScope: 'owner', eligible: 'otherAlliedDamage', effect: star('aquariusShield') },
  ] } },
  shizizuo: { aura: 'isolatedFrenzy', skills: { passive: [trigger('ATTACK', 'after', star('leo'), { selfTarget: true })] } },
  jinniuzuo: { skills: { passive: [trigger('SWAP', 'after', star('taurus'), { eligible: 'selfSwapped' })] } },
  baiyangzuo: { skills: { passive: [trigger('PLACE_CIPHER', 'after', { handler: 'modifyStats', target: 'source',
    stats: { attack: 1, health: 1 } })] } },
  shuangzizuo: { skills: { passive: [trigger('DEAL_DAMAGE', 'after', star('gemini'),
    { selfTarget: true, attackDamage: true, positiveValue: true })] } },
  tianchengzuo: { aura: 'firstCardDamage', skills: {} },
  shuangyuzuo: { skills: { passive: [trigger('TURN_END', 'when', star('pisces'))] } },
  chunvzuo: { marks: { limit: 36, onLimit: [star('virgoFinish')] }, skills: { passive: [
    trigger('ROLL_DICE', 'after', star('virgoSix'), { diceFace: 6 }),
  ] } },
  tianxiezuo: { skills: { passive: [trigger('PLAY_CARD', 'when', star('scorpio'),
    { playedType: 'audio', eligible: 'alliedUnitCardOther', perTurn: 1 })] } },
  jvxiezuo: { aura: 'attackAsDice', skills: { passive: [
    trigger('ATTACK', 'when', star('cancer'), { selfTarget: true }),
    trigger('ROLL_DICE', 'after', star('cancerScatter')),
  ] } },
}

type CardRules = Partial<Pick<CardDefinition, 'effects' | 'triggers' | 'targetRules' | 'onDraw' | 'freezeSwapBurden'>>
const blessing = [star('oneSleep'), star('destroyDrawnBlessing'), { handler: 'draw' }]
const cardRules: Record<string, CardRules> = {
  1: { triggers: [trigger('DEATH', 'when', star('execution'), { eligible: 'enemyLivingUnit' })] },
  2: { triggers: [{ event: 'RECEIVE_DAMAGE', stage: 'numeric', scope: 'any', targetScope: 'owner',
    eligible: 'pendingDamage', effect: star('shroud') }] },
  3: { triggers: [trigger('RECEIVE_DAMAGE', 'after', star('butterfly'),
    { scope: 'any', targetScope: 'owner', forPlayerOnly: true, positiveValue: true })] },
  4: { effects: [star('wolf'), star('wolfReward')] },
  5: { triggers: [trigger('DRAW', 'when', star('diana'))] },
  6: { effects: [star('deformRoll', select)], targetRules: unitTarget },
  7: { effects: [star('aurora')], onDraw: [star('aurora')] },
  8: { effects: [star('meteorRoll', select)], targetRules: unitTarget },
  9: { effects: [star('meteorShower')] },
  10: { effects: [star('disaster')] },
  11: { effects: [star('astrology')] },
  12: { effects: [star('penalty')] },
  13: { triggers: [
    trigger('DRAW', 'after', star('starMovement'), { scope: 'any' }),
    trigger('IMAGE_DESTROY', 'when', star('starImpact'), { selfTarget: true }),
  ] },
  14: { triggers: [trigger('ROLL_DICE', 'after', star('guardian'))] },
  15: { effects: [star('starlight')] },
  16: { effects: [star('ember', select)], targetRules: unitTarget },
  17: { effects: [star('wish')] },
  '17.1': { effects: blessing, onDraw: blessing },
  18: { freezeSwapBurden: true },
  20: { effects: [{ handler: 'modifyStats', ...select, stats: { attack: 2, health: 4 } }], targetRules: unitTarget },
}

export const constellationsUnits: readonly UnitDefinition[] = legacyUnits.filter(unit => unit.pack === pack).map(unit => ({
  id: pack + '-' + unit.tag, pack, name: unit.name, description: unit.description,
  baseAttack: unit.stats.attack, baseMaxHealth: unit.stats.health, baseSleep: unit.stats.sleep,
  appearance: 'violet', ...unitRules[unit.tag],
}))
export const constellationsCards: readonly CardDefinition[] = [...legacyCards, ...derived].filter(card => card.pack === pack).map(card => ({
  id: pack + '-' + card.number, pack, name: card.name, description: card.description, type: card.kind as CardDefinition['type'],
  durability: 'durability' in card ? card.durability : undefined,
  derivedOnly: card.number === '17.1' || card.number === '20',
  manualCipher: card.kind === 'cipher', effects: [], targetRules: 'none', triggers: [], ...cardRules[card.number],
}))
export const constellationsCatalog: Catalog = {
  units: Object.fromEntries(constellationsUnits.map(unit => [unit.id, unit])),
  cards: Object.fromEntries(constellationsCards.map(card => [card.id, card])),
}

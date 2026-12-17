import { pluginTargetRules, type CardDefinition, type Catalog, type Effect, type Trigger, type UnitDefinition } from '../engine/model'
import type { PotatoRule } from '../engine/potatoEffects'
import { derived, legacyCards, legacyUnits } from './legacyCollectionData'

const pack = 'potato'
const potato = (rule: PotatoRule, target?: Effect['target']): Effect => ({ handler: 'potato', potato: rule, target })
const trigger = (event: Trigger['event'], stage: 'when' | 'after' | 'post', effect: Effect,
  options: Partial<Trigger> = {}): Trigger => ({ scope: 'owner', ...options, event, stage, effect })
const unitTarget = (side: 'ally' | 'enemy' | 'either') => ({ side, kind: 'unit', excludeImmune: true } as const)
const selected = (rule: PotatoRule) => potato(rule, 'selected')
const units: Record<string, Pick<UnitDefinition, 'skills' | 'aura' | 'marks'>> = {
  fengxingzhe: { aura: 'deathSkillRepeat', skills: {} },
  bingfengleisai: { aura: 'heavyStrike', skills: {} },
  yuansushi: { skills: { passive: [trigger('PLAY_CARD', 'when', potato('elementalist'), { playedType: 'audio', perTurn: 1 })] } },
  xiehunsan: { skills: { passive: [
    trigger('PLAY_CARD', 'when', potato('edgeAttack'), { eligible: 'edgeCard' }),
    trigger('ATTACK', 'after', potato('soulAfterAttack'), { selfTarget: true }),
  ] } },
  maidezhanshi: { aura: 'guardLowHealth', skills: {} },
  huoyanxingzhe: { skills: { passive: [
    trigger('TURN_END', 'when', potato('firewalker')),
    trigger('WAKE', 'after', potato('firewalker'), { selfTarget: true }),
    trigger('DEATH', 'after', potato('firewalker'), { selfTarget: true }),
  ] } },
  tudouqinwang: { skills: { passive: [trigger('TURN_END', 'when', potato('prince'), { eligible: 'selfAttacked' })] } },
  tameila: { marks: { limit: 4, onLimit: [potato('tamelaBurst')] }, skills: { passive: [
    trigger('DRAW', 'after', { handler: 'addMarks', target: 'source', amount: 1 }),
  ] } },
  kuleipa: { aura: 'extraCardDamage', skills: {} },
  qianxingbaotu: { aura: 'alliedEvade', skills: { passive: [
    trigger('DEATH', 'after', potato('powderOne'), { eligible: 'otherAlliedDeparture' }),
    trigger('LEAVE', 'after', potato('powderOne'), { eligible: 'otherAlliedDeparture' }),
  ] } },
  heijieke: { skills: { passive: [trigger('ATTACK', 'after', potato('jackDiscard'), {
    selfTarget: true, perTurn: 1, eligible: 'nonemptyDeck',
  })] } },
  xieyunjuan: { skills: { passive: [trigger('DEATH', 'after', potato('cloudBuff'), { selfTarget: true })] } },
  songzangzhe: { skills: { passive: [
    trigger('ENTER', 'after', potato('undertakerEnter')),
    trigger('WAKE', 'when', potato('undertakerWake'), { dormantSource: 'selfWake' }),
  ] } },
}

type CardRules = Partial<Pick<CardDefinition, 'effects' | 'triggers' | 'targetRules' | 'onDraw' | 'allyAttackBonus'>>
const powder = [{ handler: 'damage', target: 'self', amount: 3 }, potato('burnPowder'), { handler: 'draw' }] satisfies Effect[]
const cards: Record<string, CardRules> = {
  1: { effects: [potato('war')] },
  2: { triggers: [
    trigger('IMAGE_DECAY', 'after', potato('recycleOne'), { selfTarget: true, positiveValue: true }),
    trigger('IMAGE_DESTROY', 'after', potato('salvageTop'), { selfTarget: true }),
  ] },
  3: { effects: [selected('shield'), selected('oppositeAttack')], targetRules: unitTarget('either') },
  4: { effects: [potato('powderTwo')] },
  5: { effects: [potato('recycleThree')] },
  6: { effects: [potato('returnHand')] },
  7: { allyAttackBonus: 2 },
  8: { effects: [selected('lastStand')], targetRules: unitTarget('ally') },
  9: { effects: [selected('reap')], targetRules: unitTarget('ally') },
  10: { effects: [potato('stealTop')] },
  11: { effects: [potato('portals')] },
  12: { effects: [potato('shatterImages'), { handler: 'draw' }] },
  13: { effects: [{ handler: 'damage', target: 'self', amount: 4 }, potato('setCipher'), potato('setCipher')] },
  14: { effects: [potato('bringPowderToTop'), { handler: 'skipTurnDraw', target: 'opponent' }] },
  15: { effects: [potato('drawBoth')] },
  16: { effects: [potato('makePhantom')] },
  17: { effects: [selected('backlash')], targetRules: unitTarget('enemy') },
  18: { targetRules: pluginTargetRules },
  20: { effects: powder, onDraw: powder },
}
export const potatoCatalog: Catalog = {
  units: Object.fromEntries(legacyUnits.filter(unit => unit.pack === pack).map(unit => [pack + '-' + unit.tag, {
    id: pack + '-' + unit.tag, pack, name: unit.name, description: unit.description,
    baseAttack: unit.stats.attack, baseMaxHealth: unit.stats.health, baseSleep: unit.stats.sleep,
    appearance: 'jade', ...units[unit.tag],
  }])),
  cards: Object.fromEntries([...legacyCards, ...derived].filter(card => card.pack === pack && Object.hasOwn(cards, card.number))
    .map(card => [pack + '-' + card.number, {
      id: pack + '-' + card.number, pack, name: card.name, description: card.description,
      type: card.kind as CardDefinition['type'], durability: 'durability' in card ? card.durability : undefined,
      derivedOnly: card.number === '20', effects: [], targetRules: 'none', triggers: [], ...cards[card.number],
    }])),
}


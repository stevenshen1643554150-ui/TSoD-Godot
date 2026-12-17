import type { KnightRule } from '../engine/knightEffects'
import { pluginTargetRules, type CardDefinition, type Catalog, type Effect, type Trigger, type UnitDefinition } from '../engine/model'
import { derived, legacyCards, legacyUnits } from './legacyCollectionData'

const pack = 'knights'
const knight = (rule: KnightRule, options: Omit<Effect, 'handler' | 'rule'> = {}): Effect =>
  ({ handler: 'knight', rule, ...options })
const reaction = (event: Trigger['event'], stage: 'when' | 'after' | 'post', effect: Effect,
  options: Partial<Trigger> = {}): Trigger => ({ scope: 'owner', ...options, event, stage, effect })
const unitTarget = { side: 'either', kind: 'unit', excludeImmune: true } as const
const target = { target: 'selected' } as const
const randomStats = (attack: number, health: number) => knight('randomAllyStats', { stats: { attack, health } })

const skill: Record<string, Pick<UnitDefinition, 'skills' | 'aura' | 'discardAudioThreshold'>> = {
  kai: { skills: { passive: [reaction('ENTER', 'after', knight('kai'), { selfTarget: true }),
    reaction('WAKE', 'after', knight('kai'), { selfTarget: true })] } },
  lanmaluoke: { skills: { passive: [reaction('RECEIVE_DAMAGE', 'after', knight('cleanseHighestOther'),
    { scope: 'any', positiveValue: true, targetScope: 'owner', eligible: 'selfDamaged' })] } },
  lansiluote: { skills: { passive: [reaction('ATTACK', 'after', { handler: 'gainEnergy', amount: 1 })] } },
  jialahade: { skills: { passive: [reaction('ATTACK', 'when', knight('galahad'), { scope: 'any', eligible: 'opposingAttack' })] } },
  telisitan: { skills: { passive: [reaction('RECEIVE_DAMAGE', 'after', knight('comboAttack'),
    { attackDamage: true, eligible: 'attackKill' })] } },
  gaowen: { skills: {}, aura: 'attackTough' },
  jialeisi: { skills: { passive: [reaction('DEATH', 'after', knight('shrapnel'), { selfTarget: true })] } },
  dagenite: { skills: { passive: [reaction('ATTACK', 'after', knight('discardDeckTop'), { selfTarget: true }),
    reaction('DISCARD', 'after', randomStats(0, 2), { eligible: 'explicitDiscard' })] } },
  beideweier: { skills: { passive: [reaction('RECEIVE_DAMAGE', 'when', knight('bedivere'),
    { scope: 'any', targetScope: 'owner', eligible: 'otherAlliedDamage' })] } },
  paxiweier: { skills: {}, aura: 'offTurnImmunity' },
  jiahelisi: { skills: { passive: [reaction('PLAY_CARD', 'when', knight('gaheris'), { derivedPlay: true })] } },
  jielante: { skills: {}, aura: 'attackStunned' },
  baosi: { skills: {}, aura: 'tauntCunning' },
  modeleide: { discardAudioThreshold: 20, skills: { passive: [reaction('DEATH', 'after', knight('mordred'), { selfTarget: true })] } },
  aikete: { skills: {}, aura: 'healthyOwnerAttackBan' },
  yase: { skills: { passive: [reaction('DRAW', 'when', knight('arthurSkipDraw')),
    reaction('PLAY_CARD', 'after', knight('arthurGainCard'))] }, aura: 'freezePlayBurden' },
}

export const knightsUnits: readonly UnitDefinition[] = legacyUnits.filter(unit => unit.pack === pack).map(unit => ({
  id: pack + '-' + unit.tag, pack, name: unit.name, description: unit.description,
  baseAttack: unit.stats.attack, baseMaxHealth: unit.stats.health, baseSleep: unit.stats.sleep,
  appearance: 'ember',
  ...skill[unit.tag],
}))

type CardRules = Pick<CardDefinition, 'effects'> & Partial<Pick<CardDefinition, 'targetRules' | 'triggers' | 'discardUsedAudio'>>
const cards: Record<string, CardRules> = {
  '1': { effects: [{ handler: 'atOwnTurnEnd', followUp: knight('cityBuild') }] },
  '2': { effects: [{ handler: 'modifyStats', ...target, stats: { attack: 1, health: 2 } }, { handler: 'draw' }], targetRules: unitTarget },
  '3': { effects: [knight('thrownSword')] },
  '4': { effects: [{ handler: 'destroyUnit', ...target }, knight('discardRandomHand')], targetRules: unitTarget },
  '5': { effects: [knight('grail', target)], targetRules: { ...unitTarget, kind: 'character' } },
  '6': { effects: [knight('temple')] },
  '7': { effects: [knight('sealCity')] },
  '8': { effects: [], triggers: (['ATTACK', 'SWAP'] as const).map(event =>
    reaction(event, 'when', knight('royalPresence'), { scope: 'any' })) },
  '9': { effects: [knight('retreatAll')] },
  '10': { effects: [knight('lakeTrip')] },
  '11': { effects: [], triggers: [
    reaction('IMAGE_DECAY', 'when', randomStats(1, 1), { selfTarget: true }),
    reaction('IMAGE_DESTROY', 'after', knight('grantSword'), { selfTarget: true }),
  ] },
  '11.1': { effects: [], targetRules: pluginTargetRules },
  '12': { effects: [knight('lakeLady')] },
  '13': { effects: [knight('defenses')] },
  '14': { effects: [knight('infiltrate')] },
  '15': { effects: [knight('discardDeckTop'), knight('assault', target)], targetRules: unitTarget },
  '16': { effects: [{ handler: 'gainEnergy', amount: 1 }, knight('fortify')] },
  '17': { effects: [], discardUsedAudio: true, triggers: [reaction('PLAY_CARD', 'after', knight('ancestralEcho'), { playedType: 'audio' })] },
  '18': { effects: [{ handler: 'leave', ...target }, knight('legacyWake')], targetRules: { ...unitTarget, side: 'ally' } },
}

export const knightsCards: readonly CardDefinition[] = [...legacyCards, ...derived]
  .filter(card => card.pack === pack)
  .map(card => ({
    id: pack + '-' + card.number, pack, name: card.name, description: card.description, type: card.kind as CardDefinition['type'],
    durability: 'durability' in card ? card.durability : undefined, derivedOnly: card.number === '11.1',
    targetRules: 'none', triggers: [], ...cards[card.number],
  }))

export const knightsCatalog: Catalog = {
  units: Object.fromEntries(knightsUnits.map(unit => [unit.id, unit])),
  cards: Object.fromEntries(knightsCards.map(card => [card.id, card])),
}

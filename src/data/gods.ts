import type { Catalog, CardDefinition, Effect, Trigger, UnitDefinition } from '../engine/model'
import type { GodsRule } from '../engine/godsEffects'
import { derived, legacyCards, legacyUnits } from './legacyCollectionData'

const pack = 'gods'
const god = (gods: GodsRule, target?: Effect['target']): Effect => ({ handler: 'gods', gods, target })
const mark = { handler: 'addMarks', amount: 1, target: 'source' } satisfies Effect
const tr = (event: Trigger['event'], stage: 'when' | 'after' | 'post', effect: Effect, opts: Partial<Trigger> = {}): Trigger =>
  ({ scope: 'owner', ...opts, event, stage, effect })
const unit = { side: 'either', kind: 'unit', excludeImmune: true } as const
const marks = (limit: number, rule: GodsRule) => ({ limit, onLimit: [god(rule)] })

type UnitRules = Pick<UnitDefinition, 'marks' | 'skills' | 'aura' | 'trackSkillActivations'>
const unitRules: Record<string, UnitRules> = {
  luxifa: { marks: { ...marks(4, 'transformLucifer'), retryWhenEligible: true },
    skills: { passive: [tr('DEATH', 'after', mark, { scope: 'opponent' })] } },
  liweitan: { marks: marks(5, 'leviathanBurst'), skills: { passive: [
    tr('PLAY_CARD', 'after', god('leviathanClaim'), { godsGate: 'selfTargetedPlay' }),
  ] } },
  samaier: { skills: { passive: [tr('HEAL', 'when', god('overheal'), { scope: 'any', targetScope: 'owner', godsGate: 'overheal' })] } },
  beierfenge: { skills: { passive: [tr('PLAY_CARD', 'when', god('stunTarget'), { playedType: 'audio', godsGate: 'enemyUnit' })] } },
  mamen: { skills: { active: { cost: 0, perTurn: 1, effects: [{ handler: 'damage', amount: 4 }, god('bottle')] } } },
  biexibu: { skills: { passive: [tr('ATTACK', 'after', god('gluttony'), { selfTarget: true, godsGate: 'attackMissedKill' })] } },
  asimode: { aura: 'taunt', skills: { passive: [tr('DEATH', 'after', god('betrayal'), { selfTarget: true, godsGate: 'enemyTurn' })] } },
  mijiale: { trackSkillActivations: true, skills: { passive: [tr('HEAL', 'after', { handler: 'modifyStats', target: 'source',
    stats: { attack: 1, health: 1, permanent: true } }, { scope: 'any', godsGate: 'selfHeal' })] } },
  jiabailie: { skills: { active: { cost: 0, perGame: 2, attackBelowRound: true, useRequiresEnemy: true, effects: [god('smiteEnemies')] } } },
  wulie: { skills: { passive: [tr('DEATH', 'after', god('reduceOwnSleep'), { selfTarget: true })] } },
  lafeier: { skills: { passive: [tr('TURN_END', 'after', god('healingRain'))] } },
  laguier: { skills: { passive: [tr('DEATH', 'after', god('wakeShortest'), { selfTarget: true })] } },
  shaliye: { marks: marks(6, 'eyes'), skills: { passive: [
    tr('RECEIVE_DAMAGE', 'after', mark, { scope: 'any', forPlayerOnly: true, positiveValue: true, godsGate: 'shaliyeMark' }),
  ] } },
  leimier: { marks: {}, skills: { passive: [
    tr('WAKE', 'when', god('remielWake'), { scope: 'any', dormantSource: true }),
    tr('DEATH', 'after', god('remielDeath'), { selfTarget: true }),
  ] } },
}
const forms = {
  '1.1': { marks: marks(1, 'luciferStrike'), skills: { passive: [tr('DEATH', 'after', mark, { scope: 'opponent' })] } },
  '2.1': { aura: 'retainHealthRecord', skills: { passive: [tr('TURN_START', 'when', god('leviathanRelease'))] } },
} satisfies Record<string, UnitRules>

type CardRules = Partial<Pick<CardDefinition, 'effects' | 'triggers' | 'targetRules'>>
const cards: Record<string, CardRules> = {
  1: { effects: [god('scheduleRelief', 'selected'), god('relief', 'selected')], targetRules: unit },
  2: { effects: [god('sin')] },
  3: { triggers: [tr('TURN_END', 'when', god('seal'))] },
  4: { triggers: [{ scope: 'opponent', event: 'SPEND_ENERGY', stage: 'numeric', godsGate: 'energyTwo', effect: god('doubleCost') }] },
  5: { effects: [god('descend', 'selected')], targetRules: { ...unit, unitState: 'dormant', maxSleep: 2 } },
  6: { effects: [god('armageddon')] },
  7: { effects: [god('divineWill')] },
  8: { effects: [god('manna')] },
  9: { effects: [god('eden', 'selected')], targetRules: unit },
  10: { triggers: [tr('PLAY_CARD', 'after', god('forbiddenFruit'), { scope: 'opponent', godsGate: 'enemyCharacter' })] },
  11: { triggers: [tr('PLAY_CARD', 'when', god('baptism'), { scope: 'opponent', godsGate: 'moreCiphers' })] },
  12: { triggers: [tr('ATTACK', 'when', god('protection'), { scope: 'opponent', targetScope: 'owner', godsGate: 'attackPending' })] },
  13: { triggers: [tr('SPEND_ENERGY', 'after', god('flamingSword'), { scope: 'opponent', positiveValue: true, godsGate: 'health15' })] },
  14: { effects: [god('arbitration')] },
  15: { effects: [god('brand', 'selected'), { handler: 'draw' }], targetRules: { ...unit, requiresMarkCounter: true } },
  16: { effects: [god('divineGaze', 'selected')], targetRules: unit },
  17: { triggers: [tr('RECEIVE_DAMAGE', 'when', god('tithe'), { scope: 'any', forPlayerOnly: true, godsGate: 'imageDamage' })] },
  18: { triggers: [tr('PLAY_CARD', 'after', god('divineAid'), { scope: 'opponent', playedType: 'cipher' })] },
  20: { effects: [god('bottledSpirit', 'selected')], targetRules: { ...unit, kind: 'character', ownPlayerOnly: true } },
  21: { triggers: [tr('ATTACK', 'when', god('blessingEye'), { scope: 'opponent', targetScope: 'owner', godsGate: 'attackHealth20' })] },
  '21.1': { triggers: [tr('RECEIVE_DAMAGE', 'when', god('graceEye'), { scope: 'any', forPlayerOnly: true, godsGate: 'health15Damage' })] },
  '21.2': { triggers: [tr('DRAW', 'when', god('judgementEye'), { scope: 'any', godsGate: 'health10' })] },
  '21.3': { triggers: [{ scope: 'any', targetScope: 'opponent', event: 'RECEIVE_DAMAGE', stage: 'numeric',
    godsGate: 'health5Damage', effect: god('executionEye') }] },
}
const regularUnits = legacyUnits.filter(item => item.pack === pack).map((item): UnitDefinition => ({
  id: pack + '-' + item.tag, pack, name: item.name, description: item.description,
  baseAttack: item.stats.attack, baseMaxHealth: item.stats.health, baseSleep: item.stats.sleep, appearance: 'ember', ...unitRules[item.tag],
}))
const evolvedUnits = derived.filter(item => item.pack === pack && item.kind === 'unit').map((item): UnitDefinition => {
  const stats = 'stats' in item ? item.stats : { attack: 7, health: 7 }
  return { id: pack + '-' + item.number, pack, name: item.name, description: item.description, derivedOnly: true,
    baseAttack: stats.attack, baseMaxHealth: stats.health, baseSleep: 3, appearance: 'ember', ...forms[item.number as keyof typeof forms] }
})
export const godsCatalog: Catalog = {
  units: Object.fromEntries([...regularUnits, ...evolvedUnits].map(item => [item.id, item])),
  cards: Object.fromEntries([...legacyCards, ...derived].filter(item => item.pack === pack && item.kind !== 'unit')
    .map(item => [pack + '-' + item.number, {
      id: pack + '-' + item.number, pack, name: item.name, description: item.description, derivedOnly: Number(item.number) >= 20,
      type: item.kind as CardDefinition['type'], durability: 'durability' in item ? item.durability : undefined,
      manualCipher: item.kind === 'cipher', effects: [], triggers: [], targetRules: 'none', ...cards[item.number],
    }])),
}


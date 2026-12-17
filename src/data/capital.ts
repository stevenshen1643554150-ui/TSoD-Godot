import type { CapitalRule } from '../engine/capitalEffects'
import type { Catalog, CardDefinition, Effect, Trigger, UnitDefinition } from '../engine/model'
import { derived, legacyCards, legacyUnits } from './legacyCollectionData'

const pack = 'capital'
const cap = (capital: CapitalRule, target?: Effect['target']): Effect => ({ handler: 'capital', capital, target })
const tr = (event: Trigger['event'], stage: 'when' | 'after' | 'post', effect: Effect, options: Partial<Trigger> = {}): Trigger =>
  ({ scope: 'owner', ...options, event, stage, effect })
const unit = { side: 'either', kind: 'unit', excludeImmune: true } as const

type UnitRules = Pick<UnitDefinition, 'aura' | 'marks' | 'skills'>
const units: Record<string, UnitRules> = {
  hengli: { skills: { active: { cost: 2, perTurn: 1, requiresImage: true, effects: [cap('durability')] } } },
  chali: { skills: { active: { cost: 0, perTurn: 3, enemyMayActivate: true, effects: [cap('charlie')] } } },
  zhanmusi: { aura: 'burdenAttack', skills: {} },
  jini: { skills: { passive: [tr('ATTACK', 'after', cap('gini'), { selfTarget: true, capitalGate: 'attackOpposingPlayer' })] } },
  wolun: { aura: 'phantomDebt', skills: {} },
  yifulin: { aura: 'evelynSupport', skills: {} },
  yilishabai: { aura: 'warrenNeighbors', skills: {} },
  liujie: { marks: {}, skills: { active: { cost: 0, perTurn: 2, tradeUses: true, effects: [cap('trade')] } } },
  zhannifu: { aura: 'predictMarket', skills: {} },
  gedeng: { skills: { passive: [tr('DRAW', 'after', cap('gordon'), { capitalGate: 'drawnRelease' })] } },
}
const forms = {
  '10.1': { skills: { passive: [tr('ROLL_DICE', 'after', cap('loadedDie'))] } },
  '10.2': { skills: { passive: [tr('DRAW', 'when', cap('divineDraw'), { capitalGate: 'undirectedDraw' })] } },
} satisfies Record<string, UnitRules>

type CardRules = Partial<Pick<CardDefinition, 'effects' | 'triggers' | 'targetRules' | 'active' | 'onDraw' | 'onViewed' |
  'noEnergyCost' | 'noPlayBurden'>>
const debt = [cap('debt')]
const cards: Record<string, CardRules> = {
  1: { effects: [cap('risk', 'selected')], targetRules: unit },
  2: { effects: [cap('angel')] },
  3: { effects: [cap('bull')] },
  4: { effects: [{ handler: 'draw', amount: 3 }, cap('overdraft')] },
  5: { active: { cost: 0, effects: [cap('forecast')] } },
  6: { effects: [cap('closingRefund'), cap('closingChoice')] },
  7: { effects: [cap('gamble')] },
  8: { noEnergyCost: true, effects: [cap('opportunity')], onViewed: [cap('opportunity')] },
  9: { effects: [cap('bribe')] },
  10: { triggers: [tr('PLAY_CARD', 'after', cap('bubble'), { scope: 'opponent', capitalGate: 'bubble' })] },
  11: { effects: [cap('bear')] },
  12: { effects: [cap('haltClose')] },
  13: { effects: [cap('credit')] },
  14: { effects: [cap('spread', 'selected')], targetRules: { ...unit, side: 'ally' } },
  15: { effects: [cap('restructure')] },
  16: { triggers: [tr('WAKE', 'after', cap('barrier'), { scope: 'opponent' })] },
  17: { effects: [{ handler: 'destroyUnit', target: 'selected' }], targetRules: { ...unit, capitalDebtThreshold: true } },
  18: { triggers: [tr('PLAYER_DEATH', 'when', cap('deadCat'))] },
  '5.1': { triggers: [tr('TURN_START', 'when', cap('marketStart'))] },
  '5.2': { triggers: [tr('TURN_START', 'when', cap('marketStart'))] },
  20: { effects: debt, onDraw: debt, noPlayBurden: true },
  21: { effects: [cap('recall', 'selected')], targetRules: { ...unit, side: 'enemy' } },
}

const roster = legacyUnits.filter(item => item.pack === pack && Object.hasOwn(units, item.tag)).map((item): UnitDefinition => ({
  id: pack + '-' + item.tag, pack, name: item.name, description: item.description,
  baseAttack: item.stats.attack, baseMaxHealth: item.stats.health, baseSleep: item.stats.sleep, appearance: 'jade', ...units[item.tag],
}))
const evolved = derived.filter(item => item.pack === pack && item.kind === 'unit').map((item): UnitDefinition => ({
  id: pack + '-' + item.number, pack, name: item.name, description: item.description, derivedOnly: true,
  baseAttack: 6, baseMaxHealth: 6, baseSleep: 3, appearance: 'jade', ...forms[item.number as keyof typeof forms],
}))
export const capitalCatalog: Catalog = {
  units: Object.fromEntries([...roster, ...evolved].map(item => [item.id, item])),
  cards: Object.fromEntries([...legacyCards, ...derived].filter(item => item.pack === pack && Object.hasOwn(cards, item.number))
    .map(item => [pack + '-' + item.number, {
      id: pack + '-' + item.number, pack, name: item.name, description: item.description, type: item.kind as CardDefinition['type'],
      durability: 'durability' in item ? item.durability : undefined,
      derivedOnly: item.number.includes('.') || Number(item.number) >= 20,
      manualCipher: item.kind === 'cipher', effects: [], targetRules: 'none', triggers: [], ...cards[item.number],
    }])),
}

import type { CardDefinition, Catalog, UnitDefinition } from '../model'

// Engine regression fixtures. Production catalogs do not import this module.
const units: UnitDefinition[] = [
  { id: 'sentinel', name: '测试随从 A', baseAttack: 5, baseMaxHealth: 8, appearance: 'jade', skills: {} },
  { id: 'striker', name: '测试随从 B', baseAttack: 7, baseMaxHealth: 6, appearance: 'ember',
    skills: { active: { cost: 1, effects: [{ handler: 'heal', target: 'self', amount: 1 }] } } },
  { id: 'warden', name: '测试随从 C', baseAttack: 4, baseMaxHealth: 12, appearance: 'violet', skills: {} },
]

const audioNames = ['脉冲一', '脉冲二', '脉冲三', '脉冲四', '脉冲五', '脉冲六', '脉冲七', '脉冲八']
const cards: CardDefinition[] = [
  ...audioNames.map((name, index): CardDefinition => ({
    id: 'audio-' + (index + 1), name: '测试音轨 · ' + name, pack: 'prototype', type: 'audio',
    description: index === 0 ? '选择一名敌方牌手或存活随从，造成 3 点测试伤害。' : '对敌方牌手造成 3 点测试伤害。',
    effects: [{ handler: 'damage', target: index === 0 ? 'selected' : 'opponent', amount: 3 }],
    triggers: [], targetRules: index === 0 ? { side: 'enemy', kind: 'character' } : 'none',
  })),
  {
    id: 'image-1', name: '测试影像', pack: 'prototype', type: 'image', durability: 2,
    description: '初始耐久 2。场上主动释放消耗 1 能量，回复己方牌手 2 点生命。',
    active: { cost: 1, effects: [{ handler: 'heal', target: 'self', amount: 2 }] },
    effects: [], triggers: [], targetRules: 'none',
  },
  {
    id: 'cipher-1', name: '测试密文', pack: 'prototype', type: 'cipher',
    description: '测试触发，敌方进行普通攻击时回复己方牌手 2 点生命。',
    effects: [], triggers: [{ event: 'ATTACK', scope: 'opponent', stage: 'after', effect: { handler: 'heal', target: 'self', amount: 2 } }],
    targetRules: 'none',
  },
]
export const prototypeCatalog: Catalog = {
  units: Object.fromEntries(units.map(unit => [unit.id, unit])),
  cards: Object.fromEntries(cards.map(card => [card.id, card])),
}
export const prototypeDeck = {
  units: units.map(unit => unit.id),
  cards: cards.flatMap(card => [card.id, card.id]),
}


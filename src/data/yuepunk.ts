import type { CardDefinition, Catalog, Effect, Trigger, UnitDefinition } from '../engine/model'

const pack = 'yuepunk'
const unitTarget = { side: 'either', kind: 'unit', excludeImmune: true } as const
const ownUnit = { ...unitTarget, side: 'ally' } as const
const audio = (number: number, name: string, description: string, effects: readonly Effect[],
  targetRules: CardDefinition['targetRules'] = 'none'): CardDefinition =>
  ({ id: pack + '-' + number, name, pack, type: 'audio', description, effects, triggers: [], targetRules })
const image = (number: number, name: string, description: string, durability: number, triggers: readonly Trigger[],
  active?: CardDefinition['active']): CardDefinition =>
  ({ id: pack + '-' + number, name, pack, type: 'image', description, durability, effects: [], triggers, targetRules: 'none', active })
const cipher = (number: number, name: string, description: string, trigger: Trigger): CardDefinition =>
  ({ id: pack + '-' + number, name, pack, type: 'cipher', description, effects: [], triggers: [trigger],
    targetRules: 'none', manualCipher: true })

export const yuepunkCards: readonly CardDefinition[] = [
  audio(1, '晨钟', '使所有己方随从减少1层休眠。', [{ handler: 'reduceAllAlliedSleep' }]),
  cipher(2, '兼听则明', '当敌方牌手使用一张牌时，将其一张复制置入你的手牌。',
    { event: 'PLAY_CARD', stage: 'when', scope: 'opponent', effect: { handler: 'copyPlayedCard' } }),
  audio(3, '看风水', '查看双方牌手各自牌堆顶的一张牌，将其中一张牌置于你的牌堆顶，另一张置于敌方牌手的牌堆顶。然后双方牌手各抽一张牌。',
    [{ handler: 'offerDeckTops' }]),
  image(4, '龙鸣书斋', '主动，本回合内，你使用的下一张牌不消耗能量且不增加负担。每回合限一次。耐久：3', 3, [],
    { cost: 0, perTurn: 1, effects: [{ handler: 'freeNextPlay' }] }),
  audio(5, '百宝箱', '效果一：随机抽一张「音轨」牌、「影像」牌和「密文」牌。\n效果二：你的下个回合开始时不抽牌。', [
    { handler: 'skipTurnDraw' }, { handler: 'filteredDraw', cardType: 'audio' },
    { handler: 'filteredDraw', cardType: 'image' }, { handler: 'filteredDraw', cardType: 'cipher' },
  ]),
  audio(6, '威压', '眩晕一个随从，或消灭一个被眩晕的随从。', [{ handler: 'stunOrDestroy', target: 'selected' }], unitTarget),
  audio(7, '驭人之道', '令一个随从退场，或令一个未入场的随从入场。', [{ handler: 'toggleDeployment', target: 'selected' }],
    { ...unitTarget, unitState: 'aliveOrUndeployed' }),
  audio(8, '莺歌燕舞', '你的下个回合开始时，为你恢复12点生命。', [
    { handler: 'atOwnTurnStart', followUp: { handler: 'heal', credit: 'player', amount: 12 } },
  ]),
  cipher(9, '特殊关照', '当敌方牌手的回合结束后，若其手牌数大于你，则令你抽若干张牌至其手牌数与你相等。',
    { event: 'TURN_END', stage: 'after', scope: 'opponent', eligible: 'handGap', effect: { handler: 'drawHandGap' } }),
  image(10, '显灵', '每当此「影像」耐久减少时，随机将你的弃牌堆中的一张「密文」牌置于己方场上。耐久：2', 2, [{
    event: 'IMAGE_DECAY', stage: 'when', scope: 'owner', selfTarget: true, effect: { handler: 'setDiscardCipher' },
  }]),
  cipher(11, '替身', '当一个己方角色受到伤害时，改为随机令一个角色为其承担。',
    { event: 'RECEIVE_DAMAGE', stage: 'when', scope: 'any', targetScope: 'owner', eligible: 'pendingDamage',
      effect: { handler: 'replaceDamageWithCard' } }),
  audio(12, '最终的圣战', '销毁并释放你的牌堆中最靠上的一张「音轨」牌。每进行过一轮，便额外执行一次。（指向性卡牌优先以己方角色为目标）',
    [{ handler: 'crusade' }]),
  audio(13, '济贫津贴', '抽一张「粤朋克」牌。己方场上每有一个未入场的随从，便获得1点能量。',
    [{ handler: 'filteredDraw', pack }, { handler: 'energyPerUndeployed' }]),
  audio(14, '舞台事故', '令一个己方随从退场，眩晕其对位随从并沉默之，直到你的下个回合。',
    [{ handler: 'leave', target: 'selected' }, { handler: 'stunAndSilenceOpposite', target: 'selected' }], ownUnit),
  audio(15, '贵族的特权', '此牌每消耗1点能量，便抽一张牌。', [{ handler: 'drawPaidEnergy' }]),
  audio(16, '古籍考证', '销毁你的牌堆中的所有牌。将所有移出对局的牌的复制置入你的牌堆。',
    [{ handler: 'destroyDeck' }, { handler: 'rebuildFromRemoved' }]),
  image(17, '定性', '效果一：每当你的回合结束时，随机将一个生命值最高的敌方随从的生命值与此「影像」的耐久对调。\n效果二：每当你使用一张「音轨」牌时，使此「影像」减少1层耐久。', 6, [
    { event: 'TURN_END', stage: 'when', scope: 'owner', effect: { handler: 'swapHealthAndDurability' } },
    { event: 'PLAY_CARD', stage: 'after', scope: 'owner', playedType: 'audio', effect: { handler: 'decayImage' } },
  ]),
  audio(18, '圣火接力', '选择一个己方随从，本回合内，每当其他己方随从与之换位后，使其获得+1/+2。',
    [{ handler: 'onAlliedSwap', target: 'selected', followUp: { handler: 'modifyStats', target: 'selected', stats: { attack: 1, health: 2 } } }], ownUnit),
]

function unit(id: string, name: string, baseAttack: number, baseMaxHealth: number, appearance: UnitDefinition['appearance'],
  description: string, skills: UnitDefinition['skills'], marks?: UnitDefinition['marks']): UnitDefinition {
  return { id: pack + '-' + id, name, pack, baseAttack, baseMaxHealth, baseSleep: 3, appearance, description, skills, marks }
}

export const yuepunkUnits: readonly UnitDefinition[] = [
  unit('akai', '阿凯', 6, 6, 'ember', '每当此随从阵亡后，令其退场。', { passive: [
    { event: 'DEATH', stage: 'after', scope: 'owner', selfTarget: true, effect: { handler: 'leave', target: 'source' } },
  ] }),
  unit('shicheng', '师承', 6, 6, 'violet', '主动，将你的弃牌堆顶的一张牌的复制移出对局。每回合限一次，每局限九次。', {
    active: { cost: 0, requiresDiscard: true, perTurn: 1, perGame: 9, effects: [{ handler: 'archiveDiscardTop' }] },
  }),
  unit('xinran', '欣冉', 4, 6, 'jade', '每当此随从入场或唤醒后，令你抽一张牌，然后你的下一次行动不消耗能量。', { passive:
    (['ENTER', 'WAKE'] as const).map(event => ({
      event, stage: 'after', scope: 'owner', selfTarget: true, effect: { handler: 'drawAndFreeAction' },
    })),
  }),
  unit('yeying', '夜莺', 3, 7, 'violet', '每当你使用一张牌时，使你获得1点能量。', { passive: [
    { event: 'PLAY_CARD', stage: 'when', scope: 'owner', effect: { handler: 'gainEnergy', amount: 1 } },
  ] }),
  unit('nie', '聂', 6, 4, 'ember', '每当你的回合结束时，随机使一个其他己方随从获得【格挡】。', { passive: [
    { event: 'TURN_END', stage: 'when', scope: 'owner', effect: { handler: 'giveRandomBlock' } },
  ] }),
  unit('yinhua', '银花', 2, 10, 'jade', '每当其他己方角色受到伤害时，令此随从为其承担。若此伤害为攻击伤害，则改变攻击目标为此随从。', { passive: [
    { event: 'RECEIVE_DAMAGE', stage: 'when', scope: 'any', targetScope: 'owner', eligible: 'otherAlliedDamage',
      effect: { handler: 'interceptDamage' } },
  ] }),
  unit('jinghe', '京合', 3, 6, 'ember', '每当你使用一张牌时，随机对三个角色造成等同于其能量消耗的伤害。优先以敌方随从为目标。', { passive: [
    { event: 'PLAY_CARD', stage: 'when', scope: 'owner', eligible: 'paidCard', effect: { handler: 'paidCardVolley' } },
  ] }),
  unit('laoma', '老马', 3, 8, 'jade', '每当你的回合结束时，令你抽一张牌。', { passive: [
    { event: 'TURN_END', stage: 'when', scope: 'owner', effect: { handler: 'draw' } },
  ] }),
  unit('hongwu', '宏武', 6, 6, 'violet', '技能一：每当其他己方随从与此随从换位后，为其恢复4点生命，然后使此随从获得1枚印记。\n技能二：每当此随从拥有至少3枚印记后，重置此随从的印记，然后为你恢复4点生命。', { passive: [
    { event: 'SWAP', stage: 'after', scope: 'owner', eligible: 'livingSwapPartner', effect: { handler: 'healSwapAndMark' } },
  ] }, { limit: 3, followUp: true, onLimit: [
    { handler: 'clearMarks', target: 'source' }, { handler: 'heal', credit: 'player', amount: 4 },
  ] }),
]

export const yuepunkCatalog: Catalog = {
  units: Object.fromEntries(yuepunkUnits.map(definition => [definition.id, definition])),
  cards: Object.fromEntries(yuepunkCards.map(definition => [definition.id, definition])),
}

import { futiyaBattleSkin, futiyaBattleSkinName, type CardDefinition, type Catalog, type UnitDefinition } from '../engine/model'

type ClassicEntry = Pick<CardDefinition, 'id' | 'name' | 'type' | 'description'> & {
  number: number
  military?: boolean
  durability?: number
}

// Identity and text were traced through allcards, the two deck-builder pages, and handcasts/classic.
export const classicCards: readonly ClassicEntry[] = [
  { number: 1, id: 'classic-01', name: '能源解锁', type: 'audio', description: '抽两张牌。' },
  { number: 2, id: 'classic-02', name: '军用无人机', type: 'audio', military: true, description: '对一个角色造成5点伤害。' },
  { number: 3, id: 'classic-03', name: '战场扫荡', type: 'audio', description: '对所有角色造成3点伤害。' },
  { number: 4, id: 'classic-04', name: '军用口粮', type: 'audio', military: true, description: '获得等同于此牌的能量消耗的能量。将你的出牌负担减半（向下取整且至少为1）。为你恢复4点生命。' },
  { number: 5, id: 'classic-05', name: '军用强心剂', type: 'audio', military: true, description: '使一个随从获得+2/+3。' },
  { number: 6, id: 'classic-06', name: '换岗', type: 'audio', description: '选择一个随从，令其阵营中的其他随从（不论其是否入场或存活）交换位置。' },
  { number: 7, id: 'classic-07', name: '基因改良', type: 'audio', description: '使一个随从永久获得+1/+1。' },
  { number: 8, id: 'classic-08', name: '密谋禁令', type: 'audio', description: '净化一个随从，然后沉默之，直到你的下个回合。' },
  { number: 9, id: 'classic-09', name: '军用加工厂', type: 'image', military: true, durability: 4, description: '效果一：主动，使此「影像」减少1层耐久。\n效果二：每当此「影像」耐久减少时，若扣除前的耐久为4、3、2或1，分别将一张幻影「军用望远镜」、「军用强心剂」、「军用口粮」或「军用无人机」置入你的手牌。' },
  { number: 10, id: 'classic-10', name: '应急包扎', type: 'audio', description: '为一个角色恢复8点生命。' },
  { number: 11, id: 'classic-11', name: '军用望远镜', type: 'audio', military: true, description: '查看你的牌堆顶的四张牌，抽其中一张牌并将其他牌置于你的牌堆底。' },
  { number: 12, id: 'classic-12', name: '医疗后援', type: 'image', durability: 3, description: '每当你的回合结束时，为所有己方角色恢复2点生命。' },
  { number: 13, id: 'classic-13', name: '预谋', type: 'cipher', description: '当己方角色受到伤害后，为其和你恢复等量生命。' },
  { number: 14, id: 'classic-14', name: '命不该绝', type: 'image', durability: 3, description: '每当一个己方随从攻击后，若其存活，则使其获得+1/+1。' },
  { number: 15, id: 'classic-15', name: '生不逢时', type: 'audio', description: '效果一：唤醒一个随从。\n效果二：敌方牌手的下个回合结束时，消灭所选随从。' },
  { number: 16, id: 'classic-16', name: '斩草除根', type: 'audio', description: '被查看后释放，对一个生命值最低的敌方角色造成2点伤害并为你恢复等量生命。' },
  { number: 17, id: 'classic-17', name: '战意', type: 'audio', description: '被查看后释放，随机使一个己方随从减少1层休眠。' },
  { number: 18, id: 'classic-18', name: '次元召唤', type: 'audio', description: '选择一个己方随从（不论其是否入场或存活），随机查看八个随从，以其中一个随从替换之。新随从在原槽位以未入场状态开始，基础休眠为被替换随从的基础休眠减1（至少为0）。' },
]

const futiya = {
  id: 'classic-futiya', number: 5, tag: 'futiya', name: '军官芙提雅', attack: 4, health: 8, sleep: 3, basicCost: 1,
  skill: '技能一：每当你的回合结束后，你每有1点能量，便使此随从获得1枚印记。\n技能二：当此随从拥有至少20枚印记后，以“卫兵”替换所有己方随从，并将三张“弃车保帅”牌置于己方场上，然后本局对战中，每当你的回合结束后，将一张“预谋”置于己方场上。',
} as const

const doloresForms = [
  { id: 'classic-duoluolisi', name: '懵懂的小瑶', attack: 2, health: 2, marks: 2, diceSize: 8, dieName: '八面' },
  { id: 'classic-duoluolisi-lucky', name: '幸运的小瑶', attack: 4, health: 4, marks: 3, diceSize: 12, dieName: '十二面' },
  { id: 'classic-duoluolisi-nimble', name: '机敏的小瑶', attack: 8, health: 8, marks: 4, diceSize: 20, dieName: '二十面' },
  { id: 'classic-duoluolisi-destined', name: '天命的小瑶', attack: 16, health: 16 },
] as const

const doloresDefinitions = doloresForms.map((form, index): UnitDefinition => {
  const next = doloresForms.at(index + 1)
  const definition: UnitDefinition = {
    id: form.id, name: form.name, pack: 'classic', appearance: 'jade', derivedOnly: index > 0,
    baseAttack: form.attack, baseMaxHealth: form.health, baseSleep: 3, description: '无技能。', skills: {},
  }
  if (!next || !('marks' in form)) return definition
  return {
    ...definition,
    description: `技能一：每当此随从攻击后，使此随从获得1枚印记。\n` +
      `技能二：当此随从拥有至少${form.marks}枚印记后，本局对战中，你改为使用${form.dieName}骰子` +
      `，然后以“${next.name}”替换此随从。`,
    marks: { limit: form.marks, retryWhenEligible: true, onLimit: [
      { handler: 'setPlayerDie', diceSize: form.diceSize },
      { handler: 'replaceSourceUnit', definitions: [next.id] },
    ] },
    skills: { passive: [{ event: 'ATTACK', stage: 'after', scope: 'owner', selfTarget: true,
      effect: { handler: 'addMarks', target: 'source', amount: 1 },
    }] },
  }
})
export const doloresDerivedUnits = doloresDefinitions.slice(1)

export const classicUnits = [
  { id: 'classic-as', number: 1, tag: 'as', name: '茶和歌', attack: 6, health: 6, sleep: 3, basicCost: 1,
    skill: '技能一：阵亡后获得1枚印记，至多7枚。\n技能二：入场或唤醒后，每枚印记为其从【格挡】、【魔免】、【狡诈】、【穿心】、【谨慎】、【暴走】和【玄惑】中随机提供一种增益。同一次发动不重复。' },
  { id: 'classic-kc', number: 2, tag: 'kc', name: '凯文博士', attack: 0, health: 6, sleep: 3, basicCost: 1,
    skill: '主动。其他己方随从的下一次技能额外发动一次。每回合限一次，每局限四次。' },
  { id: 'classic-js', number: 3, tag: 'js', name: '约翰·斯塔普', attack: 6, health: 6, sleep: 3, basicCost: 1,
    skill: '敌方牌手消耗能量时，造成等量伤害，随机分配到所有敌方角色。' },
  { id: 'classic-fansuo', number: 4, tag: 'fansuo', name: '研究员繁琐', attack: 4, health: 8, sleep: 3, basicCost: 1,
    skill: '技能一：敌方随从受到己方角色来源伤害后，获得等量印记。\n技能二：己方回合开始时，若至少有40枚印记，则从其他己方随从的复制中选择一名替换自己。' },
  futiya,
  { id: doloresForms[0].id, number: 6, tag: 'duoluolisi', name: doloresForms[0].name,
    attack: doloresForms[0].attack, health: doloresForms[0].health, sleep: 3, basicCost: 1, skill: doloresDefinitions[0].description! },
] as const

export const futiyaGuards = [
  { id: 'classic-tangsen', lane: 'middle', name: '唐森', attack: 7, health: 7, cipherId: 'classic-20', cipherName: '听候指示' },
  { id: 'classic-tiruisha', lane: 'left', name: '提瑞莎', attack: 8, health: 6, cipherId: 'classic-20.1', cipherName: '乐意效命' },
  { id: 'classic-molisi', lane: 'right', name: '莫里斯', attack: 6, health: 8, cipherId: 'classic-20.2', cipherName: '护卫周全' },
] as const

export const guardCiphers: readonly CardDefinition[] = futiyaGuards.map(guard => ({
  id: guard.cipherId, name: guard.cipherName, pack: 'classic', type: 'cipher', derivedOnly: true,
  description: '每当你受到伤害时，若伤害值大于等于你的生命值，则改为消灭己方“' + guard.name + '”。',
  targetRules: 'none', manualCipher: true, effects: [],
  triggers: [{
    event: 'RECEIVE_DAMAGE', stage: 'when', scope: 'any', forPlayerOnly: true, eligible: 'lethalGuardDamage',
    effect: { handler: 'sacrificeGuard', definitions: [guard.id] },
  }],
}))

const guardUnits: readonly UnitDefinition[] = futiyaGuards.map(guard => ({
  id: guard.id, name: guard.name, pack: 'classic', appearance: 'jade', derivedOnly: true,
  baseAttack: guard.attack, baseMaxHealth: guard.health, baseSleep: 3,
  description: '每当此随从唤醒后，将一张“' + guard.cipherName + '”置于己方场上。',
  skills: { passive: [{
    event: 'WAKE', stage: 'after', scope: 'owner', selfTarget: true,
    effect: { handler: 'placeDerivedCipher', definitions: [guard.cipherId] },
  }] },
}))

const eitherUnit = { side: 'either', kind: 'unit', excludeImmune: true } as const
const eitherCharacter = { side: 'either', kind: 'character', excludeImmune: true } as const
const battleWill = [{ handler: 'reduceRandomSleep' }] as const
const uproot = [{ handler: 'lowestEnemyDamage', amount: 2 }] as const
const migratedRules: Partial<Record<string, Pick<CardDefinition,
  'targetRules' | 'effects' | 'triggers' | 'active' | 'needsSummonPool' | 'onViewed' | 'manualCipher'>>> = {
  'classic-01': { targetRules: 'none', effects: [{ handler: 'draw', amount: 2 }], triggers: [] },
  'classic-02': { targetRules: eitherCharacter, effects: [{ handler: 'playerCardDamage', amount: 5, target: 'selected' }], triggers: [] },
  'classic-03': { targetRules: 'none', effects: [{ handler: 'allCharacterDamage', amount: 3 }], triggers: [] },
  'classic-04': { targetRules: 'none', effects: [{ handler: 'refundPlay' }, { handler: 'heal', credit: 'player', amount: 4 }], triggers: [] },
  'classic-05': { targetRules: eitherUnit, effects: [{ handler: 'modifyStats', target: 'selected', stats: { attack: 2, health: 3 } }], triggers: [] },
  'classic-06': { targetRules: eitherUnit, effects: [{ handler: 'swapOtherUnits', target: 'selected' }], triggers: [] },
  'classic-07': { targetRules: eitherUnit, effects: [{ handler: 'modifyStats', target: 'selected', stats: { attack: 1, health: 1, permanent: true } }], triggers: [] },
  'classic-08': { targetRules: eitherUnit, effects: [{ handler: 'cleanseAndSilence', target: 'selected' }], triggers: [] },
  'classic-09': {
    targetRules: 'none', effects: [], active: { cost: 0, effects: [{ handler: 'decayImage' }] },
    triggers: [{ event: 'IMAGE_DECAY', stage: 'when', scope: 'owner', selfTarget: true, effect: {
      handler: 'factorySupply', definitions: ['classic-02', 'classic-04', 'classic-05', 'classic-11'],
    } }],
  },
  'classic-10': { targetRules: eitherCharacter, effects: [{ handler: 'heal', credit: 'player', amount: 8, target: 'selected' }], triggers: [] },
  'classic-11': { targetRules: 'none', effects: [{ handler: 'offerDeckView', amount: 4 }], triggers: [] },
  'classic-12': { targetRules: 'none', effects: [], triggers: [{
    event: 'TURN_END', scope: 'owner', stage: 'when',
    effect: { handler: 'healAllies', amount: 2 },
  }] },
  'classic-13': { targetRules: 'none', effects: [], manualCipher: true, triggers: [{
    event: 'RECEIVE_DAMAGE', stage: 'after', scope: 'any', targetScope: 'owner', positiveValue: true,
    effect: { handler: 'premeditation' },
  }] },
  'classic-14': { targetRules: 'none', effects: [], triggers: [{
    event: 'ATTACK', scope: 'owner', stage: 'after',
    effect: { handler: 'modifyStats', target: 'eventSource', stats: { attack: 1, health: 1 } },
  }] },
  'classic-15': {
    targetRules: { side: 'either', kind: 'unit', unitState: 'dormant', excludeImmune: true },
    effects: [{ handler: 'wake', target: 'selected' },
      { handler: 'atOpponentTurnEnd', target: 'selected', followUp: { handler: 'destroyUnit', target: 'selected' } }],
    triggers: [],
  },
  'classic-16': { targetRules: { side: 'enemy', kind: 'character', excludeImmune: true, weakest: true },
    effects: uproot, onViewed: uproot, triggers: [] },
  'classic-17': { targetRules: 'none', effects: battleWill, onViewed: battleWill, triggers: [] },
  'classic-18': {
    targetRules: { side: 'ally', kind: 'unit', unitState: 'any', excludeImmune: true },
    needsSummonPool: true,
    effects: [{ handler: 'offerReplacement', target: 'selected', amount: 8 }],
    triggers: [],
  },
}

const unitRules: Record<string, Pick<UnitDefinition, 'skills' | 'marks' | 'appearance'>> = {
  [doloresForms[0].id]: doloresDefinitions[0],
  // Seven caps the counter. This unit has no skill on reaching the cap.
  'classic-as': { appearance: 'jade', marks: { limit: 7 }, skills: { passive: [
    { event: 'DEATH', stage: 'after', scope: 'owner', selfTarget: true,
      effect: { handler: 'addMarks', target: 'source', amount: 1 } },
    { event: 'ENTER', stage: 'after', scope: 'owner', selfTarget: true, effect: { handler: 'gainMarkBuffs' } },
    { event: 'WAKE', stage: 'after', scope: 'owner', selfTarget: true, effect: { handler: 'gainMarkBuffs' } },
  ] } },
  'classic-kc': { appearance: 'violet', skills: { active: {
    cost: 0, perTurn: 1, perGame: 4, effects: [{ handler: 'recordSkill' }],
  } } },
  'classic-js': { appearance: 'ember', skills: { passive: [{
    event: 'SPEND_ENERGY', stage: 'after', scope: 'opponent', positiveValue: true,
    effect: { handler: 'randomDamagePerEnergy' },
  }] } },
  'classic-fansuo': { appearance: 'jade', marks: {}, skills: { passive: [
    { event: 'RECEIVE_DAMAGE', stage: 'after', scope: 'owner', targetScope: 'opponent', positiveValue: true,
      eligible: 'enemyUnitDamage', effect: { handler: 'recordDamageMarks' } },
    { event: 'TURN_START', stage: 'when', scope: 'owner', effect: { handler: 'offerCopy', amount: 40 } },
  ] } },
  [futiya.id]: { appearance: 'jade', marks: { limit: 20, onLimit: [
    { handler: 'deployReplacements', replacements: Object.fromEntries(futiyaGuards.map(guard => [guard.lane, guard.id])) },
    { handler: 'placeDerivedCipher', definitions: futiyaGuards.map(guard => guard.cipherId) },
    { handler: 'changePlayerSkin', skinId: futiyaBattleSkin, skinName: futiyaBattleSkinName },
    { handler: 'atOwnTurnEnd', recurring: true, followUp: { handler: 'placeDerivedCipher', definitions: ['classic-13'] } },
  ] }, skills: { passive: [{
    event: 'TURN_END', stage: 'after', scope: 'owner', eligible: 'remainingEnergy',
    effect: { handler: 'marksPerRemainingEnergy' },
  }] } },
}

export const classicCatalog: Catalog = {
  units: { ...Object.fromEntries(classicUnits.map(unit => [unit.id, {
    id: unit.id, name: unit.name, description: unit.skill, pack: 'classic',
    baseAttack: unit.attack, baseMaxHealth: unit.health, baseSleep: unit.sleep, ...unitRules[unit.id],
  }])), ...Object.fromEntries([...guardUnits, ...doloresDerivedUnits].map(unit => [unit.id, unit])) },
  cards: { ...Object.fromEntries(classicCards.flatMap(({ number, military, ...definition }) => {
    const rules = migratedRules[definition.id]
    return rules ? [[definition.id, { ...definition, ...rules, pack: 'classic' }]] : []
  })), ...Object.fromEntries(guardCiphers.map(card => [card.id, card])) },
}

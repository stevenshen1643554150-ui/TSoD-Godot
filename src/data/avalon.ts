import type { AvalonRule } from '../engine/avalonEffects'
import { crystalBallId, observedMerlinId } from '../engine/crystalBall'
import type { CardDefinition, Catalog, Effect, Skills, Trigger, UnitDefinition } from '../engine/model'

const pack = 'avalon'
const effect = (avalon: AvalonRule, target?: Effect['target']): Effect => ({ handler: 'avalon', avalon, target })
const reaction = (event: Trigger['event'], stage: 'when' | 'after', rule: AvalonRule, options: Partial<Trigger> = {}): Trigger =>
  ({ scope: 'owner', ...options, event, stage, effect: effect(rule) })
const incoming = (rule: AvalonRule): Trigger => ({
  scope: 'any', event: 'RECEIVE_DAMAGE', stage: 'numeric', effect: effect(rule),
})
const active = (rule: AvalonRule, options: Partial<NonNullable<Skills['active']>> = {}): Skills =>
  ({ active: { cost: 0, perTurn: 1, effects: [effect(rule)], ...options } })
const unit = (id: string, name: string, baseAttack: number, baseMaxHealth: number, description: string,
  skills: Skills = {}, extras: Partial<UnitDefinition> = {}): UnitDefinition =>
  ({ id: pack + '-' + id, pack, name, baseAttack, baseMaxHealth, baseSleep: 3, description, appearance: 'jade', skills, ...extras })

export const avalonUnits = [
  unit('merlin', '梅林', 4, 7,
    '每当你的回合结束时，若你本回合使用过“圆桌骑士”或“阿瓦隆”牌，则使此随从获得1枚印记，否则移除此随从的所有印记。每当你的回合开始时，若此随从拥有至少5枚印记，则以“天命的观测者·梅林”替换之。',
    { passive: [reaction('TURN_END', 'when', 'merlinMarks'), reaction('TURN_START', 'when', 'merlinTransform')] },
    { marks: { limit: 5 } }),
  unit('viviane', '薇薇安', 3, 5,
    '技能一：若己方场上有「影像」或「密文」，则对位随从处于沉默。\n技能二：己方场上每有一张「影像」或「密文」，你的“湖仙子”便额外查看一张“阿瓦隆”牌。',
    {}, { aura: 'vivianeSilence' }),
  unit('green-knight', '绿骑士', 4, 8,
    '每当此随从受到伤害时，此随从每已损失1点生命值，便使伤害值-1，并使此随从获得-1生命上限。重置属性时移除此上限减益。',
    { passive: [incoming('greenKnight')] }),
  unit('elaine', '伊莲恩', 5, 5,
    '你的回合内，若你的牌堆中的牌各不相同，且你的手牌中没有“圣杯”，则将一张幻影“圣杯”置入你的手牌。',
    {}, { aura: 'elaineGrail' }),
  unit('agravain', '阿格规文', 4, 7,
    '主动：将你的手牌中的衍生牌变为非衍生牌，同时将非衍生牌变为衍生牌。每回合限两次。',
    active('agravain', { perTurn: 2 })),
  unit('pellinore', '佩里诺尔', 5, 4,
    '主动：查看你的牌堆顶的三张牌（不足则无法发动）。若其中有“圣杯”，则本回合内，使此随从获得【横扫】。若这些牌各不相同，则本回合内，使此随从获得【谨慎】。每回合限一次。',
    active('pellinore', { minDeckCards: 3 })),
  unit('balin', '巴林', 4, 16, '每当此随从受到反弹伤害时，使伤害值翻倍。',
    { passive: [incoming('balin')] }),
  unit('taliesin', '塔利埃辛', 2, 7,
    '主动：消耗1点能量，查看七张“诗歌”，将其中一张置于己方场上。每局每项限一次，且每发动一次，此技能的能量消耗永久+1。',
    active('taliesin', { cost: 1, perTurn: undefined, perGame: 7, costPerUse: 1 })),
  unit('morgana', '莫甘娜', 9, 0,
    '你的手牌中的「密文」不消耗能量且不增加负担。己方场上或你的手牌中每有一张「密文」，便使此随从拥有+1生命值。每当你于一回合内发动过至少四张「密文」后，你的下个回合开始时，使你获得一个额外的回合。',
    { passive: [reaction('CARD_STAGE', 'when', 'morganaTurn')] }, { aura: 'morganaCiphers' }),
  unit('oberon', '奥伯伦', 5, 5,
    '每当你使用一张幻影牌后，令你随机查看敌方牌手的三张非幻影手牌，将其中一张变为幻影牌。',
    { passive: [reaction('PLAY_CARD', 'after', 'oberon')] }),
  unit('loyal', '忠臣', 5, 7, '无技能。'),
  unit('minion', '爪牙', 6, 6, '无技能。'),
  unit('assassin', '刺客', 7, 5, '无技能。'),
]

const unitTarget = { side: 'either', kind: 'unit', excludeImmune: true } as const
const card = (number: string, name: string, type: CardDefinition['type'], description: string,
  rule: AvalonRule, extras: Partial<CardDefinition> = {}): CardDefinition => ({
  id: pack + '-' + number, pack, name, type, description, targetRules: 'none',
  effects: type === 'audio' ? [effect(rule, extras.targetRules && extras.targetRules !== 'none' ? 'selected' : undefined)] : [],
  triggers: [], ...extras,
})
const cipher = (number: string, name: string, description: string, rule: AvalonRule,
  trigger: Trigger = reaction('TURN_END', 'after', rule, { scope: 'opponent' }), derivedOnly = false) =>
  card(number, name, 'cipher', description, rule, { triggers: [trigger], manualCipher: true, derivedOnly })
const poem = (number: string, name: string, description: string, rule: AvalonRule) =>
  cipher(number, name, '当敌方牌手的回合结束后，' + description, rule, undefined, true)

export const avalonPoems = [
  poem('poem-1', '树木之战', '使“塔利埃辛”永久获得+4攻击力。', 'battleOfTrees'),
  poem('poem-2', '风之歌', '令你抽三张牌。以此法抽到的“阿瓦隆”牌不消耗能量，“圆桌骑士”牌不增加负担。', 'songOfWind'),
  poem('poem-3', '安努恩掠夺', '使“塔利埃辛”的基础休眠层数永久-1。', 'spoilsOfAnnwn'),
  poem('poem-4', '首席诗人', '使你永久获得1点能量上限。此后，本局对战中，若“塔利埃辛”存活，则你的能量可以突破上限。', 'chiefBard'),
  poem('poem-5', '凯尔·西狄', '唤醒所有己方随从。', 'caerSidi'),
  poem('poem-6', '大千世界之歌', '本局对战中，每当你抽牌时，若“塔利埃辛”存活且你的牌堆为空，则改为随机将一张“阿瓦隆”或“圆桌骑士”牌置入你的手牌。', 'songOfWorlds'),
  poem('poem-7', '刻瑞德温之座', '本局对战中，若“塔利埃辛”存活，则己方场上的「影像」不会因回合结束而减少耐久。', 'chairOfCeridwen'),
]

export const merlinObserver = unit('merlin-observer', '天命的观测者·梅林', 7, 7,
  '每当你的回合开始后，将一张幻影“魔法水晶球”置入你的手牌。',
  { passive: [reaction('TURN_START', 'after', 'merlinCrystalBall')] },
  { id: observedMerlinId, derivedOnly: true })

export const avalonCards = [
  card('1', '死兆', 'audio', '选择一个敌方随从，敌方牌手的下个回合结束后，消灭之。', 'deathOmen',
    { targetRules: { ...unitTarget, side: 'enemy' } }),
  card('2', '石中剑', 'audio', '使一个“阿瓦隆”或“圆桌骑士”随从永久获得+2/+2。', 'swordInStone',
    { targetRules: { ...unitTarget, unitPacks: ['avalon', 'knights'] } }),
  card('3', '异兽', 'image', '每当己方随从阵亡后，使其减少1层休眠，然后使此「影像」减少1层耐久。', 'strangeBeast',
    { durability: 3, triggers: [reaction('DEATH', 'after', 'strangeBeast')] }),
  cipher('4', '斩首挑战', '当己方随从受到伤害后，若其仍存活，则将一张“回敬”置入你的手牌。', 'beheadingChallenge',
    reaction('RECEIVE_DAMAGE', 'after', 'beheadingChallenge', { scope: 'any', positiveValue: true, targetScope: 'owner' })),
  card('4.1', '回敬', 'audio', '对一个敌方随从造成等同于当前轮数或你的弃牌堆牌数的伤害，取较高值。', 'returnBlow',
    { derivedOnly: true, targetRules: { ...unitTarget, side: 'enemy' } }),
  card('5', '湖中倒影', 'audio', '将己方场上的所有「密文」置入你的手牌。', 'lakeReflection'),
  cipher('6', '虚妄', '当敌方牌手的回合结束时，其每有1点能量，便使你的下个回合开始时额外获得1点能量。你的下个回合内，你的能量可以突破全局上限。', 'vanity',
    reaction('TURN_END', 'when', 'vanity', { scope: 'opponent' })),
  card('7', '自裁', 'audio', '消灭当前牌手。', 'selfDestruct'),
  card('8', '不被预见的未来', 'audio', '将你的牌堆底的三张牌置于你的牌堆顶。', 'unforeseenFuture'),
  card('9', '抗命意味着毁灭', 'audio', '选择攻击、换位或使用牌。敌方牌手的下个回合结束时，若其未进行所选行为，则其永久获得-10生命值。', 'defy'),
  cipher('10', '爱意懵逼了双眼', '当敌方随从获得来自其他敌方角色的治疗后，令其攻击治疗来源。', 'blindLove',
    reaction('HEAL', 'after', 'blindLove', { scope: 'any', positiveValue: true, targetScope: 'opponent' })),
  card('11', '智慧不再是力量', 'image', '手牌数大于等于3的牌手受到的伤害翻倍。', 'wisdom',
    { durability: 2, triggers: [{ scope: 'any', event: 'RECEIVE_DAMAGE', stage: 'numeric', effect: effect('wisdom') }] }),
  card('12', '弃子', 'audio', '令一个随从随机攻击一个其他角色。若其仍存活，则令其攻击敌方牌手。', 'pawn', { targetRules: unitTarget }),
  card('13', '决一死战', 'audio', '选择一个随从，令其与对位随从轮流攻击对方，各最多攻击三次。每次攻击前，若任一随从已不在场或生命值不大于0，则结束此效果。', 'duel', { targetRules: unitTarget }),
  card('14', '无妄之灾', 'audio', '若敌方牌手的手牌中有“附骨之疽”，则将其生命上限减半。将一张“附骨之疽”置入敌方牌手的牌堆。', 'calamity'),
  card('14.1', '附骨之疽', 'audio', '若此牌为你本回合使用的第一张牌，则销毁此牌。否则，结束你的回合，然后将此牌置入你的牌堆。', 'maggot',
    { derivedOnly: true }),
  card('15', '魔咒', 'audio', '沉默一个随从，然后使其获得+3/+3。', 'hex', { targetRules: unitTarget }),
  card('16', '愚忠', 'image', '没有技能的己方随从拥有+2/+2。没有可用技能次数或处于沉默的随从也享受该效果。', 'loyalty', { durability: 3 }),
  card('17', '怜悯', 'audio', '若你的牌堆中的牌各不相同，则唤醒一个随从。', 'mercy',
    { targetRules: { ...unitTarget, unitState: 'dormant' } }),
  card('18', '彼岸花之海', 'image', '每当敌方角色受到你的卡牌伤害后，为你恢复等量生命值。', 'spellVamp',
    { durability: 3, triggers: [reaction('RECEIVE_DAMAGE', 'after', 'spellVamp', { positiveValue: true, targetScope: 'opponent' })] }),
  card('crystal-ball', '魔法水晶球', 'audio',
    '记录当前对局状态，覆盖你的旧记录。你的回合正常结算结束后，若你有记录，则令你选择一项：终止当前结算并回到记录时的对局状态，保留玩家已知信息；或遗弃记录。（不消耗能量且不增加负担）',
    'recordCrystalBall', { id: crystalBallId, derivedOnly: true, noEnergyCost: true, noPlayBurden: true }),
  ...avalonPoems,
]

export const avalonCatalog: Catalog = {
  units: Object.fromEntries([...avalonUnits, merlinObserver].map(item => [item.id, item])),
  cards: Object.fromEntries(avalonCards.map(item => [item.id, item])),
}

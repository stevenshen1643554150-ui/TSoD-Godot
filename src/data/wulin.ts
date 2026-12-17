import type { WulinRule } from '../engine/wulinEffects'
import { pluginTargetRules, type CardDefinition, type Catalog, type Effect, type Skills, type Trigger, type UnitDefinition } from '../engine/model'

const pack = 'wulin'
const fx = (wulin: WulinRule, target?: Effect['target']): Effect => ({ handler: 'wulin', wulin, target })
const passive = (event: Trigger['event'], stage: 'when' | 'after', rule: WulinRule, options: Partial<Trigger> = {}): Trigger =>
  ({ scope: 'owner', ...options, event, stage, effect: fx(rule) })
const incoming = (rule: WulinRule): Trigger => ({
  scope: 'any', event: 'RECEIVE_DAMAGE', stage: 'numeric', effect: fx(rule),
})
const active = (rule: WulinRule, perGame?: number): NonNullable<Skills['active']> =>
  ({ cost: 0, effects: [fx(rule)], perGame })
const unit = (id: string, name: string, baseAttack: number, baseMaxHealth: number, description: string,
  skills: Skills = {}, extras: Partial<UnitDefinition> = {}): UnitDefinition =>
  ({ id: pack + '-' + id, pack, name, baseAttack, baseMaxHealth, baseSleep: 3, description, appearance: 'violet', skills, ...extras })
export const wulinMasterId = 'wulin-grandmaster'
export const wulinMasterAppearanceCondition = '若你的手牌中有七张不同的“武林大会”「插件」牌（强化前后视为相同牌），则你的回合内，令你选择一项：1.以“宗师”替换一个己方随从（不论其是否入场或存活）；2.无事发生。每局限一次。'
export const wulinUnits = [
  unit('pietro', '皮埃特罗', 6, 6, '技能一：你的「插件」牌不消耗能量且不增加负担。\n技能二：若此随从配备着「插件」，则拥有【穿心】。',
    {}, { aura: 'pietroPlugins' }),
  unit('kamiizumi', '上泉信纲', 5, 5,
    '技能一：每当你对此随从使用一张“武林大会”牌后，使此随从获得1枚印记。\n技能二：主动：消耗此随从的3枚印记，令其发动攻击。',
    { active: active('kamiizumiAttack'), passive: [passive('PLAY_CARD', 'after', 'kamiizumiMark')] }, { marks: {} }),
  unit('bayard', '巴亚尔', 6, 6,
    '技能一：每当一个拥有【格挡】的角色受到伤害时，使此随从获得1枚印记。若此随从正在发动主动技能，则额外获得1枚。\n技能二：主动：使此随从失去所有印记。每以此失去1枚印记，便随机选择一个存活的敌方角色，对其造成1点伤害。',
    { active: active('bayardVolley'), passive: [incoming('bayardMark')] }, { marks: {} }),
  unit('smith', '锻刀匠', 3, 7, '主动：强化你的手牌中所有尚未强化的“武林大会”「插件」牌。每局限三次。',
    { active: active('smith', 3) }),
  unit('quixote', '堂·吉诃德', 4, 5, '每当你或此随从受到伤害时，若受伤者拥有【格挡】，则使另一方获得【格挡】。',
    { passive: [incoming('quixote')] }),
  unit('muguiying', '穆桂英', 4, 7, '每当此随从攻击并击杀一个随从后，若此随从配备着“长杖”，则令其攻击敌方牌手。',
    { passive: [passive('RECEIVE_DAMAGE', 'after', 'muguiying', { attackDamage: true, eligible: 'attackKill' })] }),
  unit('malgana', '麦尔加娜', 3, 7, '每当此随从攻击时，将一张“暗箭”置入你的牌堆。',
    { passive: [passive('ATTACK', 'when', 'malgana', { selfTarget: true })] }),
  unit('morgan', '摩根', 6, 6,
    '技能一：此随从的「插件」不会在其受到伤害时失去耐久。\n技能二：每当此随从阵亡后，将其「插件」随机移至一个未配备「插件」的其他己方随从身上。',
    { passive: [passive('DEATH', 'after', 'morganTransfer', { selfTarget: true })] }, { aura: 'morganPlugins' }),
  unit('ronin', '浪人', 3, 6, '每当你使用一张幻影「音轨」牌后，本回合结束时，释放一张你的牌堆底牌的复制。',
    { passive: [passive('PLAY_CARD', 'after', 'ronin', { playedType: 'audio' })] }),
  unit('huangdong', '黄冬', 4, 5, '每当此随从造成伤害时，此随从每有1点攻击力，便使伤害值+1，每回合限一次。',
    { passive: [{ ...incoming('huangdongDamage'), selfTarget: true, perTurn: 1, eligible: 'pendingDamage' }] }),
  unit('grandmaster', '宗师', 10, 10, '无法加入构筑。', {}, { derivedOnly: true, infiniteAttack: true, infiniteHealth: true }),
]

export const vitalPointOptions = [
  { id: 'energy', label: '减少4点能量上限', artwork: 'wulin/9.option1', file: '死穴·选项1' },
  { id: 'discard', label: '随机弃置四张手牌', artwork: 'wulin/9.option2', file: '死穴·选项2' },
  { id: 'units', label: '随机消灭两个己方随从', artwork: 'wulin/9.option3', file: '死穴·选项3' },
  { id: 'surrender', label: '投降', artwork: 'wulin/9.option4', file: '死穴·选项4' },
] as const

export const trumpOptions = [
  { id: 'remove', label: '将手牌移出对局', artwork: 'wulin/5.option1', file: '杀手锏·选项1' },
  { id: 'exchange', label: '以已移出对局的牌替换手牌', artwork: 'wulin/5.option2', file: '杀手锏·选项2' },
] as const

export const forgeOptions = [
  { id: 'copies', label: '将两张“锻刀”置于牌堆底', artwork: 'wulin/7.option1', file: '锻刀·选项1' },
  { id: 'blade', label: '销毁牌堆中的“锻刀”以铸造斩首大刀', artwork: 'wulin/7.option2', file: '锻刀·选项2' },
] as const

export const wulinOptionArtwork: Readonly<Partial<Record<string, readonly { label: string; artwork: string; file: string }[]>>> = {
  'wulin-5': trumpOptions,
  'wulin-7': forgeOptions,
  'wulin-9': vitalPointOptions,
}

const unitTarget = { side: 'either', kind: 'unit', excludeImmune: true } as const
const card = (number: string, name: string, type: CardDefinition['type'], description: string,
  rule?: WulinRule, extras: Partial<CardDefinition> = {}): CardDefinition => ({
  id: pack + '-' + number, pack, name, type, description, targetRules: 'none',
  effects: rule ? [fx(rule, extras.targetRules && extras.targetRules !== 'none' ? 'selected' : undefined)] : [],
  triggers: [], ...extras,
})
const audio = (number: string, name: string, description: string, rule: WulinRule, extras?: Partial<CardDefinition>) =>
  card(number, name, 'audio', description, rule, extras)
const plugin = (number: string, name: string, durability: number, description: string, upgrade?: string) =>
  card(number, name, 'plugin', description, undefined, { durability, pluginUpgrade: upgrade && pack + '-' + upgrade,
    targetRules: pluginTargetRules, derivedOnly: number.includes('.') || number === '7.1' })

export const wulinCards = [
  audio('1', '瀑布修行', '随机查看你的牌堆中的三张牌的幻影复制，将其中一张置于你的牌堆底。执行三次。', 'waterfall'),
  audio('2', '缴械', '眩晕一个随从，然后摧毁其「插件」。', 'disarm', { targetRules: unitTarget }),
  audio('3', '克敌制胜', '消灭一个随从。你的能量上限至少为X才能使用。X初始为1，目标每满足一项便翻倍：没有印记、没有增益、未配备「插件」。',
    'overcome', { targetRules: { ...unitTarget, overcomeThreshold: true } }),
  plugin('4', '令牌', 1, '装备者的对位随从处于【眩晕】。', '4.1'),
  plugin('4.1', '令牌（强化）', 1, '装备者的对位随从处于【眩晕】和【沉默】。'),
  audio('5', '杀手锏', '选择一项：将你的所有手牌移出对局；或将你的手牌替换为你移出对局的牌。', 'trump'),
  plugin('6', '双节棍', 4, '效果一：每当装备者攻击一个拥有【格挡】的角色时，对攻击目标造成1点伤害，然后使装备者获得【格挡】。\n效果二：若装备者拥有【格挡】，则其攻击不消耗能量。', '6.1'),
  plugin('6.1', '双节棍（强化）', 4, '效果一：每当装备者攻击一个拥有【格挡】的角色时，对攻击目标造成1点伤害，然后使装备者获得【格挡】。\n效果二：若装备者拥有【格挡】，则其攻击不消耗能量且不增加负担。'),
  audio('7', '锻刀', '选择一项：将两张“锻刀”置于你的牌堆底；或销毁你牌堆中的所有“锻刀”，将一张耐久等同于销毁数量的“斩首大刀”置入你的手牌。', 'forge'),
  plugin('7.1', '斩首大刀', 1, '此「插件」每有1层耐久，装备者便拥有+1攻击力。', '7.2'),
  plugin('7.2', '斩首大刀（强化）', 1, '效果一：此「插件」每有1层耐久，装备者便拥有+1/+1。\n效果二：每当装备者受到伤害时，改为使此「插件」减少等量耐久。'),
  card('8', '复苏', 'image', '主动：记录你的生命值。若已记录，则改为将你的生命值变为记录的数值。每回合限一次。',
    undefined, { durability: 3, active: { cost: 0, perTurn: 1, effects: [fx('recover')] } }),
  card('9', '死穴', 'cipher', '当己方「影像」被摧毁后，令敌方牌手从可执行的选项中选择一项：减少4点能量上限；随机弃置四张手牌；随机消灭两个己方随从；投降。',
    undefined, { triggers: [passive('IMAGE_DESTROY', 'after', 'vitalPoint')], cipherOnOwnTurn: true }),
  audio('10', '修炼', '对一个随从造成1点伤害，将一张“修炼”置入该随从所属牌手的牌堆，然后若该随从仍存活，则按此伤害的基数（计入卡牌伤害增益）的两倍为其恢复生命。',
    'practice', { targetRules: unitTarget }),
  plugin('11', '武术秘籍', 6, '每当装备者发动技能后，额外发动一次，然后摧毁此「插件」。', '11.1'),
  plugin('11.1', '武术秘籍（强化）', 6, '装备者的技能额外发动一次。'),
  audio('12', '磨砺锋刃', '重置一个随从的「插件」耐久，然后将你的出牌负担变为1。', 'sharpen', { targetRules: { ...unitTarget, requiresPlugin: true } }),
  audio('13', '心中的热血', '被查看后释放，弃置后释放，抽到后释放，随机使一个己方随从获得+1/+1。', 'hotBlood',
    { onViewed: [fx('hotBlood')], onDraw: [fx('hotBlood')], onDiscard: [fx('hotBlood')] }),
  plugin('14', '长杖', 5, '装备者拥有【谨慎】。', '14.1'),
  plugin('14.1', '长杖（强化）', 5, '装备者拥有【谨慎】和【暴走】。'),
  card('15', '武德充沛', 'cipher', '当敌方牌手下一次使用「插件」牌时，无效之，并将其置入你的手牌。',
    undefined, { triggers: [passive('PLAY_CARD', 'when', 'honor', { scope: 'opponent', playedType: 'plugin' })] }),
  audio('19', '休战', '使所有角色获得【格挡】。', 'truce'),
  plugin('16', '拳刃', 5, '装备者拥有【横扫】，且攻击力至多为3。', '16.1'),
  plugin('16.1', '拳刃（强化）', 5, '装备者拥有【横扫】。'),
  plugin('17', '护心铠', 6, '效果一：装备者无法换位。\n效果二：每当装备者受到伤害时，令你投掷骰子。若点数大于等于4，则使其获得【格挡】。每回合限两次。', '17.1'),
  plugin('17.1', '护心铠（强化）', 6, '每当装备者受到伤害时，令你投掷骰子。若点数大于等于4，则使其获得【格挡】。每回合限成功两次。'),
  card('18', '最终通牒', 'image', '你无法使用手牌。\n你的回合内，当此「影像」被摧毁后，直到你的下个回合结束，你的幻影手牌不消耗能量且不增加负担，转而消耗你的1点生命值，且你每以此法使用一张牌，便使生命值消耗+1。生命值不足时仍可使用。',
    undefined, { durability: 3, triggers: [passive('IMAGE_DESTROY', 'after', 'ultimatum', { selfTarget: true })] }),
  audio('20', '暗箭', '抽到后释放。随机对一个生命值最低的敌方角色造成1点伤害。令你抽一张牌，本回合结束时，将一张“暗箭”置入你的牌堆。',
    'dart', { onDraw: [fx('dart')], derivedOnly: true }),
]
export const wulinCatalog: Catalog = {
  units: Object.fromEntries(wulinUnits.map(item => [item.id, item])),
  cards: Object.fromEntries(wulinCards.map(item => [item.id, item])),
}

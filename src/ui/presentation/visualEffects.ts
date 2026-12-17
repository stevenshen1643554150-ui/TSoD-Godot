import type { GameEvent, PlayerId } from '../../engine/events'
import type { Card, CardDefinition, Catalog, Effect, EffectOrigin, GameState } from '../../engine/model'
import type { PendingView, ViewOption } from '../../engine/view'
import { publishedContent } from '../../data/publishedContent'
import { defaultEntryAnimations } from './unitEntryAnimations'

export const visualEffects = {
  claw: '爪痕', slash: '刀痕', sword: '剑痕', arrow: '箭矢插入', hammer: '锤击', blast: '小型爆炸', 'large-blast': '大型爆炸',
  'mushroom-blast': '蘑菇云爆炸',
  laser: '指向激光', 'sniper-scan': '狙击镜游荡瞄准', 'sniper-shot': '狙击镜锁定开火',
  meteor: '陨石砸落', fire: '喷火', ice: '喷冰', poison: '喷毒', lightning: '雷电',
  'judgement-lightning': '蓝色落雷', 'execution-lightning': '紫色雷暴', 'rising-cross-cuts': '双节棍舞花', 'fist-stamp': '灼红拳印',
  'crimson-cut': '红刃一闪', 'alternating-arrows': '黑白回环', 'quake-fissure': '地裂震波',
  'sword-handoff': '授剑', 'shield-handoff': '授盾',
  'dagger-draw': '小刀出鞘',
  portal: '打开传送门',
  'fang-bite': '獠牙啃咬',
  'throw-dirt-bomb': '投掷 · 土质炸弹', 'throw-egg': '投掷 · 飞鸡蛋', 'throw-cake': '投掷 · 蛋糕',
  'throw-beer': '投掷 · 啤酒瓶', 'throw-hammer': '投掷 · 锤子', 'throw-slipper': '投掷 · 拖鞋',
  'rapid-burst': '扇形三连发',
  'drift-heart': '飘动的爱心', 'drift-soul': '飘动的灵魂',
  'heal-green': '治疗绿光', 'heal-gold': '治疗金光', steal: '偷取数值', mark: '获得印记',
  'buff-gold': '增益金光', 'buff-up': '增益上箭头', 'debuff-black': '减益黑光', 'debuff-down': '减益下箭头',
  mute: '沉默闭麦', 'block-break': '格挡碎盾', tough: '坚韧', keen: '穿心', heavy: '重击',
  sweep: '横扫', chain: '连锁', 'gold-chain': '金色锁链', 'rune-chain': '紫色咒文灯带',
  cloak: '魔免披风', taunt: '玄惑挑衅', frenzy: '暴走愤怒',
  cunning: '狡诈', curse: '施加诅咒', repair: '修复', wake: '唤醒', enter: '入场', leave: '退场', unstun: '解除眩晕',
  'crystal-ball': '魔法水晶球',
  'skill-rays-red': '常规技能 · 红', 'skill-rays-orange': '常规技能 · 橙', 'skill-rays-yellow': '常规技能 · 黄',
  'skill-rays-green': '常规技能 · 绿', 'skill-rays-blue': '常规技能 · 蓝', 'skill-rays-indigo': '常规技能 · 靛',
  'skill-rays-violet': '常规技能 · 紫', 'skill-rays-black': '常规技能 · 黑', 'skill-rays-white': '常规技能 · 白',
  'laser-sweep': '旋转激光扫荡', 'fire-sweep': '火柱扫荡', 'water-sweep': '水流扫荡', 'meteor-shower': '流星雨', 'half-meteor': '半场星雨', armageddon: '末世降临',
  'laser-column-red': '红色激光柱', 'laser-column-blue': '蓝色激光柱', 'laser-column-green': '绿色激光柱',
  'holy-column': '圣光柱扫荡', 'dark-column': '黑魔法柱扫荡',
  'half-fire': '半场喷火', 'field-fire': '全场喷火', 'half-poison': '半场毒雾', 'full-poison': '全场毒雾',
  'half-ice': '半场喷冰', 'full-ice': '全场喷冰', 'half-quake': '半场地震', 'full-quake': '全场地震',
  'half-hail': '半场冰雹', 'full-hail': '全场冰雹', 'half-arrows': '半场箭雨', 'full-arrows': '全场箭雨',
  'half-swords': '半场圣剑雨', 'full-swords': '全场圣剑雨',
} as const
export type VisualEffect = keyof typeof visualEffects

// The siphon travels from the depleted unit to the recipient.
export function transfersFromSource(cue: { kind: string; value?: number }) {
  return cue.kind === 'stats' && (cue.value ?? 0) > 0
}
const defaultSkillVisual = 'skill-rays-yellow'
export type EffectAssignment = VisualEffect | 'none'
const replacementOnly = ['eject', 'earth', 'glow', 'mist', 'rappel', 'spotlight', 'window'] as const
export type ReplacementAnimation = 'portal' | typeof replacementOnly[number]
export type AssignedValue = EffectAssignment | ReplacementAnimation
export type EffectAssignments = Record<string, AssignedValue>
export const isReplacementOnly = (value: AssignedValue | undefined): value is Exclude<ReplacementAnimation, 'portal'> =>
  replacementOnly.some(style => style === value)
function assignedEffect(assignments: EffectAssignments, key: string): EffectAssignment | undefined {
  const value = assignments[key]
  return isReplacementOnly(value) ? undefined : value
}
const areaIds = [
  'laser-sweep', 'fire-sweep', 'water-sweep', 'meteor-shower', 'half-meteor', 'armageddon', 'half-fire', 'field-fire', 'half-poison', 'full-poison',
  'laser-column-red', 'laser-column-blue', 'laser-column-green', 'holy-column', 'dark-column',
  'half-ice', 'full-ice', 'half-quake', 'full-quake', 'half-hail', 'full-hail', 'half-arrows', 'full-arrows', 'half-swords', 'full-swords',
] as const satisfies readonly VisualEffect[]
export type AreaEffect = typeof areaIds[number]
const areas = new Set<VisualEffect>(areaIds)
export const isAreaEffect = (value: AssignedValue | undefined): value is AreaEffect =>
  value !== undefined && value !== 'none' && !isReplacementOnly(value) && areas.has(value)

const defaults: Partial<Record<string, VisualEffect>> = {
  allCharacterDamage: 'laser-sweep', playerCardDamage: 'rapid-burst', paidCardVolley: 'half-arrows',
  randomDamagePerEnergy: 'half-arrows', lowestEnemyDamage: 'sniper-scan', heal: 'heal-green', healAllies: 'heal-green',
  premeditation: 'heal-gold', addMarks: 'mark', marksPerRemainingEnergy: 'mark', recordDamageMarks: 'mark',
  clearMarks: 'debuff-down', modifyStats: 'buff-up', cleanseAndSilence: 'mute', stunOrDestroy: 'hammer',
  stunAndSilenceOpposite: 'mute', destroyUnit: 'slash', sacrificeGuard: 'gold-chain', giveRandomBlock: 'shield-handoff',
  wake: 'wake', reduceRandomSleep: 'wake', reduceAllAlliedSleep: 'wake', leave: 'leave', healSwapAndMark: 'heal-green',
  atOwnTurnStart: 'buff-up', freeNextAction: 'buff-gold', gainViewOptions: 'buff-up', freezePlayBurden: 'curse',
  recordSkill: 'crystal-ball', interceptDamage: 'gold-chain', swapHealthAndDurability: 'steal', replaceDamageWithCard: 'sniper-scan',
  atOwnTurnEnd: 'curse', atOpponentTurnEnd: 'curse', skipTurnDraw: 'curse',
  'star:meteorRoll': 'meteor', 'star:meteorAfter': 'meteor', 'star:meteorShower': 'meteor-shower',
  'star:showerPoint': 'meteor', 'star:starImpact': 'meteor', 'star:sagittarius': 'sniper-shot', 'star:leo': 'claw',
  'star:cancerScatter': 'half-arrows', 'star:scatterEnemyPoint': 'arrow', 'star:execution': 'sword',
  'star:deformRoll': 'skill-rays-violet', 'star:deformAfter': 'debuff-down', 'star:starlight': 'wake',
  'star:oneSleep': 'wake', 'star:taurus': 'wake', 'star:virgoSix': 'tough', 'star:virgoFinish': 'buff-gold',
  'potato:firewalker': 'fire-sweep', 'potato:tamelaBurst': 'large-blast', 'potato:burnPowder': 'blast',
  'potato:jackDamage': 'arrow', 'potato:cloudBuff': 'buff-gold', 'potato:prince': 'buff-up',
  'gods:armageddon': 'armageddon', 'gods:smiteEnemies': 'half-swords', 'gods:stunTarget': 'lightning',
  'gods:gluttony': 'fang-bite', 'gods:sin': 'curse', 'gods:eden': 'taunt', 'gods:overheal': 'lightning',
  'gods:wakeShortest': 'wake', 'gods:divineGaze': 'curse', 'gods:divineAid': 'rune-chain',
  'gods:leviathanBurst': 'half-poison', 'gods:healingRainPoint': 'heal-gold', 'gods:healingRain': 'heal-gold',
  'gods:flamingSword': 'fire', 'gods:forbiddenFruit': 'blast', 'gods:arbitration': 'curse', 'gods:brand': 'mark',
  'knight:thrownSword': 'sword', 'knight:infiltrate': 'curse', 'knight:bedivere': 'debuff-down',
  'knight:comboAttack': 'buff-up', 'knight:shrapnel': 'half-arrows', 'knight:shrapnelPoint': 'arrow', 'knight:retreatAll': 'leave',
  'knight:fortify': 'buff-gold', 'knight:legacyWake': 'wake', 'knight:sealCity': 'curse', 'knight:sealCityLock': 'curse',
  'knight:royalPresence': 'debuff-down', 'knight:defenses': 'repair', 'knight:ancestralEcho': 'gold-chain',
  'knight:randomAllyStats': 'buff-up', 'knight:grantImmunity': 'cloak', 'knight:cleanseHighestOther': 'mute',
  'knight:assault': 'sword', 'knight:grail': 'heal-gold', 'knight:temple': 'buff-up',
  'knight:arthurSkipDraw': 'curse',
  'star:shroud': 'cloak', 'star:aquariusShield': 'tough', 'star:penalty': 'lightning',
  'star:wish': 'buff-gold', 'star:guardian': 'buff-gold',
  'potato:shield': 'shield-handoff', 'potato:oppositeAttack': 'hammer', 'potato:lastStand': 'buff-gold',
  'potato:undertakerEnter': 'buff-up', 'potato:undertakerWake': 'buff-up', 'potato:backlash': 'blast', 'potato:shatterImages': 'blast',
  'potato:stealTop': 'steal', 'potato:makePhantom': 'curse',
  'potato:voodooDamage': 'poison',
  'gods:descend': 'wake', 'gods:remielDeath': 'wake', 'gods:remielWake': 'mark',
  'gods:reduceOwnSleep': 'wake',
  'gods:luciferStrike': 'lightning', 'gods:seal': 'curse', 'gods:doubleCost': 'curse', 'gods:protection': 'gold-chain',
  'gods:divineWill': 'blast', 'gods:manna': 'heal-gold', 'gods:scheduleRelief': 'heal-gold', 'gods:relief': 'heal-gold',
  'gods:bottledSpirit': 'heal-green', 'gods:graceEye': 'heal-gold', 'gods:judgementEye': 'judgement-lightning',
  'gods:executionEye': 'execution-lightning', 'gods:blessingEye': 'tough',
  gainMarkBuffs: 'buff-up', decayImage: 'debuff-down', toggleDeployment: 'leave', onAlliedSwap: 'buff-up',
  freeNextPlay: 'buff-gold', energyPerUndeployed: 'buff-gold', refundPlay: 'buff-gold', gainEnergy: 'buff-gold',
  'capital:bribe': 'steal', 'capital:overdraft': 'curse', 'capital:barrier': 'tough',
  'capital:opportunity': 'buff-gold', 'capital:closingRefund': 'buff-gold',
  'capital:credit': 'buff-gold', 'capital:bear': 'curse', 'capital:debt': 'curse', 'capital:durability': 'repair',
  'avalon:merlin': 'crystal-ball', 'avalon:greenKnight': 'tough', 'avalon:agravain': 'alternating-arrows',
  'avalon:merlinMarks': 'mark', 'avalon:merlinTransform': 'crystal-ball', 'avalon:merlinCrystalBall': 'crystal-ball',
  'avalon:recordCrystalBall': 'crystal-ball',
  'avalon:pellinore': 'buff-gold', 'avalon:balin': 'debuff-down', 'avalon:taliesin': 'buff-gold',
  'avalon:morganaTurn': 'buff-gold', 'avalon:battleOfTrees': 'buff-up', 'avalon:songOfWind': 'buff-gold',
  'avalon:spoilsOfAnnwn': 'wake', 'avalon:chiefBard': 'buff-gold', 'avalon:caerSidi': 'wake',
  'avalon:songOfWorlds': 'chain', 'avalon:chairOfCeridwen': 'repair',
  'avalon:deathOmen': 'curse', 'avalon:swordInStone': 'sword-handoff', 'avalon:strangeBeast': 'wake',
  'avalon:beheadingChallenge': 'buff-gold', 'avalon:returnBlow': 'sword', 'avalon:lakeReflection': 'skill-rays-blue',
  'avalon:vanity': 'steal', 'avalon:selfDestruct': 'curse', 'avalon:unforeseenFuture': 'crystal-ball', 'avalon:defy': 'curse',
  'avalon:blindLove': 'slash', 'avalon:wisdom': 'debuff-down', 'avalon:pawn': 'slash', 'avalon:duel': 'sword',
  'avalon:calamity': 'debuff-black', 'avalon:maggot': 'curse', 'avalon:hex': 'mute', 'avalon:mercy': 'wake',
  'avalon:spellVamp': 'heal-green',
  'wulin:kamiizumiMark': 'mark', 'wulin:kamiizumiAttack': 'crimson-cut', 'wulin:bayardMark': 'mark',
  'wulin:bayardVolley': 'fist-stamp', 'wulin:bayardPoint': 'fist-stamp', 'wulin:smith': 'repair', 'wulin:quixote': 'tough', 'wulin:muguiying': 'rising-cross-cuts',
  'wulin:malgana': 'skill-rays-indigo', 'wulin:morganTransfer': 'sword-handoff', 'wulin:ronin': 'skill-rays-white',
  'wulin:waterfall': 'skill-rays-blue', 'wulin:disarm': 'heavy', 'wulin:overcome': 'sword', 'wulin:trump': 'skill-rays-black',
  'wulin:forge': 'repair', 'wulin:recover': 'heal-gold', 'wulin:vitalPoint': 'curse', 'wulin:practice': 'hammer',
  'wulin:sharpen': 'repair', 'wulin:hotBlood': 'buff-up', 'wulin:honor': 'steal', 'wulin:truce': 'shield-handoff',
  'wulin:ultimatum': 'buff-gold', 'wulin:dart': 'arrow',
  archiveDiscardTop: 'skill-rays-indigo', drawAndFreeAction: 'buff-gold', factorySupply: 'skill-rays-orange',
  destroyDeck: 'skill-rays-black', rebuildFromRemoved: 'skill-rays-indigo', crusade: 'skill-rays-red',
  offerDeckView: 'crystal-ball', offerDeckTops: 'crystal-ball', copyPlayedCard: 'skill-rays-indigo',
  placeDerivedCipher: 'skill-rays-violet', setDiscardCipher: 'skill-rays-violet', setPlayerDie: 'skill-rays-violet',
  'capital:angel': 'buff-up', 'capital:bubble': 'debuff-down', 'capital:bull': 'buff-up',
  'capital:charlie': 'skill-rays-black', 'capital:closingChoice': 'skill-rays-indigo', 'capital:deadCat': 'heal-gold',
  'capital:divineDraw': 'skill-rays-yellow',
  'capital:forecast': 'crystal-ball', 'capital:gamble': 'skill-rays-orange', 'capital:gini': 'skill-rays-green',
  'capital:gordon': 'skill-rays-violet', 'capital:haltClose': 'mute', 'capital:loadedDie': 'skill-rays-violet',
  'capital:marketStart': 'skill-rays-blue', 'capital:risk': 'skill-rays-orange', 'capital:spread': 'skill-rays-indigo',
  'capital:trade': 'skill-rays-green', 'capital:restructure': 'skill-rays-indigo', 'capital:recall': 'gold-chain',
  'gods:baptism': 'skill-rays-white', 'gods:betrayal': 'rune-chain', 'gods:bottle': 'skill-rays-green',
  'gods:eyes': 'skill-rays-white', 'gods:leviathanClaim': 'skill-rays-black', 'gods:leviathanRelease': 'skill-rays-indigo',
  'gods:tithe': 'debuff-down', 'gods:transformLucifer': 'skill-rays-red',
  'knight:arthurGainCard': 'skill-rays-yellow', 'knight:cityBuild': 'repair', 'knight:gaheris': 'skill-rays-indigo',
  'knight:galahad': 'skill-rays-red', 'knight:grantSword': 'sword-handoff', 'knight:kai': 'skill-rays-white',
  'knight:lakeLady': 'skill-rays-blue', 'knight:lakeTrip': 'skill-rays-indigo',
  'potato:bringPowderToTop': 'skill-rays-orange', 'potato:edgeAttack': 'skill-rays-red',
  'potato:elementalist': 'skill-rays-violet', 'potato:jackDiscard': 'skill-rays-black', 'potato:powderOne': 'skill-rays-orange',
  'potato:powderTwo': 'skill-rays-orange', 'potato:reap': 'skill-rays-green', 'potato:salvageTop': 'skill-rays-green',
  'potato:setCipher': 'skill-rays-violet', 'potato:soulAfterAttack': 'debuff-down', 'potato:war': 'skill-rays-red',
  'star:astrology': 'crystal-ball', 'star:aurora': 'skill-rays-blue', 'star:aquariusGain': 'heal-green',
  'star:butterfly': 'lightning', 'star:cancer': 'skill-rays-orange', 'star:capricorn': 'skill-rays-violet',
  'star:diana': 'crystal-ball', 'star:disaster': 'rune-chain', 'star:gemini': 'skill-rays-violet',
  'star:pisces': 'skill-rays-blue', 'star:scorpio': 'skill-rays-red', 'star:starMovement': 'skill-rays-indigo',
  'star:wolf': 'skill-rays-red', 'star:wolfReward': 'skill-rays-orange',
}
const definitionEffects: Partial<Record<string, VisualEffect>> = {
  'classic-05:modifyStats': 'buff-gold',
  'potato-13:damage': 'slash',
  'gods-mamen:damage': 'drift-soul',
  'potato-11:potato:portals': 'portal',
  'potato-20:damage': 'blast',
  'constellations-16:star:ember': 'fire',
}
const effectName = (effect: Effect) => effect.star ?? effect.potato ?? effect.gods ?? effect.rule ?? effect.capital ?? effect.avalon ?? effect.wulin
export const effectTag = (effect: Effect) => [effect.handler, effectName(effect)].filter(Boolean).join(':')
export function defaultVisual(effect?: Effect, definitionId?: string, group?: string): VisualEffect | undefined {
  if (!effect) return undefined
  const tag = effectTag(effect)
  if (definitionId === 'constellations-11' && group === 'correct-guess') return 'half-meteor'
  return definitionEffects[definitionId + ':' + tag] ?? defaults[tag]
}

// Keys use authored effect identity and the trigger window, independent of card-instance IDs and run order.
function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, stableValue(item)]))
}
export function assignmentKey(id: string, group: string, effect?: Effect) {
  return id + '|' + group + (effect ? '|' + JSON.stringify(stableValue(effect)) : '')
}
export type EffectRow = { key: string; definitionId: string; name: string; description: string; group: string; kind: '随从' | '游戏牌'; tag: string; defaultFx?: AssignedValue;
  replacement?: 'minion' | 'player'; replacementOf?: string; entryOf?: string }
// These replacements resolve after a choice or a nested effect. The source
// may already have the new definition when the presentation reads it.
const transformations = new Map([
  ['capital:gordon', ['capital-10.1', 'capital-10.2']],
  ['gods:transformLucifer', ['gods-1.1']],
  ['gods:leviathanBurst', ['gods-2.1']],
])
const replacementHandlers = new Set(['offerReplacement', 'offerCopy', 'replaceSourceUnit', 'deployReplacements', 'changePlayerSkin', 'merlinTransform'])
const entryHandlers = new Set<Effect['handler']>(['toggleDeployment'])
const replacementHandler = (effect: Effect) => effect.avalon === 'merlinTransform' ? effect.avalon : effect.handler
function replacementDefault(definitionId: string, handler: string): ReplacementAnimation | undefined {
  if (definitionId === 'classic-18' && handler === 'offerReplacement') return 'portal'
  if (definitionId === 'classic-futiya' && handler === 'changePlayerSkin') return 'eject'
  if (definitionId === 'classic-futiya' && handler === 'deployReplacements') return 'rappel'
  if (definitionId === 'classic-fansuo' && handler === 'offerCopy') return 'mist'
  if (handler === 'replaceSourceUnit' && definitionId.startsWith('classic-duoluolisi')) return 'glow'
  if (handler === 'merlinTransform') return 'glow'
}
const replacementKey = (key: string) => key + '|replacement-animation'
const entryAnimationKey = (key: string) => key + '|entry-animation'
export const unitEntryKey = (definitionId: string) => assignmentKey(definitionId, 'entry')
export function unitEntryAnimation(definitionId: string, assignments: EffectAssignments): ReplacementAnimation | undefined {
  const animation = assignments[unitEntryKey(definitionId)] ?? defaultEntryAnimations[definitionId] ?? 'portal'
  return animation === 'portal' || isReplacementOnly(animation) ? animation : undefined
}
const triggerGroup = (event: string, stage?: string) => 'trigger:' + event + ':' + (stage ?? 'when')
const auraVisuals: Partial<Record<string, VisualEffect>> = {
  attackTough: 'tough', offTurnImmunity: 'cloak', tauntCunning: 'cunning', isolatedFrenzy: 'frenzy',
  heavyStrike: 'heavy', guardLowHealth: 'block-break', alliedEvade: 'cunning', deathSkillRepeat: 'chain',
  attackAsDice: 'lightning', firstCardDamage: 'buff-gold', extraCardDamage: 'buff-gold', attackStunned: 'heavy',
  vivianeSilence: 'mute', elaineGrail: 'skill-rays-white', morganaCiphers: 'skill-rays-violet', pietroPlugins: 'keen', morganPlugins: 'tough',
  burdenAttack: 'skill-rays-red', evelynSupport: 'skill-rays-green', freezePlayBurden: 'skill-rays-white',
  healthyOwnerAttackBan: 'curse', phantomDebt: 'skill-rays-black', predictMarket: 'skill-rays-blue',
  retainHealthRecord: 'skill-rays-indigo', taunt: 'taunt', warrenNeighbors: 'skill-rays-green',
}
const pluginEquipVisuals: Partial<Record<string, VisualEffect>> = {
  'knights-11.1': 'cloak', 'potato-18': 'curse',
  'wulin-4': 'heavy', 'wulin-4.1': 'mute', 'wulin-6': 'tough', 'wulin-6.1': 'tough',
  'wulin-7.1': 'buff-up', 'wulin-7.2': 'tough', 'wulin-11': 'chain', 'wulin-11.1': 'chain',
  'wulin-14': 'tough', 'wulin-14.1': 'frenzy', 'wulin-16': 'sweep', 'wulin-16.1': 'sweep',
  'wulin-17': 'tough', 'wulin-17.1': 'tough',
}
const pluginTriggerVisuals: Partial<Record<string, VisualEffect>> = { 'wulin-6': 'hammer', 'wulin-6.1': 'hammer' }
export const pluginEquipVisual = (id: string, assignments: EffectAssignments) =>
  assignedEffect(assignments, assignmentKey(id, 'equip')) ?? pluginEquipVisuals[id] ?? 'repair'
export const pluginReleaseVisual = (definition: Pick<CardDefinition, 'id' | 'type' | 'pack'>, assignments: EffectAssignments) =>
  definition.type === 'plugin' && definition.pack === 'wulin'
    ? assignedEffect(assignments, assignmentKey(definition.id, 'release')) ?? 'dagger-draw' : undefined
const delayedCardEffects: { id: string; group: string; effect: Effect }[] = [
  { id: 'potato-18', group: triggerGroup('RECEIVE_DAMAGE', 'after'), effect: { handler: 'potato', potato: 'voodooDamage' } },
  { id: 'constellations-11', group: 'correct-guess', effect: { handler: 'star', star: 'astrology' } },
]
const rowsByCatalog = new WeakMap<Catalog, readonly EffectRow[]>()
export function effectRows(catalog: Catalog): readonly EffectRow[] {
  const cached = rowsByCatalog.get(catalog)
  if (cached) return cached
  const result = new Map<string, EffectRow>()
  const add = (definition: { id: string; name: string; description?: string }, kind: EffectRow['kind'], group: string, effects: readonly Effect[]) => {
    for (const effect of effects) {
      const key = assignmentKey(definition.id, group, effect)
      const row = { key, definitionId: definition.id, name: definition.name, description: definition.description ?? '',
        group, kind, tag: effectTag(effect), defaultFx: defaultVisual(effect, definition.id, group) ?? (kind === '随从' ? defaultSkillVisual : undefined) }
      result.set(key, row)
      if (replacementHandlers.has(replacementHandler(effect)) || transformations.has(row.tag)) {
        result.set(replacementKey(key), { ...row, key: replacementKey(key),
          defaultFx: replacementDefault(definition.id, replacementHandler(effect)),
          replacement: effect.handler === 'changePlayerSkin' ? 'player' : 'minion', replacementOf: key })
      }
      if (entryHandlers.has(effect.handler)) {
        result.set(entryAnimationKey(key), { ...row, key: entryAnimationKey(key), group: 'entry-effect',
          defaultFx: undefined, replacement: 'minion', entryOf: key })
      }
      if (effect.followUp) add(definition, kind, group, [effect.followUp])
    }
  }
  for (const card of Object.values(catalog.cards)) {
    add(card, '游戏牌', 'play', card.effects)
    add(card, '游戏牌', 'active', card.active?.effects ?? [])
    add(card, '游戏牌', 'draw', card.onDraw ?? [])
    add(card, '游戏牌', 'view', card.onViewed ?? [])
    add(card, '游戏牌', 'discard', card.onDiscard ?? [])
    for (const trigger of card.triggers) add(card, '游戏牌', triggerGroup(trigger.event, trigger.stage), [trigger.effect])
    const addPlugin = (group: string, tag: string, defaultFx: VisualEffect) => {
      const key = assignmentKey(card.id, group)
      result.set(key, { key, definitionId: card.id, name: card.name, description: card.description,
        group, kind: '游戏牌', tag, defaultFx })
    }
    if (card.type === 'plugin') addPlugin('equip', 'pluginEquip', pluginEquipVisuals[card.id] ?? 'repair')
    if (card.type === 'plugin' && card.pack === 'wulin') addPlugin('release', 'pluginRelease', 'dagger-draw')
    const trigger = pluginTriggerVisuals[card.id]
    if (trigger) addPlugin(triggerGroup('ATTACK', 'when'), 'pluginImpact', trigger)
  }
  for (const { id, group, effect } of delayedCardEffects) {
    if (catalog.cards[id]) add(catalog.cards[id], '游戏牌', group, [effect])
  }
  for (const unit of Object.values(catalog.units)) {
    const key = unitEntryKey(unit.id)
    result.set(key, { key, definitionId: unit.id, name: unit.name, description: unit.description ?? '',
      group: 'entry', kind: '随从', tag: 'entry', replacement: 'minion', defaultFx: defaultEntryAnimations[unit.id] ?? 'portal' })
    if (unit.id === 'wulin-grandmaster') {
      const key = replacementKey(assignmentKey(unit.id, 'masterOffer'))
      result.set(key, { key, definitionId: unit.id, name: unit.name, description: unit.description ?? '',
        group: 'masterOffer', kind: '随从', tag: 'wulin:masterOffer', replacement: 'minion', defaultFx: 'none' })
    }
    add(unit, '随从', 'active', unit.skills.active?.effects ?? [])
    add(unit, '随从', 'marks', unit.marks?.onLimit ?? [])
    for (const trigger of unit.skills.passive ?? []) add(unit, '随从', triggerGroup(trigger.event, trigger.stage), [trigger.effect])
    if (unit.aura) {
      const key = assignmentKey(unit.id, 'aura')
      result.set(key, { key, definitionId: unit.id, name: unit.name, description: unit.description ?? '',
        group: 'aura', kind: '随从', tag: unit.aura, defaultFx: auraVisuals[unit.aura] })
    }
  }
  const rows = [...result.values()]
  rowsByCatalog.set(catalog, rows)
  return rows
}
const previousStorageKey = 'tsod.battle-effect-assignments.v1'
const storageKey = 'tsod.battle-effect-assignments.v2'
const previousDefaults: Readonly<Record<string, VisualEffect>> = {
  [assignmentKey('avalon-merlin', 'active', { handler: 'avalon', avalon: 'merlin' })]: 'curse',
  [assignmentKey('avalon-agravain', 'active', { handler: 'avalon', avalon: 'agravain' })]: 'chain',
  [assignmentKey('gods-21.2', triggerGroup('DRAW', 'when'), { handler: 'gods', gods: 'judgementEye' })]: 'lightning',
  [assignmentKey('gods-21.3', triggerGroup('RECEIVE_DAMAGE', 'numeric'), { handler: 'gods', gods: 'executionEye' })]: 'sword',
  [assignmentKey('wulin-muguiying', triggerGroup('RECEIVE_DAMAGE', 'after'), { handler: 'wulin', wulin: 'muguiying' })]: 'sweep',
  [assignmentKey('wulin-bayard', 'active', { handler: 'wulin', wulin: 'bayardVolley' })]: 'hammer',
  [assignmentKey('wulin-kamiizumi', 'active', { handler: 'wulin', wulin: 'kamiizumiAttack' })]: 'sword',
}
export function readEffectAssignments(): EffectAssignments {
  try {
    const online = import.meta.env.MODE === 'online'
    const raw = online ? null : localStorage.getItem(storageKey)
    const saved: object = online ? publishedContent?.effectAssignments ?? {}
      : JSON.parse(raw ?? localStorage.getItem(previousStorageKey) ?? '{}') ?? {}
    return normalizeEffectAssignments(online || raw !== null ? saved : Object.fromEntries(
      Object.entries(saved).filter(([key, value]) => previousDefaults[key] !== value)))
  } catch { return {} }
}
export function saveEffectAssignments(assignments: EffectAssignments) {
  localStorage.setItem(storageKey, JSON.stringify(assignments))
}

type SavedEffectAssignment = AssignedValue | 'full-fire'
export function normalizeEffectAssignments(saved: object): EffectAssignments {
  return Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, SavedEffectAssignment] =>
    entry[1] === 'none' || isReplacementOnly(entry[1]) || entry[1] === 'full-fire' ||
      (typeof entry[1] === 'string' && Object.hasOwn(visualEffects, entry[1])))
    .map(([key, value]) => [key, updatedEffectAssignment(key, value)]))
}

export function fixedEffectAssignments(rows: readonly EffectRow[], saved: Readonly<Record<string, SavedEffectAssignment>>): EffectAssignments {
  return Object.fromEntries(rows.map(row => [row.key, updatedEffectAssignment(row.key, saved[row.key] ?? row.defaultFx ?? 'none')]))
}

function updatedEffectAssignment(key: string, value: SavedEffectAssignment): AssignedValue {
  if (value !== 'full-fire') return value
  return key.startsWith('potato-huoyanxingzhe|trigger:') && key.endsWith('"potato":"firewalker"}') ? 'fire-sweep' : 'field-fire'
}

export type AreaFrame = {
  id: string
  style: AreaEffect
  owner: PlayerId
  source: string
  phase: 'start' | 'travel' | 'hit' | 'paused' | 'continue' | 'finish'
  target?: string
  holdForChoice?: true
}
export const sweepFadeMs = 360
export const streamSweepTiming = {
  'fire-sweep': { travel: 340, hit: 265 },
  'water-sweep': { travel: 455, hit: 265 },
  'laser-column-red': { travel: 255, hit: 265 },
  'laser-column-blue': { travel: 255, hit: 265 },
  'laser-column-green': { travel: 255, hit: 265 },
  'holy-column': { travel: 335, hit: 265 },
  'dark-column': { travel: 430, hit: 265 },
} as const
export type StreamSweepStyle = keyof typeof streamSweepTiming
export const isStreamSweep = (effect: AreaEffect): effect is StreamSweepStyle => Object.hasOwn(streamSweepTiming, effect)
export const isSweep = (effect: AreaEffect) => effect === 'laser-sweep' || isStreamSweep(effect)
export const projectileEffectMs = 1200
export const projectileContact = .35
export const siphonContact = .52
export type ThrownStyle = Extract<VisualEffect, `throw-${string}`>
export const isThrownEffect = (effect: EffectAssignment | undefined): effect is ThrownStyle =>
  effect?.startsWith('throw-') ?? false
export const isProjectileEffect = (effect: EffectAssignment | undefined) =>
  isThrownEffect(effect) || effect === 'rapid-burst'
export const projectileDuration = (effect: VisualEffect) => effect === 'rapid-burst' ? 620 : projectileEffectMs
export const alternatingArrowsMs = 1100
export const equipmentHandoffMs = 1120
export const daggerDrawMs = 1760
export const portalMs = 1370
export const fangBiteMs = 650
export const portalReplacementMs = 1710
export const standardReplacementMs = 1920
export const unitDepartureMs = 620
export const ejectReplacementMs = 1480
export const earthReplacementMs = 1805
const spotlightMs = 3900
export const replacementAnimationDuration = { portal: portalReplacementMs, eject: ejectReplacementMs, earth: earthReplacementMs,
  glow: 1540, mist: 2600, rappel: 1620, spotlight: spotlightMs, window: 1740 } as const
export const mistSwapBeat = .50
export const rappelImpactBeat = .68
export const windowBreakBeat = .075
export const windowImpactBeat = .66
const spotlightExitStart = 1971 / spotlightMs
const spotlightExitEnd = 2970 / spotlightMs
export const spotlightTiming = {
  arrive: 1766 / spotlightMs,
  exitStart: spotlightExitStart,
  exitEnd: spotlightExitEnd,
  resume: (spotlightExitStart + spotlightExitEnd) / 2,
  settle: 2995 / spotlightMs,
  reveal: 3130 / spotlightMs,
  flash: 218 / spotlightMs,
}
export function createSpotlightFlashBeats(random = Math.random) {
  const beats: number[] = []
  for (let time = 150; time <= spotlightMs - 150; time += 80 + Math.floor(random() * 91)) {
    beats.push(time / spotlightMs)
  }
  return beats
}
export const spotlightIntensity = (beat: number) => Math.min(1, (1 - beat) / (1 - spotlightTiming.settle))
export const daggerFlightShare = 480 / daggerDrawMs
export const daggerUnsheatheBeat = .29
export const daggerGlintBeat = .81
export const mushroomBlastMs = 1700
export const driftEffectMs = 1320
export type DriftStyle = 'drift-heart' | 'drift-soul'
export const isDriftEffect = (effect: EffectAssignment | undefined): effect is DriftStyle =>
  effect === 'drift-heart' || effect === 'drift-soul'
export const isEquipmentHandoff = (effect: EffectAssignment | undefined) =>
  effect === 'sword-handoff' || effect === 'shield-handoff'
type EffectContext = { event: Readonly<GameEvent>; tag: string; definitionId?: string; visual?: EffectAssignment; area?: AreaEffect; tuned?: EffectAssignment }
type SceneState = Pick<GameState, 'history' | 'players'>
const cardPayload = (event: Readonly<GameEvent>) => (event.payload.card ?? event.payload.releasedCard ?? event.payload.drawnCard ??
  event.payload.viewedCard ?? event.payload.discardedCard ?? event.payload.discardAfter ?? event.context.card) as Card | undefined
function contextGroup(record: Readonly<GameEvent>, observed?: Readonly<GameEvent>) {
  if (record.payload.viewedCard) return 'view'
  if (record.payload.drawnCard) return 'draw'
  if (record.payload.discardedCard) return 'discard'
  if (record.payload.markThreshold) return 'marks'
  if ((record.payload.action as { type?: string } | undefined)?.type?.startsWith('ACTIVE_')) return 'active'
  if (observed) return triggerGroup(observed.type, observed.stage)
  return 'play'
}

export function skillCastVisuals(state: SceneState, record: Readonly<GameEvent>, definitionId: string, assignments: EffectAssignments) {
  const observed = state.history.findLast(item => item.id === record.payload.observedEventId)
  const group = contextGroup(record, observed)
  const effects = (record.context.effects ?? record.payload.effects ?? []) as readonly Effect[]
  return effects.map(effect => assignedEffect(assignments, assignmentKey(definitionId, group, effect)) ??
    defaultVisual(effect, definitionId, group) ?? defaultSkillVisual)
}

export function visualContext(state: SceneState, record: Readonly<GameEvent>, catalog: Catalog, assignments: EffectAssignments) {
  // Effect parents are normally within the last few events of this action.
  const lookup = (id: number | null) => id == null || !Number.isFinite(id) ? undefined
    : state.history.findLast(event => event.id === id)
  const line: Readonly<GameEvent>[] = []
  const seen = new Set<number>()
  for (let item: Readonly<GameEvent> | undefined = record; item && !seen.has(item.id); item = lookup(item.parentId)) {
    seen.add(item.id)
    line.push(item)
  }
  let inheritedId: string | undefined
  let replacementAnimation: ReplacementAnimation | undefined
  let entryAnimation: ReplacementAnimation | undefined
  const contexts: EffectContext[] = []
  const units = new Map(Object.values(state.players).flatMap(player => player.units).map(unit => [unit.id, unit] as const))
  for (const item of [...line].reverse()) {
    const unit = units.get(item.sourceId)
    const card = cardPayload(item) ?? [state.players[item.playerId].image?.card, ...state.players[item.playerId].ciphers]
      .find(card => card?.id === item.sourceId)
    const origin = item.payload.effectOrigin as EffectOrigin | undefined
    const choice = (item.payload.choice as PendingView | undefined)?.continuation
    const option = item.payload.option as ViewOption | undefined
    const astrologyHit = choice?.kind === 'starChoice' && choice.choice === 'astrology' &&
      option?.kind === 'card' && option.id === choice.answerId
    const definitionId = (astrologyHit ? 'constellations-11' : undefined) ?? card?.definitionId ??
      (typeof item.payload.unitDefinitionId === 'string' ? item.payload.unitDefinitionId : undefined)
      ?? origin?.definitionId ?? unit?.definitionId ?? inheritedId
    if (definitionId) inheritedId = definitionId
    const cardDef = definitionId && catalog.cards[definitionId]
    const listed = (item.context.effects ?? item.payload.effects) as readonly Effect[] | undefined
    const effectIndex = Number(item.context.effectIndex ?? 0) - 1
    const released = cardDef && item.payload.releasedCard ? cardDef.effects : undefined
    const effect = astrologyHit ? catalog.cards['constellations-11']?.effects.find(effect => effect.star === 'astrology')
      : effectIndex >= 0 ? (listed ?? released)?.[effectIndex] : undefined
    if (item.payload.wulinNunchucks) {
      const id = item.payload.wulinNunchucks === 'enhanced' ? 'wulin-6.1' : 'wulin-6'
      const scripted = pluginTriggerVisuals[id]
      const visual = assignedEffect(assignments, assignmentKey(id, triggerGroup('ATTACK', 'when'))) ?? scripted
      contexts.push({ event: item, tag: 'pluginImpact', definitionId: id, visual,
        tuned: visual === scripted ? undefined : visual, area: isAreaEffect(visual) ? visual : undefined })
      continue
    }
    if (!effect) continue
    const observed = lookup(Number(item.payload.observedEventId))
    // A recurring threshold can resolve long after the original unit was
    // replaced. Match the retained origin and exact follow-up, not the new unit.
    const threshold = origin?.kind === 'unit' && item.type === 'CARD_EFFECT' &&
      (observed?.type === 'TURN_END' || item.payload.consumeTurnEnd !== undefined) &&
      catalog.units[origin.definitionId]?.marks?.onLimit?.some(entry => entry.followUp &&
        assignmentKey(origin.definitionId, 'marks', entry.followUp) === assignmentKey(origin.definitionId, 'marks', effect))
    const group = astrologyHit ? 'correct-guess' : threshold ? 'marks' : contextGroup(item, observed)
    if (definitionId && record.type === 'ENTER' && entryHandlers.has(effect.handler)) {
      const choice = assignments[entryAnimationKey(assignmentKey(definitionId, group, effect))]
      entryAnimation = choice === 'portal' || isReplacementOnly(choice) ? choice : undefined
    }
    if (definitionId && replacementHandlers.has(replacementHandler(effect))) {
      const choice = assignments[replacementKey(assignmentKey(definitionId, group, effect))] ?? replacementDefault(definitionId, replacementHandler(effect))
      const minion = effect.handler !== 'changePlayerSkin'
      replacementAnimation = isReplacementOnly(choice) && (minion || (choice !== 'spotlight' && choice !== 'window')) ||
        choice === 'portal' && minion ? choice : undefined
    }
    // A forced wake clears old modifiers first. Its delayed stat event
    // carries the provider's origin, but is a child of WAKE, not SKILL_EFFECT.
    if (origin?.kind === 'unit' && effect.handler === 'modifyStats' && lookup(item.parentId)?.type === 'WAKE') {
      const wake = catalog.units[origin.definitionId]?.skills.passive?.find(rule =>
        rule.event === 'WAKE' && rule.effect.potato === 'undertakerWake')
      if (wake) {
        const key = assignmentKey(origin.definitionId, triggerGroup('WAKE', wake.stage), wake.effect)
        const visual = assignedEffect(assignments, key) ?? defaultVisual(wake.effect, origin.definitionId)
        contexts.push({event:item, definitionId:origin.definitionId, tag:'wakeBonus', visual, tuned:visual,
          area:isAreaEffect(visual) ? visual : undefined})
        continue
      }
    }
    const scriptedVisual = defaultVisual(effect, definitionId, group) ??
      (definitionId && catalog.units[definitionId] ? defaultSkillVisual : undefined)
    const configuredVisual = definitionId ? assignedEffect(assignments, assignmentKey(definitionId, group, effect)) : undefined
    const own = configuredVisual === (scriptedVisual ?? 'none') ? undefined : configuredVisual
    const immediateTrigger = observed && !item.payload.skillFollowUp
    const ancestor = contexts.at(-1)
    const tuned = configuredVisual !== undefined ? own : (!immediateTrigger && ancestor?.definitionId === definitionId && !isAreaEffect(ancestor?.tuned)
      ? ancestor?.tuned : undefined)
    const visual = tuned ?? scriptedVisual
    contexts.push({ event: item, tag: effectTag(effect), definitionId, visual, tuned, area: isAreaEffect(visual) ? visual : undefined })
  }
  const areaFrames: AreaFrame[] = contexts.flatMap(context => {
    const { event, area } = context
    if (!area) return []
    const part = line.slice(0, line.findIndex(item => item.id === event.id))
    const interrupted = part.some(item => item.type === 'CIPHER_WINDOW' || item.type === 'CIPHER_TRIGGER' ||
      ((item.type === 'CARD_EFFECT' || item.type === 'SKILL_EFFECT') && item.payload.observedEventId !== undefined &&
        !item.payload.skillFollowUp))
    const stream = isStreamSweep(area)
    const redirected = stream && record.type === 'RECEIVE_DAMAGE' &&
      record.sourceId === event.sourceId && part.some(item => item.id === record.payload.originalDamageId)
    const resolving = (!interrupted || redirected) && record.stage === 'resolve' && record.status !== 'skipped'
    const travel = stream && resolving && record.type === 'DEAL_DAMAGE' && record.position === 0
    const hit = resolving && (!stream || !record.payload.chainTrail) && (record.type === 'DEATH' && !stream &&
      typeof record.payload.damageEventId !== 'number' ||
      ((record.type === 'RECEIVE_DAMAGE' || record.type === 'HEAL') && (record.settledValue ?? 0) > 0))
    return [{
      id: event.id + ':' + event.context.effectIndex, style: area, owner: event.playerId, source: event.sourceId,
      phase: travel ? 'travel' : hit ? 'hit' : interrupted ? 'paused' : event.id === record.id ? 'start' : 'continue',
      target: travel || hit ? record.targets[0] : undefined,
    }]
  })
  if (record.type === 'REPLACE_UNIT') {
    const master = record.payload.definitionId === 'wulin-grandmaster'
    const id = master ? record.payload.definitionId : record.payload.expectedDefinitionId
    const row = typeof id === 'string' && effectRows(catalog).find(row => row.definitionId === id &&
      row.replacement && (master ? row.group === 'masterOffer' : transformations.get(row.tag)?.includes(String(record.payload.definitionId))))
    if (row) {
      const choice = assignments[row.key]
      replacementAnimation = choice === 'portal' || isReplacementOnly(choice) ? choice : undefined
    }
  }
  const last = contexts.at(-1)
  const rapidParent = last?.tag === 'wulin:bayardPoint' ? 'wulin:bayardVolley'
    : last?.tag === 'knight:shrapnelPoint' ? 'knight:shrapnel'
      : last?.tag === 'star:showerPoint' ? 'star:meteorShower' : undefined
  const rapidHit = rapidParent && !record.payload.chainTrail
    ? contexts.findLast(context => context.tag === rapidParent)?.event.id : undefined
  return { visual: last?.tuned ?? last?.visual, tuned: last?.tuned, tag: last?.tag, effectEventId: last?.event.id, rapidHit,
    definitionId: last?.definitionId ?? inheritedId, areaFrames, replacementAnimation, entryAnimation }
}

export function auraVisual(catalog: Catalog, assignments: EffectAssignments, definitionId: string) {
  const aura = catalog.units[definitionId]?.aura
  if (aura) return assignedEffect(assignments, assignmentKey(definitionId, 'aura')) ?? auraVisuals[aura]
}

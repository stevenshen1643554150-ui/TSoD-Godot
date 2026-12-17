import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { act, createMatch, event, resolve } from '../engine/game'
import type { Action, GameState } from '../engine/model'
import { projectOnlineGame, projectSpectatorGame } from '../online/projection'
import { playerDetails, unitAttributesText, unitDetails } from './unitDetails'
import { setLanguage } from './language'
import { combatKeywords, keywordsInText, statusKeywords } from './keywords'

const match = () => createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 32)
const details = (state: GameState) => unitDetails(state.players.p1.units[1], state, battleCatalog)

it('卡牌关键词释义按文本顺序出现一次，同时识别括号内外的词条', () => {
  expect(keywordsInText('获得【玄惑】与【狡诈】，移除眩晕，随后再获得【玄惑】和【未录入词条】。'))
    .toEqual([combatKeywords.taunt, combatKeywords.cunning, statusKeywords.stun])
})

it('随从悬浮属性区分当前数值、含永久加成的原属性和临时生命上限', () => {
  const state = match()
  const player = state.players.p1
  const unit = player.units[0]
  Object.assign(unit, { baseAttack: 6, baseMaxHealth: 6, permanentAttackModifier: 4, permanentHealthModifier: 27,
    temporaryAttackModifier: 8, temporaryHealthModifier: 4, healthAuraModifier: -3, currentHealth: 20 })
  expect(unitAttributesText(state, player, unit, battleCatalog)).toBe('攻击 18（10） · 生命 20（33）\n当前生命上限 34')
  unit.temporaryHealthModifier = 3
  expect(unitAttributesText(state, player, unit, battleCatalog)).toBe('攻击 18（10） · 生命 20（33）')
})

it('已被改变的基础休眠显示在随从影响区', () => {
  const state = match()
  const unit = state.players.p1.units[1]
  unit.definitionId = 'gods-wulie'
  expect(details(state).influences).toEqual([])
  unit.baseSleep = 2
  expect(details(state).influences).toEqual(['基础休眠 2（卡面 3）'])
})

it('莫德雷德内线的状态和联机数据只交给施加者，基尼换边后权限保持', () => {
  const state = createMatch(battleCatalog, { p1: { ...sampleDeck, units: ['capital-jini', ...sampleDeck.units.slice(1)] }, p2: sampleDeck }, 32)
  const [gini] = state.players.p1.units
  const [marked] = state.players.p2.units
  gini.status = marked.status = 'ALIVE'
  marked.evade = true
  state.players.p1.hand = [{ id: 'infiltration', definitionId: 'knights-14' }]
  state.players.p1.energy = 7
  const choosing = actOn(state, { type: 'PLAY_CARD', cardId: 'infiltration' })
  const planted = actOn(choosing, { type: 'CHOOSE_OPTION', optionId: marked.id })
  const swapped = actOn(planted, { type: 'ATTACK', unitId: gini.id })

  for (const [board, holder] of [[planted, 'p2'], [swapped, 'p1']] as const) {
    const readUnit = (frame: GameState) => frame.players[holder].units.find(unit => unit.id === marked.id)!
    const unit = readUnit(board)
    expect(unitDetails(unit, board, battleCatalog, 'p1').influences).toContain('莫德雷德内线')
    expect(unitDetails(unit, board, battleCatalog, 'p2').influences).not.toContain('莫德雷德内线')
    expect(readUnit(projectOnlineGame(board, 'p1')).infiltration).toEqual([expect.objectContaining({ playerId: 'p1' })])
    expect(readUnit(projectOnlineGame(board, 'p2'))).not.toHaveProperty('infiltration')
    expect(readUnit(projectSpectatorGame(board, 'full'))).not.toHaveProperty('infiltration')
  }
})
function actOn(state: GameState, action: Action) {
  const result = act(state, battleCatalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}
function play(state: GameState, definitionId: string) {
  state.players.p1.energy = 7
  const cardId = 'fixture-' + definitionId
  state.players.p1.hand.push({ id: cardId, definitionId })
  const targetId = battleCatalog.cards[definitionId].targetRules === 'none' ? undefined : state.players.p1.units[1].id
  return actOn(state, { type: 'PLAY_CARD', cardId, targetId })
}

it('牌手状态只在迈德战士实际提供免伤时显示保护和来源', () => {
  const state = match()
  const player = state.players.p1
  const guard = player.units[0]
  guard.definitionId = 'potato-maidezhanshi'
  const status = () => playerDetails(player, state, battleCatalog)
  player.health = 20
  expect(status()).toEqual({ keywords: [], influences: [] })
  guard.status = 'ALIVE'
  expect(status()).toMatchObject({ keywords: [{ name: '伤害免疫' }], influences: ['迈德战士'] })
  player.health = 21
  expect(status().influences).toEqual([])
  player.health = 19
  guard.silencedThroughTurn = state.turn
  expect(status().influences).toEqual([])
  delete guard.silencedThroughTurn
  guard.status = 'DORMANT'
  expect(status()).toEqual({ keywords: [], influences: [] })
  expect(playerDetails(state.players.p2, state, battleCatalog)).toEqual({ keywords: [], influences: [] })
})

it('封城立即公开显示于被影响牌手的状态栏，直到该牌手的回合结束', () => {
  const start = match()
  start.players.p1.hand = [{ id: 'lockdown', definitionId: 'knights-7' }]
  const withoutImage = actOn(start, { type: 'PLAY_CARD', cardId: 'lockdown' })
  expect(playerDetails(withoutImage.players.p2, withoutImage, battleCatalog).influences).toEqual([])
  start.players.p1.image = { card: { id: 'factory', definitionId: 'classic-09' }, durability: 5 }
  let state = actOn(start, { type: 'PLAY_CARD', cardId: 'lockdown' })
  const visibleInfluences = () => [state, ...(['p1', 'p2', undefined] as const).map(viewer => projectOnlineGame(state, viewer))]
    .map(frame => (['p1', 'p2'] as const).map(id => playerDetails(frame.players[id], frame, battleCatalog).influences))
  expect(visibleInfluences()).toEqual(Array.from({ length: 4 }, () => [[], ['封城']]))
  state = actOn(state, { type: 'END_TURN' })
  expect(state.active).toBe('p2')
  expect(visibleInfluences()).toEqual(Array.from({ length: 4 }, () => [[], ['封城']]))
  state = actOn(state, { type: 'END_TURN' })
  expect(visibleInfluences()).toEqual(Array.from({ length: 4 }, () => [[], []]))
})

it('死猫反弹只在发动后公开显示在复活牌手身上，延迟死亡结算后移除', () => {
  let state = match()
  state.players.p1.ciphers = [{ id: 'dead-cat', definitionId: 'capital-18' }]
  state = actOn(state, { type: 'END_TURN' })
  const views = () => [state, projectOnlineGame(state, 'p1'), projectOnlineGame(state, 'p2'), projectSpectatorGame(state, 'public')]
  const influences = () => views().map(frame => (['p1', 'p2'] as const)
    .map(id => playerDetails(frame.players[id], frame, battleCatalog).influences.includes('死猫反弹')))
  expect(influences()).toEqual(Array.from({ length: 4 }, () => [false, false]))

  state.players.p1.health = 0
  resolve(state, battleCatalog, [event('PLAYER_DEATH', 'p1', 'p1', ['p1'])])
  const trigger = state.pendingChoice!.options.find(option => option.kind === 'card')!
  state = actOn(state, { type: 'CHOOSE_OPTION', optionId: trigger.id })
  expect(influences()).toEqual(Array.from({ length: 4 }, () => [true, false]))

  state = actOn(state, { type: 'END_TURN' })
  expect(influences()).toEqual(Array.from({ length: 4 }, () => [true, false]))
  state = actOn(state, { type: 'END_TURN' })
  expect(state.winner).toBe('p2')
  expect(influences()).toEqual(Array.from({ length: 4 }, () => [false, false]))
})

it.each(['PLAY_CARD', 'ATTACK'] as const)('星罚只显示在受影响的牌手，猜测保持私密（%s）', guess => {
  let state = actOn(play(match(), 'constellations-12'), { type: 'CHOOSE_OPTION', optionId: guess })
  const visible = (frame: GameState) => (['p1', 'p2'] as const)
    .map(id => playerDetails(frame.players[id], frame, battleCatalog).influences.includes('星罚'))
  const views = () => [state, projectOnlineGame(state, 'p1'), projectOnlineGame(state, 'p2')]
  expect(views().map(visible)).toEqual([[false, true], [false, true], [false, true]])
  expect(projectOnlineGame(state, 'p2').players.p2).not.toHaveProperty('starPenalties')
  state = actOn(state, { type: 'END_TURN' })
  state.players.p2.energy = 4
  state.players.p2.hand = [{ id: 'test-payment', definitionId: 'classic-09' }]
  state = actOn(state, { type: 'PLAY_CARD', cardId: 'test-payment' })
  const afterPayment = [false, guess === 'PLAY_CARD']
  expect(views().map(visible)).toEqual([afterPayment, afterPayment, afterPayment])
  state = actOn(state, { type: 'END_TURN' })
  expect(views().map(visible)).toEqual([[false, false], [false, false], [false, false]])
})

it('牌手状态显示当前有效卡牌伤害增益，含永久增益和有效光环', () => {
  let state = match()
  const [libra, kuleipa] = state.players.p1.units
  Object.assign(libra, { status: 'ALIVE', definitionId: 'constellations-tianchengzuo' })
  Object.assign(kuleipa, { status: 'ALIVE', definitionId: 'potato-kuleipa' })
  state.players.p1.cardDamageBonus = 1
  const bonuses = (frame: GameState) => (['p1', 'p2'] as const)
    .map(id => playerDetails(frame.players[id], frame, battleCatalog).influences.filter(label => label.endsWith('卡牌伤害')))
  expect(bonuses(state)).toEqual([['+7卡牌伤害'], []])
  expect(bonuses(projectOnlineGame(state, 'p2'))).toEqual([['+7卡牌伤害'], []])
  state = play(state, 'classic-09')
  expect(bonuses(state)).toEqual([['+3卡牌伤害'], []])
  state.players.p1.units[1].status = 'DORMANT'
  expect(bonuses(state)).toEqual([['+1卡牌伤害'], []])
})

it('主动技能即使在未入场时也显示回合与全局次数，回合结束只重置前者', () => {
  let state = match()
  expect(details(state).skillLimits).toEqual(['本回合 0/1', '本局 0/4'])
  const kevin = state.players.p1.units[1]
  kevin.status = 'ALIVE'
  state = actOn(state, { type: 'ACTIVE_SKILL', unitId: kevin.id })
  expect(details(state).skillLimits).toEqual(['本回合 1/1', '本局 1/4'])
  state = actOn(state, { type: 'END_TURN' })
  expect(details(state).skillLimits).toEqual(['本回合 0/1', '本局 1/4'])
})

it('按实际状态展示关键词释义、净化后的剩余来源和到期移除', () => {
  let state = match()
  Object.assign(state.players.p1.units[1], { status: 'ALIVE', frenzy: true, evade: true, stun: 2 })
  expect(details(state).keywords.map(item => item.name)).toEqual(['暴走', '回避', '眩晕 2'])
  state = play(state, 'classic-05')
  state = play(state, 'classic-07')
  expect(details(state).influences).toEqual(['军用强心剂', '基因改良'])
  state = play(state, 'classic-08')
  expect(details(state).keywords.map(item => item.name)).toEqual(['沉默'])
  expect(details(state).influences).toEqual(['密谋禁令', '基因改良'])
  state = actOn(actOn(state, { type: 'END_TURN' }), { type: 'END_TURN' })
  expect(details(state).influences).toEqual(['基因改良'])
  expect(details(state).keywords).toEqual([])
})

it('暴走只在第一次普通攻击后且第二次可执行时点亮火焰边框', () => {
  let state = match()
  const unitId = state.players.p1.units[1].id
  state.players.p1.energy = 7
  Object.assign(state.players.p1.units[1], { status: 'ALIVE', baseAttack: 2, enteredTurn: null, frenzy: true })
  expect(details(state).keywords).toContainEqual(expect.objectContaining({ id: 'frenzy' }))
  expect(details(state).frenzyReady).toBe(false)
  const action = { type: 'ATTACK', unitId } as const
  state = actOn(state, action)
  expect(details(state).frenzyReady).toBe(true)
  expect(details({ ...state, active: 'p2' }).frenzyReady).toBe(false)
  expect(details(projectOnlineGame(state, 'p2')).frenzyReady).toBe(true)
  const stunned = structuredClone(state)
  stunned.players.p1.units[1].stun = 1
  expect(details(stunned).frenzyReady).toBe(false)
  state = actOn(state, action)
  expect(details(state).frenzyReady).toBe(false)
})

it('生不逢时的延迟影响在来源牌离开牌区后仍显示，结算后消失', () => {
  let state = match()
  Object.assign(state.players.p1.units[1], { status: 'DORMANT', sleep: 2, currentHealth: 0 })
  state = play(state, 'classic-15')
  state.players.p1.discard.length = 0
  const views = () => [state, projectOnlineGame(state, 'p1'), projectOnlineGame(state, 'p2'), projectSpectatorGame(state, 'public')]
  // The target has been Awakened and its pending destruction is public.
  expect(views().map(frame => details(frame).influences)).toEqual(Array.from({ length: 4 }, () => ['生不逢时']))
  state = actOn(actOn(state, { type: 'END_TURN' }), { type: 'END_TURN' })
  expect(views().map(frame => details(frame).influences)).toEqual(Array.from({ length: 4 }, () => []))
  expect(state.players.p1.units[1].status).toBe('DORMANT')
})

it.each(['yuepunk-8', 'gods-8', 'gods-14'] as const)('公开的牌手延迟效果在双方及观战端显示并及时移除（%s）', id => {
  let state = match()
  const name = battleCatalog.cards[id].name
  const views = () => [state, projectOnlineGame(state, 'p2'), projectSpectatorGame(state, 'public')]
  const markers = () => views().map(frame => playerDetails(frame.players.p1, frame, battleCatalog).influences.includes(name))
  state.players.p1.health = 20
  state = play(state, id)
  expect(markers()).toEqual([true, true, true])
  if (id === 'gods-8') resolve(state, battleCatalog, [event('HEAL', 'p1', 'p1', ['p1'], { amount: 2 })])
  else state = actOn(state, { type: 'END_TURN' })
  expect(markers()).toEqual(Array(3).fill(id === 'yuepunk-8'))
  if (id === 'yuepunk-8') {
    state = actOn(state, { type: 'END_TURN' })
    expect(markers()).toEqual([false, false, false])
  }
})

it('神视赐予的回避在对手和观战端也显示，持续到施加者的下个回合', () => {
  let state = match()
  state.players.p1.units[1].status = 'ALIVE'
  state = play(state, 'gods-16')
  const views = () => [state, projectOnlineGame(state, 'p2'), projectSpectatorGame(state, 'public')]
  const evade = () => views().map(frame => details(frame).keywords.some(keyword => keyword.id === 'evade'))
  expect(evade()).toEqual([true, true, true])
  state = actOn(state, { type: 'END_TURN' })
  expect(evade()).toEqual([true, true, true])
  state = actOn(state, { type: 'END_TURN' })
  expect(evade()).toEqual([false, false, false])
})

it('梅林选中的卡牌实例只发给梅林的使用方', () => {
  const state = createMatch(battleCatalog, { p1: { ...sampleDeck, units: ['avalon-merlin', ...sampleDeck.units.slice(1)] }, p2: sampleDeck }, 32)
  const merlin = state.players.p1.units[0]
  merlin.status = 'ALIVE'
  state.players.p2.hand = [{ id: 'merlin-target', definitionId: 'classic-01' }]
  resolve(state, battleCatalog, [event('SKILL_EFFECT', 'p1', merlin.id, [], { effects: [{ handler: 'avalon', avalon: 'merlin' }] })])
  const marked = actOn(state, { type: 'CHOOSE_OPTION', optionId: 'merlin-target' })
  expect(projectOnlineGame(marked, 'p1').players.p2.avalonMerlinLocks).toHaveProperty('merlin-target')
  for (const board of [projectOnlineGame(marked, 'p2'), projectSpectatorGame(marked, 'p1'), projectSpectatorGame(marked, 'full')]) {
    expect(board.players.p2).not.toHaveProperty('avalonMerlinLocks')
  }
})

it('最终通牒在影像阶段及摧毁后免费期显示，免费期结束后移除', () => {
  let state = play(match(), 'wulin-18')
  const status = () => {
    const frame = projectOnlineGame(state, 'p2')
    return playerDetails(frame.players.p1, frame, battleCatalog).influences
  }
  expect(status()).toContain('最终通牒')
  const imageId = state.players.p1.image!.card.id
  resolve(state, battleCatalog, [event('IMAGE_DESTROY', 'p1', imageId, [imageId])])
  expect(state.players.p1.image).toBeNull()
  expect(status()).toContain('最终通牒')
  expect(status()).toContain('下一张幻影牌消耗1点生命值')
  state.players.p1.wulinPhantomPlays = 2
  expect(status()).toContain('下一张幻影牌消耗3点生命值')
  state = actOn(state, { type: 'END_TURN' })
  expect(status()).toContain('最终通牒')
  state = actOn(state, { type: 'END_TURN' })
  state = actOn(state, { type: 'END_TURN' })
  expect(status()).not.toContain('最终通牒')
})

it('抗命意味着毁灭在对方的联机状态栏说明命令与剩余时机，并在完成后移除', () => {
  let state = actOn(play(match(), 'avalon-9'), { type: 'CHOOSE_OPTION', optionId: 'PLAY_CARD' })
  const status = (seat: 'p1' | 'p2' = 'p2') => {
    const frame = projectOnlineGame(state, 'p2')
    return playerDetails(frame.players[seat], frame, battleCatalog).requiredActions
  }
  expect(status()).toEqual(['下个回合必须使用一张牌'])
  expect(status('p1')).toBeUndefined()
  state = actOn(state, { type: 'END_TURN' })
  expect(status()).toEqual(['本回合必须使用一张牌'])
  setLanguage('en')
  try { expect(status()).toEqual(['Must play a card this turn']) }
  finally { setLanguage('zh-CN') }
  state.players.p2.hand = [{ id: 'required-play', definitionId: 'classic-09' }]
  state = actOn(state, { type: 'PLAY_CARD', cardId: 'required-play' })
  expect(status()).toBeUndefined()
})

it.each([['ATTACK', '下个回合必须攻击一次', 'Must attack once next turn'], ['SWAP', '下个回合必须换位一次', 'Must swap lanes once next turn']] as const)(
  '抗命意味着毁灭的 %s 要求有具体的中英文提示', (type, zh, en) => {
    const state = actOn(play(match(), 'avalon-9'), { type: 'CHOOSE_OPTION', optionId: type })
    const frame = projectOnlineGame(state, 'p2')
    const status = () => playerDetails(frame.players.p2, frame, battleCatalog).requiredActions
    expect(status()).toEqual([zh])
    setLanguage('en')
    try { expect(status()).toEqual([en]) }
    finally { setLanguage('zh-CN') }
  },
)

it('诗歌状态随塔利埃辛存活变化，永久能量上限仍显示来源', () => {
  const state = createMatch(battleCatalog, { p1: { ...sampleDeck, units: ['avalon-taliesin', ...sampleDeck.units.slice(1)] }, p2: sampleDeck }, 32)
  const player = state.players.p1
  const bard = player.units[0]
  Object.assign(player, { avalonBardOverflow: true, avalonEnergyCapBonus: 1, avalonWorlds: true, avalonChair: true })
  bard.status = 'ALIVE'
  expect(playerDetails(player, state, battleCatalog).influences).toEqual(['首席诗人', '大千世界之歌', '刻瑞德温之座'])
  bard.status = 'DORMANT'
  expect(playerDetails(player, state, battleCatalog).influences).toEqual(['首席诗人'])
})

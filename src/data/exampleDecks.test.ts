import { expect, it } from 'vitest'
import { battleCatalog } from './collection'
import { decodeDeck, encodeDeck, encodeNamedDeck, sortDeckCards } from './deckCode'
import { exampleDeckError, readExampleDecks, writeExampleDecks } from './exampleDecks'
import { readDecks, writeDecks } from './localDecks'
import { validate } from '../engine/actions'
import { currentAttack } from '../engine/auras'
import { knownDeckCards } from '../engine/deckKnowledge'
import { act, createMatch, createOpeningMatch, event, resolve } from '../engine/game'
import { cardAuraDiscount, isSilenced, maxHealthOf, type Action, type GameState } from '../engine/model'
import { projectOnlineGame } from '../online/projection'

const storage = () => {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) }
}

it('裂幕终曲按递增生命费用结算双无人机接战场扫荡', () => {
  let state = exampleMatch('example-ultimatum-ronin')
  const player = state.players.p1
  for (const unit of player.units) {
    if (['potato-kuleipa', 'wulin-ronin'].includes(unit.definitionId)) unit.status = 'ALIVE'
  }
  player.hand = [
    { id: 'ultimatum', definitionId: 'wulin-18' }, { id: 'ritual', definitionId: 'potato-16' },
    { id: 'waterfall', definitionId: 'wulin-1' }, { id: 'wisdom', definitionId: 'avalon-11' },
    { id: 'drone-a', definitionId: 'classic-02' }, { id: 'drone-b', definitionId: 'classic-02' },
  ]
  player.deck = [
    { id: 'ration', definitionId: 'classic-04' }, { id: 'assault', definitionId: 'knights-15' },
    { id: 'waiting-draw', definitionId: 'classic-07' },
    { id: 'sweep', definitionId: 'classic-03' },
  ]
  state = apply(state, { type: 'PLAY_CARD', cardId: 'ultimatum' })
  expect(validate(state, battleCatalog, { type: 'PLAY_CARD', cardId: 'ritual' }).ok).toBe(false)
  for (let turn = 0; turn < 6; turn++) state = apply(state, { type: 'END_TURN' })
  expect(state.active).toBe('p1')
  expect(state.players.p1.image).toBeNull()
  expect(state.players.p2.health).toBe(40)
  expect(state.players.p2.hand.length).toBeGreaterThanOrEqual(3)

  state = apply(state, { type: 'PLAY_CARD', cardId: 'ritual' })
  expect(state.players.p1.hand.every(card => card.phantom && cardAuraDiscount(state.players.p1, card, battleCatalog))).toBe(true)
  const { energy, burden, health } = state.players.p1
  state = apply(state, { type: 'PLAY_CARD', cardId: 'waterfall' })
  for (let choice = 0; choice < 3; choice++) {
    const option = state.pendingChoice!.options.find(option => option.kind === 'card' && option.card.definitionId === 'classic-03')!
    state = apply(state, { type: 'CHOOSE_OPTION', optionId: option.id })
  }
  expect(state.players.p1.deck.at(-1)).toMatchObject({ definitionId: 'classic-03', phantom: true })
  state = apply(state, { type: 'PLAY_CARD', cardId: 'wisdom' })
  for (const cardId of ['drone-a', 'drone-b']) state = apply(state, { type: 'PLAY_CARD', cardId, targetId: 'p2' })
  expect(state.players.p1.energy).toBe(energy)
  expect(state.players.p1.burden.PLAY_CARD).toBe(burden.PLAY_CARD)
  expect(state.players.p1.health).toBe(health - 10)
  expect(state.history.filter(record => record.result?.healthPaid).map(record => record.result?.healthPaid)).toEqual([1, 2, 3, 4])
  expect(state.players.p2.health).toBe(12)
  state = apply(state, { type: 'END_TURN' })
  expect(state.phase).toBe('ended')
  expect(state.winner).toBe('p1')
  expect(state.players.p1.health).toBeGreaterThan(0)
  expect(state.players.p2.health).toBeLessThanOrEqual(0)
  expect(state.history.some(event => (event.payload.releasedCard as { definitionId: string } | undefined)?.definitionId === 'classic-03')).toBe(true)
})

it('麦尔加娜用君威和决一死战连续塞入三张暗箭，抽到后连续造成伤害并回填牌堆', () => {
  let state = exampleMatch('example-dart-duel')
  const [, malgana, support] = state.players.p1.units
  const enemy = state.players.p2.units[1]
  malgana.status = support.status = 'ALIVE'
  Object.assign(enemy, { status: 'ALIVE', definitionId: 'avalon-balin', baseAttack: 2, baseMaxHealth: 30, currentHealth: 30 })
  state.players.p2.health = 20
  state.players.p1.energy = 7
  state.players.p1.hand = [
    { id: 'presence', definitionId: 'knights-8' }, { id: 'duel', definitionId: 'avalon-13' },
    { id: 'draw', definitionId: 'classic-01' },
  ]
  state = apply(state, { type: 'PLAY_CARD', cardId: 'presence' })
  state = apply(state, { type: 'PLAY_CARD', cardId: 'duel', targetId: malgana.id })
  expect(state.players.p1.units[1].status).toBe('ALIVE')
  expect(state.history.filter(event => event.type === 'ATTACK' && event.status === 'resolved').map(event => event.sourceId))
    .toEqual([malgana.id, enemy.id, malgana.id, enemy.id, malgana.id, enemy.id])
  const arrows = state.players.p1.deck.filter(card => card.definitionId === 'wulin-20')
  expect(arrows).toHaveLength(3)
  const known = (viewer: 'p1' | 'p2') => knownDeckCards(projectOnlineGame(state, viewer).players.p1, viewer)
  const dartNotes = [{ definitionId: 'wulin-20', count: 3, uncertain: false }]
  expect(known('p1')).toEqual(dartNotes)
  expect(known('p2')).toEqual(dartNotes)
  expect(projectOnlineGame(state, 'p2').players.p1.deck.every(card => card.definitionId !== 'wulin-20')).toBe(true)
  state.players.p1.deck = [...arrows, ...state.players.p1.deck.filter(card => card.definitionId !== 'wulin-20')]
  state = apply(state, { type: 'PLAY_CARD', cardId: 'draw' })
  expect(state.players.p2.health).toBe(11)
  expect(known('p2')).toEqual([])
  state = apply(state, { type: 'END_TURN' })
  expect(state.players.p1.deck.filter(card => card.definitionId === 'wulin-20')).toHaveLength(3)
  expect(known('p1')).toEqual(dartNotes)
  expect(known('p2')).toEqual(dartNotes)
})

it('未编辑的高文版暗箭连环更新为实测胜率更高的加百列版，保留已经改过的牌表', () => {
  const updated = readExampleDecks(storage()).find(deck => deck.id === 'example-dart-duel')!
  expect(encodeDeck(updated)).toBe('5I8G4I0a0a0b0b0d0k0k1a1a1g2b2b2h2h2o4c5e5e7m7m')
  const previous = { ...updated, ...decodeDeck('2F8G4I0a0a0b0b0d0d0e0e1a1a2b2b2h2h2o2o5e5e7m7m') }
  const edited = { ...previous, cards: ['classic-08', ...previous.cards.slice(1)] }
  for (const [saved, expected] of [[previous, updated], [edited, edited]]) {
    const store = storage()
    store.setItem('dimension-summon.example-decks.updated-dart-duel-control', 'true')
    store.setItem('dimension-summon.example-decks.updated-dart-duel-gawain', 'true')
    writeDecks(store, [saved], 'dimension-summon.example-decks.v2')
    expect(readExampleDecks(store).find(deck => deck.id === updated.id)).toEqual(expected)
  }
})

it('十一税在敌方回合摧毁影像，第一次死穴压低能量上限，第二次只剩投降', () => {
  let state = exampleMatch('example-tithe-vital-point')
  const { p1, p2 } = state.players
  p1.ownTurns = 6
  p1.energy = 7
  p2.ownTurns = 6
  p2.hand = []
  p2.deck = [
    { id: 'hit-1', definitionId: 'classic-02' }, { id: 'hit-2', definitionId: 'classic-02' },
    ...p2.deck.filter(card => card.definitionId !== 'classic-02'),
  ]
  p1.hand = [1, 2].flatMap(index => [
    { id: 'image-' + index, definitionId: 'yuepunk-10' },
    { id: 'tithe-' + index, definitionId: 'gods-17' },
    { id: 'vital-' + index, definitionId: 'wulin-9' },
  ])
  for (const index of [1, 2]) {
    for (const cardId of ['image-', 'tithe-', 'vital-'].map(prefix => prefix + index)) {
      state = apply(state, { type: 'PLAY_CARD', cardId })
    }
    state = apply(state, { type: 'END_TURN' })
    expect(state.active).toBe('p2')
    expect(state.players.p1.image?.durability).toBe(1)
    state = apply(state, { type: 'PLAY_CARD', cardId: 'hit-' + index, targetId: 'p1' })
    expect(state.pendingChoice?.owner).toBe('p1')
    state = apply(state, { type: 'CHOOSE_OPTION', optionId: 'tithe-' + index })
    expect(state.players.p1.image).toBeNull()
    expect(state.players.p1.health).toBe(40)
    expect(state.pendingChoice?.owner).toBe('p2')
    expect(state.pendingChoice?.options.map(option => option.id)).toEqual(index === 1 ? ['energy', 'surrender'] : ['surrender'])
    state = apply(state, { type: 'CHOOSE_OPTION', optionId: index === 1 ? 'energy' : 'surrender' })
    if (index === 1) {
      expect(state.players.p2.energyCap).toBe(3)
      state = apply(state, { type: 'END_TURN' })
    }
  }
  expect(state.winner).toBe('p1')
})

function exampleMatch(id: string) {
  const decks = readExampleDecks(storage())
  const chosen = decks.find(deck => deck.id === id)!
  return createMatch(battleCatalog, { p1: chosen, p2: decks[0] }, 680)
}

function apply(state: GameState, action: Action) {
  const result = act(state, battleCatalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}

it('四十组设计者示例可以开局并完整导出和导入，保留随从站位', () => {
  const decks = readExampleDecks(storage())
  expect(decks.map(deck => deck.name)).toEqual([
    '劫后余生', '不分你我', '魔王降世', '恶性治疗', '负债千王', '爆裂魔法', '其利断金', '永生诺言', '幸运之星',
    '疗愈赐福', '深海恐惧', '文史传奇', '头晕目眩', '权能之眼', '固若金汤', '闪身射击', '虚幻泡影', '最高机密', '帝国终焉', '死战不休',
    '精确打击', '亡者回响', '一掷天命', '孤锋不竭', '弃而复得', '时序闭环', '竭泽而渔', '逆血为刃', '圣殿之光', '借典焚书', '入场突袭', '天罚降临',
    '杖影追锋', '秘仪连夜', '圣杯誓约', '湖底死契', '负负得正', '裂幕终曲', '暗箭连环', '绝路封喉',
  ])
  expect(new Set(decks.map(deck => deck.id)).size).toBe(decks.length)
  for (const deck of decks) {
    expect(exampleDeckError(deck, decks)).toBeUndefined()
    expect(decodeDeck(encodeDeck(deck))).toEqual(sortDeckCards({ units: deck.units, cards: deck.cards }))
    const match = createMatch(battleCatalog, { p1: deck, p2: deck }, 680)
    expect(match.players.p1.units.map(unit => unit.definitionId)).toEqual(deck.units)
  }
  expect(decks[0].cards.filter(id => id === 'yuepunk-10')).toHaveLength(2)
  expect(decks[8].cards.filter(id => ['constellations-2', 'classic-13', 'gods-4', 'yuepunk-5', 'knights-1', 'knights-16'].includes(id)))
    .toEqual(['constellations-2', 'classic-13', 'gods-4', 'yuepunk-5', 'knights-1', 'knights-16'])
  expect(decks[11].cards.slice(-6)).toEqual(['yuepunk-3', 'constellations-10', 'classic-01', 'yuepunk-15', 'yuepunk-7', 'classic-18'])
  expect(new Set(decks[18].cards).size).toBe(20)
  expect(new Set(decks.find(deck => deck.id === 'example-grail-singleton')?.cards).size).toBe(20)
  expect(encodeNamedDeck(decks[30])).toBe(
    '2A1A1C0b0b0d0d0e0e1a1a1g1g1n1n2o2o4c4c4g4g5e5e~1~%E5%85%A5%E5%9C%BA%E7%AA%81%E8%A2%AD',
  )
})

it('旧存档只补入新版本示例一次，并保留编辑、删除和同名套牌', () => {
  const store = storage()
  const defaults = readExampleDecks(store)
  const edited = { ...defaults[0], name: '自定义劫后余生' }
  const sameName = { ...defaults[1], id: 'custom-healing', name: '疗愈赐福' }
  writeDecks(store, [edited, sameName], 'dimension-summon.example-decks.v1')
  const migrated = readExampleDecks(store)
  expect(migrated).toEqual([edited, sameName, ...defaults.slice(10)])
  writeExampleDecks(store, migrated.slice(0, -1))
  expect(readExampleDecks(store)).toEqual(migrated.slice(0, -1))
})

it('示例名称唯一，允许往返编辑和删除，个人套牌使用独立存储', () => {
  const store = storage()
  const [first, second] = readExampleDecks(store)
  expect(exampleDeckError({ ...first, name: ' ' + second.name }, [first, second])).toContain('名称已存在')
  const name = { ...first, name: '更新后的示例' }
  writeExampleDecks(store, [name])
  writeDecks(store, [{ ...first, id: 'player-copy' }])
  expect(readExampleDecks(store)).toEqual([name])
  writeExampleDecks(store, [])
  expect(readExampleDecks(store)).toEqual([])
  expect(readDecks(store)).toEqual([{ ...first, id: 'player-copy' }])
})

it('旧示例套牌迁移时清除皮肤绑定，保留套牌构筑和个人套牌皮肤', () => {
  const store = storage()
  const defaults = readExampleDecks(store)
  const [first, second] = defaults
  const withSkin = [first, second].map(deck => ({ ...deck, skin: 'Lisa' }))
  writeDecks(store, withSkin, 'dimension-summon.example-decks.v2')
  writeDecks(store, withSkin)
  expect(readExampleDecks(store)).toEqual([first, second, ...defaults.slice(19)])
  expect(readDecks(store, 'dimension-summon.example-decks.v2')).toEqual([first, second, ...defaults.slice(19)])
  expect(readDecks(store)).toEqual(withSkin)
  expect(exampleDeckError(withSkin[0], withSkin)).toBeUndefined()
})

it('已有示例存档只补一次新套牌，删除后不会加回来', () => {
  const store = storage()
  const defaults = readExampleDecks(store)
  const existing = [{ ...defaults[0], name: '手动改过的示例' }]
  writeDecks(store, existing, 'dimension-summon.example-decks.v2')
  expect(readExampleDecks(store)).toEqual([...existing, ...defaults.slice(19)])
  writeExampleDecks(store, existing)
  expect(readExampleDecks(store)).toEqual(existing)
})

it('未修改的时序闭环自动换入两张君威，玩家改过的构筑保留', () => {
  const defaults = readExampleDecks(storage())
  const portal = defaults.find(deck => deck.id === 'example-portal-loop')!
  const previous = { ...portal, cards: portal.cards.map(card => card === 'knights-8' ? 'classic-05' : card).reverse() }
  const edited = { ...previous, cards: ['classic-08', ...previous.cards.slice(1)] }
  for (const [saved, expected] of [[previous, portal], [edited, edited]]) {
    const store = storage()
    writeDecks(store, [saved], 'dimension-summon.example-decks.v2')
    expect(readExampleDecks(store).find(deck => deck.id === portal.id)).toEqual(expected)
  }
})

it('未修改的亡者回响升级为实测胜出的阿斯莫德版，玩家改过的构筑保留', () => {
  const updated = readExampleDecks(storage()).find(deck => deck.id === 'example-death-echo')!
  expect(encodeDeck(updated)).toBe('5G2G4A0b0b0d0d0h0o1a1a1f1f1g1g2b2b2d2d2o2o5e5e')
  const previous = {
    ...updated,
    ...decodeDeck('4L2G4A0d0e0e0h0o0o1a1a2b2b2d2o2o3q3q4g4g5e5e5i'),
  }
  const edited = { ...previous, cards: ['classic-01', ...previous.cards.slice(1)] }
  for (const [saved, expected] of [[previous, updated], [edited, edited]]) {
    const store = storage()
    writeDecks(store, [saved], 'dimension-summon.example-decks.v2')
    const decks = readExampleDecks(store)
    expect(decks.filter(deck => deck.id === updated.id)).toEqual([expected])
    expect(readExampleDecks(store)).toEqual(decks)
  }
})

it('未修改的秘仪连夜更新为白羊座版，保留手动编辑的构筑和名称', () => {
  const updated = readExampleDecks(storage()).find(deck => deck.id === 'example-cipher-extra-turn')!
  const previous = {
    ...updated,
    name: '我的秘仪连夜',
    units: ['avalon-viviane', 'avalon-morgana', 'knights-paxiweier'],
    cards: ['avalon-5', 'avalon-5', 'gods-11', 'gods-11', 'classic-13', 'classic-13', 'gods-4', 'gods-4',
      'yuepunk-1', 'yuepunk-1', 'gods-5', 'gods-5', 'classic-02', 'classic-02', 'constellations-1',
      'yuepunk-9', 'avalon-4', 'capital-18', 'classic-04', 'knights-11'],
  }
  const edited = { ...previous, cards: ['classic-01', ...previous.cards.slice(1)] }
  for (const [saved, expected] of [[previous, { ...updated, name: previous.name }], [edited, edited]]) {
    const store = storage()
    writeDecks(store, [saved], 'dimension-summon.example-decks.v2')
    const decks = readExampleDecks(store)
    expect(decks.find(deck => deck.id === updated.id)).toEqual(expected)
    expect(readExampleDecks(store)).toEqual(decks)
  }
})

it('杖影追锋可以免费装备强化长杖，穆桂英击杀随从后追击牌手', () => {
  let state = exampleMatch('example-plugin-staff')
  const player = state.players.p1
  const [, smith, general] = player.units
  for (const unit of player.units) unit.status = 'ALIVE'
  Object.assign(state.players.p2.units[2], { status: 'ALIVE', currentHealth: 3 })
  player.hand = [{ id: 'staff', definitionId: 'wulin-14' }]
  state = apply(state, { type: 'ACTIVE_SKILL', unitId: smith.id })
  expect(state.players.p1.hand[0].definitionId).toBe('wulin-14.1')
  const energy = state.players.p1.energy
  state = apply(state, { type: 'PLAY_CARD', cardId: 'staff', targetId: general.id })
  expect(state.players.p1.energy).toBe(energy)
  expect(state.players.p1.burden.PLAY_CARD).toBe(0)
  const health = state.players.p2.health
  state = apply(state, { type: 'ATTACK', unitId: general.id, targetId: state.players.p2.units[2].id })
  expect(state.players.p2.units[2].status).toBe('DORMANT')
  expect(state.players.p2.health).toBe(health - 4)
})

it('孤锋不竭的旧无锻刀牌表迁移到单张锻刀，双锻刀和自定义牌表保留', () => {
  const updated = readExampleDecks(storage()).find(deck => deck.id === 'example-lone-blade')!
  const plugins = updated.cards.filter(id => battleCatalog.cards[id].type === 'plugin')
  expect(plugins).toEqual(['wulin-4', 'wulin-6', 'wulin-11', 'wulin-14', 'wulin-16', 'wulin-17'].flatMap(id => [id, id]))
  expect(updated.cards.filter(id => id === 'wulin-7')).toHaveLength(1)
  expect(updated.cards.filter(id => id === 'gods-5')).toHaveLength(1)
  expect(exampleDeckError(updated, [])).toBeUndefined()
  const previous = { ...updated, englishName: 'Tireless Blade', units: ['potato-xiehunsan', 'knights-yase', 'knights-jiahelisi'],
    cards: ['classic-09', 'knights-11', 'knights-12', 'knights-1', 'yuepunk-1', 'gods-5', 'classic-15',
      'potato-3', 'yuepunk-7', 'classic-04'].flatMap(id => [id, id]) }
  const edited = { ...previous, cards: ['classic-01', ...previous.cards.slice(1)] }
  const forgeDraft = { ...updated, units: ['wulin-pietro', 'wulin-smith', 'wulin-morgan'],
    cards: [...plugins, ...['wulin-7', 'wulin-12', 'wulin-19', 'gods-5'].flatMap(id => [id, id])] }
  const guard = { ...updated, cards: updated.cards.map(id => id === 'wulin-7' ? 'gods-5' : id) }
  const customGuard = { ...guard, cards: ['classic-08', ...guard.cards.slice(1)] }
  for (const [saved, expected] of [[previous, { ...updated, englishName: previous.englishName }], [forgeDraft, forgeDraft],
    [guard, updated], [edited, edited], [customGuard, customGuard]]) {
    const store = storage()
    writeDecks(store, [saved], 'dimension-summon.example-decks.v2')
    store.setItem('dimension-summon.example-decks.updated-lone-blade-plugin-guard', 'true')
    expect(readExampleDecks(store).find(deck => deck.id === updated.id)).toEqual(expected)
  }
})

it('孤锋不竭从正常开局用一张锻刀造出第七种插件并召出宗师', () => {
  const decks = readExampleDecks(storage())
  const p1 = decks.find(deck => deck.id === 'example-lone-blade')!
  const p2 = decks.find(deck => deck.id === 'example-ultimatum-ronin')!
  let state = createOpeningMatch(battleCatalog, { p1, p2 }, 17)
  const run = (action: Action) => { state = apply(state, action) }
  const enter = (lane: 'left' | 'middle') => {
    const unit = state.players[state.active].units[lane === 'left' ? 0 : 1]
    run({ type: 'ENTER', lane, unitId: unit.id })
  }
  const cast = (definitionId: string, targetId?: string) => {
    const card = state.players[state.active].hand.find(card => card.definitionId === definitionId)
    if (!card) throw Error('Expected to draw ' + definitionId)
    run({ type: 'PLAY_CARD', cardId: card.id, targetId })
  }
  const forge = (optionId: 'copies' | 'blade') => {
    cast('wulin-7')
    expect(state.pendingChoice?.options.map(option => option.id)).toEqual(optionId === 'copies' ? ['copies'] : ['copies', 'blade'])
    run({ type: 'CHOOSE_OPTION', optionId })
  }
  const turns: Record<number, () => void> = {
    1: () => { enter('left'); cast('wulin-19') },
    2: () => enter('middle'),
    3: () => enter('middle'),
    4: () => cast('classic-02', 'p1-unit-1'),
    5: () => cast('gods-5', 'p1-unit-1'),
    6: () => cast('classic-02', 'p1-unit-1'),
    7: () => { forge('copies'); cast('knights-2', 'p1-unit-0') },
    9: () => { enter('middle'); cast('classic-02', 'p2') },
    13: () => cast('wulin-19'),
    15: () => cast('wulin-14', 'p1-unit-0'),
    17: () => cast('wulin-4', 'p1-unit-0'),
    19: () => cast('wulin-6', 'p1-unit-0'),
    23: () => cast('classic-02', 'p2'),
    25: () => cast('wulin-17', 'p1-unit-0'),
    29: () => cast('wulin-16', 'p1-unit-0'),
    31: () => { cast('knights-2', 'p1-unit-0'); cast('wulin-11', 'p1-unit-0') },
    33: () => forge('blade'),
  }
  run({ type: 'KEEP_OPENING' })
  run({ type: 'KEEP_OPENING' })
  for (let turn = 1; turn <= 33; turn++) {
    expect(state.turn).toBe(turn)
    turns[turn]?.()
    if (turn < 33) run({ type: 'END_TURN' })
  }
  const hand = state.players.p1.hand
  expect(hand.map(card => card.definitionId).sort()).toEqual(['wulin-4', 'wulin-6', 'wulin-7.1', 'wulin-11', 'wulin-14', 'wulin-16', 'wulin-17'].sort())
  expect(hand.find(card => card.definitionId === 'wulin-7.1')?.pluginDurability).toBe(1)
  expect(state.pendingChoice).toMatchObject({ owner: 'p1', continuation: { choice: 'grandmaster' } })
  run({ type: 'CHOOSE_OPTION', optionId: 'p1-unit-0' })
  expect(state.players.p1.units[0]).toMatchObject({
    definitionId: 'wulin-grandmaster', status: 'ALIVE', infiniteAttack: 'infinite', infiniteHealth: true,
  })
})

it('孤锋不竭升级并免费装备双节棍，利用休战给巴亚尔积攒印记', () => {
  let state = exampleMatch('example-lone-blade')
  const [pietro, smith, bayard] = state.players.p1.units
  for (const unit of state.players.p1.units) unit.status = 'ALIVE'
  const enemy = state.players.p2.units[0]
  Object.assign(enemy, { status: 'ALIVE', currentHealth: 12, baseAttack: 1 })
  state.players.p1.energy = 7
  state.players.p1.hand = [{ id: 'flail', definitionId: 'wulin-6' }, { id: 'truce', definitionId: 'wulin-19' }]
  state = apply(state, { type: 'ACTIVE_SKILL', unitId: smith.id })
  expect(state.players.p1.hand[0].definitionId).toBe('wulin-6.1')
  state = apply(state, { type: 'PLAY_CARD', cardId: 'flail', targetId: pietro.id })
  expect(state.players.p1.energy).toBe(7)
  expect(state.players.p1.burden.PLAY_CARD).toBe(0)
  state = apply(state, { type: 'PLAY_CARD', cardId: 'truce' })
  state = apply(state, { type: 'ATTACK', unitId: pietro.id, targetId: enemy.id })
  expect(state.players.p1.units.find(unit => unit.id === bayard.id)!.marks!.count).toBeGreaterThan(0)
})

it('负负得正带满两张核心牌，魔咒解除艾克特攻击限制并阻止巴林的反弹伤害翻倍', () => {
  const deck = readExampleDecks(storage()).find(deck => deck.name === '负负得正')!
  expect(deck.cards.filter(id => id === 'avalon-2')).toHaveLength(2)
  expect(deck.cards.filter(id => id === 'avalon-15')).toHaveLength(2)
  let state = exampleMatch(deck.id)
  const player = state.players.p1
  const [, ector, balin] = player.units
  for (const unit of player.units) unit.status = 'ALIVE'
  player.energy = 7
  player.hand = [
    { id: 'sword', definitionId: 'avalon-2' },
    { id: 'hex-ector', definitionId: 'avalon-15' },
    { id: 'hex-balin', definitionId: 'avalon-15' },
  ]
  const ectorAttack = { type: 'ATTACK', unitId: ector.id } as const
  expect(validate(state, battleCatalog, ectorAttack).ok).toBe(false)
  state = apply(state, { type: 'PLAY_CARD', cardId: 'sword', targetId: balin.id })
  expect(maxHealthOf(state.players.p1.units[2])).toBe(18)
  state = apply(state, { type: 'PLAY_CARD', cardId: 'hex-ector', targetId: ector.id })
  expect(validate(state, battleCatalog, ectorAttack).ok).toBe(true)
  state = apply(state, { type: 'PLAY_CARD', cardId: 'hex-balin', targetId: balin.id })
  expect(isSilenced(state.players.p1.units[2])).toBe(true)
  expect(maxHealthOf(state.players.p1.units[2])).toBe(21)
  expect(currentAttack(state, state.players.p1, state.players.p1.units[2], battleCatalog)).toBe(9)
  const health = state.players.p1.units[2].currentHealth
  resolve(state, battleCatalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', [balin.id], { amount: 2, reflection: true })])
  expect(state.players.p1.units[2].currentHealth).toBe(health - 2)
})

it('负负得正可以从已换巴林的旧牌表更新，已有额外改动的牌表保留', () => {
  const updated = readExampleDecks(storage()).find(deck => deck.name === '负负得正')!
  const previous = { ...updated, cards: updated.cards.map(id => id === 'avalon-2' ? 'classic-05' : id === 'avalon-15' ? 'yuepunk-4' : id) }
  const edited = { ...previous, cards: ['classic-08', ...previous.cards.slice(1)] }
  for (const [saved, expected] of [[previous, updated], [edited, edited]]) {
    const store = storage()
    writeDecks(store, [saved], 'dimension-summon.example-decks.v2')
    expect(readExampleDecks(store).find(deck => deck.id === updated.id)).toEqual(expected)
  }
})

it('秘仪连夜重打四种密文，免费布置并让白羊座成长', () => {
  let state = exampleMatch('example-cipher-extra-turn')
  const player = state.players.p1
  const ariesIndex = player.units.findIndex(unit => unit.definitionId === 'constellations-baiyangzuo')
  const aries = player.units[ariesIndex]
  aries.status = 'ALIVE'
  Object.assign(player.units[1], { status: 'ALIVE', healthAuraModifier: 4, currentHealth: 4 })
  player.ciphers = ['gods-11', 'classic-13', 'gods-4', 'avalon-4'].map(id => ({ id, definitionId: id }))
  const attack = currentAttack(state, player, aries, battleCatalog)
  player.hand = [{ id: 'reflection', definitionId: 'avalon-5' }]
  state = apply(state, { type: 'PLAY_CARD', cardId: 'reflection' })
  expect(state.players.p1.ciphers).toHaveLength(0)
  const ciphers = state.players.p1.hand.filter(card => battleCatalog.cards[card.definitionId].type === 'cipher')
  expect(ciphers).toHaveLength(4)
  const { energy, burden } = state.players.p1
  for (const card of ciphers) state = apply(state, { type: 'PLAY_CARD', cardId: card.id })
  const owner = state.players.p1
  expect(owner.energy).toBe(energy)
  expect(owner.burden.PLAY_CARD).toBe(burden.PLAY_CARD)
  expect(currentAttack(state, owner, owner.units[ariesIndex], battleCatalog)).toBe(attack + 4)
  expect(owner.avalonPendingExtraTurns).toBeUndefined()
  expect(owner.extraTurns ?? 0).toBe(0)
})

it('湖底死契可以用湖仙子同时触发传说之湖和死穴', () => {
  let state = exampleMatch('example-lake-vital-point')
  const player = state.players.p1
  player.units[0].status = 'ALIVE'
  player.image = { card: { id: 'lake', definitionId: 'knights-11' }, durability: 3 }
  player.ciphers = [{ id: 'vital', definitionId: 'wulin-9' }]
  player.hand = [{ id: 'lady', definitionId: 'knights-12' }]
  state.players.p2.energyCap = 6
  state = apply(state, { type: 'PLAY_CARD', cardId: 'lady' })
  expect(state.pendingChoice?.options).toHaveLength(5)
  state = apply(state, { type: 'CHOOSE_OPTION', optionId: state.pendingChoice!.options[0].id })
  expect(state.pendingChoice).toMatchObject({ owner: 'p2', title: '死穴 · 选择一项' })
  state = apply(state, { type: 'CHOOSE_OPTION', optionId: 'energy' })
  expect(state.players.p2.energyCap).toBe(2)
  expect(state.players.p1.hand.some(card => card.definitionId === 'knights-11.1')).toBe(true)
  expect(state.players.p1.hand).toHaveLength(6)
})

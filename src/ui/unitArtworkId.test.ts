import { expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { battleCatalog, sampleDeck } from '../data/collection'
import { act, createMatch, event, resolve } from '../engine/game'
import { createPresentationRecorder } from './presentation/records'
import { createUnit } from '../engine/setup'
import { unitArtworkId } from './unitArtworkId'
import { wulinMasterId, wulinUnits } from '../data/wulin'
import { hasUnitArt, UnitArt, unitArtUrl } from './unitArt'
import { wulinArt } from './draftUnitArt'
import { projectOnlineGame, projectSpectatorGame } from '../online/projection'

it.each(['knights-6', 'avalon-8'])('梅林使用主题牌 %s 后在双方与观战视角换图，换回合后复原', definitionId => {
  const merlin = 'avalon-merlin'
  const deck = { ...sampleDeck, units: [merlin, ...sampleDeck.units.slice(0, 2)] }
  const state = createMatch(battleCatalog, { p1: deck, p2: sampleDeck }, 42)
  const art = (game: typeof state) => unitArtworkId(game.players.p1.units[0], { state: game, catalog: battleCatalog })
  expect(hasUnitArt(merlin)).toBe(true)
  expect(hasUnitArt(merlin + '-art-2')).toBe(true)
  state.players.p1.units[0].status = 'ALIVE'
  state.players.p1.hand = [{ id: 'qualifying', definitionId }]
  expect(art(state)).toBe(merlin)
  const played = act(state, battleCatalog, { type: 'PLAY_CARD', cardId: 'qualifying' })
  expect(played.ok).toBe(true)
  expect(art(played.state)).toBe(merlin + '-art-2')
  expect(art(projectOnlineGame(played.state, 'p2'))).toBe(merlin + '-art-2')
  expect(art(projectSpectatorGame(played.state, 'public'))).toBe(merlin + '-art-2')
  const ended = act(played.state, battleCatalog, { type: 'END_TURN' })
  expect(art(ended.state)).toBe(merlin)
  played.state.players.p1.units[0].silencedThroughTurn = played.state.turn
  expect(art(played.state)).toBe(merlin)
  expect(projectOnlineGame(played.state, 'p2').players.p1.avalonOrKnightsPlayedTurn).toBeUndefined()
})

it('武林大会随从均有卡绘，上泉信纲的两张原画均已登记', () => {
  expect(wulinUnits.filter(unit => !hasUnitArt(unit.id))).toEqual([])
  expect(hasUnitArt('wulin-kamiizumi-art-2')).toBe(true)
})

it.each(['board', 'hover', 'detail'] as const)('宗师在 %s 使用已登记原画', surface => {
  const url = wulinArt('宗师')
  expect(url).toBeTruthy()
  expect(unitArtUrl(wulinMasterId)).toBe(url)
  const expected = surface === 'detail' ? url : url + '?art-preview=512'
  expect(renderToStaticMarkup(createElement(UnitArt, {
    unitId: wulinMasterId, surface, fallback: '宗师占位',
  }))).toContain(`src="${expected}"`)
})

it('上泉信纲超过 3 枚印记时换图，主动攻击消耗印记后回退', () => {
  const definitionId = 'wulin-kamiizumi'
  const deck = { ...sampleDeck, units: [definitionId, ...sampleDeck.units.slice(0, 2)] }
  const state = createMatch(battleCatalog, { p1: deck, p2: sampleDeck }, 42)
  const swordsman = state.players.p1.units[0]
  swordsman.status = 'ALIVE'
  expect(unitArtworkId(swordsman)).toBe(definitionId)
  swordsman.marks!.count = 3
  expect(unitArtworkId(swordsman)).toBe(definitionId)
  const recorder = createPresentationRecorder(state, battleCatalog)
  resolve(state, battleCatalog, [event('SKILL_EFFECT', 'p1', swordsman.id, [swordsman.id], {
    effects: [{ handler: 'addMarks', target: 'source', amount: 1 }],
  })], undefined, undefined, recorder.observe)
  expect(unitArtworkId(swordsman)).toBe(definitionId + '-art-2')
  expect(recorder.steps.flatMap(step => step.cues)).toContainEqual(expect.objectContaining({ kind: 'artwork', targets: [swordsman.id] }))
  const attack = createPresentationRecorder(state, battleCatalog)
  const next = act(state, battleCatalog, { type: 'ACTIVE_SKILL', unitId: swordsman.id }, undefined, attack.observe)
  expect(next.ok).toBe(true)
  expect(next.state.players.p1.units[0].marks?.count).toBe(1)
  expect(unitArtworkId(next.state.players.p1.units[0])).toBe(definitionId)
  expect(attack.steps.flatMap(step => step.cues)).toContainEqual(expect.objectContaining({ kind: 'artwork', targets: [swordsman.id] }))
})

it('天秤座在所属牌手用牌结算后换图，所属牌手的下次回合开始时恢复', () => {
  const definitionId = 'constellations-tianchengzuo'
  const deck = { ...sampleDeck, units: [definitionId, ...sampleDeck.units.slice(0, 2)] }
  let state = createMatch(battleCatalog, { p1: deck, p2: deck }, 42)
  const [first, second] = [state.players.p1.units[0], state.players.p2.units[0]]
  first.status = second.status = 'ALIVE'
  state.players.p1.hand.push({ id: 'art-test', definitionId: 'classic-01' })
  const art = (id: 'p1' | 'p2') => unitArtworkId(state.players[id].units[0], { state, catalog: battleCatalog })
  expect(unitArtworkId(first)).toBe(definitionId)
  expect(art('p1')).toBe(definitionId)

  const recorder = createPresentationRecorder(state, battleCatalog)
  const played = act(state, battleCatalog, { type: 'PLAY_CARD', cardId: 'art-test' }, undefined, recorder.observe)
  expect(played.ok).toBe(true)
  state = played.state
  expect(art('p1')).toBe(definitionId + '-art-2')
  expect(art('p2')).toBe(definitionId)
  const cues = recorder.steps.flatMap(step => step.cues)
  expect(cues.filter(cue => cue.kind === 'card')).toHaveLength(1)
  expect(cues).toContainEqual(expect.objectContaining({ kind: 'artwork', targets: [first.id] }))

  expect(state.active).toBe('p1')
  state = act(state, battleCatalog, { type: 'END_TURN' }).state
  expect(state.active).toBe('p2')
  expect(art('p1')).toBe(definitionId + '-art-2')
  const reset = createPresentationRecorder(state, battleCatalog)
  state = act(state, battleCatalog, { type: 'END_TURN' }, undefined, reset.observe).state
  expect(state.active).toBe('p1')
  expect(art('p1')).toBe(definitionId)
  expect(reset.steps.flatMap(step => step.cues)).toContainEqual(expect.objectContaining({ kind: 'artwork', targets: [first.id] }))
})

it('处女座以 6 和 30 枚印记为门槛，格挡获得或消耗时换图，印记减少时回退', () => {
  const definitionId = 'constellations-chunvzuo'
  const deck = { ...sampleDeck, units: [definitionId, ...sampleDeck.units.slice(0, 2)] }
  const state = createMatch(battleCatalog, { p1: deck, p2: sampleDeck }, 42)
  const virgo = state.players.p1.units[0]
  virgo.status = 'ALIVE'
  expect(unitArtworkId(virgo)).toBe(definitionId)
  const setMarks = (count: number) => event('SKILL_EFFECT', 'p1', virgo.id, [virgo.id], {
    effects: [{ handler: 'addMarks', target: 'source', amount: count - virgo.marks!.count }],
  })
  const shield = event('CARD_EFFECT', 'p1', 'shield', [virgo.id], { effects: [{ handler: 'potato', potato: 'shield', target: 'selected' }] })
  const hit = event('RECEIVE_DAMAGE', 'p2', 'p2', [virgo.id], { amount: 1, damageSource: 'CARD_DAMAGE' })
  function check(input: ReturnType<typeof event>, count: number, blocked: boolean, stage: number, changed = true) {
    const recorder = createPresentationRecorder(state, battleCatalog)
    resolve(state, battleCatalog, [input], undefined, undefined, recorder.observe)
    expect(virgo.marks?.count).toBe(count)
    expect(!!virgo.block).toBe(blocked)
    expect(unitArtworkId(virgo)).toBe(stage === 1 ? definitionId : definitionId + '-art-' + stage)
    expect(recorder.steps.flatMap(step => step.cues).filter(cue => cue.kind === 'artwork').map(cue => cue.targets))
      .toEqual(changed ? [[virgo.id]] : [])
  }
  check(setMarks(5), 5, false, 1, false)
  check(shield, 5, true, 1, false)
  check(setMarks(6), 6, true, 2)
  check(hit, 6, false, 3)
  check(setMarks(29), 29, false, 3, false)
  check(setMarks(30), 30, false, 5)
  check(shield, 30, true, 4)
  check(hit, 30, false, 5)
  check(setMarks(29), 29, false, 3)
  check(setMarks(5), 5, false, 1)
  check(setMarks(30), 30, false, 5)
  check(shield, 30, true, 4)
  check(setMarks(36), 0, true, 4, false)
  expect(state.winner).toBe('p1')
})

it.each([
  { label: '未满 4 枚印记时击杀高生命随从', initialMarks: 2, health: 3, original: 2, stage: 1, defeated: true },
  { label: '技能击杀生命等于原生命的随从', initialMarks: 3, health: 4, original: 4, stage: 3, defeated: true },
  { label: '目标超过原生命但没被技能击杀', initialMarks: 3, health: 5, original: 3, stage: 2, defeated: false },
  { label: '目标用坚韧扛住致死的技能伤害', initialMarks: 3, health: 4, original: 3, tough: true, stage: 2, defeated: false },
  { label: '其他来源的伤害击杀高生命随从', initialMarks: 4, health: 4, original: 3, otherDamage: true, stage: 2, defeated: true },
  { label: '技能击杀生命超过原生命的随从', initialMarks: 3, health: 4, original: 3, stage: 3, defeated: true },
])('射手座换图 · $label', ({ initialMarks, health, original, tough, otherDamage, stage, defeated }) => {
  const definitionId = 'constellations-sheshouzuo'
  const deck = { ...sampleDeck, units: [definitionId, ...sampleDeck.units.slice(0, 2)] }
  const state = createMatch(battleCatalog, { p1: deck, p2: sampleDeck }, 42)
  const archer = state.players.p1.units[0]
  const target = state.players.p2.units[1]
  archer.status = 'ALIVE'
  expect(unitArtworkId(archer)).toBe(definitionId)
  archer.marks!.count = initialMarks
  Object.assign(target, { status: 'ALIVE', baseMaxHealth: 2, permanentHealthModifier: original - 2,
    currentHealth: health, temporaryHealthModifier: health - original, tough })

  const recorder = createPresentationRecorder(state, battleCatalog)
  const next = otherDamage ? state : act(state, battleCatalog, { type: 'SWAP', lane: 'left' }, undefined, recorder.observe).state
  if (otherDamage) resolve(next, battleCatalog, [
    event('RECEIVE_DAMAGE', 'p1', archer.id, [target.id], { amount: health, damageSource: 'SKILL_DAMAGE' }),
  ], undefined, undefined, recorder.observe)
  const current = next.players.p1.units[0]
  expect(next.players.p2.units[1].status).toBe(defeated ? 'DORMANT' : 'ALIVE')
  expect(unitArtworkId(current)).toBe(stage === 1 ? definitionId : definitionId + '-art-' + stage)
  const changes = recorder.steps.flatMap(step => step.cues).filter(cue => cue.kind === 'artwork' && cue.targets.includes(archer.id))
  expect(changes).toHaveLength(stage === 3 ? 2 : initialMarks === 3 ? 1 : 0)

  if (stage === 3) {
    current.marks!.count = 0
    resolve(next, battleCatalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', [archer.id], { amount: 12, damageSource: 'CARD_DAMAGE' })])
    expect(current.status).toBe('DORMANT')
    expect(unitArtworkId(current)).toBe(definitionId + '-art-3')
    resolve(next, battleCatalog, [event('REMOVE_SLEEP', 'p1', archer.id, [archer.id], { amount: current.sleep })])
    expect(current.status).toBe('ALIVE')
    expect(unitArtworkId(current)).toBe(definitionId + '-art-3')
  }
})

it('沙利叶在权能之眼实际发动后换图，积攒印记时维持一号', () => {
  const state = createMatch(battleCatalog, { p1: { ...sampleDeck, units: ['gods-shaliye', ...sampleDeck.units.slice(0, 2)] },
    p2: sampleDeck }, 42)
  const angel = state.players.p1.units[0]
  angel.status = 'ALIVE'
  angel.marks!.count = 5
  expect(unitArtworkId(angel)).toBe('gods-shaliye')
  resolve(state, battleCatalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 1, damageSource: 'CARD_DAMAGE' })])
  expect(state.players.p1.ciphers).toHaveLength(4)
  expect(unitArtworkId(angel)).toBe('gods-shaliye-art-2')
})

it('雷米尔在印记覆盖阵亡休眠与本轮新增休眠时换图，轮数增加或沉默可使其回退', () => {
  const state = createMatch(battleCatalog, { p1: { ...sampleDeck, units: ['gods-leimier', ...sampleDeck.units.slice(0, 2)] },
    p2: sampleDeck }, 42)
  const angel = state.players.p1.units[0]
  angel.status = 'ALIVE'
  const artwork = () => unitArtworkId(angel, { state, catalog: battleCatalog })
  state.round = 4
  angel.marks!.count = 6
  expect(artwork()).toBe('gods-leimier')
  angel.marks!.count = 7
  expect(artwork()).toBe('gods-leimier-art-2')
  state.round = 5
  expect(artwork()).toBe('gods-leimier')
  state.round = 4
  angel.silencedThroughTurn = state.turn
  expect(artwork()).toBe('gods-leimier')
  delete angel.silencedThroughTurn
  resolve(state, battleCatalog, [event('DEATH', 'p1', angel.id, [angel.id], { destroy: true })])
  expect(angel.status).toBe('ALIVE')
  expect(angel.sleep).toBe(0)
  expect(artwork()).toBe('gods-leimier-art-2')
})

it('加百列按所属方的有效攻击力和轮数换图，已用完技能次数时仍可换图', () => {
  const state = createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 42)
  const owner = state.players.p2
  const oldUnit = owner.units[0]
  const angel = createUnit(battleCatalog.units['gods-jiabailie'], oldUnit.id, oldUnit.order, oldUnit.lane)
  Object.assign(angel, { status: 'ALIVE', skillUses: { game: 2, turn: 2 } })
  owner.units[0] = angel
  const artwork = () => unitArtworkId(angel, { state, catalog: battleCatalog })
  state.round = 6
  expect(artwork()).toBe('gods-jiabailie')
  state.round = 7
  expect(artwork()).toBe('gods-jiabailie-art-2')
  owner.image = { card: { id: 'attack-aura', definitionId: 'potato-7' }, durability: 2 }
  expect(artwork()).toBe('gods-jiabailie')
  state.round = 9
  expect(artwork()).toBe('gods-jiabailie-art-2')
})

it('米迦勒使用实际发动次数在 3、6、9 次升档，第四张封顶', () => {
  const source = createUnit(battleCatalog.units['gods-mijiale'], 'michael', 0, 'left')
  expect(unitArtworkId(source)).toBe('gods-mijiale')
  source.permanentAttackModifier = 20
  expect(unitArtworkId(source)).toBe('gods-mijiale')
  for (const [uses, stage] of [[2, 1], [3, 2], [5, 2], [6, 3], [8, 3], [9, 4], [15, 4]]) {
    source.skillActivations = uses
    expect(unitArtworkId(source)).toBe(stage === 1 ? 'gods-mijiale' : 'gods-mijiale-art-' + stage)
  }
  source.status = 'DORMANT'
  source.currentHealth = 0
  expect(unitArtworkId(source)).toBe('gods-mijiale-art-4')
})

it('深海恐惧·利维坦按原生命值当前档位升档和回退，掉血和光环无关', () => {
  const source = createUnit(battleCatalog.units['gods-2.1'], 'leviathan', 0, 'left')
  const frames = [[7, 1], [9, 1], [10, 2], [14, 2], [15, 3], [19, 3], [20, 4], [22, 4],
    [19, 3], [14, 2], [9, 1]]
  for (const [health, expected] of frames) {
    source.permanentHealthModifier = health - 7
    source.healthAuraModifier = expected % 2 ? 10 : -3
    source.currentHealth = 1
    expect(unitArtworkId(source)).toBe(expected === 1 ? 'gods-2.1' : 'gods-2.1-art-' + expected)
  }
  source.healthRecord = 15
  expect(unitArtworkId(source)).toBe('gods-2.1-art-3')
  source.definitionId = 'gods-liweitan'
  expect(unitArtworkId(source)).toBe('gods-liweitan')
})

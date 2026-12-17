import { expect, it } from 'vitest'
import { battleCatalog, collectionEntries, gameCardArt, relatedFaces, sampleDeck } from '../data/collection'
import { futiyaGuards } from '../data/classic'
import { buildReplay, replayAnimation, replayState } from '../data/matchReplay'
import { projectOnlineGame, projectOnlineSteps } from '../online/projection'
import { cipherPrompt } from '../ui/battleVisibility'
import { battlePortraitName } from '../ui/playerSkins'
import { soundForCue, soundOffsetForCue } from '../ui/presentation/records'
import { createUnit } from './setup'
import { act, createMatch, event, resolve } from './game'
import { futiyaBattleSkin, laneName, lanes, summonPool, unitAt, type GameState } from './model'

const setup = () => createMatch(battleCatalog, {
  p1: { ...sampleDeck, units: ['classic-futiya', 'classic-as', 'classic-js'] },
  p2: sampleDeck,
}, 312)

function choose(state: GameState, optionId: string) {
  const result = act(state, battleCatalog, { type: 'CHOOSE_OPTION', optionId })
  if (!result.ok) throw new Error(result.error)
  return result.state
}

function deployGuards(state: GameState) {
  const player = state.players.p1
  player.units = futiyaGuards.map((guard, index) => ({
    ...createUnit(battleCatalog.units[guard.id], player.slots[guard.lane], index, guard.lane), status: 'ALIVE',
  }))
}

it('芙提雅只在己方回合结束后由剩余能量获得印记，满二十枚时依槽位替换并置三张衍生密文', () => {
  const state = setup()
  const player = state.players.p1
  const [futiya, dormant, undeployed] = player.units
  futiya.status = 'ALIVE'
  const plugin = { card: { id: 'officer-staff', definitionId: 'wulin-14' }, durability: 3, maxDurability: 5 }
  futiya.plugin = plugin
  Object.assign(dormant, { status: 'DORMANT', sleep: 2, currentHealth: 0 })
  expect(undeployed.status).toBe('NOT_DEPLOYED')
  player.energy = 5
  resolve(state, battleCatalog, [event('TURN_END', 'p2', 'p2')])
  expect(futiya.marks?.count).toBe(0)
  resolve(state, battleCatalog, [event('TURN_END', 'p1', 'p1')])
  expect(futiya.marks).toEqual({ count: 5, limit: 20 })
  futiya.marks!.count = 18
  resolve(state, battleCatalog, [event('TURN_END', 'p1', 'p1')])
  expect(lanes.map(lane => {
    const unit = unitAt(player, lane)!
    return [unit.definitionId, unit.status, unit.baseAttack, unit.currentHealth, unit.sleep]
  })).toEqual([
    ['classic-tiruisha', 'ALIVE', 8, 6, 0],
    ['classic-tangsen', 'ALIVE', 7, 7, 0],
    ['classic-molisi', 'ALIVE', 6, 8, 0],
  ])
  expect(player.ciphers.map(card => [card.definitionId, card.derived])).toEqual(futiyaGuards.map(guard => [guard.cipherId, true]))
  expect(unitAt(player, 'left')?.plugin).toBe(plugin)
  const threshold = state.history.find(record => record.payload.markThreshold)!
  expect(threshold.status).toBe('resolved')
  expect(state.history.filter(record => record.type === 'REPLACE_UNIT').map(record => record.result?.after))
    .toEqual(['classic-tiruisha', 'classic-tangsen', 'classic-molisi'])
  expect(player.battleSkin).toBe(futiyaBattleSkin)
  const skins = state.history.filter(record => record.type === 'PLAYER_SKIN_CHANGE')
  expect(skins.map(record => record.message)).toEqual(['玩家一的牌手皮肤变为军官芙提雅'])
})

it('满印记后，从下次己方回合结束后开始持续布置预谋', () => {
  const state = setup()
  const player = state.players.p1
  const unit = player.units[0]
  unit.status = 'ALIVE'
  unit.marks!.count = 19
  player.energy = 1
  const premeditations = () => player.ciphers.filter(card => card.definitionId === 'classic-13')
  resolve(state, battleCatalog, [event('TURN_END', 'p1', 'p1')])
  expect(premeditations()).toHaveLength(0)
  expect(projectOnlineGame(state, 'p2').turnEndEffects).toContainEqual(expect.objectContaining({
    targetId: 'p1', recurring: true, origin: { kind: 'unit', definitionId: 'classic-futiya' },
  }))

  player.energy = 0
  resolve(state, battleCatalog, [event('TURN_END', 'p2', 'p2')])
  expect(premeditations()).toHaveLength(0)
  player.skipEndSettlementTurn = state.turn
  const placementCount = () => state.history.filter(record => record.type === 'PLACE_CIPHER').length
  const before = placementCount()
  resolve(state, battleCatalog, [event('TURN_END', 'p1', 'p1')])
  expect(placementCount()).toBe(before)
  delete player.skipEndSettlementTurn

  resolve(state, battleCatalog, [event('TURN_END', 'p1', 'p1')])
  const [first] = premeditations()
  expect(first).toMatchObject({ definitionId: 'classic-13', derived: true })
  const placement = state.history.filter(record => record.type === 'PLACE_CIPHER').at(-1)!
  const effect = state.history.find(record => record.id === state.history.find(record => record.id === placement.parentId)?.parentId)
  const turnEnd = state.history.find(record => record.id === effect?.parentId)
  expect(turnEnd?.type).toBe('TURN_END')
  expect(effect?.payload.observedEventId).toBe(turnEnd?.id)

  resolve(state, battleCatalog, [event('TURN_END', 'p1', 'p1')])
  expect(premeditations()).toEqual([first])
  expect(player.destroyed).toContainEqual(expect.objectContaining({ definitionId: 'classic-13', derived: true }))

  resolve(state, battleCatalog, [event('CARD_DESTROY', 'p1', 'test', [first.id], { card: first, fromCipher: true })])
  expect(premeditations()).toHaveLength(0)
  resolve(state, battleCatalog, [event('TURN_END', 'p1', 'p1')])
  expect(premeditations()).toEqual([expect.objectContaining({ definitionId: 'classic-13', derived: true })])
  expect(premeditations()[0].id).not.toBe(first.id)
})

it('本局皮肤在布置密文之后切换，并随联机投影和回放保留', () => {
  const state = setup()
  state.players.p1.energy = 2
  const futiya = state.players.p1.units[0]
  futiya.marks!.count = 18
  futiya.status = 'ALIVE'
  const replay = buildReplay({ initial: state, actions: [{ type: 'END_TURN' }] }, battleCatalog, {
    id: 'futiya-test', savedAt: 0, title: '芙提雅测试',
    names: { p1: '玩家一', p2: '玩家二' }, skins: { p1: 'Steven', p2: 'Daniel' },
  }, { audience: 'p2', game: game => projectOnlineGame(game, 'p2', true), steps: steps => projectOnlineSteps(steps, 'p2', true) })
  expect(replay.skins.p1).toBe('Steven')
  expect(replayState(replay, 0).players.p1.battleSkin).toBeUndefined()
  expect(replayState(replay, 1).players.p1.battleSkin).toBe(futiyaBattleSkin)
  const steps = replayAnimation(replay, 1, battleCatalog)
  const skinStep = steps.find(step => step.cues.some(cue => cue.eventType === 'PLAYER_SKIN_CHANGE'))
  expect(skinStep?.frame.players.p1.battleSkin).toBe(futiyaBattleSkin)
  expect(skinStep?.frame.players.p1.ciphers).toHaveLength(3)
  expect(skinStep?.cues).toContainEqual(expect.objectContaining({
    kind: 'skin-takeover', owner: 'p1', source: futiya.id, targets: ['p1:portrait'],
  }))
  const takeover = skinStep!.cues.find(cue => cue.kind === 'skin-takeover')!
  expect(soundForCue(takeover)).toBe('skin-takeover')
  expect(soundOffsetForCue(takeover, 1540, 0, false)).toBeCloseTo(785.4)
  expect(battlePortraitName('测试玩家', skinStep?.frame.players.p1.battleSkin)).toBe('军官芙提雅')
  expect(battlePortraitName('测试玩家', replayState(replay, 0).players.p1.battleSkin)).toBe('测试玩家')
})

it.each(futiyaGuards)('$name 唤醒后补充自己的密文，致死伤害以自己的阵亡替代', guard => {
  const state = setup()
  deployGuards(state)
  const player = state.players.p1
  const unit = player.units.find(item => item.definitionId === guard.id)!
  Object.assign(unit, { status: 'DORMANT', sleep: 2, currentHealth: 0 })
  resolve(state, battleCatalog, [event('WAKE', 'p1', unit.id, [unit.id], { forced: true })])
  expect(player.ciphers.map(card => card.definitionId)).toEqual([guard.cipherId])
  player.health = 5
  state.active = 'p2'
  resolve(state, battleCatalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 4 })])
  expect(state.pendingChoice).toBeUndefined()
  expect(player.health).toBe(1)
  resolve(state, battleCatalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 1 })])
  expect(state.pendingChoice?.owner).toBe('p1')
  expect(cipherPrompt(state, state.pendingChoice!, battleCatalog)?.target).toBe(guard.name)
  const next = choose(state, player.ciphers[0].id)
  expect(next.players.p1.health).toBe(1)
  expect(next.players.p1.units.find(item => item.id === unit.id)?.status).toBe('DORMANT')
  expect(next.players.p1.ciphers).toHaveLength(0)
  expect(next.players.p1.discard).toHaveLength(0)
  expect(next.players.p1.destroyed.map(card => card.definitionId)).toContain(guard.cipherId)
  expect(next.history.filter(record => record.type === 'DEATH').at(-1)?.targets).toEqual([unit.id])
  expect(next.history.filter(record => record.type === 'RECEIVE_DAMAGE').at(-1)?.status).toBe('skipped')
})

it.each(futiyaGuards)('$cipherName 依槽位消灭所有存活的己方同名卫兵，包括繁琐的复制', guard => {
  const state = setup()
  deployGuards(state)
  const ally = state.players.p1
  const enemy = state.players.p2
  const copyLane = guard.lane === 'left' ? 'right' : 'left'
  const copySlot = ally.slots[copyLane]
  const originals = ally.units.findIndex(unit => unit.id === copySlot)
  const researcher = createUnit(battleCatalog.units['classic-fansuo'], copySlot, originals, copyLane)
  Object.assign(researcher, { status: 'ALIVE', marks: { count: 40 } })
  ally.units[originals] = researcher
  enemy.units[0] = {
    ...createUnit(battleCatalog.units[guard.id], enemy.slots.left, 0, 'left'), status: 'ALIVE',
  }

  resolve(state, battleCatalog, [event('TURN_START', 'p1', 'p1')])
  const copied = choose(state, ally.slots[guard.lane])
  const owner = copied.players.p1
  const targetLanes = lanes.filter(lane => lane === guard.lane || lane === copyLane)
  const ids = targetLanes.map(lane => owner.slots[lane])
  expect(ids.map(id => owner.units.find(unit => unit.id === id)?.definitionId)).toEqual([guard.id, guard.id])

  copied.active = 'p2'
  owner.ciphers = [{ id: guard.cipherId, definitionId: guard.cipherId, derived: true }]
  resolve(copied, battleCatalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 42 })])
  expect(cipherPrompt(copied, copied.pendingChoice!, battleCatalog)?.target)
    .toBe(targetLanes.map(lane => laneName[lane] + '路' + guard.name).join('、'))
  const next = choose(copied, guard.cipherId)
  expect(next.players.p1.health).toBe(40)
  expect(next.players.p1.ciphers).toHaveLength(0)
  expect(next.players.p1.units.filter(unit => unit.status === 'ALIVE')).toHaveLength(1)
  expect(next.players.p2.units[0].status).toBe('ALIVE')
  const deaths = next.history.filter(record => record.type === 'DEATH')
  expect(deaths.map(record => record.sourceId)).toEqual(ids)
  expect(next.eventTrace.findIndex(entry => entry.eventId === deaths[0].id && entry.kind === 'resolved'))
    .toBeLessThan(next.eventTrace.findIndex(entry => entry.eventId === deaths[1].id && entry.kind === 'stage'))
})

it('三张密文同时满足条件时，只消耗玩家用于替换该次伤害的一张', () => {
  const state = setup()
  const player = state.players.p1
  const officer = player.units[0]
  officer.status = 'ALIVE'
  officer.marks!.count = 19
  player.energy = 1
  resolve(state, battleCatalog, [event('TURN_END', 'p1', 'p1')])
  expect(player.ciphers.map(card => card.definitionId)).toEqual(futiyaGuards.map(guard => guard.cipherId))
  state.active = 'p2'
  resolve(state, battleCatalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 45 })])
  const options = state.pendingChoice!.options.filter(option => option.kind === 'card')
  expect(options.map(option => option.id)).toEqual(player.ciphers.map(card => card.id))
  expect(cipherPrompt(state, state.pendingChoice!, battleCatalog)?.targetsByOption).toEqual(Object.fromEntries(
    options.map((option, index) => [option.id, futiyaGuards[index].name])))
  expect(projectOnlineGame(state, 'p2').pendingChoice).toBeUndefined()
  expect(projectOnlineGame(state, 'p1').pendingChoice?.options.filter(option => option.kind === 'card')).toHaveLength(3)
  const next = choose(state, options[2].id)
  expect(next.pendingChoice).toBeUndefined()
  expect(next.players.p1.health).toBe(40)
  expect(next.players.p1.ciphers).toHaveLength(2)
  expect(next.players.p1.units.filter(unit => unit.status === 'DORMANT').map(unit => unit.definitionId)).toEqual([futiyaGuards[2].id])
  expect(next.history.filter(record => record.type === 'CIPHER_TRIGGER').map(record => record.sourceId)).toEqual([options[2].id])
})

it('密文在己方回合及对应卫兵不存活时均不会出现触发选项', () => {
  for (const active of ['p1', 'p2'] as const) {
    const state = setup()
    deployGuards(state)
    const player = state.players.p1
    state.active = active
    if (active === 'p2') Object.assign(player.units[0], { status: 'DORMANT', sleep: 3, currentHealth: 0 })
    player.ciphers = [{ id: 'guard-cipher', definitionId: 'classic-20', derived: true }]
    resolve(state, battleCatalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 40 })])
    expect(state.pendingChoice).toBeUndefined()
    expect(player.ciphers).toHaveLength(1)
    expect(player.health).toBe(0)
  }
})

it('三名卫兵和密文只能作为衍生内容出现，并且可以在芙提雅条目查看', () => {
  const pool = summonPool(battleCatalog).map(unit => unit.id)
  expect(pool).toContain('classic-futiya')
  expect(collectionEntries.get('classic-futiya')?.name).toBe('军官芙提雅')
  for (const guard of futiyaGuards) {
    expect(pool).not.toContain(guard.id)
    expect(collectionEntries.has(guard.id)).toBe(false)
    expect(collectionEntries.has(guard.cipherId)).toBe(false)
    expect(gameCardArt(guard.cipherId)).not.toContain('/legacy-cards/')
  }
  expect(relatedFaces('classic-futiya').map(group => group.entries.map(entry => entry.name))).toEqual([
    futiyaGuards.map(guard => guard.name), futiyaGuards.map(guard => guard.cipherName),
  ])
  expect(relatedFaces('classic-futiya')[1].entries.map(entry => entry.description)).toEqual([
    '每当你受到伤害时，若伤害值大于等于你的生命值，则改为消灭己方“唐森”。',
    '每当你受到伤害时，若伤害值大于等于你的生命值，则改为消灭己方“提瑞莎”。',
    '每当你受到伤害时，若伤害值大于等于你的生命值，则改为消灭己方“莫里斯”。',
  ])
})

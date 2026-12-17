import { expect, it } from 'vitest'
import { act, event, resolve } from '../engine/game'
import { deckErrors } from '../engine/deck'
import { isDerivedCard, maxHealthOf, naturalEnergyCap, originalHealthOf, unitAt, type Action, type Catalog, type GameState, type Unit } from '../engine/model'
import { battleCatalog, sampleDeck } from './collection'
import { challengeLevels, challengeScene, challengeUnitMaxHealth, defaultChallengePage, defaultChallengeScene, deleteChallengeMapPage, nextChallengeLevel, readChallengeProgress, setChallengeRound, startChallenge, swapChallengeLanes,
  validateChallengePages, validateChallenges, visibleChallengeMap, type Challenge } from './challenges'
import { emptyContentRestrictions } from './contentRestrictions'
import { playerDetails } from '../ui/unitDetails'
import { createUnit } from '../engine/setup'
import { compactSimulationHistory } from '../engine/ai'
import { wulinPluginFamilies, wulinPluginProgress } from '../engine/matchCardUsage'
import { addChallengeDelayedEffect, challengeDelayedCaster } from './challengeDelayedEffects'

function apply(state: GameState, action: Action, catalog = battleCatalog) {
  const result = act(state, catalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}

function scene() {
  return defaultChallengeScene(battleCatalog, sampleDeck, 40)
}

const meta = { id: 'test', title: '测试关卡', description: '' }

it('round-trips both players’ counters and keeps Temple of Light counting new plays after reopening', () => {
  const initial = scene()
  initial.players.p1.units[0].status = 'ALIVE'
  initial.players.p1.priorCardUsage = { packs: { knights: 3 } }
  initial.players.p1.cardsUsedThisTurn = 2
  initial.players.p1.avalonCipherActivations = 1
  initial.players.p2.priorCardUsage = { packs: { knights: 12 } }
  initial.players.p1.hand = ['first', 'second'].map(id => ({
    id, definitionId: 'knights-6', freeEnergy: true,
  }))
  const open = (saved: GameState) => startChallenge({ ...meta, kind: 'lethal', scene: saved }, battleCatalog, 40)
  let state = open(challengeScene(initial, battleCatalog))
  state = apply(state, { type: 'PLAY_CARD', cardId: 'first' })
  expect(state.players.p1.units[0].temporaryAttackModifier).toBe(4)
  expect(state.players.p1.cardsUsedThisTurn).toBe(3)

  const saved = challengeScene(state, battleCatalog)
  expect(saved.history).toEqual([])
  expect(saved.players.p1.priorCardUsage).toEqual({ packs: { knights: 4 }, byType: { knights: { audio: 1 } } })
  expect(saved.players.p1.priorMatchCounters?.turn?.values).toMatchObject({ audio: 1 })
  expect(saved.players.p2.priorCardUsage).toEqual({ packs: { knights: 12 } })
  expect(saved.players.p1.avalonCipherActivations).toBe(1)
  expect(challengeScene(saved, battleCatalog).players.p1.priorCardUsage).toEqual(saved.players.p1.priorCardUsage)
  state = apply(open(saved), { type: 'PLAY_CARD', cardId: 'second' })
  expect(state.players.p1.units[0].temporaryAttackModifier).toBe(9)
})

it('combines preset and live Wulin plugin families across normal, upgraded, and replayed forms', () => {
  const initial = scene()
  const target = initial.players.p1.units[0]
  target.status = 'ALIVE'
  const families = wulinPluginFamilies(battleCatalog)
  const preset = families.filter(({ card }) => card.id !== 'wulin-6').map(({ card }) => card.id)
  initial.players.p1.priorCardUsage = { wulinPlugins: [...preset, 'wulin-4.1'] }
  initial.players.p1.hand = [
    { id: 'upgrade', definitionId: 'wulin-6.1', freeEnergy: true },
    { id: 'normal', definitionId: 'wulin-6', freeEnergy: true },
  ]
  const saved = challengeScene(initial, battleCatalog)
  expect(saved.players.p1.priorCardUsage).toEqual({ packs: { wulin: 6 }, byType: { wulin: { plugin: 6 } }, wulinPlugins: preset })
  expect(wulinPluginProgress(saved, battleCatalog, 'p1')).toEqual({
    used: 6, total: 7, missing: ['wulin-6'], complete: false,
  })
  let state = startChallenge({ ...meta, kind: 'lethal', scene: saved }, battleCatalog, 40)
  state = apply(state, { type: 'PLAY_CARD', cardId: 'upgrade', targetId: target.id })
  expect(wulinPluginProgress(state, battleCatalog, 'p1')).toMatchObject({ used: 7, complete: true })
  expect(state.pendingChoice).toBeUndefined()
  state = apply(state, { type: 'PLAY_CARD', cardId: 'normal', targetId: target.id })
  expect(challengeScene(state, battleCatalog).players.p1.priorCardUsage?.byType?.wulin?.plugin).toBe(8)
  state.history = compactSimulationHistory(state)
  expect(wulinPluginProgress(state, battleCatalog, 'p1')).toEqual({
    used: 7, total: 7, missing: [], complete: true,
  })
  expect(wulinPluginProgress(state, battleCatalog, 'p2')).toMatchObject({ used: 0, complete: false })
})

it('rejects invalid numbers and plugin IDs before saving match counters', () => {
  const initial = scene()
  initial.players.p1.priorCardUsage = { packs: { knights: -1 } }
  expect(() => challengeScene(initial, battleCatalog)).toThrow('本局用牌计数')
  initial.players.p1.priorCardUsage = { wulinPlugins: ['wulin-2'] }
  expect(() => challengeScene(initial, battleCatalog)).toThrow('武林大会插件记录')
  initial.players.p1.priorCardUsage = { byType: { knights: { cipher: -1 } } }
  expect(() => challengeScene(initial, battleCatalog)).toThrow('本局用牌计数')
})

it('保存本局和本回合事件计数，下一回合仍保留本局计数并区分销毁与摧毁', () => {
  const initial = scene()
  const player = initial.players.p1
  const unit = player.units[0]
  unit.status = 'ALIVE'
  player.priorMatchCounters = { match: { attack: 3 }, turn: { index: initial.turn, values: { attack: 1 } } }
  const [discarded, destroyed] = player.hand
  player.image = { card: { id: 'existing-image', definitionId: 'classic-09' }, durability: 2 }
  const state = apply(initial, { type: 'ATTACK', unitId: unit.id })
  resolve(state, battleCatalog, [
    event('DRAW', 'p1', 'p1', []),
    event('DISCARD', 'p1', discarded.id, [discarded.id], { card: discarded, fromHand: true }),
    event('CARD_DESTROY', 'p1', destroyed.id, [destroyed.id], { card: destroyed, fromHand: true }),
    event('IMAGE_DESTROY', 'p1', 'p1', ['existing-image']),
  ])
  const saved = challengeScene(state, battleCatalog)
  expect(saved.players.p1.priorMatchCounters).toEqual({
    match: { attack: 4, draw: 1, discard: 1, destroy: 1, dismantle: 1 },
    turn: { index: state.turn, values: { attack: 2, draw: 1, discard: 1, destroy: 1, dismantle: 1 } },
  })
  const next = challengeScene(apply(apply(saved, { type: 'END_TURN' }), { type: 'END_TURN' }), battleCatalog)
  expect(next.players.p1.priorMatchCounters).toEqual({
    match: { ...saved.players.p1.priorMatchCounters?.match, draw: 2 },
    turn: { index: next.turn, values: { draw: 1 } },
  })
  expect(next.players.p2.priorMatchCounters?.turn).toBeUndefined()
})

it.each(['lethal', 'clear'] as const)('retains authored %s difficulty and accepts legacy stages without a tier', kind => {
  const stage = { ...meta, kind, scene: scene() }
  const legacy = { ...stage, id: 'legacy' }
  const stages = validateChallenges([{ ...stage, difficulty: 'hard' }, legacy], battleCatalog)
  expect(challengeLevels(stages, emptyContentRestrictions, []).map(stage => stage.difficulty))
    .toEqual(['hard', undefined])
  expect(() => validateChallenges([{ ...stage, difficulty: 'unknown' }], battleCatalog)).toThrow('难度无效')
})

it('presets an enemy delayed kill without replaying the wake, then kills the target at the end of our turn', () => {
  const initial = scene()
  const target = initial.players.p1.units[0]
  target.status = 'ALIVE'
  const preset = addChallengeDelayedEffect(initial, 'classic-15', 'p2', target.id)
  const stored = challengeScene(preset, battleCatalog)
  expect(stored.turnEndEffects[0]).toMatchObject({
    playerId: 'p2', turnOwner: 'p1', targetId: target.id, origin: { kind: 'card', definitionId: 'classic-15' },
  })
  expect(challengeDelayedCaster(stored.turnEndEffects[0])).toBe('p2')
  const opening = startChallenge({ ...meta, kind: 'lethal', scene: stored }, battleCatalog, 40)
  expect(unitAt(opening.players.p1, 'left')?.status).toBe('ALIVE')
  const end = apply(opening, { type: 'END_TURN' })
  expect(end.history.find(event => event.type === 'DEATH' && event.sourceId === target.id)?.turnOwner).toBe('p1')
  expect(end.players.p1.units[0].status).toBe('DORMANT')
  expect(end.turnEndEffects).toHaveLength(0)
})

it('presets the caster’s healing separately from an enemy bribe at turn start', () => {
  const initial = scene()
  initial.players.p2.health = 20
  const heal = addChallengeDelayedEffect(initial, 'yuepunk-8', 'p2')
  const bribe = addChallengeDelayedEffect(heal, 'capital-9', 'p1')
  const timed = bribe.timedEffects!
  expect(timed.map(challengeDelayedCaster)).toEqual(['p2', 'p1'])
  expect(new Set(timed.map(entry => entry.id)).size).toBe(2)
  const opening = startChallenge({ ...meta, kind: 'lethal', scene: challengeScene(bribe, battleCatalog) }, battleCatalog, 40)
  const next = apply(opening, { type: 'END_TURN' })
  expect(next.players.p2.health).toBe(32)
  expect(next.pendingChoice?.owner).toBe('p2')
  expect(next.pendingChoice?.continuation.kind).toBe('capitalChoice')
})

it('hydrates delayed player states from authored cards with the correct side and turn', () => {
  const initial = scene()
  initial.players.p2.ownTurns = 2
  const setup = [
    ['avalon-9', 'p2', 'ATTACK'],
    ['constellations-12', 'p1', 'PLAY_CARD'],
    ['avalon-6', 'p2', '3'],
    ['potato-14', 'p1'],
    ['potato-11', 'p1'],
    ['knights-7', 'p2'],
    ['capital-12', 'p1'],
  ] as const
  const authored = setup.reduce<GameState>((state, [definitionId, caster, parameter]) =>
    addChallengeDelayedEffect(state, definitionId, caster, parameter), initial)
  const stored = challengeScene(authored, battleCatalog)
  expect(stored.challengeDelayedSetup).toHaveLength(setup.length)
  const opening = startChallenge({ ...meta, kind: 'lethal', scene: stored }, battleCatalog, 40)
  expect(opening.challengeDelayedSetup).toBeUndefined()
  expect(opening.players.p1).toMatchObject({
    avalonOrders: [{ type: 'ATTACK', ownTurn: initial.players.p1.ownTurns, fulfilled: false }],
    pendingExtraTurns: 1, handEdgeLockThroughOwnTurn: initial.players.p1.ownTurns, skipEndSettlementTurn: initial.turn,
  })
  expect(opening.players.p2).toMatchObject({
    starPenalties: [{ command: 'PLAY_CARD', ownTurn: 3 }], pendingExtraTurns: 1,
    avalonNextTurnEnergy: 3, avalonNextTurnOverflow: true, skipNextTurnDraw: true,
  })
})

it.each(['eligible', 'duplicate', 'already held', 'full hand', 'silenced', 'dormant'] as const)(
  'settles predeployed Elaine before the first puzzle action (%s)', condition => {
    const initial = scene()
    for (const player of Object.values(initial.players)) {
      const previous = player.units[0]
      player.units[0] = {
        ...createUnit(battleCatalog.units['avalon-elaine'], previous.id, previous.order, previous.lane),
        status: 'ALIVE',
      }
      player.deck = [{ id: player.id + '-top', definitionId: 'classic-02' }]
      player.hand = []
    }
    const player = initial.players.p1
    const elaine = player.units[0]
    if (condition === 'duplicate') player.deck.push({ id: 'duplicate', definitionId: 'classic-02' })
    if (condition === 'already held') player.hand.push({ id: 'normal-grail', definitionId: 'knights-5' })
    if (condition === 'full hand') {
      player.handLimit = 1
      player.hand.push({ id: 'held', definitionId: 'classic-02' })
    }
    if (condition === 'silenced') elaine.silencedUntilCleanse = true
    if (condition === 'dormant') Object.assign(elaine, { status: 'DORMANT', sleep: 1 })

    const saved = challengeScene(initial, battleCatalog)
    const opening = startChallenge({ ...meta, kind: 'lethal', scene: saved }, battleCatalog, 40)
    if (condition === 'eligible') {
      expect(opening.players.p1.hand).toMatchObject([{ definitionId: 'knights-5', phantom: true, derived: true }])
      expect(opening.history.filter(event => event.type === 'SKILL_EFFECT')).toMatchObject([{ sourceId: elaine.id }])
    } else {
      expect(opening.players.p1.hand).toEqual(player.hand)
      expect(opening.history).toEqual([])
    }
    expect(saved.players.p1.hand).toEqual(player.hand)
    expect(opening.players.p2.hand).toEqual([])
    expect(opening).toMatchObject({ turn: initial.turn, active: 'p1', phase: 'action', randomState: initial.randomState })
  },
)

it('preserves custom starting energy and caps when saving and opening a puzzle', () => {
  const initial = scene()
  Object.assign(initial.players.p1, { energy: 10, energyCap: 12, energyLimit: 15 })
  Object.assign(initial.players.p2, { energy: 8, energyCap: 9 })
  const [stored] = validateChallenges([{ ...meta, kind: 'lethal', scene: initial }], battleCatalog)
  expect(startChallenge(stored, battleCatalog, 40).players).toMatchObject({
    p1: { energy: 10, energyCap: 12, energyLimit: 15 },
    p2: { energy: 8, energyCap: 9 },
  })
})

it('swaps complete puzzle units between lanes and preserves their settings on opening', () => {
  const initial = scene()
  const player = initial.players.p2
  const left = unitAt(player, 'left')!
  const right = unitAt(player, 'right')!
  Object.assign(left, {
    status: 'ALIVE', currentHealth: 2, permanentAttackModifier: 3,
    plugin: { card: { id: 'swap-plugin', definitionId: 'wulin-16', derived: true }, durability: 2, maxDurability: 5 },
  })
  Object.assign(right, { status: 'DORMANT', sleep: 2 })
  const swapped = swapChallengeLanes(player, 'left', 'right')
  expect(unitAt(player, 'left')).toBe(left)
  expect(unitAt(swapped, 'left')).toEqual({ ...right, lane: 'left' })
  expect(unitAt(swapped, 'right')).toEqual({ ...left, lane: 'right' })
  expect(unitAt(swapped, 'middle')).toBe(unitAt(player, 'middle'))
  const stored = challengeScene({ ...initial, players: { ...initial.players, p2: swapped } }, battleCatalog)
  const opening = startChallenge({ ...meta, kind: 'lethal', scene: stored }, battleCatalog, 40)
  expect(unitAt(opening.players.p2, 'right')).toMatchObject({
    id: left.id, currentHealth: 2, permanentAttackModifier: 3, plugin: left.plugin,
  })
  expect(unitAt(opening.players.p2, 'left')).toMatchObject({ id: right.id, status: 'DORMANT', sleep: 2 })
})

it('keeps authored health independent of enemy auras and applies their cap at puzzle opening', () => {
  const initial = scene()
  function place(side: 'p1' | 'p2', index: number, definition: string): Unit {
    const previous = initial.players[side].units[index]
    return initial.players[side].units[index] = {
      ...createUnit(battleCatalog.units[definition], previous.id, previous.order, previous.lane), status: 'ALIVE',
    }
  }
  const defender = place('p1', 0, 'potato-maidezhanshi')
  place('p2', 0, 'capital-wolun')
  const evelyn = place('p2', 1, 'capital-yifulin')
  defender.currentHealth = 7
  const level = { ...meta, kind: 'lethal' as const, scene: initial }
  expect(challengeUnitMaxHealth(defender)).toBe(7)
  const opening = startChallenge(level, battleCatalog, 40)
  const openingDefender = opening.players.p1.units[0]
  expect([openingDefender.currentHealth, maxHealthOf(openingDefender), originalHealthOf(openingDefender)]).toEqual([4, 4, 7])
  const after = apply(opening, { type: 'END_TURN' })
  expect(after.players.p1.units[0].currentHealth).toBe(4)
  const saved = challengeScene(initial, battleCatalog).players.p1.units[0]
  expect(saved).toMatchObject({ currentHealth: 7, healthAuraModifier: -3 })
  expect(challengeUnitMaxHealth(saved)).toBe(7)

  defender.currentHealth = 4
  defender.healthAuraModifier = -3
  evelyn.status = 'NOT_DEPLOYED'
  defender.permanentHealthModifier = -2
  expect(challengeUnitMaxHealth(defender)).toBe(5)
  const edited = startChallenge({ ...level, scene: challengeScene(initial, battleCatalog) }, battleCatalog, 40).players.p1.units[0]
  expect([edited.currentHealth, maxHealthOf(edited), edited.healthAuraModifier]).toEqual([4, 5, undefined])
})

it('excludes friendly equipment health from the editor cap and preserves older buffed openings', () => {
  const initial = scene()
  const unit = initial.players.p1.units[0]
  unit.status = 'ALIVE'
  unit.plugin = { card: { id: 'sword', definitionId: 'knights-11.1' }, durability: null, maxDurability: null }
  unit.currentHealth = unit.baseMaxHealth + 2
  const stored = challengeScene(initial, battleCatalog)
  const saved = stored.players.p1.units[0]
  expect(challengeUnitMaxHealth(saved)).toBe(unit.baseMaxHealth)
  const opening = startChallenge({ ...meta, kind: 'lethal', scene: stored }, battleCatalog, 40).players.p1.units[0]
  expect([opening.currentHealth, maxHealthOf(opening)]).toEqual([unit.currentHealth, unit.currentHealth])
})

it('recalculates Viviane silence after the opposing minion is replaced in a puzzle', () => {
  const initial = scene()
  const replace = (side: 'p1' | 'p2', definitionId: string) => {
    const previous = initial.players[side].units[1]
    return initial.players[side].units[1] = {
      ...createUnit(battleCatalog.units[definitionId], previous.id, previous.order, previous.lane), status: 'ALIVE',
    }
  }
  const firewalker = replace('p1', 'potato-huoyanxingzhe')
  replace('p2', 'avalon-viviane')
  initial.players.p2.image = { card: { id: 'opposing-image', definitionId: 'capital-16' }, durability: 4 }
  expect(challengeScene(initial, battleCatalog).players.p1.units[1].silencedByViviane).toBe(true)

  firewalker.silencedByViviane = true
  replace('p2', 'constellations-jvxiezuo')
  const level = { ...meta, kind: 'survive' as const, scene: initial, damage: 1 }
  expect(challengeScene(initial, battleCatalog).players.p1.units[1].silencedByViviane).toBeUndefined()
  const opening = startChallenge(level, battleCatalog, 40)
  expect(opening.players.p1.units[1].silencedByViviane).toBeUndefined()
  const finished = apply(opening, { type: 'END_TURN' })
  expect(finished.history.some(event => event.type === 'RECEIVE_DAMAGE' && event.sourceId === firewalker.id)).toBe(true)
  firewalker.silencedUntilCleanse = true
  expect(startChallenge(level, battleCatalog, 40).players.p1.units[1].silencedUntilCleanse).toBe(true)
})

it('preserves equipment durability and generated status in puzzle openings, including older drafts', () => {
  const initial = scene()
  const unit = initial.players.p1.units[0]
  unit.plugin = { card: { id: 'opening-plugin', definitionId: 'wulin-4.1', derived: true }, durability: 4, maxDurability: 5 }
  const stored = challengeScene(initial, battleCatalog)
  expect(startChallenge({ ...meta, kind: 'lethal', scene: stored }, battleCatalog, 40).players.p1.units[0].plugin).toEqual(unit.plugin)

  const legacy = JSON.parse(JSON.stringify(initial))
  delete legacy.players.p1.units[0].plugin.maxDurability
  expect(challengeScene(legacy, battleCatalog).players.p1.units[0].plugin).toMatchObject({ durability: 4, maxDurability: 4 })

  unit.plugin = { card: { id: 'opening-sword', definitionId: 'knights-11.1', derived: false }, durability: null, maxDurability: null }
  expect(challengeScene(initial, battleCatalog).players.p1.units[0].plugin).toEqual(unit.plugin)
  unit.plugin.durability = 1
  expect(() => challengeScene(initial, battleCatalog)).toThrow('无限耐久插件不能设置剩余耐久')
})

it('按指定前置关卡解锁，只展示开放关卡和每一条路线的下一关', () => {
  const pages = [defaultChallengePage, { id: 'north', title: '北境' }]
  const level: Challenge = { ...meta, kind: 'lethal', scene: scene() }
  const levels: Challenge[] = [{ ...level, id: 'one' }, { ...level, id: 'two', prerequisiteId: 'one' },
    { ...level, id: 'three', prerequisiteId: 'two', pageId: 'north' }, { ...level, id: 'branch', prerequisiteId: 'one' },
    { ...level, id: 'free' }]
  const listing = (json: string) => challengeLevels(levels, emptyContentRestrictions, readChallengeProgress({ getItem: () => json }))
  expect(listing('[]').map(level => level.locked)).toEqual([false, true, true, true, false])
  expect(listing('invalid').map(level => level.locked)).toEqual([false, true, true, true, false])
  const initial = visibleChallengeMap(listing('[]'), pages)
  expect(initial.levels.map(level => level.id)).toEqual(['one', 'two', 'branch', 'free'])
  expect(initial.pages).toEqual([defaultChallengePage])
  const unlocked = visibleChallengeMap(listing('["one", 42, "deleted"]'), pages)
  expect(unlocked.levels).toMatchObject([
    { id: 'one', locked: false, cleared: true }, { id: 'two', locked: false }, { id: 'three', locked: true, pageId: 'north' },
    { id: 'branch', locked: false }, { id: 'free', locked: false },
  ])
  expect(unlocked.pages).toEqual(pages)
})

it('校验并保留地图坐标和敌方牌手头像，旧关卡采用默认位置', () => {
  const level = { ...meta, kind: 'lethal', scene: scene(), position: { x: 0, y: 100 }, opponentSkin: 'Lisa' }
  const [stored] = validateChallenges([level], battleCatalog)
  expect(challengeLevels([stored], emptyContentRestrictions, [])[0]).toMatchObject({ position: level.position, opponentSkin: 'Lisa', number: 1 })
  expect(() => validateChallenges([{ ...level, position: { x: -1, y: 40 } }], battleCatalog)).toThrow('横纵坐标')
})

it('双线路地图展示生存和斩杀各自的关号，已通过的关卡改前置后仍能直接重玩', () => {
  const pages = validateChallengePages([{ id: 'puzzles', title: '谜题之路', layout: 'puzzle-routes' }])
  const levels = validateChallenges([
    { ...meta, kind: 'survive', id: 's1', scene: scene(), pageId: 'puzzles', damage: 2 },
    { ...meta, kind: 'lethal', id: 'l1', scene: scene(), pageId: 'puzzles' },
    { ...meta, kind: 'lethal', id: 'l2', scene: scene(), pageId: 'puzzles', prerequisiteId: 'l1' },
    { ...meta, kind: 'lethal', id: 'l3', scene: scene(), pageId: 'puzzles', prerequisiteId: 'l2' },
    { ...meta, kind: 'lethal', id: 'l4', scene: scene(), pageId: 'puzzles', prerequisiteId: 'l3' },
  ], battleCatalog, pages)
  const map = visibleChallengeMap(challengeLevels(levels, emptyContentRestrictions, ['l3'], undefined, pages), pages)
  expect(map.levels.map(({ number, locked }) => [number, locked])).toEqual([
    [1, false], [1, false], [2, true], [3, false], [4, false],
  ])
  expect(nextChallengeLevel(map.levels, 'l1')).toBeUndefined()
  expect(nextChallengeLevel(map.levels, 'l3')?.id).toBe('l4')

  const cleared = challengeLevels(levels, emptyContentRestrictions, ['s1', 'l1', 'l4'], undefined, pages)
  expect(nextChallengeLevel(cleared, 's1')).toBeUndefined()
  expect(nextChallengeLevel(cleared, 'l1')?.id).toBe('l2')
  expect(nextChallengeLevel(cleared.map(level => level.id === 'l2' ? { ...level, blocked: true } : level), 'l1')).toBeUndefined()
  expect(nextChallengeLevel(cleared, 'l4')).toBeUndefined()
})

it('校验地图页、缺失前置关卡、自身前置和跨页循环', () => {
  const pages = validateChallengePages([defaultChallengePage, { id: 'second', title: '第二页' }])
  const stage = { ...meta, kind: 'lethal', scene: scene() }
  const first = { ...stage, id: 'first' }
  const second = { ...stage, id: 'later', pageId: 'second', prerequisiteId: 'first' }
  expect(validateChallenges([first, second], battleCatalog, pages)[1]).toMatchObject({ pageId: 'second', prerequisiteId: 'first' })
  expect(() => validateChallenges([first, second], battleCatalog)).toThrow('地图页不存在')
  expect(() => validateChallenges([second], battleCatalog, pages)).toThrow('前置关卡不存在')
  expect(() => validateChallenges([{ ...first, prerequisiteId: 'first' }], battleCatalog)).toThrow('循环')
  expect(() => validateChallenges([{ ...first, prerequisiteId: 'later' }, second], battleCatalog, pages)).toThrow('循环')
})

it('地图页只能在所有关卡迁走后删除，包括旧关卡隐式占用的默认页', () => {
  const other = { id: 'other', title: '另一页' }
  const pages = [defaultChallengePage, other]
  const level: Challenge = { ...meta, kind: 'lethal', scene: scene() }
  expect(() => deleteChallengeMapPage(pages, [level], defaultChallengePage.id)).toThrow('先在关卡设置')
  const moved = [{ ...level, pageId: other.id }]
  expect(() => deleteChallengeMapPage(pages, moved, other.id)).toThrow('先在关卡设置')
  const remaining = validateChallengePages(deleteChallengeMapPage(pages, moved, defaultChallengePage.id))
  expect(remaining).toEqual([other])
  expect(validateChallenges(moved, battleCatalog, remaining)).toEqual(moved)
  expect(validateChallengePages(deleteChallengeMapPage(remaining, [], other.id))).toEqual([])
  expect(validateChallengePages(undefined)).toEqual([defaultChallengePage])
})

it('验证首通奖励可以引用已收藏的正式类别，拒绝无效数量、衍生牌和未知皮肤', () => {
  const stage = { ...meta, kind: 'lethal', scene: scene() }
  const reward = { type: 'card', id: 'classic-01', amount: 2 }
  expect(validateChallenges([{ ...stage, reward }], battleCatalog)[0].reward).toEqual(reward)
  for (const bad of [{ ...reward, amount: 0 }, { ...reward, id: 'gods-21.1' }, { type: 'unit', id: 'classic-01' },
    { type: 'skin', id: 'nonexistent' }, { type: 'coins', amount: .5 }]) {
    expect(() => validateChallenges([{ ...stage, reward: bad }], battleCatalog)).toThrow('首通奖励')
  }
})

it('固定套牌可重复 20 张同名牌，普通对局和普通挑战仍校验重复数量', () => {
  const repeated = { ...sampleDeck, cards: Array<string>(20).fill('classic-01') }
  expect(deckErrors(battleCatalog, repeated)).toContain('同名游戏牌最多两张。')
  expect(() => validateChallenges([{ ...meta, kind: 'duel', opponent: repeated }], battleCatalog)).toThrow('同名')
  const [fixed] = validateChallenges([{ ...meta, kind: 'fixed', player: repeated, opponent: repeated }], battleCatalog)
  const game = startChallenge(fixed, battleCatalog, 100)
  for (const player of Object.values(game.players)) {
    expect(player.hand).toHaveLength(3)
    expect([...player.hand, ...player.deck].map(card => card.definitionId)).toEqual(repeated.cards)
  }
})

it('斩杀题复用正常出牌、牌手阵亡及胜负判定，重开不改变初始场面', () => {
  const initial = scene()
  initial.players.p2.health = 5
  initial.players.p1.hand = [{ id: 'test-drone', definitionId: 'classic-02' }]
  const level: Challenge = { ...meta, kind: 'lethal', scene: initial }
  const game = startChallenge(level, battleCatalog, 1)
  const won = apply(game, { type: 'PLAY_CARD', cardId: 'test-drone', targetId: 'p2' })
  expect(won).toMatchObject({ winner: 'p1', puzzle: { result: 'passed' } })
  expect(won.history.map(event => event.type)).toContain('PLAYER_DEATH')
  expect(startChallenge(level, battleCatalog, 2)).toEqual(game)
})

it('谜题初始的玄惑改变攻击目标，格挡抵消伤害并消耗', () => {
  const initial = scene()
  const attacker = initial.players.p1.units[0]
  const defender = initial.players.p2.units[1]
  attacker.status = 'ALIVE'
  Object.assign(defender, { status: 'ALIVE', taunt: true, block: true })
  const [level] = validateChallenges([{ ...meta, kind: 'lethal', scene: initial }], battleCatalog)
  const game = startChallenge(level, battleCatalog, 1)
  const next = apply(game, { type: 'ATTACK', unitId: attacker.id })
  expect(next.history.find(record => record.type === 'ATTACK')?.targets).toEqual([defender.id])
  expect(next.players.p2.units[1].currentHealth).toBe(defender.currentHealth)
  expect(next.players.p2.units[1].block).toBeUndefined()
  expect(next.players.p2.units[1].taunt).toBe(true)
  expect(startChallenge(level, battleCatalog, 2).players.p2.units[1].block).toBe(true)
})

it('谜题牌手可以用玄惑吸引攻击，格挡和坚韧照常结算，狡诈留作状态展示', () => {
  const initial = scene()
  initial.players.p1.energy = 20
  const attacker = initial.players.p1.units[0]
  attacker.status = 'ALIVE'
  initial.players.p2.units[0].status = 'ALIVE'
  Object.assign(initial.players.p2, { health: 2, taunt: true, block: true, cunning: true, tough: true, displayKeywords: ['stun', 'sweep'] })
  const [level] = validateChallenges([{ ...meta, kind: 'lethal', scene: initial }], battleCatalog)
  const game = startChallenge(level, battleCatalog, 1)
  const attack = { type: 'ATTACK', unitId: attacker.id } as const
  const blocked = apply(game, attack)
  expect(blocked.history.find(record => record.type === 'ATTACK')?.targets).toEqual(['p2'])
  expect(blocked.players.p2).toMatchObject({ health: 2, tough: true })
  expect(blocked.players.p2.block).toBeUndefined()

  blocked.players.p1.units[0].attacks = 0
  const tough = apply(blocked, attack)
  expect(tough.players.p2.health).toBe(1)
  expect(tough.players.p2.tough).toBeUndefined()
  expect(playerDetails(tough.players.p2, tough, battleCatalog).keywords.map(keyword => keyword.id)).toEqual(expect.arrayContaining(['stun', 'sweep', 'cunning']))
})

it('谜题牌手的伤害免疫保留格挡，魔免限制选中，禁抽在下次开始回合时消耗', () => {
  const initial = scene()
  const enemy = initial.players.p2
  Object.assign(enemy, { block: true, damageImmune: true, cardImmune: true, skipNextTurnDraw: true })
  const attacker = initial.players.p1.units[0]
  attacker.status = 'ALIVE'
  initial.players.p1.hand = [{ id: 'drone', definitionId: 'classic-02' }]
  expect(act(initial, battleCatalog, { type: 'PLAY_CARD', cardId: 'drone', targetId: 'p2' }).ok).toBe(false)
  const attacked = apply(initial, { type: 'ATTACK', unitId: attacker.id })
  expect(attacked.players.p2).toMatchObject({ health: 40, block: true, damageImmune: true })
  const next = apply(attacked, { type: 'END_TURN' })
  expect(next.players.p2.hand).toEqual(attacked.players.p2.hand)
  expect(next.players.p2.skipNextTurnDraw).toBeUndefined()
})

it('谜题按先后手及轮数推算自然能量，同时保留手动场面和入场标记', () => {
  const initial = scene()
  initial.players.p1.energyCap = 3
  const playerFirst = setChallengeRound(initial, 4, 'p1')
  expect(playerFirst.players.p1.ownTurns).toBe(4)
  expect(playerFirst.players.p2.ownTurns).toBe(3)
  const enemyFirst = setChallengeRound(playerFirst, 4, 'p2')
  expect(enemyFirst.players.p2.ownTurns).toBe(4)
  expect(enemyFirst).toMatchObject({ active: 'p1', turn: initial.turn, round: 4, firstSeat: 'p2', players: { p1: { energyCap: 3 } } })
  expect(naturalEnergyCap(enemyFirst.players.p1, 4)).toBe(5)
  expect(naturalEnergyCap(enemyFirst.players.p1, 10)).toBe(7)
  const game = startChallenge({ ...meta, kind: 'lethal', scene: enemyFirst }, battleCatalog, 1)
  const next = apply(game, { type: 'END_TURN' })
  expect(next).toMatchObject({ round: 5, players: { p2: { ownTurns: 5, energyCap: 6 } } })
})

it('谜题保留永久卡伤、技能使用次数和手牌的独立衍生标记', () => {
  const initial = scene()
  const owner = initial.players.p1
  owner.cardDamageBonus = 1
  owner.hand = [{ id: 'generated-card-old', definitionId: 'classic-02', derived: false, phantom: true }]
  const kevin = owner.units[1]
  Object.assign(kevin, { status: 'ALIVE', skillUses: { turn: 1, game: 2 } })
  const [level] = validateChallenges([{ ...meta, kind: 'lethal', scene: initial }], battleCatalog)
  const game = startChallenge(level, battleCatalog, 1)
  expect(isDerivedCard(game.players.p1.hand[0])).toBe(false)
  expect(game.players.p1.hand[0].phantom).toBe(true)
  expect(act(game, battleCatalog, { type: 'ACTIVE_SKILL', unitId: kevin.id })).toMatchObject({ ok: false, error: '本回合技能次数已用完。' })
  const after = apply(game, { type: 'PLAY_CARD', cardId: owner.hand[0].id, targetId: 'p2' })
  expect(after.players.p2.health).toBe(34)
})

function catalogWithStartTrigger(stage: 'after' | 'post', mode: 'heal' | 'damage'): Catalog {
  return { ...battleCatalog, cards: { ...battleCatalog.cards, 'classic-12': {
    ...battleCatalog.cards['classic-12'], triggers: [{ event: 'TURN_START', stage, scope: 'opponent',
      effect: mode === 'heal' ? { handler: 'heal', amount: 6 } : { handler: 'lowestEnemyDamage', amount: 5 } }],
  } } }
}

it('敌方回合开始后的触发和事后处理都可完成斩杀', () => {
  const initial = scene()
  initial.players.p2.health = 5
  initial.players.p1.image = { card: { definitionId: 'classic-12', id: 'image' }, durability: 3 }
  for (const stage of ['after', 'post'] as const) {
    const catalog = catalogWithStartTrigger(stage, 'damage')
    const game = startChallenge({ ...meta, scene: initial, kind: 'lethal' }, catalog, 1)
    const end = apply(game, { type: 'END_TURN' }, catalog)
    expect(end.puzzle?.result).toBe('passed')
    expect(end.history.some(record => record.type === 'CARD_EFFECT')).toBe(true)
    expect(end.eventQueue).toHaveLength(0)
    expect(end.eventStack).toHaveLength(0)
  }
})

it('额外回合优先消耗，直到敌方回合开始结算完毕才可判斩杀失败', () => {
  const initial = scene()
  initial.turn = 8
  initial.round = 6
  initial.players.p1.extraTurns = 1
  const minion = initial.players.p1.units[0]
  Object.assign(minion, { status: 'ALIVE', enteredTurn: initial.turn })
  const [level] = validateChallenges([{ ...meta, scene: initial, kind: 'lethal' }], battleCatalog)
  const game = startChallenge(level, battleCatalog, 1)
  const attack = { type: 'ATTACK', unitId: minion.id } as const
  expect(act(game, battleCatalog, attack)).toMatchObject({ ok: false, error: '刚入场的随从本回合不能普通攻击。' })
  const extra = apply(game, { type: 'END_TURN' })
  expect(extra).toMatchObject({ phase: 'action', active: 'p1', turn: 9, round: 6, players: { p1: { extraTurns: 0 } } })
  expect(act(extra, battleCatalog, attack).ok).toBe(true)
  expect(extra.puzzle?.result).toBeUndefined()
  const end = apply(extra, { type: 'END_TURN' })
  expect(end.history.some(event => event.type === 'TURN_START' && event.playerId === 'p2' && event.status === 'resolved')).toBe(true)
  expect(end).toMatchObject({ phase: 'ended', puzzle: { result: 'failed' }, eventQueue: [], eventStack: [] })
})

it.each([
  ['p1', 'ALIVE', 0, 'failed'],
  ['p2', 'ALIVE', 0, 'failed'],
  ['p2', 'DORMANT', 1, 'failed'],
  ['p2', 'DORMANT', 2, 'passed'],
  ['p2', 'NOT_DEPLOYED', 0, 'passed'],
] as const)('清场在敌方可行动前检查双方和自动唤醒：%s %s %s', (side, status, sleep, result) => {
  const initial = scene()
  initial.players.p1.extraTurns = 1
  Object.assign(initial.players[side].units[0], { status, sleep })
  const [level] = validateChallenges([{ ...meta, kind: 'clear', scene: initial }], battleCatalog)
  const extraTurn = apply(startChallenge(level, battleCatalog, 1), { type: 'END_TURN' })
  expect(extraTurn).toMatchObject({ active: 'p1', phase: 'action' })
  expect(extraTurn.puzzle?.result).toBeUndefined()
  const settled = apply(extraTurn, { type: 'END_TURN' })
  expect(settled).toMatchObject({ phase: 'ended', puzzle: { goal: 'clear', result }, eventStack: [], eventQueue: [] })
  if (status === 'DORMANT' && sleep === 1) expect(settled.players[side].units[0].status).toBe('ALIVE')
})

it('清场题不能靠直接消灭敌方牌手通关', () => {
  const initial = scene()
  initial.players.p2.health = 5
  initial.players.p1.hand = [{ id: 'drone', definitionId: 'classic-02' }]
  const game = startChallenge({ ...meta, kind: 'clear', scene: initial }, battleCatalog, 1)
  expect(apply(game, { type: 'PLAY_CARD', cardId: 'drone', targetId: 'p2' }).puzzle?.result).toBe('failed')
})

it.each([1, 29])('生存题以配置的 %i 点生命开局，在敌方回合开始事后处理的治疗之后结算固定伤害', health => {
  const initial = scene()
  initial.players.p1.health = health
  initial.players.p1.image = { card: { definitionId: 'classic-12', id: 'image' }, durability: 3 }
  const catalog = catalogWithStartTrigger('post', 'heal')
  for (const [damage, outcome] of [[health + 5, 'passed'], [health + 6, 'failed']] as const) {
    const [level] = validateChallenges([{ ...meta, kind: 'survive', scene: initial, damage }], catalog)
    expect(challengeLevels([level], emptyContentRestrictions, [])[0].startingHealth).toBe(health)
    const game = startChallenge(level, catalog, 1)
    expect(game.players.p1.health).toBe(health)
    const end = apply(game, { type: 'END_TURN' }, catalog)
    const start = end.history.find(record => record.type === 'TURN_START')!
    const hit = end.history.find(record => record.type === 'RECEIVE_DAMAGE')!
    const healed = end.history.find(record => record.type === 'HEAL')!
    expect(end.eventTrace.findIndex(trace => trace.eventId === start.id && trace.kind === 'resolved')).toBeLessThan(
      end.eventTrace.findIndex(trace => trace.eventId === hit.id))
    expect(healed.id).toBeLessThan(hit.id)
    expect(hit).toMatchObject({ playerId: 'p2', targets: ['p1'], originalValue: damage })
    expect(end).toMatchObject({ phase: 'ended', puzzle: { result: outcome } })
  }
})

it('生存题允许高于默认生命上限的开局生命，并验证场景设定的生命上限', () => {
  const initial = scene()
  Object.assign(initial.players.p1, { health: 60, maxHealth: 60 })
  const level = { ...meta, kind: 'survive' as const, scene: initial, damage: 59 }
  const [stored] = validateChallenges([level], battleCatalog)
  expect(startChallenge(stored, battleCatalog, 40).players.p1).toMatchObject({ health: 60, maxHealth: 60 })
  initial.players.p1.health = 61
  expect(() => validateChallenges([level], battleCatalog)).toThrow('牌手生命')
  initial.players.p1.health = 0
  expect(() => validateChallenges([level], battleCatalog)).toThrow('牌手生命')
})

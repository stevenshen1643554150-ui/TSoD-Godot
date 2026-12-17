import { expect, it } from 'vitest'
import { battleCatalog as catalog, collection, displayOptionArtwork, gameCardArt, relatedFaces, sampleDeck } from '../data/collection'
import { projectOnlineGame, projectOnlineSteps, projectSpectatorSteps } from '../online/projection'
import { createPresentationRecorder } from '../ui/presentation/records'
import { crystalBallId, observedMerlinId } from './crystalBall'
import { act, createMatch, event, resolve } from './game'
import type { Action, GameState } from './model'

function match() {
  const state = createMatch(catalog, {
    p1: { ...sampleDeck, units: ['avalon-merlin', ...sampleDeck.units.slice(1)] }, p2: sampleDeck,
  }, 251)
  state.players.p1.units[0].status = 'ALIVE'
  return state
}

function perform(state: GameState, action: Action) {
  const result = act(state, catalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}

const endTurn = { type: 'END_TURN' } as const

it.each([35, 36])('水晶球回溯保留连续操作计数，开局已有 %i 次连续操作', initialCount => {
  let state = match()
  state.operationStreak = { playerId: 'p1', count: initialCount }
  state.players.p1.health = 20
  state.players.p1.hand = [
    { id: 'limit-ball', definitionId: crystalBallId, phantom: true },
    { id: 'limit-ration', definitionId: 'classic-04' },
  ]
  state = perform(state, { type: 'PLAY_CARD', cardId: 'limit-ball' })
  expect(state.operationStreak?.count).toBe(initialCount + 1)
  state = perform(state, { type: 'PLAY_CARD', cardId: 'limit-ration' })
  expect(state.players.p1.health).toBe(24)
  state = perform(state, endTurn)
  expect(state.operationStreak?.count).toBe(initialCount + 3)
  expect(state.pendingChoice?.owner).toBe('p1')
  const sequence = state.operationLimitNotice!.sequence
  state = perform(state, { type: 'CHOOSE_OPTION', optionId: 'rewind' })
  expect(state.players.p1.health).toBe(20)
  expect(state.history.some(event => event.type === 'BATTLEFIELD_REWIND' && event.result?.rewound)).toBe(true)
  if (initialCount === 35) {
    expect(state.operationStreak).toEqual({ playerId: 'p1', count: 39 })
    expect(state.operationLimitNotice?.count).toBe(39)
  }
  if (initialCount === 35) state = perform(state, { type: 'PLAY_CARD', cardId: 'limit-ration' })
  expect(state.active).toBe('p2')
  expect(state.operationStreak).toBeUndefined()
  expect(state.operationLimitNotice).toEqual({ playerId: 'p1', count: 40, sequence: sequence + (initialCount === 35 ? 2 : 1) })
})

function playBallAndHalt(state: GameState, ballId: string) {
  const player = state.players[state.active]
  player.energy = 7
  player.hand.push({ id: ballId, definitionId: crystalBallId, phantom: true },
    { id: 'halt-' + ballId, definitionId: 'capital-12' })
  state = perform(state, { type: 'PLAY_CARD', cardId: ballId })
  state = perform(state, { type: 'PLAY_CARD', cardId: 'halt-' + ballId })
  return perform(state, endTurn)
}

it('熔断延后抉择，回溯会返回记录回合并撤销之后建立的另一份记录', () => {
  let state = match()
  state.players.p1.units[0].silencedThroughTurn = state.turn
  const recordedTurn = state.turn
  const deck = state.players.p1.deck.map(card => card.id)
  const hand = state.players.p1.hand.map(card => card.id)
  state = playBallAndHalt(state, 'p1-ball')
  expect(state.active).toBe('p2')
  expect(state.pendingChoice).toBeUndefined()
  expect(state.crystalBallRecords?.p1?.sourceId).toBe('p1-ball')
  state.players.p1.health = 28
  state = playBallAndHalt(state, 'p2-ball')
  expect(state.active).toBe('p1')
  expect(state.pendingChoice).toBeUndefined()
  expect(state.crystalBallRecords?.p2?.players.p1.health).toBe(28)
  const nextTurn = state.turn
  state = perform(state, endTurn)
  expect(state.pendingChoice?.owner).toBe('p1')
  expect(state.crystalBallRecords?.p1?.turn).toBeLessThan(nextTurn)
  state = perform(state, { type: 'CHOOSE_OPTION', optionId: 'rewind' })
  expect(state.players.p1.health).toBe(40)
  expect(state.players.p1.deck.map(card => card.id)).toEqual(deck)
  expect(state.players.p1.units[0].silencedThroughTurn).toBe(recordedTurn)
  expect(state.turn).toBe(recordedTurn)
  expect(state.active).toBe('p1')
  expect(state.crystalBallRecords?.p1).toBeUndefined()
  expect(state.crystalBallRecords?.p2).toBeUndefined()
  expect(state.players.p1.hand.map(card => card.id)).toEqual([...hand, 'halt-p1-ball'])
})

it('接连熔断继续保留记录，同一牌手下次使用水晶球后只能恢复到新记录', () => {
  let state = playBallAndHalt(match(), 'old-ball')
  state = perform(state, endTurn)
  state.players.p1.hand.push({ id: 'halt-again', definitionId: 'capital-12' })
  state = perform(state, { type: 'PLAY_CARD', cardId: 'halt-again' })
  state = perform(state, endTurn)
  expect(state.pendingChoice).toBeUndefined()
  expect(state.crystalBallRecords?.p1?.sourceId).toBe('old-ball')
  state = perform(state, endTurn)
  state.players.p1.health = 26
  state.players.p1.hand.push({ id: 'new-ball', definitionId: crystalBallId, phantom: true })
  state = perform(state, { type: 'PLAY_CARD', cardId: 'new-ball' })
  expect(state.crystalBallRecords?.p1).toMatchObject({ sourceId: 'new-ball', players: { p1: { health: 26 } } })
  state.players.p1.health = 15
  state = perform(state, endTurn)
  expect(state.pendingChoice?.owner).toBe('p1')
  state = perform(state, { type: 'CHOOSE_OPTION', optionId: 'rewind' })
  expect(state.players.p1.health).toBe(26)
  expect(state.crystalBallRecords?.p1).toBeUndefined()
})

it('梅林连续达标五次后在第六个己方回合变身，并在同一个回合开始后获得水晶球', () => {
  let state = match()
  const end = { type: 'END_TURN' } as const
  for (let count = 1; count <= 5; count++) {
    const definitionId = count % 2 ? 'avalon-8' : 'knights-6'
    state.players.p1.hand = [{ id: 'qualifying-' + count, definitionId, derived: count === 3 }]
    state.players.p1.energy = 20
    state = perform(state, { type: 'PLAY_CARD', cardId: 'qualifying-' + count })
    state = perform(state, end)
    expect(state.players.p1.units[0].marks?.count).toBe(count)
    state = perform(state, end)
  }
  expect(state.players.p1.units[0]).toMatchObject({ definitionId: observedMerlinId, baseAttack: 7, baseMaxHealth: 7 })
  expect(state.players.p1.hand.filter(card => card.definitionId === crystalBallId)).toEqual([
    expect.objectContaining({ phantom: true, derived: true }),
  ])
  expect(collection.some(entry => [crystalBallId, observedMerlinId].includes(entry.id))).toBe(false)
  expect(relatedFaces('avalon-merlin')[0].entries[0].unitId).toBe(observedMerlinId)
  expect(relatedFaces(observedMerlinId)[0].entries[0].cardId).toBe(crystalBallId)
  expect(decodeURIComponent(gameCardArt(crystalBallId) ?? '')).toContain('魔法水晶球.png')
})

it('回合没用主题牌时清空梅林印记，敌方使用主题牌不计入', () => {
  let state = match()
  state.players.p1.units[0].marks!.count = 3
  state.players.p1.hand = [{ id: 'off-theme', definitionId: 'classic-01' }]
  state = perform(state, { type: 'PLAY_CARD', cardId: 'off-theme' })
  state = perform(state, { type: 'END_TURN' })
  expect(state.players.p1.units[0].marks?.count).toBe(0)
  state.players.p2.hand = [{ id: 'opponent-theme', definitionId: 'avalon-8' }]
  state = perform(state, { type: 'PLAY_CARD', cardId: 'opponent-theme' })
  state = perform(state, { type: 'END_TURN' })
  expect(state.players.p1.units[0].marks?.count).toBe(0)
})

it('回溯恢复双方战场和原牌序，撤销抽牌，并在最模糊时切换画面', () => {
  let state = match()
  const [merlin] = state.players.p1.units
  const [enemy] = state.players.p2.units
  enemy.status = 'ALIVE'
  const image = { id: 'recorded-image', definitionId: 'avalon-11' }
  const cipher = { id: 'hidden-recorded-cipher', definitionId: 'avalon-4' }
  const equipment = { id: 'recorded-plugin', definitionId: 'knights-11.1' }
  merlin.plugin = { card: equipment, durability: 2, maxDurability: 3 }
  merlin.block = true
  state.players.p1.image = { card: image, durability: 1 }
  state.players.p2.ciphers = [cipher]
  state.players.p1.hand = ['ball', 'second-ball'].map(id => ({ id, definitionId: crystalBallId, phantom: true }))
  const p1Health = state.players.p1.health
  const p2Health = state.players.p2.health
  const deck = state.players.p1.deck.map(card => card.id)
  state = perform(state, { type: 'PLAY_CARD', cardId: 'ball' })
  expect(projectOnlineGame(state, 'p1').crystalBallRecords).toBeUndefined()
  expect(JSON.stringify(projectOnlineGame(state, 'p1'))).not.toContain(cipher.id)
  const [ownAfter] = state.players.p1.units
  ownAfter.plugin = undefined
  ownAfter.block = false
  state.players.p2.units[0].status = 'DORMANT'
  state.players.p2.units[0].currentHealth = 0
  state.players.p2.ciphers = []
  state.players.p2.hand.push(cipher)
  state.players.p1.discard.push(equipment)
  state.players.p1.health -= 5
  state.players.p2.health -= 3
  state.players.p2.block = true
  resolve(state, catalog, [event('DRAW', 'p1'), event('DECK_REORDER', 'p1', 'p1', [],
    { order: [...state.players.p1.deck].reverse().map(card => card.id) })])
  const drawn = state.players.p1.hand.at(-1)!
  state = perform(state, { type: 'END_TURN' })
  state = JSON.parse(JSON.stringify(state)) as GameState
  expect(state.pendingChoice?.options.map(option => option.id)).toEqual(['rewind', 'discard-record'])
  const options = projectOnlineGame(state, 'p1').pendingChoice?.options
  expect(options?.map(option => decodeURIComponent(displayOptionArtwork(option.kind === 'text' ? option.artwork : undefined) ?? '')))
    .toEqual([expect.stringContaining('魔法水晶球·选项1.png'), expect.stringContaining('魔法水晶球·选项2.png')])
  expect(state.players.p1.image).toBeNull()
  expect(state.players.p1.hand).toContainEqual(drawn)
  const enemyHand = state.players.p2.hand.length
  resolve(state, catalog, [event('DRAW', 'p2')])
  const recorder = createPresentationRecorder(state, catalog)
  const result = act(state, catalog, { type: 'CHOOSE_OPTION', optionId: 'rewind' }, undefined, recorder.observe,
    { pauseForHandoff: true })
  expect(result.ok).toBe(true)
  state = result.state
  expect(state.players.p1.image).toEqual({ card: image, durability: 1 })
  expect(state.players.p1.units[0]).toMatchObject({ block: true, plugin: { card: equipment, durability: 2 } })
  expect(state.players.p2.units[0]).toMatchObject({ status: 'ALIVE', currentHealth: enemy.currentHealth })
  expect(state.players.p2.ciphers).toEqual([cipher])
  expect(state.players.p2.hand).not.toContainEqual(cipher)
  expect(state.players.p2.hand).toHaveLength(enemyHand - 1)
  expect(state).toMatchObject({ active: 'p1', phase: 'action', eventQueue: [], eventStack: [] })
  expect(state.pendingTurnAdvance).toBeUndefined()
  expect(state.pendingTurnStart).toBeUndefined()
  expect(state.history.at(-1)).toMatchObject({ type: 'DRAW', status: 'skipped' })
  expect(state.players.p1.discard).not.toContainEqual(equipment)
  expect(state.players.p1.health).toBe(p1Health)
  expect(state.players.p2.health).toBe(p2Health)
  expect(state.players.p2.block).toBeUndefined()
  expect(state.players.p1.deck.map(card => card.id)).toEqual(deck)
  expect(state.players.p1.hand.map(card => card.id)).toEqual(['second-ball'])
  const steps = recorder.steps.filter(step => step.cues.some(cue => cue.kind.startsWith('rewind-')))
  expect(steps.map(step => step.frame.players.p1.image?.card.id)).toEqual([undefined, image.id])
  expect(projectOnlineSteps(steps, 'p2').flatMap(step => step.cues.map(cue => cue.kind))).toEqual(['rewind-obscure', 'rewind-clear'])
  expect(JSON.stringify(projectSpectatorSteps(steps, 'public'))).not.toContain(cipher.id)
})

it('同一回合可以连续使用水晶球，只对最新记录作出一次抉择', () => {
  let state = match()
  state.players.p1.energy = 0
  state.players.p1.burden.PLAY_CARD = 4
  state.players.p1.hand = ['old-ball', 'new-ball'].map(id => ({ id, definitionId: crystalBallId, phantom: true }))
  state = perform(state, { type: 'PLAY_CARD', cardId: 'old-ball' })
  state.players.p1.health = 29
  state = perform(state, { type: 'PLAY_CARD', cardId: 'new-ball' })
  expect(state.players.p1).toMatchObject({ energy: 0, burden: { PLAY_CARD: 4 } })
  expect(state.crystalBallRecords?.p1).toMatchObject({ sourceId: 'new-ball', players: { p1: { health: 29 } } })
  state.players.p1.health = 15
  state = perform(perform(state, endTurn), { type: 'CHOOSE_OPTION', optionId: 'rewind' })
  expect(state.players.p1.health).toBe(29)
  expect(state.pendingChoice).toBeUndefined()
  expect(state.crystalBallRecords?.p1).toBeUndefined()
})

it('完整回溯还原双方资源和圣殿之光的本局用牌计数，保留已经获知的牌堆信息', () => {
  let state = match()
  state.players.p1.energy = 9
  state.players.p1.priorCardUsage = { packs: { knights: 2 } }
  state.players.p1.hand = [
    { id: 'before', definitionId: 'knights-6' },
    { id: 'ball', definitionId: crystalBallId, phantom: true },
    { id: 'after', definitionId: 'knights-6' },
  ]
  const known = { id: 'known-debt', definitionId: 'capital-20', derived: true }
  state.players.p2.deck.unshift(known)
  state = perform(state, { type: 'PLAY_CARD', cardId: 'before' })
  state = perform(state, { type: 'PLAY_CARD', cardId: 'ball' })
  const recorded = structuredClone(state.players)
  const diceState = state.randomState
  state.players.p2.deckKnowledge = { p1: [{ cardId: known.id, definitionId: known.definitionId, uncertain: false }] }
  state.players.p2.hand.pop()
  state.players.p2.energy = 4
  state = perform(state, { type: 'PLAY_CARD', cardId: 'after' })
  state = perform(perform(state, endTurn), { type: 'CHOOSE_OPTION', optionId: 'rewind' })
  expect(state.players.p1).toEqual(recorded.p1)
  expect(state.players.p2).toEqual({ ...recorded.p2, deckKnowledge: { p1: [{
    cardId: known.id, definitionId: known.definitionId, uncertain: false,
  }] } })
  expect(state.randomState).toBe(diceState)
  const plays = state.history.filter(entry => entry.type === 'PLAY_CARD')
  expect(plays.find(entry => entry.sourceId === 'after')?.rewound).toBe(true)
  expect(plays.find(entry => entry.sourceId === 'before')?.rewound).toBeUndefined()
  const attacks = state.players.p1.units.reduce((sum, unit) => sum + unit.temporaryAttackModifier, 0)
  state = perform(state, { type: 'PLAY_CARD', cardId: 'after' })
  expect(state.players.p1.units.reduce((sum, unit) => sum + unit.temporaryAttackModifier, 0) - attacks).toBe(4)
})

it('灾星在敌方回合释放的水晶球也记录战场，并在水晶球牌手回合结束时恢复', () => {
  let state = perform(match(), endTurn)
  const ball = { id: 'enemy-released-ball', definitionId: crystalBallId, phantom: true } as const
  state.players.p1.hand = [ball]
  state.players.p2.hand = [{ id: 'disaster', definitionId: 'constellations-10' }]
  state.players.p1.health = 32
  const capturedTurn = state.turn
  state = perform(state, { type: 'PLAY_CARD', cardId: 'disaster' })
  state = perform(state, { type: 'CHOOSE_OPTION', optionId: ball.id })
  expect(state.crystalBallRecords?.p1).toMatchObject({ players: { p1: { health: 32 } } })
  expect(state.players.p1.hand).not.toContainEqual(ball)
  state.players.p1.health = 20
  state = perform(state, endTurn)
  expect(state.pendingChoice).toBeUndefined()
  state = perform(state, endTurn)
  expect(state.pendingChoice?.owner).toBe('p1')
  state = perform(state, { type: 'CHOOSE_OPTION', optionId: 'rewind' })
  expect(state.players.p1.health).toBe(32)
  expect(state).toMatchObject({ turn: capturedTurn, active: 'p2' })
  expect(state.players.p1.hand.map(card => card.id)).not.toContain(ball.id)
  expect(state.crystalBallRecords?.p1).toBeUndefined()
})

it('遗弃记录保留原结果，已结算的胜负也不会进入回溯选择', () => {
  for (const lethal of [false, true]) {
    let state = match()
    state.players.p1.hand = [{ id: 'ball', definitionId: crystalBallId, phantom: true }]
    state = perform(state, { type: 'PLAY_CARD', cardId: 'ball' })
    if (lethal) {
      resolve(state, catalog, [event('PLAYER_DEATH', 'p2', 'p2', ['p2'], { destroyPlayer: true })])
      expect(state.phase).toBe('ended')
      expect(state.pendingChoice).toBeUndefined()
    } else {
      const health = --state.players.p1.health
      state = perform(perform(state, { type: 'END_TURN' }), { type: 'CHOOSE_OPTION', optionId: 'discard-record' })
      expect(state.players.p1.health).toBe(health)
    }
    expect(state.history.some(event => event.type === 'BATTLEFIELD_REWIND')).toBe(false)
  }
})

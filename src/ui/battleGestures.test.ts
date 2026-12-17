import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { act, createMatch } from '../engine/game'
import type { Action, Lane } from '../engine/model'
import { projectOnlineSteps } from '../online/projection'
import { createPresentationRecorder } from './presentation/records'
import { crossedDragThreshold, dragCardCenter, releaseCueFor, releaseOffset, teamUnitDragAction, unitDragAction, type BattleRelease } from './battleGestures'

const middle = { id: 'm', lane: 'middle', status: 'ALIVE' } as const
const zones = { midfield: 420, friendlyBottom: 660 }
const dropSlot = (lane: Lane, left: number) => ({
  ...zones, destination: { lane, bounds: { left, right: left + 100, top: 500, bottom: 660, width: 100, height: 160 } },
})
const leftSlot = dropSlot('left', 100)
const middleSlot = dropSlot('middle', 216)
const rightSlot = dropSlot('right', 332)

it('没有中间移动事件时也能用松手位移区分快速拖动和短点击', () => {
  const start = { startX: 300, startY: 480 }
  expect(crossedDragThreshold(start, { clientX: 301, clientY: 483 })).toBe(false)
  expect(crossedDragThreshold(start, { clientX: 303, clientY: 484 })).toBe(true)
  expect(crossedDragThreshold(start, { clientX: 318, clientY: 696 })).toBe(true)
})

it('中路可以拖到两侧槽内换位，侧位只能拖到中路换位', () => {
  expect(unitDragAction(middle, { x: 150, y: 620 }, leftSlot)).toEqual({ type: 'SWAP', lane: 'left' })
  expect(unitDragAction(middle, { x: 382, y: 580 }, rightSlot)).toEqual({ type: 'SWAP', lane: 'right' })
  for (const lane of ['left', 'right'] as const) {
    const unit = { ...middle, lane }
    expect(unitDragAction(unit, { x: 266, y: 570 }, middleSlot)).toEqual({ type: 'SWAP', lane })
    const far = lane === 'left' ? rightSlot : leftSlot
    expect(unitDragAction(unit, { x: far.destination.bounds.left + 50, y: 570 }, far)).toBe('无法换位，只能向中路拖动。')
  }
})

it('放回原槽、放在槽间或擦到相邻槽边缘都取消换位', () => {
  expect(unitDragAction(middle, { x: 300, y: 580 }, middleSlot)).toBeUndefined()
  expect(unitDragAction(middle, { x: 209, y: 580 }, zones)).toBeUndefined()
  expect(unitDragAction(middle, { x: 194, y: 580 }, leftSlot)).toBeUndefined()
  expect(unitDragAction(middle, { x: 150, y: 510 }, leftSlot)).toBeUndefined()
  expect(unitDragAction(middle, { x: 150, y: 654 }, leftSlot)).toBeUndefined()
  expect(unitDragAction(middle, { x: 150, y: 460 }, zones)).toBeUndefined()
})

it('松手越过中线或己方底线仍执行入场、攻击或主动技能', () => {
  for (const x of [-700, 0, 700]) {
    expect(unitDragAction(middle, { x, y: 419 }, zones)).toEqual({ type: 'ATTACK', unitId: 'm' })
    expect(unitDragAction(middle, { x, y: 660 }, zones)).toEqual({ type: 'ACTIVE_SKILL', unitId: 'm' })
  }
  for (const status of ['DORMANT', 'NOT_DEPLOYED'] as const) {
    expect(unitDragAction({ ...middle, status }, { x: 600, y: 250 }, zones)).toEqual({ type: 'ENTER', unitId: 'm', lane: 'middle' })
  }
})

it('2v2 拖行可向相邻槽换位，己方中线和两侧最外端相通', () => {
  const destination = { position: 3, bounds: rightSlot.destination.bounds }
  expect(teamUnitDragAction(middle, 2, { x: 382, y: 580 }, { ...zones, destination }))
    .toEqual({ type: 'SWAP', unitId: 'm', direction: 1 })
  expect(teamUnitDragAction(middle, 0, { x: 382, y: 580 }, { ...zones, destination: { ...destination, position: 5 } }))
    .toEqual({ type: 'SWAP', unitId: 'm', direction: -1 })
  expect(teamUnitDragAction(middle, 5, { x: 382, y: 580 }, { ...zones, destination: { ...destination, position: 0 } }))
    .toEqual({ type: 'SWAP', unitId: 'm', direction: 1 })
  expect(teamUnitDragAction(middle, 1, { x: 382, y: 580 }, { ...zones, destination })).toBeUndefined()
  expect(teamUnitDragAction(middle, 2, { x: 335, y: 580 }, { ...zones, destination })).toBeUndefined()
  expect(teamUnitDragAction(middle, 2, { x: 382, y: 250 }, { ...zones, enemyHalf: 0 }))
    .toEqual({ type: 'ATTACK', unitId: 'm' })
  expect(teamUnitDragAction(middle, 2, { x: 382, y: 250 }, { ...zones, enemyHalf: 1 })).toBeUndefined()
})

it('2v2 最外侧随从向外拖出卡框会绕场换位，放回和其他槽位的向外拖动不触发', () => {
  const left = { ...zones, originBounds: leftSlot.destination.bounds }
  const right = { ...zones, originBounds: rightSlot.destination.bounds }
  const leftDrop = { x: left.originBounds.left - 24, y: 580 }
  const rightDrop = { x: right.originBounds.right + 24, y: 580 }
  expect(teamUnitDragAction(middle, 0, leftDrop, left)).toEqual({ type: 'SWAP', unitId: 'm', direction: -1 })
  expect(teamUnitDragAction(middle, 5, rightDrop, right)).toEqual({ type: 'SWAP', unitId: 'm', direction: 1 })
  expect(teamUnitDragAction(middle, 1, leftDrop, left)).toBeUndefined()
  expect(teamUnitDragAction(middle, 4, rightDrop, right)).toBeUndefined()
  expect(teamUnitDragAction(middle, 0, { x: left.originBounds.left - 2, y: 580 }, left)).toBeUndefined()
  expect(teamUnitDragAction(middle, 5, { x: right.originBounds.right, y: 580 }, right)).toBeUndefined()
  expect(teamUnitDragAction(middle, 0, { ...leftDrop, y: 480 }, left)).toBeUndefined()
})

it('2v2 手机分页时仍能跨中线拖动换位', () => {
  const left = { ...zones, originBounds: leftSlot.destination.bounds }
  const right = { ...zones, originBounds: rightSlot.destination.bounds }
  const leftDrop = { x: left.originBounds.left - 24, y: 580 }
  const rightDrop = { x: right.originBounds.right + 24, y: 580 }
  expect(teamUnitDragAction(middle, 3, leftDrop, left)).toBeUndefined()
  expect(teamUnitDragAction(middle, 2, rightDrop, right)).toBeUndefined()
  expect(teamUnitDragAction(middle, 3, leftDrop, { ...left, pagedField: true }))
    .toEqual({ type: 'SWAP', unitId: 'm', direction: -1 })
  expect(teamUnitDragAction(middle, 2, rightDrop, { ...right, pagedField: true }))
    .toEqual({ type: 'SWAP', unitId: 'm', direction: 1 })
})

it.each([
  ['SWAP', 'swap'], ['ATTACK', 'attack-windup'], ['ACTIVE_SKILL', 'skill'], ['PLAY_CARD', 'card'],
] as const)('拖放 %s 在实际结算中只匹配自己的 %s 动画', (type, kind) => {
  const state = createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 32)
  state.players.p1.energy = 7
  const [left, middle] = state.players.p1.units
  left.status = middle.status = 'ALIVE'
  const card = { id: 'drag-card', definitionId: 'classic-03' }
  state.players.p1.hand = [card]
  const unitId = type === 'ACTIVE_SKILL' ? middle.id : left.id
  const action: Action = type === 'SWAP' ? { type, lane: 'left' } : type === 'PLAY_CARD' ? { type, cardId: card.id } : { type, unitId }
  const release: BattleRelease = type === 'PLAY_CARD' ? { action: type, cardId: card.id, x: 480, y: 350, width: 70, height: 70 }
    : { action: type, unitId: type === 'SWAP' ? middle.id : unitId, x: 480, y: 350 }
  const recorder = createPresentationRecorder(state, battleCatalog)
  expect(act(state, battleCatalog, action, undefined, recorder.observe).ok).toBe(true)
  expect(releaseCueFor(recorder.steps, release, 'p1')).toMatchObject({ kind })
  expect(releaseCueFor(projectOnlineSteps(recorder.steps, 'p1'), release, 'p1')).toMatchObject({ kind })
  expect(releaseCueFor(projectOnlineSteps(recorder.steps, 'p2'), release, 'p2')).toBeUndefined()
  expect(releaseCueFor([{ frame: recorder.steps[0].frame,
    cues: [{ ...releaseCueFor(recorder.steps, release, 'p1')!, parentId: 42 }] }], release, 'p1')).toBeUndefined()
})

it('松手偏移相对于真实目标卡框中心计算', () => {
  expect(releaseOffset({ x: 450, y: 280 }, { left: 300, top: 400, width: 120, height: 180 }))
    .toEqual({ x: 90, y: -210 })
})

it('斜边抓取仍从卡框原位开始，松手后用保持偏移的卡面中心接续', () => {
  const start = { x: 312, y: 557 }
  const grab = releaseOffset(start, { left: 300, top: 400, width: 120, height: 180 })
  expect(dragCardCenter(start, grab)).toEqual({ x: 360, y: 490 })
  expect(dragCardCenter({ x: 482, y: 407 }, grab)).toEqual({ x: 530, y: 340 })
})

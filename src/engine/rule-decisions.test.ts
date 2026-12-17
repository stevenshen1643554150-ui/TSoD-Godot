import { expect, it } from 'vitest'
import { prototypeCatalog, prototypeDeck } from './fixtures/prototype'
import { legalActions, act, createMatch, createOpeningMatch, event, resolve } from './game'
import { defaultEffects } from './effects'
import { roundNumber, type Action, type Catalog, type GameState, type Trigger } from './model'

const lists = { p1: prototypeDeck, p2: prototypeDeck }
const match = () => createMatch(prototypeCatalog, lists, 42)
function perform(state: GameState, action: Action, catalog = prototypeCatalog) {
  const result = act(state, catalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}

it('三组选项各能替换一次，只把选中的三张牌发到起手并保留整副牌', () => {
  const initial = createOpeningMatch(prototypeCatalog, lists, 42, { groupedOpening: true })
  const groups = initial.opening!.offers!.p1!.groups
  expect(groups).toHaveLength(3)
  expect(new Set(groups.flatMap(group => group.cards.map(card => card.id))).size).toBe(9)
  expect(act(initial, prototypeCatalog, { type: 'REDRAW_OPENING', group: 3 }).ok).toBe(false)
  let state = perform(initial, { type: 'REDRAW_OPENING', group: 2 })
  expect(state.opening!.offers!.p1!.groups.slice(0, 2)).toEqual(groups.slice(0, 2))
  expect(state.opening!.offers!.p1!.groups[2]).not.toEqual(groups[2])
  expect(act(state, prototypeCatalog, { type: 'REDRAW_OPENING', group: 2 }).ok).toBe(false)
  state = perform(state, { type: 'REDRAW_OPENING', group: 1 })
  state = perform(state, { type: 'REDRAW_OPENING', group: 0 })
  expect(state.opening!.redrawsLeft.p1).toBe(0)
  const chosen = state.opening!.offers!.p1!.groups[2].cards
  state = perform(state, { type: 'KEEP_OPENING', group: 2 })
  expect(state.players.p1.hand).toEqual(chosen)
  expect(state.randomState).toBe(initial.randomState)
  expect(new Set([...state.players.p1.hand, ...state.players.p1.deck].map(card => card.id)).size).toBe(20)
  expect(state.opening!.playerId).toBe('p2')
  state = perform(state, { type: 'KEEP_OPENING', group: 1 })
  expect(state.phase).toBe('action')
  expect(state.opening).toBeUndefined()
})

it('p2 先手时，起手次序、首回合能量补偿、抽牌和轮数都跟随实际先后手', () => {
  const keep = { type: 'KEEP_OPENING' } as const
  let state = createOpeningMatch(prototypeCatalog, lists, 42, { firstSeat: 'p2' })
  expect(state.opening?.playerId).toBe('p2')
  state = perform(state, keep)
  expect(state.opening?.playerId).toBe('p1')
  state = perform(state, keep)
  expect(state).toMatchObject({ turn: 1, active: 'p2', players: { p2: { energy: 2, energyCap: 2 } } })
  expect(state.players.p2.hand).toHaveLength(3)
  state = perform(state, { type: 'END_TURN' })
  expect(roundNumber(state)).toBe(1)
  expect(state).toMatchObject({ turn: 2, active: 'p1', players: { p1: { energy: 3, energyCap: 2 } } })
  expect(state.players.p1.hand).toHaveLength(4)
  state = perform(state, { type: 'END_TURN' })
  expect(state.active).toBe('p2')
  expect(roundNumber(state)).toBe(2)
})

it('双方分别可重抽五次，起手重抽不触发抽牌，确认后才进入第一回合', () => {
  const state = createOpeningMatch(prototypeCatalog, lists, 42)
  const secondHand = state.players.p2.hand
  const redraw = { type: 'REDRAW_OPENING' } as const
  const keep = { type: 'KEEP_OPENING' } as const
  const fiveRedraws = (opening: GameState) =>
    Array.from({ length: 5 }).reduce<GameState>(current => perform(current, redraw), opening)
  expect(state.players.p1.hand).toHaveLength(3)
  expect(state.players.p1.energy).toBe(0)
  expect(legalActions(state, prototypeCatalog)).toEqual([redraw, keep])
  expect(act(state, prototypeCatalog, { type: 'END_TURN' }).ok).toBe(false)
  const first = fiveRedraws(state)
  expect(first).toEqual(fiveRedraws(createOpeningMatch(prototypeCatalog, lists, 42)))
  expect(first.players.p2.hand).toEqual(secondHand)
  expect(first.opening?.redrawsLeft).toEqual({ p1: 0, p2: 5 })
  expect(first.history.filter(item => item.type === 'DRAW')).toEqual([])
  expect(first.history.filter(item => item.type === 'DECK_SHUFFLE')).toHaveLength(5)
  expect(first.history.filter(item => item.type === 'HAND_INSERT')).toHaveLength(21)
  expect(new Set([...first.players.p1.hand, ...first.players.p1.deck].map(card => card.id)).size).toBe(20)
  expect(act(first, prototypeCatalog, redraw).ok).toBe(false)
  const second = fiveRedraws(perform(first, keep))
  expect(second.opening).toEqual({ playerId: 'p2', redrawsLeft: { p1: 0, p2: 0 } })
  expect(second.players.p1.hand).toEqual(first.players.p1.hand)
  expect(act(second, prototypeCatalog, redraw).ok).toBe(false)
  const started = perform(second, keep)
  expect(started).toMatchObject({ turn: 1, active: 'p1', phase: 'action' })
  expect(started.players.p1.energy).toBe(2)
  expect(started.history.slice(second.history.length).map(item => item.type)).toEqual(['TURN_START'])
  expect(started.opening).toBeUndefined()
})

it('抽到后释放只在成功抽牌的事后处理触发，满手改为完整销毁事件并取消原抽牌', () => {
  const id = 'audio-1'
  const rules: Catalog = {
    ...prototypeCatalog,
    cards: { ...prototypeCatalog.cards, [id]: { ...prototypeCatalog.cards[id], onDraw: [{ handler: 'heal', amount: 3 }] } },
  }
  const state = match()
  state.players.p1.health = 30
  state.players.p1.hand.push(...state.players.p1.deck.splice(0, 3))
  state.players.p1.deck.splice(0, 2, { id: 'seventh', definitionId: id }, { id: 'overflow', definitionId: id })
  resolve(state, rules, [event('DRAW', 'p1'), event('DRAW', 'p1')])
  const [success, failed] = state.history.filter(item => item.type === 'DRAW').slice(-2)
  expect(success).toMatchObject({ status: 'resolved', stage: 'post', result: { destination: 'hand' } })
  const [release] = state.history.filter(item => item.type === 'CARD_EFFECT')
  expect(release).toMatchObject({ parentId: success.id, sourceId: 'seventh', status: 'resolved' })
  expect(success.handledTriggers).toEqual([{ stage: 'post', sourceId: 'seventh', eventId: release.id }])
  expect(failed).toMatchObject({ status: 'skipped', stage: 'resolve', result: { destination: 'destroyed' } })
  const destroyed = state.history.find(item => item.type === 'CARD_DESTROY')!
  const insertion = state.history.find(item => item.parentId === failed.id && item.type === 'HAND_INSERT')!
  expect(destroyed).toMatchObject({ parentId: insertion.id, sourceId: 'overflow', status: 'resolved' })
  expect(state.eventTrace.filter(item => item.eventId === destroyed.id && item.kind === 'stage').map(item => item.stage))
    .toEqual(['when', 'resolve', 'after', 'post'])
  expect(state.players.p1.health).toBe(33)
  expect(state.players.p1.hand).toHaveLength(7)
  expect(state.players.p1.destroyed.map(card => card.id)).toEqual(['overflow'])
})

it('交接前只结算回合结束，确认后才刷新下一位牌手并在回合开始的结算本身抽牌', () => {
  const state = match()
  const incoming = state.players.p2
  incoming.units[0].status = 'DORMANT'
  incoming.units[0].sleep = 1
  const paused = act(state, prototypeCatalog, { type: 'END_TURN' }, undefined, undefined, { pauseForHandoff: true })
  expect(paused.ok).toBe(true)
  const handoff = paused.state
  expect(handoff).toMatchObject({ active: 'p1', turn: 1, pendingTurnStart: { playerId: 'p2', turn: 2 }, eventStack: [] })
  expect(handoff.players.p2).toEqual(incoming)
  expect(handoff.history.slice(state.history.length).map(item => item.type)).toEqual(['TURN_END'])
  expect(legalActions(handoff, prototypeCatalog)).toEqual([{ type: 'BEGIN_TURN' }])

  const started = perform(handoff, { type: 'BEGIN_TURN' })
  expect(started).toMatchObject({ turn: 2, active: 'p2' })
  expect(started.pendingTurnStart).toBeUndefined()
  expect(started.players.p2.hand).toEqual([...incoming.hand, incoming.deck[0]])
  expect(started.players.p2.energy).toBe(3)
  const [end, start, remove, wake, draw] = started.history.slice(state.history.length)
  expect([end.type, start.type, remove.type, wake.type, draw.type]).toEqual(['TURN_END', 'TURN_START', 'REMOVE_SLEEP', 'WAKE', 'DRAW'])
  expect(draw.parentId).toBe(start.id)
  const order = started.eventTrace
  const drawCompleted = order.findIndex(point => point.eventId === draw.id && point.kind === 'resolved')
  const afterStart = order.findIndex(point => point.eventId === start.id && point.kind === 'stage' && point.stage === 'after')
  expect(drawCompleted).toBeGreaterThan(-1)
  expect(afterStart).toBeGreaterThan(drawCompleted)
  expect(act(started, prototypeCatalog, { type: 'BEGIN_TURN' }).ok).toBe(false)
})

it('本地双人的起手结束也会等待先手接手，并保留先手首回合跳过抽牌', () => {
  const state = createOpeningMatch(prototypeCatalog, lists, 42)
  const second = perform(state, { type: 'KEEP_OPENING' })
  const waiting = act(second, prototypeCatalog, { type: 'KEEP_OPENING' }, undefined, undefined, { pauseForHandoff: true }).state
  expect(waiting.pendingTurnStart).toEqual({ playerId: 'p1', turn: 1 })
  expect(waiting.history.map(item => item.type)).toEqual(Array(6).fill('HAND_INSERT'))
  const first = perform(waiting, { type: 'BEGIN_TURN' })
  expect(first.history.slice(waiting.history.length).map(item => item.type)).toEqual(['TURN_START'])
  expect(first.players.p1.hand).toHaveLength(3)
})

it('同窗先登记回合外密文，再按各自顺序登记影像和随从', () => {
  const trigger: Trigger = { event: 'TURN_END', scope: 'any', stage: 'after', effect: { handler: 'probe' } }
  const rules: Catalog = {
    units: Object.fromEntries(Object.values(prototypeCatalog.units).map(unit =>
      [unit.id, { ...unit, skills: { passive: [trigger] } }])),
    cards: {
      ...prototypeCatalog.cards,
      'image-1': { ...prototypeCatalog.cards['image-1'], triggers: [trigger] },
      'cipher-1': { ...prototypeCatalog.cards['cipher-1'], triggers: [trigger] },
    },
  }
  const state = match()
  for (const player of Object.values(state.players)) {
    player.units.forEach(unit => { unit.status = 'ALIVE' })
    player.image = { card: { id: player.id + '-image', definitionId: 'image-1' }, durability: 2 }
    player.ciphers = [0, 1].map(index => ({ id: player.id + '-cipher-' + index, definitionId: 'cipher-1' }))
  }
  const calls: string[] = []
  resolve(state, rules, [event('TURN_END', 'p1')], {
    ...defaultEffects,
    probe: (_, context) => { calls.push(context.sourceId); return [] },
  })
  expect(calls).toEqual([
    'p2-cipher-0', 'p2-cipher-1', 'p2-image', 'p1-image',
    'p2-unit-0', 'p1-unit-0', 'p2-unit-1', 'p1-unit-1', 'p2-unit-2', 'p1-unit-2',
  ])
  expect(state.players.p1.ciphers.map(card => card.id)).toEqual(['p1-cipher-0', 'p1-cipher-1'])
})

it('待入场随从能与正常存活随从换位，之后首次入场使用新位置', () => {
  const state = match()
  const [left, middle] = state.players.p1.units
  expect(act(state, prototypeCatalog, { type: 'SWAP', lane: 'left' }).ok).toBe(false)
  middle.status = 'ALIVE'
  const swapped = perform(state, { type: 'SWAP', lane: 'left' })
  expect(swapped.players.p1.slots).toMatchObject({ left: middle.id, middle: left.id })
  expect(swapped.players.p1.units[0]).toMatchObject({ lane: 'middle', status: 'NOT_DEPLOYED' })
  expect(perform(swapped, { type: 'ENTER', unitId: left.id, lane: 'middle' }).players.p1.units[0])
    .toMatchObject({ lane: 'middle', status: 'ALIVE' })
})

it('基础费用不足无法发起行动，即便之后有减费触发', () => {
  const base = prototypeCatalog.units.sentinel
  const rules: Catalog = {
    ...prototypeCatalog, units: { ...prototypeCatalog.units, sentinel: { ...base, skills: { passive: [{
      event: 'SPEND_ENERGY', stage: 'numeric', scope: 'owner',
      effect: { handler: 'modifyEventValue', operation: 'set', amount: 0 },
    }] } } },
  }
  const state = match()
  state.players.p1.units[0].status = 'ALIVE'
  state.players.p1.energy = 0
  const action = { type: 'ATTACK', unitId: state.players.p1.units[0].id } as const
  expect(act(state, rules, action)).toMatchObject({ ok: false, error: '能量不足。' })
  expect(state.history.some(item => item.type === 'SPEND_ENERGY')).toBe(false)
})

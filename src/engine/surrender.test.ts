import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { createMatch, act, event, resolve } from './game'
import { createView } from './view'

it('投降只进入牌手死亡事后处理并从投降一方的视角结算', () => {
  const state = createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 17)
  const result = act(state, battleCatalog, { type: 'SURRENDER', playerId: 'p2' })
  expect(result.ok).toBe(true)
  expect(result.state).toMatchObject({ phase: 'ended', winner: 'p1', players: { p2: { health: 0 } } })
  const surrender = result.state.history.at(-2)!
  expect(surrender).toMatchObject({ type: 'PLAYER_DEATH', parentId: null, stage: 'post', status: 'resolved',
    result: { before: 40, after: 0, surrender: true } })
  expect(result.state.eventTrace.filter(trace => trace.eventId === surrender.id && trace.kind === 'stage')
    .map(trace => trace.stage)).toEqual(['post'])
})

it('投降排到既有事件根队列之后且等待必选窗口完成', () => {
  const state = createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 19)
  state.pendingChoice = createView({ title: '测试选择', owner: 'p1', continuation: { kind: 'none' },
    options: [{ id: 'continue', kind: 'text', label: '确认', action: 'confirm', effects: [{ handler: 'draw', amount: 1 }] }] })
  resolve(state, battleCatalog, [event('DRAW', 'p2')])
  const request = act(state, battleCatalog, { type: 'SURRENDER', playerId: 'p1' })
  expect(request.ok).toBe(true)
  expect(request.state.pendingChoice).toBeTruthy()
  expect(request.state.eventQueue).toMatchObject([{ type: 'DRAW' }, { type: 'PLAYER_DEATH', stage: 'post' }])
  expect(act(request.state, battleCatalog, { type: 'SURRENDER', playerId: 'p1' }).ok).toBe(false)
  const result = act(request.state, battleCatalog, { type: 'CHOOSE_OPTION', optionId: 'continue' })
  expect(result.state.winner).toBe('p2')
  expect(result.state.history.filter(event => event.sequence > state.history.at(-1)!.sequence && event.parentId === null)
    .map(event => event.type)).toEqual(['DRAW', 'CARD_EFFECT', 'PLAYER_DEATH', 'MATCH_RESULT'])
  expect(result.state.pendingChoice).toBeUndefined()
})

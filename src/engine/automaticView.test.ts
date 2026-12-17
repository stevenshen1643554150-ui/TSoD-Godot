import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { act, createOpeningMatch, event, resolve } from './game'
import type { Card } from './model'
import { continuesInspection, timedTurnView } from './view'

function match(seed = 1700) {
  const state = createOpeningMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, seed)
  state.phase = 'action'
  delete state.opening
  state.randomState = seed
  return state
}

const scope = (player: 'p1' | 'p2', amount = 4) => event('CARD_EFFECT', player, 'scope', [], {
  effects: [{ handler: 'offerDeckView', amount }],
})

it('瀑布修行的连续查看页继承计时，独立查看不继承同一效果的身份', () => {
  let state = match()
  resolve(state, battleCatalog, [event('CARD_EFFECT', 'p1', 'waterfall', [], {
    effects: [{ handler: 'wulin', wulin: 'waterfall' }],
  })])
  const first = state.pendingChoice!
  expect(timedTurnView(first, 'p1')).toBe(first)
  const result = act(state, battleCatalog, { type: 'CHOOSE_OPTION', optionId: first.options[0].id })
  expect(result.ok).toBe(true)
  state = result.state
  expect(state.pendingChoice?.sharesInspectionClock).toBe(true)
  expect(continuesInspection(first, state.pendingChoice!, state.history)).toBe(true)
  const independent = match()
  resolve(independent, battleCatalog, [event('CARD_EFFECT', 'p1', 'separate', [], { effects: [{ handler: 'draw' }] }), scope('p1')])
  expect(continuesInspection(first, independent.pendingChoice!, independent.history)).toBe(false)
})

it('回合外查看直接从所有可选牌随机代选，并在后续事件前完成正式抽牌', () => {
  const base = match()
  base.players.p2.deck = Array.from({ length: 10 }, (_, index) => ({
    id: 'scope-' + index, definitionId: index === 0 || index === 9 ? 'classic-17' : 'classic-01',
  }))
  const finish = () => {
    const state = structuredClone(base)
    resolve(state, battleCatalog, [scope('p2', 10), event('DRAW', 'p1')])
    return state
  }
  const state = finish()
  expect(state).toEqual(finish())
  expect(state.pendingChoice).toBeUndefined()
  const source = state.history.find(record => record.sourceId === 'scope' && record.context.automaticViewOptionId)!
  expect(source.context.automaticViewOptionId).toBe('scope-8')
  const releases = state.history.filter(record => (record.payload.viewedCard as Card | undefined)?.id.startsWith('scope-'))
  expect(releases.map(record => record.sourceId)).toEqual(['scope-9'])
  expect(releases[0].parentId).toBe(source.id)
  expect(state.players.p2.hand.some(card => card.id === 'scope-8')).toBe(true)
  expect(state.eventStack).toHaveLength(0)
  expect(state.history.at(-2)).toMatchObject({ type: 'DRAW', playerId: 'p1' })
})

it('回合内查看保留手动选择，回合外纯展示仍需确认', () => {
  const state = match()
  resolve(state, battleCatalog, [scope('p1')])
  expect(state.pendingChoice).toMatchObject({ owner: 'p1' })
  const next = act(state, battleCatalog, { type: 'CHOOSE_OPTION', optionId: state.pendingChoice!.options[0].id })
  expect(next.ok).toBe(true)
  expect(next.state.pendingChoice).toBeUndefined()

  const display = match()
  resolve(display, battleCatalog, [event('CARD_EFFECT', 'p2', 'display', [], {
    effects: [{ handler: 'capital', capital: 'restructure' }],
  })])
  expect(display.pendingChoice).toMatchObject({ owner: 'p2' })
})

it('回合外密文询问保留手动选择，发动后连带产生的查看自动选择', () => {
  const state = match()
  state.players.p2.ciphers = [{ id: 'premeditation', definitionId: 'classic-13' }]
  const catalog = {
    ...battleCatalog, cards: {
      ...battleCatalog.cards,
      'classic-13': {
        ...battleCatalog.cards['classic-13'],
        triggers: battleCatalog.cards['classic-13'].triggers.map(trigger => ({
          ...trigger, effect: { handler: 'offerDeckView', amount: 4 },
        })),
      },
    },
  }
  resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p1', 'p1', ['p2'], { amount: 1, damageSource: 'CARD_DAMAGE' })])
  expect(state.pendingChoice).toMatchObject({ owner: 'p2', mode: 'cipher' })
  const next = act(state, catalog, { type: 'CHOOSE_OPTION', optionId: 'premeditation' })
  expect(next.ok).toBe(true)
  expect(next.state.pendingChoice).toBeUndefined()
  expect(next.state.history.some(record => !!record.context.automaticViewOptionId && record.playerId === 'p2')).toBe(true)
  expect(next.state.players.p2.hand).toHaveLength(4)
})

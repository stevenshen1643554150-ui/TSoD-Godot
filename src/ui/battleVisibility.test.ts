import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { act, createMatch, event, resolve } from '../engine/game'
import { cipherPrompt } from './battleVisibility'

const catalog = battleCatalog
const match = () => createMatch(catalog, { p1: sampleDeck, p2: sampleDeck }, 20)

it('兼听则明指出正在使用的牌，即使该牌本身另有目标', () => {
  const state = match()
  const target = state.players.p2.units[0]
  target.status = 'ALIVE'
  state.players.p1.hand = [{ id: 'played', definitionId: 'yuepunk-6' }]
  state.players.p2.ciphers = [{ id: 'listen', definitionId: 'yuepunk-2' }]
  const result = act(state, catalog, { type: 'PLAY_CARD', cardId: 'played', targetId: target.id })
  if (!result.ok) throw Error(result.error)
  expect(cipherPrompt(result.state, result.state.pendingChoice!, catalog)).toEqual({
    cause: '玩家一使用「威压」', target: '「威压」',
  })
})

it('提示区分牌手与随从，且不会透露对手尚未公开的密文', () => {
  const hidden = match()
  hidden.players.p1.hand = [{ id: 'played', definitionId: 'classic-13' }]
  hidden.players.p2.ciphers = [{ id: 'listen', definitionId: 'yuepunk-2' }]
  const play = act(hidden, catalog, { type: 'PLAY_CARD', cardId: 'played' })
  if (!play.ok) throw Error(play.error)
  expect(cipherPrompt(play.state, play.state.pendingChoice!, catalog)).toEqual({
    cause: '玩家一使用一张未公开的密文', target: '一张未公开的密文',
  })

  for (const useUnit of [false, true]) {
    const state = match()
    const unit = state.players.p2.units[0]
    unit.status = 'ALIVE'
    state.players.p2.ciphers = [{ id: 'redirect', definitionId: 'yuepunk-11' }]
    resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p1', 'p1', [useUnit ? unit.id : 'p2'],
      { amount: 2, damageSource: 'SKILL_DAMAGE' })])
    expect(cipherPrompt(state, state.pendingChoice!, catalog)).toEqual({
      cause: '受到伤害（来源：玩家一）', target: useUnit ? catalog.units[unit.definitionId].name : '玩家二',
    })
  }
})

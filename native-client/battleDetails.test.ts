import { expect, it } from 'vitest'
import { battleCatalog as catalog, sampleDeck } from '../src/data/collection'
import { act, createMatch, event, resolve } from '../src/engine/game'
import { createView, declineCipherOption, visibleViewOptions } from '../src/engine/view'
import { battleChoice, equipmentDetails, ownCipherSlots, unitBattleDetails } from './battleDetails'

const match = () => createMatch(catalog, { p1: sampleDeck, p2: sampleDeck }, 32)

it('己方密文逐张显示询问状态，对方密文不向界面投影牌面', () => {
  const state = match()
  state.players.p1.ciphers = [{ id: 'one', definitionId: 'classic-13' }, { id: 'two', definitionId: 'classic-13', derived: true }]
  state.players.p1.mutedCipherIds = ['one']
  state.players.p2.ciphers = [{ id: 'hidden', definitionId: 'classic-13' }]
  expect(ownCipherSlots(state.players.p1, catalog)).toMatchObject([
    { id: 'one', muted: true }, { id: 'two', muted: false, marks: ['derived'] },
  ])
  expect(ownCipherSlots(state.players.p2, catalog)).toEqual([])
  state.active = 'p2'
  resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 2, damageSource: 'CARD_DAMAGE' })])
  const choice = battleChoice(state, catalog)!
  expect(choice.label).toBe('密文触发')
  expect(choice.clock).toMatchObject({ kind: 'cipher', seconds: 15 })
  expect(choice.cipher).toMatchObject({ cause: expect.stringContaining('受到伤害'), target: '你' })
  expect(choice.options.map(option => option.id)).toEqual(['two', declineCipherOption])
  const muted = act(state, catalog, { type: 'CHOOSE_OPTION', optionId: declineCipherOption, muteCipherWave: true })
  if (!muted.ok) throw Error(muted.error)
  expect(battleChoice(muted.state, catalog)).toBeUndefined()
  expect(ownCipherSlots(muted.state.players.p1, catalog).map(card => card.muted)).toEqual([true, false])
})

it('选牌使用引擎分页，只有选择方可以读取候选牌、简介与数值', () => {
  const state = match()
  const options = state.players.p1.deck.slice(0, 10).map(card => ({ id: card.id, kind: 'card' as const, card }))
  state.pendingChoice = createView({ owner: 'p1', title: '选择一张牌', options, continuation: { kind: 'none' } })
  const initial = battleChoice(state, catalog)!
  expect(initial.clock).toMatchObject({ kind: 'inspection', seconds: 30 })
  expect(initial.options.map(option => option.id)).toEqual(visibleViewOptions(state.pendingChoice).map(option => option.id))
  const next = act(state, catalog, { type: 'CHOOSE_OPTION', optionId: 'view:next' })
  if (!next.ok) throw Error(next.error)
  expect(battleChoice(next.state, catalog)).toMatchObject({ page: 1, options: expect.arrayContaining([expect.objectContaining({ action: 'previous' })]) })
  state.pendingChoice.owner = 'p2'
  expect(battleChoice(state, catalog)).toBeUndefined()
})

it('装备栏输出实际耐久、无限及衍生属性，随从关键词取自共享状态解析', () => {
  const state = match()
  const player = state.players.p1
  const unit = player.units[0]
  Object.assign(unit, { status: 'ALIVE', cardImmune: true, stun: 2 })
  unit.plugin = { card: { id: 'equipped', definitionId: 'wulin-16', derived: true }, durability: 1, maxDurability: 3 }
  const details = unitBattleDetails(unit, player, state, catalog)
  expect(details.plugin).toMatchObject({ id: 'equipped', durability: 1, maxDurability: 3, marks: ['derived'] })
  expect(details.keywords.map(keyword => keyword.name)).toEqual(expect.arrayContaining(['魔免', '眩晕 2']))
  unit.plugin.durability = unit.plugin.maxDurability = null
  expect(equipmentDetails(unit, catalog)?.durability).toBeNull()
})

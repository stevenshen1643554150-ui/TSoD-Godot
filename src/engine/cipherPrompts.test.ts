import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { baselinePolicy, chooseAiAction, chooseTrainingAction, rankAiActions } from './ai'
import { act, createMatch, event, resolve } from './game'
import type { Action, GameState } from './model'
import { declineCipherOption } from './view'

function setup() {
  const state = createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 32)
  state.players.p2.ciphers = [{ id: 'premeditation', definitionId: 'classic-13' }]
  return state
}

function apply(state: GameState, action: Action) {
  const result = act(state, battleCatalog, action)
  if (!result.ok) throw new Error(result.error)
  return result.state
}

const damage = event('RECEIVE_DAMAGE', 'p1', 'p1', ['p2'], { amount: 2, damageSource: 'CARD_DAMAGE' })

it('逐张闭麦跳过询问而保留密文，开启后可再次触发', () => {
  const state = setup()
  const mute = { type: 'SET_CIPHER_PROMPT', playerId: 'p2', cardId: 'premeditation', ask: false } as const
  expect(act(state, battleCatalog, { ...mute, playerId: 'p1' }).ok).toBe(false)
  const quiet = apply(state, mute)
  resolve(quiet, battleCatalog, [damage])
  expect(quiet.pendingChoice).toBeUndefined()
  expect(quiet.players.p2).toMatchObject({ health: 38, ciphers: [{ id: 'premeditation' }], mutedCipherIds: ['premeditation'] })
  const restored = apply(quiet, { ...mute, ask: true })
  resolve(restored, battleCatalog, [damage])
  expect(restored.pendingChoice).toMatchObject({ mode: 'cipher', owner: 'p2' })
})

it('在原触发时机仍有效时，同一个窗口重新询问剩余的密文', () => {
  const state = setup()
  state.players.p2.ciphers.push({ id: 'second-premeditation', definitionId: 'classic-13' })
  resolve(state, battleCatalog, [damage])
  const firstPrompt = state.pendingChoice!
  expect(firstPrompt.options.map(option => option.id)).toEqual(['premeditation', 'second-premeditation', declineCipherOption])
  const first = apply(state, { type: 'CHOOSE_OPTION', optionId: 'second-premeditation' })
  expect(first.pendingChoice?.eventId).toBe(firstPrompt.eventId)
  expect(first.pendingChoice?.options.map(option => option.id)).toEqual(['premeditation', declineCipherOption])
  expect(first.history.some(event => event.type === 'HEAL' && event.status === 'resolved')).toBe(true)
  const final = apply(first, { type: 'CHOOSE_OPTION', optionId: 'premeditation' })
  expect(final.pendingChoice).toBeUndefined()
  expect(final.history.filter(event => event.type === 'CIPHER_TRIGGER').map(event => event.sourceId))
    .toEqual(['second-premeditation', 'premeditation'])
})

it('放弃发动时保留该窗口的所有候选密文，新的伤害窗口仍可询问', () => {
  const state = setup()
  state.players.p2.ciphers.push({ id: 'second-premeditation', definitionId: 'classic-13' })
  resolve(state, battleCatalog, [damage])
  const next = apply(state, { type: 'CHOOSE_OPTION', optionId: declineCipherOption })
  expect(next.pendingChoice).toBeUndefined()
  expect(next.players.p2.ciphers).toHaveLength(2)
  resolve(next, battleCatalog, [damage])
  expect(next.pendingChoice?.options.filter(option => option.kind === 'card')).toHaveLength(2)
})

it('密文仍在场上等待移入结算区时，也不能响应自己正在进行的触发事件', () => {
  const state = setup()
  const original = battleCatalog.cards['classic-13']
  const catalog = { ...battleCatalog, cards: { ...battleCatalog.cards, 'classic-13': {
    ...original, triggers: [...original.triggers, { event: 'CIPHER_TRIGGER', stage: 'when', scope: 'any',
      effect: { handler: 'gainEnergy', amount: 1 } } as const],
  } } }
  resolve(state, catalog, [damage])
  const result = act(state, catalog, { type: 'CHOOSE_OPTION', optionId: 'premeditation' })
  if (!result.ok) throw new Error(result.error)
  expect(result.state.pendingChoice).toBeUndefined()
  expect(result.state.history.filter(event => event.type === 'CIPHER_TRIGGER')).toHaveLength(1)
})

it('牌手阵亡时的密文救回牌手后，停止询问剩余密文', () => {
  const state = setup()
  state.players.p2.health = 0
  state.players.p2.ciphers.push({ id: 'second-rescue', definitionId: 'classic-13' })
  const catalog = { ...battleCatalog, cards: { ...battleCatalog.cards, 'classic-13': {
    ...battleCatalog.cards['classic-13'], triggers: [{ event: 'PLAYER_DEATH', stage: 'when', scope: 'owner',
      effect: { handler: 'heal', credit: 'player', amount: 4 } } as const],
  } } }
  resolve(state, catalog, [event('PLAYER_DEATH', 'p2', 'p1', ['p2'])])
  expect(state.pendingChoice?.options.filter(option => option.kind === 'card')).toHaveLength(2)
  const result = act(state, catalog, { type: 'CHOOSE_OPTION', optionId: 'second-rescue' })
  if (!result.ok) throw new Error(result.error)
  expect(result.state.pendingChoice).toBeUndefined()
  expect(result.state.players.p2).toMatchObject({ health: 4, ciphers: [{ id: 'premeditation' }] })
  expect(result.state.history.find(event => event.type === 'PLAYER_DEATH')?.status).toBe('skipped')
})

it.each([false, true])('战场扫荡的后续伤害按本次事件链静默设置继续处理 %s', muteWave => {
  const state = setup()
  Object.assign(state.players.p2.units[0], { status: 'ALIVE', currentHealth: 6 })
  state.players.p1.hand = [{ id: 'sweeping', definitionId: 'classic-03' }]
  const pending = apply(state, { type: 'PLAY_CARD', cardId: 'sweeping' })
  expect(pending.pendingChoice).toMatchObject({ mode: 'cipher', owner: 'p2' })
  const next = apply(pending, {
    type: 'CHOOSE_OPTION', optionId: declineCipherOption, ...(muteWave && { muteCipherWave: true }),
  })
  if (!muteWave) {
    expect(next.pendingChoice).toMatchObject({ mode: 'cipher', owner: 'p2' })
    return
  }
  expect(next.pendingChoice).toBeUndefined()
  expect(next.eventStack).toEqual([])
  expect(next.mutedCipherWave).toBeUndefined()
  expect(next.players.p2).toMatchObject({ health: 37, ciphers: [{ id: 'premeditation' }] })
  resolve(next, battleCatalog, [damage])
  expect(next.pendingChoice).toMatchObject({ mode: 'cipher', owner: 'p2' })
})

it('AI 可以选择仅静默当前事件链', () => {
  const state = setup()
  Object.assign(state.players.p2.units[0], { status: 'ALIVE', currentHealth: 6 })
  state.players.p1.hand = [{ id: 'sweeping', definitionId: 'classic-03' }]
  const pending = apply(state, { type: 'PLAY_CARD', cardId: 'sweeping' })
  const mute = rankAiActions(pending, battleCatalog).find(action => action.type === 'CHOOSE_OPTION' && action.muteCipherWave)
  expect(mute).toEqual({ type: 'CHOOSE_OPTION', optionId: declineCipherOption, muteCipherWave: true })
  const next = apply(pending, mute!)
  expect(next.pendingChoice).toBeUndefined()
  resolve(next, battleCatalog, [damage])
  expect(next.pendingChoice?.owner).toBe('p2')
})

it('巴亚尔连续散射，AI 保留预谋时一次静默整条事件链，下一次重判', () => {
  const state = createMatch(battleCatalog, {
    p1: { ...sampleDeck, units: ['wulin-bayard', ...sampleDeck.units.slice(1)] }, p2: sampleDeck,
  }, 32)
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  unit.marks!.count = 6
  state.players.p1.energy = 7
  state.players.p2.ciphers = [{ id: 'premeditation', definitionId: 'classic-13' }]
  const pending = apply(state, { type: 'ACTIVE_SKILL', unitId: unit.id })
  expect(pending.pendingChoice?.mode).toBe('cipher')
  const mute = { type: 'CHOOSE_OPTION', optionId: declineCipherOption, muteCipherWave: true } as const
  for (const deep of [false, true]) {
    expect(chooseAiAction(pending, battleCatalog, baselinePolicy, deep, { deck: sampleDeck })).toEqual(mute)
  }
  expect(chooseTrainingAction(pending, battleCatalog, baselinePolicy, { deck: sampleDeck })).toEqual(mute)
  const next = apply(pending, mute)
  expect(next.players.p2.health).toBe(34)
  expect(next.pendingChoice).toBeUndefined()
  expect(next.mutedCipherWave).toBeUndefined()
  resolve(next, battleCatalog, [event('RECEIVE_DAMAGE', 'p1', 'p1', ['p2'], { amount: 10, damageSource: 'CARD_DAMAGE' })])
  expect(chooseAiAction(next, battleCatalog)).toEqual({ type: 'CHOOSE_OPTION', optionId: 'premeditation' })
})


it('仍有其他密文可响应时保留单次放弃，逐张静默的密文不影响整链跳过', () => {
  const state = setup()
  state.players.p2.ciphers.push({ id: 'later', definitionId: 'yuepunk-9' })
  resolve(state, battleCatalog, [damage])
  const decline = { type: 'CHOOSE_OPTION', optionId: declineCipherOption }
  const muted = { ...decline, muteCipherWave: true }
  expect(rankAiActions(state, battleCatalog)).toEqual(expect.arrayContaining([decline, muted]))
  state.players.p2.mutedCipherIds = ['later']
  const actions = rankAiActions(state, battleCatalog)
  expect(actions).toContainEqual(muted)
  expect(actions).not.toContainEqual(decline)
})

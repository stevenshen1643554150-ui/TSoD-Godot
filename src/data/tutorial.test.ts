import { expect, it } from 'vitest'
import { battleCatalog } from './collection'
import { defaultExampleDecks, isExampleDeckStorageKey, readExampleDecks, writeExampleDecks } from './exampleDecks'
import { resetLocalArchive } from './localArchive'
import { legacyUnitArtCropKey, pendingArtCropKey, playerSkinCropKey, unitArtCropKey } from './artCropStorage'
import { defaultProfile, onboardingStep, readPlayerProfile } from './playerProfile'
import { tutorialMilestones, tutorialProgress } from './tutorial'
import { officialPlayerSkins, pendingPlayerSkins, playerSkinRegistryStorageKey, readPlayerSkinRegistry, registerPlayerSkin, writePlayerSkinRegistry } from './playerSkins'
import { act, createOpeningMatch } from '../engine/game'
import { chooseAiAction, explainAiActions } from '../engine/ai'
import { getTutorialLesson } from '../ui/TutorialLesson'
import type { Action } from '../engine/model'

const lessonFixture = () => createOpeningMatch(battleCatalog, {
  p1: defaultExampleDecks.find(deck => deck.id === 'example-after-disaster')!,
  p2: defaultExampleDecks.find(deck => deck.id === 'example-demon-king')!,
}, 234, { groupedOpening: true })

it('clears player archives and unlocks while retaining skin registrations and artwork crops', () => {
  const crops = [
    [unitArtCropKey, 'all unit surfaces'],
    [legacyUnitArtCropKey, 'legacy eye position'],
    [playerSkinCropKey, 'avatar and deck crops'],
    [pendingArtCropKey(unitArtCropKey), 'unsynced unit changes'],
    [pendingArtCropKey(playerSkinCropKey), 'unsynced skin changes'],
  ]
  const values = new Map([
    ['dimension-summon.economy.v1', 'profile and coins'],
    ['dimension-summon.decks.v1', 'decks'],
    ['dimension-summon.audio-volumes.v1', 'settings'],
    ...crops.map(([key, value]) => [key, value] as const),
    ['unrelated-app.archive', 'preserved'],
  ])
  const storage = {
    get length() { return values.size },
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => { values.delete(key) },
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
  const files = new Map([['approved', '/approved.png'], ['pending', '/pending.png']])
  const registry = registerPlayerSkin(officialPlayerSkins, 'approved', '已登记皮肤', files)
  writePlayerSkinRegistry(storage, registry)
  const examples = [{ ...defaultExampleDecks[0], skin: 'approved' }]
  storage.setItem('dimension-summon.example-decks.v1', JSON.stringify(examples))
  writeExampleDecks(storage, examples)
  const exampleKeys = [...values.keys()].filter(isExampleDeckStorageKey)
  resetLocalArchive(storage)
  expect([...values.keys()]).toEqual([...crops.map(([key]) => key), 'unrelated-app.archive', playerSkinRegistryStorageKey,
    ...exampleKeys])
  expect(readPlayerSkinRegistry(storage)).toEqual(registry)
  expect(readExampleDecks(storage, readPlayerSkinRegistry(storage))).toEqual([defaultExampleDecks[0]])
  expect(pendingPlayerSkins(readPlayerSkinRegistry(storage), files).map(file => file.filename)).toEqual(['pending'])
})

it('first launch requires a nickname, tutorial choice survives reload and existing nicknames are kept', () => {
  expect(onboardingStep()).toBe('nickname')
  expect(onboardingStep(defaultProfile)).toBe('nickname')
  expect(onboardingStep(readPlayerProfile({ ...defaultProfile, nickname: '我的旧昵称' }))).toBeUndefined()
  const pending = readPlayerProfile({ ...defaultProfile, nickname: '本地玩家', onboarding: 'tutorial-choice' })
  expect(onboardingStep(pending)).toBe('tutorial-choice')
  expect(onboardingStep(readPlayerProfile({ ...pending, onboarding: 'complete' }))).toBeUndefined()
})

it('can start the lesson fixture with a repeatable opening hand', () => {
  const state = lessonFixture()
  expect(state).toEqual(lessonFixture())
  for (const [id, name] of [['p1', '劫后余生'], ['p2', '魔王降世']] as const) {
    const deck = defaultExampleDecks.find(item => item.name === name)!
    const player = state.players[id]
    expect(player.units.map(unit => unit.definitionId)).toEqual(deck.units)
    expect([...player.hand, ...player.deck].map(card => card.definitionId).sort()).toEqual([...deck.cards].sort())
  }
  expect(state.players.p1.hand.map(card => card.definitionId)).toEqual(['classic-08', 'knights-11', 'yuepunk-1'])
  for (const type of ['KEEP_OPENING', 'KEEP_OPENING'] as const) {
    const result = act(state, battleCatalog, { type })
    if (!result.ok) throw new Error(result.error)
    Object.assign(state, result.state)
  }
  expect(state).toMatchObject({ phase: 'action', active: 'p1', turn: 1 })
  const left = state.players.p1.units[0]
  const entered = act(state, battleCatalog, { type: 'ENTER', unitId: left.id, lane: 'left' })
  expect(entered.ok).toBe(true)
  const morning = entered.state.players.p1.hand.find(card => card.definitionId === 'yuepunk-1')!
  expect(act(entered.state, battleCatalog, { type: 'PLAY_CARD', cardId: morning.id }).ok).toBe(true)
})

it('跟着实际操作重新分析，学员可先出牌再入场，无需照固定教学顺序行动', () => {
  let state = lessonFixture()
  const starting = explainAiActions(state, battleCatalog, 'p1')
  expect(starting[0].action.type).toBe('KEEP_OPENING')
  state = act(state, battleCatalog, { type: 'KEEP_OPENING' }).state
  state = act(state, battleCatalog, { type: 'KEEP_OPENING' }).state
  const morning = state.players.p1.hand.find(card => card.definitionId === 'yuepunk-1')!
  const step = act(state, battleCatalog, { type: 'PLAY_CARD', cardId: morning.id })
  expect(step.ok).toBe(true)
  const after = explainAiActions(step.state, battleCatalog, 'p1')
  expect(after.length).toBeGreaterThan(0)
  expect(after.every(hint => hint.action.type !== 'PLAY_CARD' || hint.action.cardId !== morning.id)).toBe(true)
  expect(after.every(hint => act(step.state, battleCatalog, hint.action).ok)).toBe(true)
  const next = act(step.state, battleCatalog, after[0].action)
  expect(explainAiActions(next.state, battleCatalog, 'p1')).not.toEqual(after)
})

it('keeps tutorial progress in step with accepted actions and allows play before deployment', () => {
  let state = lessonFixture()
  function apply(action: Action) {
    const result = act(state, battleCatalog, action)
    if (!result.ok) throw new Error(result.error)
    state = result.state
  }
  const lesson = () => getTutorialLesson({ state, catalog: battleCatalog, completed: tutorialProgress(state), available: true })
  expect(lesson().step).toBe('opening')
  apply({ type: 'REDRAW_OPENING', group: 2 })
  expect(tutorialProgress(state)).toEqual([])
  apply({ type: 'KEEP_OPENING', group: 0 })
  expect(tutorialProgress(state)).toEqual(['opening'])
  apply({ type: 'KEEP_OPENING', group: 0 })
  expect(lesson().action?.type).toBe('ENTER')

  const morning = state.players.p1.hand.find(card => card.definitionId === 'yuepunk-1')!
  const left = state.players.p1.units[0]
  expect(act(state, battleCatalog, { type: 'ATTACK', unitId: left.id }).ok).toBe(false)
  apply({ type: 'PLAY_CARD', cardId: morning.id })
  expect(tutorialProgress(state)).toEqual(['opening', 'play'])
  expect(lesson().action?.type).toBe('ENTER')
  apply({ type: 'ENTER', unitId: left.id, lane: 'left' })
  expect(lesson().action?.type).toBe('END_TURN')
  apply({ type: 'END_TURN' })
  expect(lesson().title).toBe('观察对手')
  apply({ type: 'END_TURN' })
  expect(lesson().action).toEqual({ type: 'ATTACK', unitId: left.id })
  apply(lesson().action!)
  expect(tutorialProgress(state)).toEqual(tutorialMilestones)
  expect(lesson().title).toBe('开始自由实战')

  const attack = state.history.findLast(event => event.type === 'ATTACK' && event.playerId === 'p1')!
  attack.status = 'skipped'
  expect(tutorialProgress(state)).toEqual(tutorialMilestones)
})

it('completes all five tutorial milestones against the regular practice opponent', () => {
  let state = lessonFixture()
  function apply(action: Action) {
    const result = act(state, battleCatalog, action)
    if (!result.ok) throw new Error(result.error)
    state = result.state
  }
  apply({ type: 'KEEP_OPENING', group: 0 })
  apply(chooseAiAction(state, battleCatalog)!)
  for (let i = 0; i < 18 && tutorialProgress(state).length < 5; i++) {
    const action = state.active === 'p1' && !state.pendingChoice
      ? getTutorialLesson({ state, catalog: battleCatalog, completed: tutorialProgress(state), available: true }).action
      : chooseAiAction(state, battleCatalog)
    if (!action) break
    apply(action)
  }
  expect(tutorialProgress(state)).toEqual(tutorialMilestones)
})

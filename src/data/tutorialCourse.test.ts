import { expect, it } from 'vitest'
import { act } from '../engine/game'
import { battleCatalog } from './collection'
import { defaultExampleDecks } from './exampleDecks'
import { migrateTutorialReward, recordTutorialStage, type Economy } from './economy'
import { clearedTutorialStage, createTutorialStage, nextTutorialStage, tutorialCourseAllows, tutorialCourseStep, tutorialMap } from './tutorialCourse'
import { emptyRank } from './rank'
import { publishedPlayerSkins } from './playerSkins'
import { settleTutorialStage } from './tutorialRewards'

const blankEconomy: Economy = { coins: 0, owned: {}, skins: {}, rank: emptyRank, rewarded: [], skinMisses: 0 }

it.each([1, 2, 3, 4] as const)('plays tutorial stage %i from a fixed scene', stage => {
  let state = createTutorialStage(stage)
  expect(state).toEqual(createTutorialStage(stage))
  expect(state.opening).toBeUndefined()
  expect(state.turn).toBe(5)
  expect(tutorialCourseAllows(stage, state, { type: 'END_TURN' })).toBe(false)
  let cursor = 0
  for (let count = 0; count < 10 && state.phase !== 'ended'; count++) {
    const step = tutorialCourseStep(stage, state, cursor)
    expect(step).toBeDefined()
    const action = step!.action
    if (!action) {
      cursor = step!.index + 1
      continue
    }
    expect(tutorialCourseAllows(stage, state, action)).toBe(true)
    const result = act(state, battleCatalog, action)
    expect(result.ok, result.ok ? undefined : result.error).toBe(true)
    state = result.state
    if (stage === 2 && action.type === 'ACTIVE_SKILL') expect(state.players.p1.image?.durability).toBe(2)
    if (stage === 3 && action.type === 'PLAY_CARD') expect(state.players.p1.burden.ATTACK).toBe(0)
    if (stage === 4 && action.type === 'ATTACK') {
      expect(state.players.p2.units[0]).toMatchObject({ currentHealth: 1, status: 'ALIVE' })
      expect(state.players.p2.units[0].tough).toBeFalsy()
    }
    if (stage === 4 && action.type === 'PLAY_CARD' && !action.targetId) {
      expect(state.players.p2.deck).toHaveLength(0)
      expect(state.players.p2.health).toBe(40)
    }
  }
  expect(clearedTutorialStage(stage, state)).toBe(true)
  expect(state.winner).toBe('p1')
})

it('uses the requested decks and leaves actions unrestricted in stage 5', () => {
  const state = createTutorialStage(5)
  expect(state.opening).toBeDefined()
  for (const [id, name] of [['p1', '魔王降世'], ['p2', '劫后余生']] as const) {
    const deck = defaultExampleDecks.find(item => item.name === name)!
    expect(state.players[id].units.map(unit => unit.definitionId)).toEqual(deck.units)
    expect([...state.players[id].hand, ...state.players[id].deck].map(card => card.definitionId).sort()).toEqual([...deck.cards].sort())
  }
  expect(tutorialCourseAllows(5, state, { type: 'REDRAW_OPENING', group: 2 })).toBe(true)
})

it('only advances consecutive stages and awards the achievement at stage 5', () => {
  let economy = {} as Economy
  expect(recordTutorialStage(economy, 5)).toBe(economy)
  for (const stage of [1, 2, 3, 4] as const) {
    economy = recordTutorialStage(economy, stage)
    expect(economy.achievementStats?.tutorialCompleted).toBeUndefined()
    expect(nextTutorialStage(economy.tutorialStage)).toBe(stage + 1)
    const map = tutorialMap(economy.tutorialStage, 'test')
    expect(map.pages).toHaveLength(1)
    expect(map.levels.filter(level => level.cleared)).toHaveLength(stage)
    expect(map.levels.find(level => !level.cleared && !level.locked)?.number).toBe(stage + 1)
  }
  economy = recordTutorialStage(economy, 5)
  expect(economy.achievementStats?.tutorialCompleted).toBe(true)
  expect(recordTutorialStage(economy, 5)).toBe(economy)
  expect(nextTutorialStage(economy.tutorialStage)).toBe(6)
})

it.each([
  [6, 'example-loaded-dice', 'classic', 'chapter-1-1-open'],
  [7, 'example-explosion-magic', 'yuepunk', 'chapter-1-2-puzzle'],
  [8, 'example-precision-strike', 'knights', 'chapter-7-3-puzzle'],
] as const)('uses the moved deck and grants its pack once in lesson %i', (stage, deckId, pack, claimLevel) => {
  const deck = defaultExampleDecks.find(item => item.id === deckId)!
  const game = createTutorialStage(stage)
  expect(game.players.p2.units.map(unit => unit.definitionId)).toEqual(deck.units)
  expect([...game.players.p2.hand, ...game.players.p2.deck].map(card => card.definitionId).sort()).toEqual([...deck.cards].sort())
  expect(tutorialCourseAllows(stage, game, { type: 'KEEP_OPENING' })).toBe(true)
  expect(clearedTutorialStage(stage, { ...game, phase: 'ended', winner: 'p2' })).toBe(false)
  expect(clearedTutorialStage(stage, { ...game, phase: 'ended', winner: 'p1' })).toBe(true)
  const previous = { ...blankEconomy, tutorialStage: (stage - 1) as 5 | 6 | 7, tutorialGoldSettled: true as const }
  const result = settleTutorialStage(previous, stage, publishedPlayerSkins)
  const claim = claimLevel + ':' + pack
  expect(result.economy.challengePackClaims).toEqual([claim])
  expect(result.granted).toMatchObject({ type: 'bundle', rewards: [{ type: 'coins', amount: 500 }, { type: 'pack', id: pack }] })
  expect(settleTutorialStage(result.economy, stage, publishedPlayerSkins).economy).toBe(result.economy)
  expect(settleTutorialStage({ ...previous, challengePackClaims: [claim] }, stage, publishedPlayerSkins).granted)
    .toEqual({ type: 'coins', amount: 500 })
})

it('preserves the one-time gold and title for existing tutorial saves', () => {
  const oldClaim = { ...blankEconomy, coins: 50_010, tutorialStage: 5 as const, claimedAchievements: ['tutorial-complete'] }
  expect(migrateTutorialReward(oldClaim)).toMatchObject({
    coins: 50_010, tutorialGoldSettled: true, unlockedTitles: ['newcomer'],
  })
  const oldUnclaimed = migrateTutorialReward({ ...blankEconomy, coins: 10, tutorialStage: 5 })
  expect(oldUnclaimed.coins).toBe(50_010)
  expect(migrateTutorialReward(oldUnclaimed)).toBe(oldUnclaimed)
  const result = settleTutorialStage({ ...blankEconomy, tutorialStage: 4 }, 5, publishedPlayerSkins)
  expect(result.economy.coins).toBe(50_000)
  expect(result.granted).toEqual({ type: 'coins', amount: 50_000 })
  expect(settleTutorialStage(result.economy, 5, publishedPlayerSkins).granted).toBeUndefined()
})

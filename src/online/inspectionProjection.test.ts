import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { createMatch, createTeamMatch } from '../engine/game'
import { visibleViewOptions, type PendingView } from '../engine/view'
import { projectSpectatorGame } from './projection'

it.each([false, true])('观战只投影当前回合查看的可见页，禁发密文及非授权信息 team=%s', team => {
  const decks = { p1: sampleDeck, p2: sampleDeck }
  const game = team ? createTeamMatch(battleCatalog, {...decks, p3:sampleDeck, p4:sampleDeck}, 18)
    : createMatch(battleCatalog, decks, 18)
  game.active = 'p1'
  const choice: PendingView = {
    title: '查看牌堆', eventId: 31, owner: 'p1', page: 1, seenCards: game.players.p1.hand,
    continuation: {kind:'starChoice', choice:'astrology', answerId:'hidden-answer'},
    options: game.players.p1.deck.slice(0,12).map(card => ({
      id:card.id, kind:'card', card, effects: [{handler:'heal', amount:1}],
    })),
  }
  game.pendingChoice = choice
  const projected = () => projectSpectatorGame(game, 'full').pendingChoice
  const page = projected()!
  expect(page.options.map(o => o.id)).toEqual(visibleViewOptions(choice).map(o => o.id))
  expect(page.options.length).toBeLessThan(choice.options.length)
  expect(page.options.every(o => !o.effects)).toBe(true)
  expect(page.seenCards).toEqual([])
  expect(page.continuation).toEqual({kind:'none'})
  expect(projectSpectatorGame(game,'public').pendingChoice).toBeUndefined()
  expect(projectSpectatorGame(game,'p2').pendingChoice).toBeUndefined()
  expect(projectSpectatorGame(game,'p1').pendingChoice).toEqual(page)
  expect(projectSpectatorGame(game,'full',true).pendingChoice).toBeUndefined()
  choice.page = 0
  expect(projected()?.options).not.toEqual(page.options)
  choice.mode = 'cipher'
  expect(projected()).toBeUndefined()
  delete choice.mode
  choice.owner = 'p2'
  expect(projected()).toBeUndefined()
  delete game.pendingChoice
  expect(projected()).toBeUndefined()
})


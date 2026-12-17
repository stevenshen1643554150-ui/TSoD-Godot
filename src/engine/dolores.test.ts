import { expect, it } from 'vitest'
import { battleCatalog as catalog, collection, relatedFaces, sampleDeck } from '../data/collection'
import { decodeDeck, encodeDeck } from '../data/deckCode'
import { attackOf, maxHealthOf, summonPool } from './model'
import { act, createMatch, createTeamMatch, event, resolve } from './game'
import { dieSize } from './dice'
import { createPresentationRecorder } from '../ui/presentation/records'
import { unitArtworkId } from '../ui/unitArtworkId'
import { unitArtUrl } from '../ui/unitArt'
import { projectOnlineGame } from '../online/projection'
import destinedXiaoyaoArt from '../../美术/卡绘/次元召唤/随从/小瑶4.png'

const naive = 'classic-duoluolisi'
const lucky = 'classic-duoluolisi-lucky'
const nimble = 'classic-duoluolisi-nimble'
const destined = 'classic-duoluolisi-destined'
const deck = { ...sampleDeck, units: [naive, ...sampleDeck.units.slice(1)] }

it('only Naive Xiaoyao enters decks and the summon pool, and all later forms are shown in the collection', () => {
  expect(decodeDeck(encodeDeck(deck)).units).toEqual(deck.units)
  expect(collection.some(entry => entry.id === naive)).toBe(true)
  expect(relatedFaces(naive).flatMap(group => group.entries.map(entry => entry.unitId))).toEqual([lucky, nimble, destined])
  const pool = summonPool(catalog).map(unit => unit.id)
  expect(pool).toContain(naive)
  expect(pool).not.toContain(lucky)
  expect(pool).not.toContain(nimble)
  expect(pool).not.toContain(destined)
})

it.each(['1v1', '2v2'])('%s attacks upgrade only the controller’s die and replace Xiaoyao in place at 2, 3, and 4 Marks', mode => {
  const state = mode === '1v1' ? createMatch(catalog, { p1: deck, p2: sampleDeck }, 83)
    : createTeamMatch(catalog, { p1: deck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 83)
  const owner = state.players.p1
  const opponent = state.players.p2
  opponent.health = opponent.maxHealth = 500
  owner.units[0].status = 'ALIVE'
  owner.units[1].status = 'ALIVE'
  const id = owner.units[0].id
  const attack = (attacker = id) => resolve(state, catalog, [event('ATTACK', 'p1', attacker)])

  attack(owner.units[1].id)
  expect(owner.units[0].marks?.count).toBe(0)
  attack()
  expect(owner.units[0].marks?.count).toBe(1)
  expect(dieSize(owner.diceSize)).toBe(6)

  attack()
  expect(owner.units[0]).toMatchObject({ id, lane: 'left', definitionId: lucky, currentHealth: 4, marks: { count: 0, limit: 3 } })
  expect(owner.slots.left).toBe(id)
  expect(attackOf(owner.units[0])).toBe(4)
  expect(owner.diceSize).toBe(8)
  for (let index = 0; index < 2; index++) attack()
  expect(owner.units[0]).toMatchObject({ definitionId: lucky, marks: { count: 2 } })
  expect(owner.diceSize).toBe(8)
  attack()
  expect(owner.units[0]).toMatchObject({ id, lane: 'left', definitionId: nimble, currentHealth: 8, marks: { count: 0, limit: 4 } })
  expect(attackOf(owner.units[0])).toBe(8)
  expect(owner.diceSize).toBe(12)

  for (let index = 0; index < 3; index++) attack()
  expect(owner.units[0]).toMatchObject({ definitionId: nimble, marks: { count: 3 } })
  expect(owner.diceSize).toBe(12)
  attack()
  expect(owner.units[0]).toMatchObject({ id, lane: 'left', definitionId: destined, currentHealth: 16 })
  expect(unitArtUrl(unitArtworkId(owner.units[0], { state, catalog }))).toBe(destinedXiaoyaoArt)
  const remote = projectOnlineGame(state, mode === '1v1' ? 'p2' : 'p4')
  expect(unitArtUrl(unitArtworkId(remote.players.p1.units[0], { state: remote, catalog }))).toBe(destinedXiaoyaoArt)
  expect(attackOf(owner.units[0])).toBe(16)
  expect(maxHealthOf(owner.units[0])).toBe(16)
  expect(owner.diceSize).toBe(20)
  expect(dieSize(opponent.diceSize)).toBe(6)
  attack()
  expect(owner.units[0].marks).toBeUndefined()
  expect(state.eventsHalted).toBeFalsy()
  expect(state.history.filter(record => record.type === 'SKILL_EFFECT' && record.payload.markThreshold)).toHaveLength(3)

  resolve(state, catalog, [event('DEATH', 'p1', id, [id], { destroy: true }), event('ROLL_DICE', 'p1'), event('ROLL_DICE', 'p2')])
  expect(owner.units[0].status).toBe('DORMANT')
  expect(state.history.filter(record => record.type === 'ROLL_DICE').map(record => record.result?.dieSize)).toEqual([20, 6])
})

it('a threshold reached by attacking flips the card before the attacker returns to its lane', () => {
  const state = createMatch(catalog, { p1: deck, p2: sampleDeck }, 83)
  const minion = state.players.p1.units[0]
  Object.assign(minion, { status: 'ALIVE', marks: { count: 1, limit: 2 } })
  state.players.p1.energy = 9
  const recorder = createPresentationRecorder(state, catalog)
  const result = act(state, catalog, { type: 'ATTACK', unitId: minion.id }, undefined, recorder.observe)
  expect(result.ok).toBe(true)
  expect(recorder.steps.flatMap(step => step.cues).filter(cue => ['attack-windup', 'attack', 'replace', 'attack-return'].includes(cue.kind))
    .map(cue => cue.kind)).toEqual(['attack-windup', 'attack', 'replace', 'attack-return'])
  expect(result.state.players.p1.slots.left).toBe(minion.id)
  expect(result.state.players.p1.units[0].definitionId).toBe(lucky)
})

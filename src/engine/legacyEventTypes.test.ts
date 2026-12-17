import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { nextEventSequence } from './events'
import { createMatch, resolve } from './game'
import { importTesterSnapshot } from './tester'

it('旧快照的排队父事件和内嵌子事件会恢复为统一类型，保持父子关系和后置先判', () => {
  const state = createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 95)
  const unit = state.players.p1.units[0]
  unit.status = 'ALIVE'
  const parentId = nextEventSequence(state)
  const queued = {
    type: 'CARD_EFFECT_2', playerId: 'p1', sourceId: 'legacy', targets: [],
    id: parentId, sequence: parentId, parentId: null, status: 'queued', stage: 'when', position: 0,
    handledTriggers: [], context: {}, payload: { batch: [
      { type: 'SKILL_EFFECT_3', playerId: 'p1', sourceId: unit.id, targets: [],
        payload: { linkedSegment: true, effects: [{ handler: 'heal', amount: 2 }] } },
    ] },
  }
  state.players.p1.health = 28
  const restored = importTesterSnapshot(JSON.stringify({ version: 1, state: { ...state, eventQueue: [queued] } }), battleCatalog)
  resolve(restored, battleCatalog, [])
  expect(restored.players.p1.health).toBe(30)
  const [parent, skill, heal] = restored.history.filter(record => record.id >= parentId)
  expect(parent).toMatchObject({ type: 'CARD_EFFECT', status: 'resolved' })
  expect(skill).toMatchObject({ type: 'SKILL_EFFECT', parentId: parent.id, status: 'resolved',
    payload: { skillFollowUp: true, linkedSkill: true } })
  expect(heal).toMatchObject({ type: 'HEAL', parentId: skill.id, status: 'resolved' })
  expect(restored.eventTrace.filter(trace => trace.kind === 'resolved' && trace.eventId >= parentId).map(trace => trace.eventId))
    .toEqual([heal.id, skill.id, parent.id])
})

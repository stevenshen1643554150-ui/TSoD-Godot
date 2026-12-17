import { battleCatalog, sampleDeck } from '../src/data/collection'
import { displayCardName } from '../src/ui/cardLanguage'
import { act } from '../src/engine/game'
import { visibleViewOptions } from '../src/engine/view'
import { damageOutcomesOf } from '../src/engine/damageOutcome'
import { battleChoice } from './battleDetails'
import { createTesterMatch, exportTesterSnapshot, importTesterSnapshot, manualEventNames, runTesterEvent, testerSubjects,
  type ManualEventType } from '../src/engine/tester'

export function createDevEventTester() {
  let state = createTesterMatch(battleCatalog, sampleDeck, 32)
  let revision = 0
  const events = Object.entries(manualEventNames).map(([id, name]) => ({ id: id as ManualEventType, name }))
  const players = ['p1', 'p2'] as const
  const current = () => ({
    revision, turn: state.turn, phase: state.phase, events,
    players: Object.fromEntries(players.map(id => [id, {
      health: state.players[id].health, hand: state.players[id].hand.length, deck: state.players[id].deck.length,
      targets: Object.fromEntries(events.map(event => [event.id, testerSubjects(state, id, event.id, battleCatalog)
        .map(subject => ({ ...subject, name: displayCardName(subject.name) }))])),
    }])),
    records: [...state.history, ...state.eventQueue].map(record => ({
      id: record.id, parent: record.parentId, type: record.type, source: record.sourceId, targets: record.targets,
      stage: record.stage, status: record.status, result: record.result, triggers: record.handledTriggers,
      damage: damageOutcomesOf(state, record), original: record.originalValue, pending: record.pendingValue, actual: record.settledValue,
    })),
    trace: state.eventTrace,
    choice: state.pendingChoice && battleChoice(state, battleCatalog, state.pendingChoice.owner),
  })

  return {
    current,
    handle(payload: Record<string, unknown>) {
      if (payload.operation === 'export') return { ...current(), exported: exportTesterSnapshot(state) }
      if (payload.revision !== revision) throw Error('测试场面已经更新，请重试。')
      if (payload.operation === 'reset') state = createTesterMatch(battleCatalog, sampleDeck, Number(payload.seed))
      else if (payload.operation === 'import' && typeof payload.text === 'string') state = importTesterSnapshot(payload.text, battleCatalog)
      else if (payload.operation === 'event') {
        const { type, playerId, targetId, amount } = payload
        if (typeof type !== 'string' || !Object.hasOwn(manualEventNames, type) ||
            (playerId !== 'p1' && playerId !== 'p2') || typeof targetId !== 'string') throw Error('事件参数无效。')
        state = runTesterEvent(state, battleCatalog, { type: type as ManualEventType, playerId, targetId, amount: Number(amount) })
      } else if (payload.operation === 'choose' && typeof payload.id === 'string' && state.pendingChoice &&
          visibleViewOptions(state.pendingChoice).some(option => option.id === payload.id)) {
        const result = act(state, battleCatalog, { type: 'CHOOSE_OPTION', optionId: payload.id })
        if (!result.ok) throw Error(result.error)
        state = result.state
      } else throw Error('测试操作无效。')
      revision++
      return current()
    },
  }
}

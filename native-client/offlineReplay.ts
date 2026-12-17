import { battleCatalog } from '../src/data/collection'
import { parseReplayFile, replayAnimation, replayState, type MatchReplay } from '../src/data/matchReplay'
import { controlledSide } from '../src/engine/model'
import { boardSeats, projectBoard } from './boardProjection'
import { battleLog, type NativeLogFilters } from './log'
import { projectPresentationBatch } from './presentation'
import { withSweepFinishes } from '../src/ui/presentation/records'

export function createOfflineReplay() {
  let replay: MatchReplay | undefined

  function frame(index: unknown, seat: unknown, animate: boolean, hidden: NativeLogFilters) {
    if (!replay) throw Error('请先打开一份录像。')
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= replay.frames.length) throw Error('录像位置无效。')
    const state = replayState(replay, index)
    const seats = boardSeats(state)
    const publicView = replay.audience === 'public'
    const privateSeat = replay.audience && replay.audience !== 'public' ? replay.audience : undefined
    const wanted = typeof seat === 'string' ? seats.find(id => id === seat) : undefined
    const perspective = controlledSide(state, privateSeat ?? wanted ?? 'p1')
    const options = { viewer: perspective, names: replay.names, blind: publicView,
      openInformation: !replay.audience, avatars: Object.fromEntries(seats.map(id => [id, 'skin-' + replay!.skins[id]])) }
    const stage = projectBoard(state, options)
    const steps = animate ? withSweepFinishes(replayAnimation(replay, index, battleCatalog)) : []
    const presentation = projectPresentationBatch(steps, perspective, publicView, !replay.audience)
      .map((step, index) => ({ ...step, board: projectBoard({ ...state, ...steps[index].frame }, options) }))
    const raw = replay.frames[index]
    const priorTrace = replay.frames[index - 1]?.trace ?? 0
    const recent = new Map(replay.history.slice(0, raw.events).map(event => [event.id, event]))
    const events = replay.trace.slice(priorTrace, raw.trace).map(trace => ({
      id: trace.eventId, type: recent.get(trace.eventId)?.type ?? '规则事件',
      kind: trace.kind, stage: trace.stage, before: trace.kind === 'value' ? trace.before : undefined,
      after: trace.kind === 'value' ? trace.after : undefined,
    }))
    return {
      ...stage, title: typeof replay.title === 'string' ? replay.title : '录像回放', index, last: replay.frames.length - 1,
      perspective: wanted ?? 'p1', seats: privateSeat || publicView ? [] : seats,
      turn: state.turn, phase: state.phase, ourDecision: false, active: state.active,
      actions: [], playVerdicts: {}, log: battleLog(state, battleCatalog, hidden, perspective, replay.names, publicView),
      presentation, events, command: replay.audience ? undefined : raw.action?.type,
    }
  }

  return {
    open(text: unknown, hidden: NativeLogFilters) {
      if (typeof text !== 'string') throw Error('请选择可读取的录像。')
      const current = replay
      replay = parseReplayFile(text, battleCatalog)
      try { return frame(0, undefined, false, hidden) }
      catch (error) {
        replay = current
        throw error
      }
    },
    frame,
    close() { replay = undefined },
  }
}

import { act } from '../engine/game'
import { dieChoiceOptions, dieChoiceView } from '../engine/capitalEffects'
import { isDuelPlayerId, isPlayerId, type EventTrace, type GameEvent, type PlayerId } from '../engine/events'
import { teamSeats } from '../engine/teamBattle'
import type { Action, Catalog, GameState } from '../engine/model'
import type { PlayerNames, PlayerSkins } from '../ui/playerSkins'
import { createPresentationRecorder, type PresentationStep } from '../ui/presentation/records'
import { trimLivePlazaHistory } from './plaza'

type Board = Omit<GameState, 'history' | 'eventTrace'>
export type ReplayAnimationStep = { frame: Omit<PresentationStep['frame'], 'history'>; cues: PresentationStep['cues']; log: GameEvent[] }
export type ReplayFrame = { board: Board; action?: Action; events: number; trace: number; animation?: ReplayAnimationStep[] }
export type MatchReplay = {
  version: 1
  id: string
  savedAt: number
  title: string
  names: PlayerNames
  skins: PlayerSkins
  audience?: PlayerId | 'public'
  frames: ReplayFrame[]
  history: GameEvent[]
  trace: EventTrace[]
}
export type ReplayTape = { initial: GameState; actions: Action[]; pauseForHandoff?: boolean; plaza?: boolean;
  openingSeats?: (PlayerId | undefined)[];
  edits?: { after: number; state: GameState; animation?: ReplayAnimationStep[] }[] }

export function packReplayAnimation(steps: readonly PresentationStep[], prior: readonly GameEvent[]) {
  const finalized = new Set(prior.filter(event => event.status === 'resolved' || event.status === 'skipped').map(event => event.id))
  return steps.map(({ frame: { history, ...frame }, cues }): ReplayAnimationStep =>
    ({ frame, cues, log: history.filter(event => !finalized.has(event.id)) }))
}

type ReplayProjection = { audience: NonNullable<MatchReplay['audience']>; game: (state: GameState) => GameState; steps: (steps: PresentationStep[]) => PresentationStep[] }

function replayAct(...[state, catalog, action, handlers, observe, settings]: Parameters<typeof act>): ReturnType<typeof act> {
  const view = state.pendingChoice
  const continuation = view?.continuation
  if (action.type === 'CHOOSE_OPTION' && view && continuation?.kind === 'capitalChoice' && continuation.plan.choice === 'die') {
    const { size, selected, eventId } = continuation.plan
    if (size !== undefined && selected !== undefined) {
      // Older replays chose a numbered face directly and could include pagination actions.
      if (action.optionId === 'view:next' || action.optionId === 'view:previous') return { ok: true, state }
      if (action.optionId === 'keep') action = { ...action, optionId: dieChoiceOptions.cancel }
      if (/^[1-9]\d*$/.test(action.optionId) && Number(action.optionId) <= size) {
        state = { ...state, pendingChoice: dieChoiceView(view.owner, view.eventId, eventId, size, Number(action.optionId)) }
        action = { ...action, optionId: dieChoiceOptions.confirm }
      }
    }
  }
  return act(state, catalog, action, handlers, observe, settings)
}

export function buildReplay(tape: ReplayTape, catalog: Catalog, identity: Pick<MatchReplay, 'id' | 'savedAt' | 'title' | 'names' | 'skins'>,
  projection?: ReplayProjection): MatchReplay {
  let state = tape.initial
  const frames: ReplayFrame[] = []
  const plazaHistory = new Map<number, GameEvent>()
  const plazaTrace: EventTrace[] = []
  function capture(action?: Action, animation?: ReplayAnimationStep[]) {
    const { history, eventTrace, ...board } = projection?.game(state) ?? state
    if (tape.plaza) {
      for (const event of history) plazaHistory.set(event.id, event)
      if (!action) plazaTrace.push(...eventTrace)
      else {
        const start = frames.length === 1 ? tape.initial.eventTrace.length : 0
        plazaTrace.push(...eventTrace.slice(start))
      }
    }
    frames.push({ board, action, animation, events: tape.plaza ? plazaHistory.size : history.length,
      trace: tape.plaza ? plazaTrace.length : eventTrace.length })
  }
  function captureEdits(after: number) {
    for (const edit of tape.edits ?? []) {
      if (edit.after !== after) continue
      state = edit.state
      capture(undefined, edit.animation)
    }
  }
  capture()
  captureEdits(0)
  for (const [index, command] of tape.actions.entries()) {
    const openingSeat = tape.openingSeats?.[index]
    const recorder = openingSeat ? undefined : createPresentationRecorder(state, catalog)
    const next = replayAct(state, catalog, command, undefined, recorder?.observe, { pauseForHandoff: tape.pauseForHandoff, openingSeat })
    if (!next.ok) throw new Error('回放在第 ' + frames.length + ' 步无法复现。' + next.error)
    const steps = recorder?.steps ?? []
    const animation = packReplayAnimation(projection?.steps(steps) ?? steps, projection?.game(state).history ?? state.history)
    state = next.state
    capture(projection ? undefined : command, animation)
    if (tape.plaza) state = trimLivePlazaHistory(state)
    captureEdits(index + 1)
  }
  const final = projection?.game(state) ?? state
  return { version: 1, ...identity, audience: projection?.audience, frames,
    history: tape.plaza ? [...plazaHistory.values()] : final.history, trace: tape.plaza ? plazaTrace : final.eventTrace }
}

export function replayState(replay: MatchReplay, index: number): GameState {
  const frame = replay.frames[index]
  const finished = new Set(replay.trace.slice(0, frame.trace)
    .filter(trace => trace.kind === 'resolved' || trace.kind === 'skipped').map(trace => trace.eventId))
  return { ...frame.board, history: replay.history.slice(0, frame.events).filter(event => finished.has(event.id)),
    eventTrace: replay.trace.slice(0, frame.trace) }
}

export function replayAnimation(replay: MatchReplay, index: number, catalog: Catalog, assignments?: import('../ui/presentation/visualEffects').EffectAssignments): PresentationStep[] {
  const frame = replay.frames[index]
  if (index === 0) return []
  const prior = replayState(replay, index - 1)
  if (frame.animation && !assignments) {
    return frame.animation.map(({ frame, cues, log }) => ({
      frame: { ...frame, history: [...prior.history, ...log] }, cues,
    }))
  }
  // Older files contain commands but no intermediate frames.
  let checkpoint = index - 1
  while (checkpoint > 0 && (replay.frames[checkpoint].board.eventStack.length || replay.frames[checkpoint].board.pendingChoice)) checkpoint--
  let state = checkpoint === index - 1 ? prior : replayState(replay, checkpoint)
  if (state.eventStack.length || state.pendingChoice) return []
  let steps: PresentationStep[] = []
  for (let position = checkpoint + 1; position <= index; position++) {
    const next = replay.frames[position]
    if (!next.action) return []
    const recorder = position === index ? createPresentationRecorder(state, catalog, assignments) : undefined
    const result = replayAct(state, catalog, next.action, undefined, recorder?.observe,
      { pauseForHandoff: !!next.board.pendingTurnStart })
    if (!result.ok) return []
    state = result.state
    if (recorder) steps = recorder.steps
  }
  return state.randomState === frame.board.randomState &&
    JSON.stringify(state.players) === JSON.stringify(frame.board.players) ? steps : []
}

export function parseReplayFile(text: string, catalog: Catalog): MatchReplay {
  const invalid = () => new Error('录像文件损坏或版本不受支持。')
  let replay: MatchReplay
  try { replay = JSON.parse(text.replace(/^\uFEFF/, '')) }
  catch { throw invalid() }
  const team = replay?.frames?.[0]?.board?.teamBattle === true
  const seats = team ? teamSeats : ['p1', 'p2'] as const
  const seat = team ? isPlayerId : isDuelPlayerId
  const cards = (items: unknown) => Array.isArray(items) && items.every(card =>
    typeof card?.id === 'string' && typeof card.definitionId === 'string' && Object.hasOwn(catalog.cards, card.definitionId))
  function board(frame: PresentationStep['frame'] | ReplayFrame['board']) {
    return frame && !!frame.teamBattle === team && seat(frame.active) && Number.isSafeInteger(frame.turn) && Array.isArray(frame.removedCards) &&
      frame.removedCards.every(item => cards([item?.card])) && Array.isArray(frame.turnEndEffects) &&
      seats.every(id => {
        const player = frame.players?.[id]
        return player?.id === id && Number.isFinite(player.health) && Number.isFinite(player.maxHealth) &&
          !!player.burden && !!player.slots && Array.isArray(player.units) && player.units.every(unit =>
            typeof unit?.id === 'string' && typeof unit.definitionId === 'string' && Object.hasOwn(catalog.units, unit.definitionId)) &&
          [player.hand, player.deck, player.discard, player.destroyed, player.ciphers].every(cards) &&
          (player.image === null || cards([player.image?.card]))
      })
  }
  const count = (value: number, size: number) => Number.isSafeInteger(value) && value >= 0 && value <= size
  if (replay?.version !== 1 || (replay.audience !== undefined && replay.audience !== 'public' && !seat(replay.audience)) ||
      !Array.isArray(replay.history) || !replay.history.every(event => event && typeof event.type === 'string') ||
      !Array.isArray(replay.trace) || !replay.trace.every(trace => trace && Number.isSafeInteger(trace.eventId)) ||
      !Array.isArray(replay.frames) || !replay.frames.length ||
      !seats.every(id => typeof replay.names?.[id] === 'string' && typeof replay.skins?.[id] === 'string') ||
      !replay.frames.every(frame => frame && board(frame.board) && Array.isArray(frame.board.eventQueue) &&
        Array.isArray(frame.board.eventStack) && ['setup', 'action', 'ended'].includes(frame.board.phase) &&
        count(frame.events, replay.history.length) && count(frame.trace, replay.trace.length) &&
        (frame.animation === undefined || Array.isArray(frame.animation) && frame.animation.every(step =>
          step && board(step.frame as PresentationStep['frame']) && Array.isArray(step.cues) &&
          step.cues.every(cue => cue && typeof cue.kind === 'string' && Array.isArray(cue.targets)) && Array.isArray(step.log))))) {
    throw invalid()
  }
  return replay
}

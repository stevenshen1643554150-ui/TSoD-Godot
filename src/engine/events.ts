import type { DamageOutcome } from './damageOutcome'
import type { Card } from './model'
import type { SkillChange, SkillSubject } from './skillOutcome'

export type EventType =
  | 'ATTACK' | 'DEAL_DAMAGE' | 'RECEIVE_DAMAGE' | 'DAMAGE_GUARD' | 'HEAL' | 'DEATH' | 'LOSE_HEALTH' | 'SET_LOST_HEALTH'
  | 'DRAW' | 'DECK_INSERT' | 'TRANSFORM_CARD' | 'DISCARD' | 'CARD_DESTROY' | 'CARD_REMOVE' | 'PLAY_CARD' | 'CIPHER_WINDOW' | 'CIPHER_TRIGGER' | 'PLAYER_DEATH'
  | 'HAND_INSERT' | 'DISCARD_INSERT' | 'CARD_STAGE' | 'DECK_REORDER' | 'DECK_SHUFFLE' | 'PLACE_IMAGE' | 'PLACE_CIPHER' | 'CIPHER_DESTROY'
  | 'PLACE_PLUGIN' | 'PLUGIN_DECAY' | 'PLUGIN_DESTROY' | 'PLUGIN_TRANSFER'
  | 'CARD_EFFECT' | 'SKILL_EFFECT' | 'SKILL_RECORD'
  | 'ENTER' | 'LEAVE' | 'REPLACE_UNIT' | 'SWAP' | 'HEALTH_AURA' | 'WAKE' | 'REMOVE_SLEEP' | 'ADD_SLEEP' | 'ADD_STUN' | 'REMOVE_STUN'
  | 'SPEND_ENERGY' | 'IMAGE_DECAY' | 'IMAGE_DESTROY' | 'ROLL_DICE' | 'SYSTEM_ROLL_DICE' | 'SWAP_CONTROL'
  | 'TURN_START' | 'TURN_END' | 'MATCH_RESULT' | 'PLAYER_SKIN_CHANGE' | 'BATTLEFIELD_REWIND'

export const numericEventTypes = [
  'REMOVE_STUN', 'REMOVE_SLEEP', 'ADD_SLEEP', 'RECEIVE_DAMAGE', 'HEAL', 'DEAL_DAMAGE', 'SPEND_ENERGY', 'IMAGE_DECAY',
  'SKILL_EFFECT',
] as const satisfies readonly EventType[]
export type NumericEventType = typeof numericEventTypes[number]
export type TriggerStage = 'numeric' | 'when' | 'after' | 'post'
export type EventStage = TriggerStage | 'resolve'
const basicStages: readonly EventStage[] = ['when', 'resolve', 'after', 'post']
const numericStages: readonly EventStage[] = ['numeric', ...basicStages]
export function isSkillEvent(type: EventType) {
  return type === 'SKILL_EFFECT'
}
const surrenderStages = ['post'] as const
const isSurrender = (event: EventInput) => event.type === 'PLAYER_DEATH' && event.payload?.surrender === true
export const eventStages = (event: GameEvent): readonly EventStage[] =>
  isSurrender(event) ? surrenderStages : event.originalValue === undefined ? basicStages : numericStages

export type DuelPlayerId = 'p1' | 'p2'
export type PlayerId = DuelPlayerId | 'p3' | 'p4'
export type SeatMap<T> = Record<DuelPlayerId, T> & Record<`p${number}`, T>
export const isDuelPlayerId = (id: unknown): id is DuelPlayerId => id === 'p1' || id === 'p2'
export const isPlayerId = (id: unknown): id is PlayerId => isDuelPlayerId(id) || id === 'p3' || id === 'p4'
export type CardActivation = { card: Card; owner: PlayerId; publicReveal?: true }
export type LogCard = { definitionId: string; action: 'play' | 'release' | 'draw' | 'discard' | 'inspect' }
export type TargetSearch = { candidates: readonly string[]; target: string }
export type EventInput = {
  type: EventType
  sourceId: string
  playerId: PlayerId
  targets?: string[]
  payload?: Readonly<Record<string, unknown>>
}
export type GameEvent = Required<EventInput> & {
  id: number
  parentId: number | null
  sequence: number
  turnOwner?: PlayerId
  status: 'queued' | 'running' | 'paused' | 'resolved' | 'skipped'
  rewound?: true
  stage: EventStage
  position: number
  listeners?: EventInput[]
  handledTriggers: { stage: TriggerStage; sourceId: string; eventId: number }[]
  originalValue?: number
  pendingValue?: number
  settledValue?: number
  result?: Readonly<Record<string, unknown>>
  damageOutcome?: DamageOutcome
  context: Record<string, unknown>
  message?: string
  logCard?: LogCard
  logSource?: SkillSubject
  logSubjects?: SkillSubject[]
  logChanges?: SkillChange[]
  skillLog?: { source: SkillSubject; targets: SkillSubject[]; changes: SkillChange[]; eventTypes: EventType[] }
}
export type EventTrace = {
  eventId: number
  kind: 'stage' | 'paused' | 'resumed' | 'resolved' | 'skipped' | 'value'
  stage: EventStage
  position: number
  sourceId?: string
  before?: number
  after?: number
}
export type EventState = {
  active?: PlayerId
  history: GameEvent[]
  eventQueue: GameEvent[]
  eventStack: number[]
  eventTrace: EventTrace[]
  chainSteps?: number
}
export type CoreStep = { children?: EventInput[]; repeat?: true; stopWave?: true }
export const eventChainStepLimit = 2000
type EventRuntime = {
  settle: (event: GameEvent) => CoreStep | undefined
  admit?: (input: EventInput) => boolean
  observeSettlement?: (event: Readonly<GameEvent>) => void
  listeners: (event: GameEvent, stage: TriggerStage) => EventInput[]
  afterListeners?: (event: GameEvent, stage: TriggerStage) => EventInput[] | undefined
  suspended?: () => boolean
  cancel?: (event: GameEvent) => boolean
  complete?: (event: GameEvent) => EventInput[]
  endWave?: () => EventInput[]
}
export function nextEventSequence({ history, eventQueue }: EventState) {
  const latest = (events: readonly GameEvent[], initial: number) =>
    events.reduce((max, event) => Math.max(max, event.sequence), initial)
  return latest(eventQueue, latest(history, 0)) + 1
}

function initialValue(input: EventInput) {
  if (isSkillEvent(input.type)) return Number(input.payload?.skillUses ?? 1)
  if (input.type === 'SPEND_ENERGY') {
    return Number((input.payload?.payment as { cost: number } | undefined)?.cost ?? 0)
  }
  if (input.type === 'DEAL_DAMAGE' || input.type === 'RECEIVE_DAMAGE' || input.type === 'HEAL') {
    return Number(input.payload?.amount ?? 0)
  }
  if (input.type === 'REMOVE_STUN' || input.type === 'REMOVE_SLEEP' || input.type === 'ADD_SLEEP' || input.type === 'IMAGE_DECAY') {
    return Number(input.payload?.amount ?? 1)
  }
}

export function cancelPendingEvents(state: EventState) {
  const pending = new Set(state.eventStack)
  for (const record of [...state.history.filter(item => pending.has(item.id)), ...state.eventQueue]) {
    record.turnOwner ??= state.active
    record.status = 'skipped'
    record.result = { outcome: 'halted' }
    delete record.listeners
    recordTrace(state, record, 'skipped')
  }
  state.history.push(...state.eventQueue)
  state.eventQueue.length = 0
  state.eventStack.length = 0
  delete state.chainSteps
}

export function recordTrace(state: EventState, event: GameEvent, kind: EventTrace['kind'],
  details: Pick<EventTrace, 'sourceId' | 'before' | 'after'> = {}) {
  state.eventTrace.push({ eventId: event.id, kind, stage: event.stage, position: event.position, ...details })
}

export class EventChainLimitError extends Error {
  constructor(readonly steps: number, readonly limit: number, readonly chain: string) {
    super('事件链超过安全上限。' + (chain ? ' ' + chain : ''))
  }
}

export class EventScheduler {
  private sequence: number
  private readonly records: Map<number, GameEvent>

  constructor(private readonly state: EventState, private readonly runtime: EventRuntime, private readonly budget = eventChainStepLimit) {
    this.sequence = nextEventSequence(state) - 1
    this.records = new Map(state.history.map(event => [event.id, event]))
  }

  run(inputs: EventInput[], parentId: number | null = null) {
    this.enqueue(inputs, parentId)
    const { eventQueue, eventStack, history } = this.state
    let steps = this.state.chainSteps ?? 0
    while (!this.runtime.suspended?.()) {
      const activeId = eventStack.at(-1) ?? null
      const matchingRoot = activeId === null
        ? eventQueue.findIndex(event => event.parentId === null && !isSurrender(event)) : -1
      // End-of-wave rules run after ordinary roots and before a queued surrender.
      let index = matchingRoot >= 0 ? matchingRoot : eventQueue.findIndex(event => event.parentId === activeId)
      if (activeId === null && matchingRoot < 0) {
        const [continuation] = this.enqueue(this.runtime.endWave?.() ?? [], null)
        if (continuation) index = eventQueue.indexOf(continuation)
      }
      if (activeId === null && index < 0) break
      if (++steps > this.budget) {
        const chain = eventStack.slice(-12).map(id => this.records.get(id)!)
          .map(event => '#' + event.id + ' ' + event.type + '/' + event.stage + '/' + event.position).join(' → ')
        throw new EventChainLimitError(steps, this.budget, chain)
      }
      const active = activeId === null ? undefined : this.records.get(activeId)!
      if (active?.status === 'paused') {
        active.status = 'running'
        recordTrace(this.state, active, 'resumed')
      }
      if (index >= 0) {
        if (active) this.pause(active)
        const [child] = eventQueue.splice(index, 1)
        child.turnOwner ??= this.state.active
        eventStack.push(child.id)
        history.push(child)
        this.records.set(child.id, child)
        child.status = 'running'
        recordTrace(this.state, child, 'stage')
        continue
      }
      if (!active) break
      if (this.advance(active)) break
    }
    if (eventStack.length) this.state.chainSteps = steps
    else delete this.state.chainSteps
  }

  private enqueue(inputs: EventInput[], parentId: number | null) {
    return inputs.filter(input => this.runtime.admit?.(input) !== false).map(input => {
      const sequence = ++this.sequence
      const value = initialValue(input)
      if (value !== undefined && !Number.isFinite(value)) throw new Error('事件数值必须是有限数字。')
      const record: GameEvent = {
        ...input, targets: input.targets ?? [], payload: input.payload ?? {},
        id: sequence, sequence, parentId, status: 'queued', position: 0,
        stage: isSurrender(input) ? 'post' : value === undefined ? 'when' : 'numeric', handledTriggers: [], context: {},
        ...(value === undefined ? {} : { originalValue: value, pendingValue: value }),
      }
      this.state.eventQueue.push(record)
      return record
    })
  }

  private pause(event: GameEvent) {
    if (event.status !== 'running') return
    event.status = 'paused'
    recordTrace(this.state, event, 'paused')
  }

  private advance(event: GameEvent) {
    if (this.runtime.cancel?.(event)) event.status = 'skipped'
    if (event.status === 'skipped') {
      this.finish(event)
      return
    }
    if (event.stage === 'resolve') {
      const step = this.runtime.settle(event)
      this.runtime.observeSettlement?.(event)
      if (step?.stopWave) {
        this.finish(event, false)
        cancelPendingEvents(this.state)
        return true
      }
      if (step) {
        if (!step.repeat) event.position++
        if (step.children) this.enqueue(step.children, event.id)
        if (this.runtime.suspended?.()) this.pause(event)
        return
      }
    } else {
      const stage = event.stage
      event.listeners ??= this.runtime.listeners(event, stage)
      const listener = event.listeners[event.position]
      if (listener) {
        event.position++
        const [child] = this.enqueue([listener], event.id)
        if (child) event.handledTriggers.push({ stage, sourceId: listener.sourceId, eventId: child.id })
        return
      }
      if (event.position === event.listeners.length) {
        const finalSteps = this.runtime.afterListeners?.(event, stage)
        if (finalSteps?.length) {
          event.position++
          for (const child of this.enqueue(finalSteps, event.id)) {
            event.handledTriggers.push({ stage, sourceId: child.sourceId, eventId: child.id })
          }
          return
        }
      }
    }
    this.advanceStage(event)
  }

  private advanceStage(event: GameEvent) {
    const stages = eventStages(event)
    const next = stages[stages.indexOf(event.stage) + 1]
    if (event.status !== 'skipped' && next) {
      event.stage = next
      event.position = 0
      delete event.listeners
      recordTrace(this.state, event, 'stage')
      return
    }
    this.finish(event)
  }

  private finish(event: GameEvent, runCompletion = true) {
    this.state.eventStack.pop()
    if (event.status !== 'skipped') event.status = 'resolved'
    event.result ??= { outcome: event.status }
    delete event.listeners
    recordTrace(this.state, event, event.status)
    if (runCompletion) this.enqueue(this.runtime.complete?.(event) ?? [], null)
  }
}

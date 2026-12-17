import type { PlayerId } from './events'
import { aiCipherChoices } from './aiCipher'
import { act, legalActions } from './game'
import type { Action, Catalog, GameState } from './model'
import { preferredBurdenOption } from './aiBurden'
import { wonMatch } from './teamBattle'
import { visibleViewOptions } from './view'

export const turnSearchBudget = 384
export const liveAiSearchBudget = 72
export const liveAiSearchTimeMs = 20
export type LiveAiSearch = { depth: number; deadline: number }

export function createLiveAiSearchWindow(depth: number) {
  let deadline: number | undefined
  return (): LiveAiSearch | undefined => depth > 0 ? { depth, deadline: deadline ??= performance.now() + liveAiSearchTimeMs } : undefined
}

type Branch = {
  state: GameState
  path: readonly Action[]
  visitedOptions: readonly string[]
  value: number
}

type Line = { path: readonly Action[]; value: number; preference: number }

function searchActions(state: GameState, catalog: Catalog, rootActions?: readonly Action[]) {
  const actions = rootActions ?? legalActions(state, catalog)
  const preferred = preferredBurdenOption(state, catalog)
  const choice = preferred && actions.find(action => action.type === 'CHOOSE_OPTION' && action.optionId === preferred)
  return choice ? [choice] : state.pendingChoice?.mode === 'cipher' ? aiCipherChoices(state, [...actions]) : actions
}

function choiceKey(state: GameState) {
  const choice = state.pendingChoice
  if (!choice) return undefined
  const plan = choice.continuation.kind === 'capitalChoice' ? choice.continuation.plan : undefined
  return JSON.stringify([choice.page, choice.seenCards.map(card => card.id), plan?.choice === 'die' ? plan.selected : undefined])
}

function revealsUnknown(before: GameState, after: GameState) {
  if (before.randomState !== after.randomState || after.history.slice(before.history.length).some(event =>
    event.type === 'DRAW' || event.type === 'DECK_SHUFFLE')) return true
  const choice = after.pendingChoice
  if (!choice) return false
  if (choice.continuation.kind === 'starChoice' && choice.continuation.choice === 'astrology') return true
  const known = new Set((before.pendingChoice ? [...visibleViewOptions(before.pendingChoice),
    ...before.pendingChoice.seenCards] : []).map(option => option.id))
  return visibleViewOptions(choice).some(option => option.kind === 'card' && !known.has(option.id) &&
    (before.pendingChoice?.eventId === choice.eventId && !!before.pendingChoice || /^hidden-(hand|deck)-/.test(option.card.id)))
}

export function searchTurn(root: GameState, catalog: Catalog, seat: PlayerId,
  valueOf: (state: GameState) => number, preference?: (action: Action, settled?: GameState, simulatedFrom?: GameState) => number,
  { budget = turnSearchBudget, maxDepth = Infinity, rootActions, deadline, stopOnWin = true }: {
    budget?: number; maxDepth?: number; rootActions?: readonly Action[]; deadline?: number; stopOnWin?: boolean
  } = {}) {
  const initialChoice = choiceKey(root)
  let frontier: Branch[] = [{ state: root, path: [], value: 0, visitedOptions: initialChoice ? [initialChoice] : [] }]
  let explored = 0
  let depth = 0
  let lines = new Map<Action, Line>()
  const priorities = new Map<Action, number>()
  const report = (limited: boolean, win?: Action) => ({
    lines: [...lines.values()].sort((a, b) => b.value - a.value || b.preference - a.preference),
    win, explored, depth, limited,
  })
  while (frontier.length && depth < maxDepth) {
    const nextFrontier: Branch[] = []
    for (const branch of frontier) {
      const { state, visitedOptions } = branch
      for (const action of searchActions(state, catalog, depth === 0 ? rootActions : undefined)) {
        if ((depth > 0 || deadline !== undefined) && explored >= budget ||
            deadline !== undefined && performance.now() >= deadline) return report(true)
        explored++
        const result = act(state, catalog, action, undefined, undefined, { pauseForHandoff: true })
        if (!result.ok) continue
        const next = result.state
        const path = [...branch.path, action]
        const first = path[0]
        const unknown = revealsUnknown(state, next)
        const ended = next.phase === 'ended'
        if (stopOnWin && !unknown && wonMatch(next, seat)) return report(false, first)
        const k = choiceKey(next)
        // Moving around the same display or die selection can revisit the identical position indefinitely.
        const sameChoice = !!k && !!state.pendingChoice && next.history.length === state.history.length &&
          next.pendingChoice?.eventId === state.pendingChoice.eventId
        if (sameChoice && visitedOptions.includes(k)) continue

        const finishedTurn = next.turn !== root.turn || !!next.pendingTurnStart || action.type === 'END_TURN' && !next.pendingChoice
        const value = (unknown && ended) || (finishedTurn && !ended) ? valueOf(state) : valueOf(next)
        if (!priorities.has(first)) priorities.set(first, preference?.(first, !unknown && !finishedTurn ? next : undefined, root) ?? 0)
        const priority = priorities.get(first)!
        if (!lines.has(first) || value > lines.get(first)!.value) {
          lines.set(first, { path, value, preference: priority })
        }
        if (!ended && !unknown && !finishedTurn && (next.pendingChoice?.owner ?? next.active) === seat) {
          nextFrontier.push({ state: next, path, value: value + priority, visitedOptions: k ? [...(sameChoice ? visitedOptions : []), k] : [] })
        }
      }
    }
    depth++
    frontier = nextFrontier.sort((a, b) => b.value - a.value)
  }
  return report(false)
}

export const turnRolloutActions = 10
export const turnRolloutSamples = 2
export const turnRolloutLines = 4

export function rolloutTurnLine(path: readonly Action[], root: GameState, catalog: Catalog, seat: PlayerId,
  valueOf: (state: GameState) => number, maxActions = turnRolloutActions) {
  let state = root
  for (const action of path) {
    if (state.phase === 'ended' || state.turn !== root.turn || (state.pendingChoice?.owner ?? state.active) !== seat) break
    const result = act(state, catalog, action)
    if (!result.ok) break
    const unknown = revealsUnknown(state, result.state)
    state = result.state
    if (unknown) break
  }
  const capValue = (position: GameState) => Math.max(-65, Math.min(65, valueOf(position)))
  let total = capValue(state)
  let steps = 1
  for (; steps <= maxActions && state.turn <= root.turn + 2 && state.phase !== 'ended'; steps++) {
    const direction = (state.pendingChoice?.owner ?? state.active) === seat ? 1 : -1
    let best = -Infinity
    let next: GameState | undefined
    for (const action of searchActions(state, catalog)) {
      const result = act(state, catalog, action)
      if (!result.ok) continue
      // Page navigation and tentative selection changes do not settle an action.
      if (result.state.pendingChoice && result.state.history.length === state.history.length) continue
      const score = direction * valueOf(result.state)
      if (score > best || score === best && action.type === 'END_TURN') {
        best = score
        next = result.state
      }
    }
    if (!next) break
    state = next
    total += capValue(state)
  }
  return (total / steps + capValue(state)) / 2
}

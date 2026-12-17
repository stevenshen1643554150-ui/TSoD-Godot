import type { CapitalChoice } from './capitalEffects'
import type { GameEvent, PlayerId } from './events'
import type { Card, Effect } from './model'

export type ViewOptionRole = 'inspect' | 'display' | 'control'
export type ViewOption = (
  | { id: string; kind: 'unit'; definitionId: string; unitId?: string }
  | { id: string; kind: 'card'; card: Card }
  | { id: string; kind: 'text'; label: string; action: 'confirm' | 'cancel' | 'next' | 'previous'; artwork?: string }
) & { role?: ViewOptionRole; effects?: readonly Effect[] }

export type ViewRequest = {
  owner: PlayerId
  title: string
  titleValues?: Record<string, string | number>
  mode?: 'cipher'
  sharesInspectionClock?: true
  releaseViewed?: boolean
  options: readonly ViewOption[]
  continuation:
    | { kind: 'none' }
    | { kind: 'capitalChoice'; plan: CapitalChoice }
    | { kind: 'replaceUnit'; targetId: string }
    | { kind: 'drawViewed'; viewedIds: string[] }
    | { kind: 'phantomizeViewed'; playerId: PlayerId }
    | { kind: 'activityCopy' }
    | { kind: 'exchangeDeckTops'; tops: Partial<Record<PlayerId, string>> }
    | { kind: 'copyUnit'; targetId: string }
    | { kind: 'knightChoice'; choice: 'releasePair' | 'lakeLady' | 'setCipher' | 'infiltrate' }
    | { kind: 'avalonChoice'; choice: 'merlin' | 'taliesin' | 'defy' | 'crystalBall' }
    | { kind: 'wulinChoice'; choice: 'waterfall' | 'trump' | 'forge' | 'vitalPoint' | 'grandmaster'; remaining?: number }
    | { kind: 'starChoice'; choice: 'diana' | 'disaster' | 'astrology' | 'penalty'; answerId?: string }
}

export type PendingView = ViewRequest & {
  page: number
  seenCards: Card[]
  eventId?: number
  activityBonusId?: string
}

const limit = 8
export const declineCipherOption = 'cipher:decline'

export function viewOptionCount(player: { viewOptionBonus?: number }, base: number) {
  return Math.max(0, Math.floor(base + (player.viewOptionBonus ?? 0)))
}

export function viewOptionRole(view: Pick<ViewRequest, 'mode' | 'releaseViewed'>, option: ViewOption): ViewOptionRole {
  return option.role ?? (option.kind === 'text' ? 'control' : view.mode === 'cipher' || view.releaseViewed === false ? 'display' : 'inspect')
}

export function viewOperation(view: ViewRequest) {
  let inspection = false
  let display = false
  for (const option of view.options) {
    if (option.kind === 'text' && (option.action === 'next' || option.action === 'previous')) continue
    if (viewOptionRole(view, option) === 'inspect') inspection = true
    else display = true
  }
  return inspection ? display ? '查看与展示' : '查看' : '展示'
}

export function automaticViewOptions(view: PendingView, active: PlayerId) {
  if (view.owner === active || view.mode === 'cipher' || viewOperation(view) === '展示') return []
  return view.options.filter(option => option.kind !== 'text' || (option.action !== 'next' && option.action !== 'previous'))
}

export function timedTurnView(view: PendingView | undefined, active: PlayerId) {
  return view && view.owner === active && view.mode !== 'cipher' &&
    (view.sharesInspectionClock || viewOperation(view) !== '展示') ? view : undefined
}

export function continuesInspection(previous: PendingView, next: PendingView, history: readonly GameEvent[]) {
  if (previous.owner !== next.owner || previous.eventId === undefined || next.eventId === undefined || next.mode === 'cipher') return false
  const previousEffects = new Set([previous.eventId])
  for (let id: number | null | undefined = previous.eventId; id != null;) {
    const event = history.findLast(item => item.id === id)
    if (event?.type === 'CARD_EFFECT' || event?.type === 'SKILL_EFFECT') previousEffects.add(id)
    id = event?.parentId
  }
  for (let id: number | null | undefined = next.eventId; id != null;) {
    if (previousEffects.has(id)) return true
    id = history.findLast(event => event.id === id)?.parentId
  }
  return false
}

export function timeoutViewOption(view: PendingView, random = Math.random) {
  const options = visibleViewOptions(view).filter(option =>
    option.kind !== 'text' || (option.action !== 'next' && option.action !== 'previous'))
  return options.find(option => option.kind === 'text' && option.action === 'cancel') ??
    options[Math.floor(random() * options.length)]
}

export function isWaitingOnOpponentCipher(game: { pendingChoice?: PendingView }, viewer: PlayerId) {
  return game.pendingChoice?.mode === 'cipher' && game.pendingChoice.owner !== viewer
}

function pageLayout(view: ViewRequest) {
  const controls = view.options.filter(option => viewOptionRole(view, option) === 'control')
  const candidates = view.options.filter(option => viewOptionRole(view, option) !== 'control')
  const space = limit - controls.length
  const pageSize = space >= 2 ? Math.max(1, space - 2) : space
  return { controls, candidates, space, pageSize }
}

export function visibleViewOptions(view: PendingView): ViewOption[] {
  if (view.options.length <= limit) return [...view.options]
  const { controls, candidates, space, pageSize } = pageLayout(view)
  if (space < 2) return [...candidates.slice(0, Math.max(0, space)), ...controls.slice(0, limit)]
  const offset = view.page * pageSize
  const options = [...candidates.slice(offset, offset + pageSize), ...controls]
  if (space === 2) {
    const last = offset + pageSize >= candidates.length
    options.push({ id: 'view:next', kind: 'text', role: 'control', label: last ? '回到首页' : '下一页', action: 'next' })
    return options
  }
  if (view.page > 0) options.push({ id: 'view:previous', kind: 'text', role: 'control', label: '上一页', action: 'previous' })
  if (offset + pageSize < candidates.length) options.push({ id: 'view:next', kind: 'text', role: 'control', label: '下一页', action: 'next' })
  return options
}

function rememberVisible(view: PendingView) {
  for (const option of visibleViewOptions(view)) {
    if (option.kind === 'card' && viewOptionRole(view, option) === 'inspect' && !view.seenCards.some(card => card.id === option.card.id)) {
      view.seenCards.push(option.card)
    }
  }
}

export function rememberAutomaticView(view: PendingView, option: ViewOption) {
  const { candidates, pageSize } = pageLayout(view)
  const index = candidates.indexOf(option)
  view.page = view.options.length > limit && index >= 0 ? Math.floor(index / pageSize) : 0
  view.seenCards = []
  rememberVisible(view)
}

export function createView(request: ViewRequest, eventId?: number): PendingView {
  if (!request.options.length || new Set(request.options.map(option => option.id)).size !== request.options.length ||
    request.options.some(option => option.id.startsWith('view:'))) throw new Error('查看选项为空或含有重复、保留的标识。')
  const { controls, candidates, space } = pageLayout(request)
  if (controls.length > limit) throw new Error('固定展示按钮不能超过八个。')
  const options = request.options.length > limit && space < 2
    ? [...candidates.slice(0, space), ...controls] : request.options
  const view: PendingView = { ...request, options: options.map(option => ({ ...option, role: viewOptionRole(request, option) })),
    page: 0, seenCards: [], eventId }
  rememberVisible(view)
  return view
}

export function moveViewPage(view: PendingView, action: 'next' | 'previous') {
  const { candidates, pageSize, space } = pageLayout(view)
  if (view.options.length <= limit || space < 2) return
  const lastPage = Math.ceil(candidates.length / pageSize) - 1
  view.page = space === 2 && action === 'next' && view.page === lastPage ? 0
    : Math.max(0, Math.min(lastPage, view.page + (action === 'next' ? 1 : -1)))
  rememberVisible(view)
}

export function viewedCardsInReleaseOrder(view: PendingView): Card[] {
  if (view.mode === 'cipher' || view.releaseViewed === false) return []
  const seen = new Set(view.seenCards.map(card => card.id))
  return [...view.options].reverse().flatMap(option =>
    option.kind === 'card' && viewOptionRole(view, option) === 'inspect' && seen.delete(option.card.id) ? [option.card] : [])
}

import type { Action, Lane, Unit } from '../engine/model'
import type { PlayerId } from '../engine/events'
import { teamLaneCount } from '../engine/teamBattle'
import type { PresentationStep } from './presentation/records'

export type UnitRelease = { unitId: string; x: number; y: number } &
  ({ action: 'SWAP' | 'ACTIVE_SKILL' } | { action: 'ATTACK'; pointer?: { x: number; y: number } })
export type CardRelease = { action: 'PLAY_CARD'; cardId: string; x: number; y: number; width: number; height: number }
export type BattleRelease = UnitRelease | CardRelease

export function handFanAngle(index: number, count: number) {
  return ((index - (count - 1) / 2) * Math.min(10, 22 / Math.max(1, count - 1))) + 'deg'
}

export function battleCardBounds(node: HTMLElement) {
  const bounds = node.getBoundingClientRect()
  if (!node.style.getPropertyValue('--hand-fan-angle') || !bounds.width || !bounds.height) return bounds
  const width = node.offsetWidth
  const height = node.offsetHeight
  return new DOMRect(bounds.x + (bounds.width - width) / 2, bounds.y + (bounds.height - height) / 2, width, height)
}

export function releaseCueFor(steps: PresentationStep[], release: BattleRelease, viewer: PlayerId) {
  return steps.flatMap(step => step.cues).find(cue => {
    if (cue.parentId !== null || cue.owner !== viewer) return false
    if (release.action === 'PLAY_CARD') return cue.kind === 'card' && cue.handMotion?.direction === 'out' &&
      (cue.source === release.cardId || cue.source === viewer)
    if (release.action === 'SWAP') return cue.kind === 'swap' && cue.targets.includes(release.unitId)
    return cue.source === release.unitId && cue.kind === (release.action === 'ATTACK' ? 'attack-windup' : 'skill')
  })
}

export function releaseOffset(point: { x: number; y: number }, box: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>) {
  return { x: point.x - box.left - box.width / 2, y: point.y - box.top - box.height / 2 }
}

export function dragCardCenter(pointer: { x: number; y: number }, grabOffset: { x: number; y: number }) {
  return { x: pointer.x - grabOffset.x, y: pointer.y - grabOffset.y }
}

export function crossedDragThreshold(drag: { startX: number; startY: number }, pointer: { clientX: number; clientY: number }) {
  return Math.hypot(pointer.clientX - drag.startX, pointer.clientY - drag.startY) >= 5
}

export type DropRect = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>
type DropBounds = DropRect & Pick<DOMRect, 'width' | 'height'>

export function swapDropRect(bounds: DropBounds): DropRect {
  const insetX = Math.min(20, bounds.width * .12)
  const insetY = Math.min(16, bounds.height * .12)
  return { left: bounds.left + insetX, right: bounds.right - insetX, top: bounds.top + insetY, bottom: bounds.bottom - insetY }
}

export function containsDropPoint(bounds: DropRect, point: { x: number; y: number }) {
  return point.x >= bounds.left && point.x <= bounds.right && point.y >= bounds.top && point.y <= bounds.bottom
}

export function teamEdgeSwapRect(origin: number, bounds: DropBounds, maxX: number, pagedField = false): DropRect | undefined {
  const clearance = Math.min(16, bounds.width * .15)
  if (origin === 0 || (pagedField && origin === 3)) {
    return { top: bounds.top, bottom: bounds.bottom, left: 0, right: bounds.left - clearance }
  }
  if (origin === teamLaneCount - 1 || (pagedField && origin === 2)) return {
    top: bounds.top, bottom: bounds.bottom, left: bounds.right + clearance, right: maxX,
  }
}

export function teamUnitDragAction(unit: Pick<Unit, 'id' | 'lane' | 'status'>, origin: number,
  point: { x: number; y: number }, { midfield, friendlyBottom, originBounds, destination, enemyHalf, pagedField }: {
    midfield: number; friendlyBottom: number; originBounds?: DropBounds
    destination?: { position: number; bounds: DropBounds }; enemyHalf?: number; pagedField?: boolean
  }): Action | undefined {
  if (point.y < midfield && enemyHalf === Math.floor(origin / 3)) {
    return unit.status === 'ALIVE' ? { type: 'ATTACK', unitId: unit.id } : { type: 'ENTER', unitId: unit.id, lane: unit.lane }
  }
  if (point.y >= friendlyBottom) return { type: 'ACTIVE_SKILL', unitId: unit.id }
  const edge = originBounds && teamEdgeSwapRect(origin, originBounds, Infinity, pagedField)
  if (edge && containsDropPoint(edge, point)) return { type: 'SWAP', unitId: unit.id, direction: origin % 3 === 0 ? -1 : 1 }
  if (!destination || !containsDropPoint(swapDropRect(destination.bounds), point)) return
  const distance = (destination.position - origin + teamLaneCount) % teamLaneCount
  if (distance === 1 || distance === teamLaneCount - 1) {
    return { type: 'SWAP', unitId: unit.id, direction: distance === 1 ? 1 : -1 }
  }
}

export function unitDragAction(unit: Pick<Unit, 'id' | 'lane' | 'status'>, point: { x: number; y: number },
  { midfield, friendlyBottom, destination }: { midfield: number; friendlyBottom: number
    destination?: { lane: Lane; bounds: DropBounds } }): Action | string | undefined {
  if (point.y < midfield) return unit.status === 'ALIVE' ? { type: 'ATTACK', unitId: unit.id }
    : { type: 'ENTER', unitId: unit.id, lane: unit.lane }
  if (point.y >= friendlyBottom) return { type: 'ACTIVE_SKILL', unitId: unit.id }

  if (!destination || destination.lane === unit.lane) return
  const { lane, bounds } = destination
  if (!containsDropPoint(swapDropRect(bounds), point)) return

  if (unit.lane === 'middle') return { type: 'SWAP', lane }
  if (lane === 'middle') return { type: 'SWAP', lane: unit.lane }
  return '无法换位，只能向中路拖动。'
}

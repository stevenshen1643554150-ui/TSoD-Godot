import { validFourSymbolRules, type FourSymbolRules } from './fourSymbols'
import type { EquippedCosmetics } from './playerCosmetics'
import type { PlayerId } from '../engine/events'

export type PlazaPoint = { x: number; y: number }
export type PlazaArea = 'square' | 'game-hall'
export const plazaEntrances = ['casual', 'ranked', 'arena', 'activity'] as const
export type PlazaEntrance = typeof plazaEntrances[number]
export const plazaTableModes = ['classic', 'arena', 'activity'] as const
export type PlazaTableMode = typeof plazaTableModes[number]
export const plazaTableModeNames: Record<PlazaTableMode, string> = { classic: '经典', arena: '传统', activity: '活动' }
export const plazaTableGames = ['four-symbols', 'bluff-cards', 'harbor-signals', 'round-table'] as const
export type PlazaTableGame = typeof plazaTableGames[number]
export const plazaTableGameNames: Record<PlazaTableGame, string> = {
  'four-symbols': '四象数字博弈', 'bluff-cards': '诈牌桌', 'harbor-signals': '雾港密令',
  'round-table': '阿瓦隆：圆桌密议',
}
export const plazaGameCapacity = (game?: PlazaTableGame) => game === 'round-table' ? 5 : 4
const roundTableSeatOrder = [0, 2, 4, 6, 8, 1, 3, 5, 7, 9]
export function plazaRoundTableAngle(seat: number) {
  return ((roundTableSeatOrder[seat] ?? 0) + .5) * 2 * Math.PI / roundTableSeatOrder.length
}
export type PlazaLayout = { tables: (PlazaPoint & { id: number; ai?: boolean; team?: boolean; mode?: PlazaTableMode; game?: PlazaTableGame;
  fourSymbolRules?: FourSymbolRules })[]; walkers: number; gameHallWalkers?: number
  entrances?: Record<PlazaEntrance, PlazaPoint>; dwell?: { min: number; max: number }; queueOrder?: string[] }

export function plazaTableName({ id, mode = 'classic', ai, game, team }: Pick<PlazaLayout['tables'][number], 'id' | 'mode' | 'ai' | 'game' | 'team'>) {
  if (game) return '游戏桌' + id
  const prefix = ai && mode === 'classic' ? 'AI' : plazaTableModeNames[mode] + (ai ? 'AI' : '')
  return prefix + (team ? ' 2v2' : '') + '桌' + id
}

export type PlazaVisitor = { name: string; skin: string; cosmetics?: EquippedCosmetics }
export type PlazaMotion = { from: PlazaPoint; to: PlazaPoint; start: number; end: number }
export type PlazaGuest = PlazaVisitor & { skin: string }
export const plazaGuestDeckPrice = 50
export type PlazaActor = PlazaVisitor & { id: string; motion: PlazaMotion; area?: PlazaArea; ai?: boolean; seated?: boolean; available?: boolean; clone?: true }

export const plazaEntrance: PlazaPoint = { x: 0.5, y: 1.12 }
export const plazaSpawn: PlazaPoint = { x: 0.5, y: 0.86 }
export const plazaExit: PlazaPoint = { x: .5, y: .92 }
export const plazaExitEdges = ['top', 'right', 'bottom', 'left'] as const
export type PlazaExitEdge = typeof plazaExitEdges[number]
export const plazaEdgeExitPoints: Record<PlazaExitEdge, PlazaPoint> = {
  top: { x: .5, y: .1 }, right: { x: .92, y: .55 }, bottom: { x: .5, y: .9 }, left: { x: .08, y: .55 },
}
export const gameHallEntrance = plazaEdgeExitPoints.right
export const gameHallExit = plazaEdgeExitPoints.left
export const plazaExitLayouts = Array.from({ length: 15 }, (_, index) =>
  plazaExitEdges.filter((_, edgeIndex) => ((index + 1) & (1 << edgeIndex)) !== 0))
  .sort((a, b) => a.length - b.length)

export function plazaTableApproach(table: PlazaPoint): PlazaPoint {
  return { x: table.x, y: table.y > .8 ? table.y - .08 : table.y + .08 }
}

export function plazaSeatPosition(table: PlazaPoint, seat: PlayerId): PlazaPoint {
  return { x: Math.max(0, Math.min(1, table.x + (seat === 'p1' || seat === 'p3' ? -.055 : .055))),
    y: Math.max(0, Math.min(1, table.y + (seat === 'p3' || seat === 'p4' ? -.04 : .028))) }
}
export function plazaGameSeatPosition(table: PlazaPoint & { game?: PlazaTableGame }, seat: number): PlazaPoint {
  if (table.game === 'round-table') {
    const angle = plazaRoundTableAngle(seat)
    return { x: Math.max(0, Math.min(1, table.x + Math.cos(angle) * .09)),
      y: Math.max(0, Math.min(1, table.y + Math.sin(angle) * .125)) }
  }
  const point = plazaSeatPosition(table, seat % 2 ? 'p2' : 'p1')
  return seat < 2 ? point : { ...point, y: table.y - .04 }
}

const gridXStep = .005
// A half-column plus one row is a unit edge in the standard 16:9 editor map.
const gridYStep = gridXStep * Math.sqrt(3) * 16 / 9
const gridPoint = (x: number, y: number): PlazaPoint => ({ x: .5 + x * gridXStep, y: .5 + y * gridYStep })

export function plazaGridCoordinates({ x, y }: PlazaPoint): PlazaPoint {
  return { x: Math.round((x - .5) / gridXStep), y: Math.round((y - .5) / gridYStep) }
}

export function movePlazaMarker(point: PlazaPoint, kind: 'table' | 'entrance', dx = 0, dy = 0): PlazaPoint {
  const grid = plazaGridCoordinates(point)
  return gridPoint(Math.min(84, Math.max(-84, grid.x + dx)),
    Math.min(24, Math.max(kind === 'table' ? -24 : -27, grid.y + dy)))
}

export const defaultPlazaEntrances: Record<PlazaEntrance, PlazaPoint> = {
  casual: gridPoint(-68, -25), ranked: gridPoint(-24, -25), arena: gridPoint(24, -25), activity: gridPoint(68, -25),
}
export const defaultPlazaDwell = { min: 30, max: 120 }
export const defaultGameHallWalkers = 7
export const defaultPlazaLayout: PlazaLayout = { walkers: 3, gameHallWalkers: defaultGameHallWalkers,
  entrances: defaultPlazaEntrances, dwell: defaultPlazaDwell, tables: [
  { id: 1, x: 0.28, y: 0.34 }, { id: 2, x: 0.72, y: 0.34 },
  { id: 3, x: 0.28, y: 0.65 }, { id: 4, x: 0.72, y: 0.65 },
] }

export function snapPlazaLayout(layout: PlazaLayout): PlazaLayout {
  const source = layout.entrances ?? defaultPlazaEntrances
  const entrances = { ...defaultPlazaEntrances }
  for (const mode of plazaEntrances) entrances[mode] = movePlazaMarker(source[mode], 'entrance')
  return { ...layout, tables: layout.tables.map(table => ({ ...table, ...movePlazaMarker(table, 'table') })), entrances }
}

function staggeredRows(count: number) {
  if (count <= 2) return [[count]]
  const layouts: number[][] = []
  function search(rows: number[], left: number) {
    if (!left) {
      if (rows.length >= 2) layouts.push(rows)
      return
    }
    if (rows.length >= 6) return
    const last = rows.at(-1)
    const widths = last === undefined ? [1, 2, 3, 4, 5, 6, 7] : [last - 1, last + 1]
    // Alternating parity offsets neighboring rows by half a step.
    for (const width of widths) if (width > 0 && width <= 7 && width <= left) search([...rows, width], left - width)
  }
  search([], count)
  return layouts
}

function squaredMapDistance(from: PlazaPoint, to: PlazaPoint) {
  return (from.x - to.x) ** 2 + 3 * (from.y - to.y) ** 2
}

const arrangementTop = -18
const arrangementBottom = 24
const arrangementHeight = arrangementBottom - arrangementTop
const arrangementHalfWidth = 84
// One horizontal grid step absorbs rounding on the integer grid (up to 0.5% of the map width).
const neighborTolerance = 1

function balancedRing(slots: PlazaPoint[]) {
  const minimumGap = slots.length > 12 ? 14 : 20
  return slots.every((slot, index) => {
    let first = Infinity
    let second = Infinity
    for (const [other, point] of slots.entries()) {
      if (other === index) continue
      const distance = squaredMapDistance(slot, point)
      if (distance < first) { second = first; first = distance }
      else if (distance < second) second = distance
    }
    return first >= minimumGap ** 2 && Math.sqrt(second) - Math.sqrt(first) <= neighborTolerance
  })
}

function* organizedSlots(count: number) {
  for (const rows of staggeredRows(count)) {
    const limit = Math.floor(Math.min(36, arrangementHalfWidth / Math.max(1, Math.max(...rows) - 1),
      arrangementHeight / Math.max(1, rows.length - 1)))
    for (let spacing = Math.min(14, limit); spacing <= limit; spacing++) {
      yield rows.flatMap((width, row) => Array.from({ length: width }, (_, column) => ({
        x: (2 * column - width + 1) * spacing, y: row * spacing,
      })))
    }
  }

  for (let rows = 2; rows <= count / 2; rows++) {
    if (count % rows) continue
    const columns = count / rows
    const limit = Math.floor(Math.min(arrangementHeight / (rows - 1), 2 * arrangementHalfWidth / (Math.sqrt(3) * (columns - 1))))
    for (let stepY = Math.min(16, limit); stepY <= limit; stepY++) {
      const parity = columns % 2 ? 1 : 2
      const stepX = parity * Math.round(stepY * Math.sqrt(3) / parity)
      yield Array.from({ length: count }, (_, index) => ({
        x: (index % columns - (columns - 1) / 2) * stepX, y: Math.floor(index / columns) * stepY,
      }))
    }
  }

  if (count < 4) return
  for (const pointed of [true, false]) {
    const rotation = pointed ? 0 : Math.PI / count
    const half = pointed ? Math.floor(count / 2) + 1 : Math.ceil(count / 2)
    for (let radius = 16; radius <= arrangementHalfWidth; radius++) {
      const ring = Array.from({ length: half }, (_, index) => {
        const angle = -Math.PI / 2 + rotation + index * 2 * Math.PI / count
        return { x: Math.round(radius * Math.cos(angle)), y: Math.round(radius * Math.sin(angle) / Math.sqrt(3)) }
      }).flatMap(point => point.x ? [point, { x: -point.x, y: point.y }] : [point])
      const span = Math.max(...ring.map(point => point.y)) - Math.min(...ring.map(point => point.y))
      if (span > arrangementHeight) break
      if (ring.length === count && balancedRing(ring)) yield ring
    }
  }
}

// Minimum-cost assignment gives every table a unique slot while minimizing total movement.
function closestSlots(current: PlazaPoint[], slots: PlazaPoint[]) {
  const size = slots.length + 1
  const tablePrice = Array<number>(size).fill(0)
  const slotPrice = Array<number>(size).fill(0)
  const tableAt = Array<number>(size).fill(0)
  const previous = Array<number>(size).fill(0)
  for (let table = 1; table < size; table++) {
    tableAt[0] = table
    const distance = Array<number>(size).fill(Infinity)
    const visited = Array<boolean>(size).fill(false)
    let slot = 0
    do {
      visited[slot] = true
      const occupant = tableAt[slot]
      let step = Infinity
      let next = 0
      for (let candidate = 1; candidate < size; candidate++) {
        if (visited[candidate]) continue
        const cost = squaredMapDistance(current[occupant - 1], slots[candidate - 1]) - tablePrice[occupant] - slotPrice[candidate]
        if (cost < distance[candidate]) { distance[candidate] = cost; previous[candidate] = slot }
        if (distance[candidate] < step) { step = distance[candidate]; next = candidate }
      }
      for (let index = 0; index < size; index++) {
        if (visited[index]) { tablePrice[tableAt[index]] += step; slotPrice[index] -= step }
        else distance[index] -= step
      }
      slot = next
    } while (tableAt[slot])
    do {
      const before = previous[slot]
      tableAt[slot] = tableAt[before]
      slot = before
    } while (slot !== 0)
  }
  const arranged: PlazaPoint[] = []
  for (let slot = 1; slot < size; slot++) arranged[tableAt[slot] - 1] = slots[slot - 1]
  return arranged
}

export function organizePlazaLayout(layout: PlazaLayout): PlazaLayout {
  const count = layout.tables.length
  if (!count) return { ...layout, entrances: defaultPlazaEntrances }
  const current = layout.tables.map(plazaGridCoordinates)
  const center = current.reduce((sum, point) => sum + point.y, 0) / count
  let best: PlazaPoint[] = []
  let leastMovement = Infinity
  for (const shape of organizedSlots(count)) {
    if (shape.some(point => Math.abs(point.x) > arrangementHalfWidth)) continue
    const ys = shape.map(point => point.y)
    const shapeCenter = ys.reduce((sum, y) => sum + y, 0) / count
    const offset = Math.max(arrangementTop - Math.min(...ys), Math.min(arrangementBottom - Math.max(...ys), Math.round(center - shapeCenter)))
    const arranged = closestSlots(current, shape.map(point => ({ x: point.x, y: point.y + offset })))
    const movement = arranged.reduce((sum, point, index) => sum + squaredMapDistance(current[index], point), 0)
    if (movement < leastMovement) {
      best = arranged
      leastMovement = movement
      if (movement === 0) break
    }
  }
  const tables = layout.tables.map((table, index) => ({ ...table, ...gridPoint(best[index].x, best[index].y) }))
  return { ...layout, tables, entrances: defaultPlazaEntrances }
}

export function plazaPoint(value: unknown): value is PlazaPoint {
  const point = value as Partial<PlazaPoint> | undefined
  return typeof point?.x === 'number' && typeof point.y === 'number' &&
    point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1
}

export function validPlazaLayout(value: unknown): value is PlazaLayout {
  const map = value as Partial<PlazaLayout> | undefined
  return !!map && Number.isInteger(map.walkers) && map.walkers! >= 0 && map.walkers! <= 20 &&
    (map.gameHallWalkers === undefined || Number.isInteger(map.gameHallWalkers) && map.gameHallWalkers >= 0 && map.gameHallWalkers <= 20) &&
    Array.isArray(map.tables) && map.tables.length <= 24 &&
    map.tables.every(table => plazaPoint(table) && Number.isSafeInteger(table.id) && table.id > 0 &&
      (table.ai === undefined || typeof table.ai === 'boolean') &&
      (table.team === undefined || typeof table.team === 'boolean' && !table.game) &&
      (table.mode === undefined || plazaTableModes.includes(table.mode)) &&
      (table.game === undefined || plazaTableGames.includes(table.game) && !table.ai && table.mode === undefined) &&
      (table.fourSymbolRules === undefined || table.game === 'four-symbols' && validFourSymbolRules(table.fourSymbolRules)) &&
      table.x >= 0.08 && table.x <= 0.92 && table.y >= 0.12 && table.y <= 0.88) &&
    new Set(map.tables.map(table => table.id)).size === map.tables.length &&
    (map.queueOrder === undefined || Array.isArray(map.queueOrder) && map.queueOrder.length <= 500 &&
      map.queueOrder.every(id => typeof id === 'string' && id.length > 0 && id.length <= 100) && new Set(map.queueOrder).size === map.queueOrder.length) &&
    (map.entrances === undefined || !!map.entrances && plazaEntrances.every(name => plazaPoint(map.entrances?.[name]))) &&
    (map.dwell === undefined || !!map.dwell && Number.isInteger(map.dwell.min) && Number.isInteger(map.dwell.max) &&
      map.dwell.min >= 1 && map.dwell.max >= map.dwell.min && map.dwell.max <= 600)
}

export function plazaPosition(motion: PlazaMotion, now: number): PlazaPoint {
  const progress = motion.end <= motion.start ? 1 : Math.max(0, Math.min(1, (now - motion.start) / (motion.end - motion.start)))
  return { x: motion.from.x + (motion.to.x - motion.from.x) * progress, y: motion.from.y + (motion.to.y - motion.from.y) * progress }
}

export function walkAcrossPlaza(from: PlazaPoint, to: PlazaPoint, start: number, pace: 'player' | 'ai' = 'player'): PlazaMotion {
  const distance = Math.hypot(to.x - from.x, (to.y - from.y) * 0.65)
  return { from, to, start, end: start + Math.round(distance * (pace === 'ai' ? 8900 : 4600)) }
}

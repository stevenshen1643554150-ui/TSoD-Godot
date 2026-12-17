import { expect, it } from 'vitest'
import { defaultPlazaEntrances, defaultPlazaLayout, movePlazaMarker, organizePlazaLayout, plazaExitEdges, plazaExitLayouts, plazaGridCoordinates, plazaTableName, snapPlazaLayout,
  validPlazaLayout, type PlazaPoint } from './plazaLayout'

const distance = (a: PlazaPoint, b: PlazaPoint) => Math.hypot(a.x - b.x, (a.y - b.y) * 9 / 16)

it('preserves the game hall walker setting independently of the square and accepts older layouts', () => {
  const layout = { tables: [], walkers: 11 }
  expect(validPlazaLayout(layout)).toBe(true)
  expect(snapPlazaLayout({ ...layout, gameHallWalkers: 0 })).toMatchObject({ walkers: 11, gameHallWalkers: 0 })
  expect(validPlazaLayout({ ...layout, gameHallWalkers: 20 })).toBe(true)
  for (const gameHallWalkers of [-1, 21, .5, null, '7']) expect(validPlazaLayout({ ...layout, gameHallWalkers })).toBe(false)
})

it('四个方向提供全部 15 种不重复的出口布局', () => {
  expect(new Set(plazaExitLayouts.map(exits => exits.join(','))).size).toBe(15)
  expect([1, 2, 3, 4].map(count => plazaExitLayouts.filter(exits => exits.length === count).length)).toEqual([4, 6, 4, 1])
  expect(plazaExitLayouts.at(-1)).toEqual(plazaExitEdges)
})

it('牌桌名称取固定桌号和配置的模式，整理位置后仍然使用原名', () => {
  const tables = [
    { id: 1, x: .2, y: .4 },
    { id: 2, x: .4, y: .4, ai: true },
    { id: 3, x: .6, y: .4, mode: 'arena' },
    { id: 4, x: .8, y: .4, mode: 'activity' },
    { id: 5, x: .3, y: .7, mode: 'classic' },
    { id: 6, x: .7, y: .7, mode: 'arena', ai: true },
  ] satisfies typeof defaultPlazaLayout.tables
  const names = ['经典桌1', 'AI桌2', '传统桌3', '活动桌4', '经典桌5', '传统AI桌6']
  expect(tables.map(plazaTableName)).toEqual(names)
  expect(organizePlazaLayout({ ...defaultPlazaLayout, tables }).tables.map(plazaTableName)).toEqual(names)
})

it.each(Array.from({ length: 25 }, (_, count) => count))('整理 %i 张桌子时保持对称、可用边界与最近邻等距', count => {
  const initial = Array.from({ length: count }, (_, index) => ({
    id: index + 1, x: .2, y: .4, ai: index % 2 === 0,
  }))
  const layout = organizePlazaLayout({ ...defaultPlazaLayout, tables: initial,
    entrances: { ...defaultPlazaEntrances, casual: { x: .5, y: .5 } } })
  expect(validPlazaLayout(layout)).toBe(true)
  expect(layout.entrances).toEqual(defaultPlazaEntrances)
  expect(layout.tables.map(({ id, ai }) => ({ id, ai }))).toEqual(initial.map(({ id, ai }) => ({ id, ai })))
  expect(new Set(layout.tables.map(({ x, y }) => x + ',' + y)).size).toBe(count)
  expect(snapPlazaLayout(layout)).toEqual(layout)
  for (const table of layout.tables) {
    expect(layout.tables.some(other => Math.abs(table.x + other.x - 1) < 1e-9 && other.y === table.y)).toBe(true)
    const nearest = layout.tables.filter(other => other.id !== table.id).map(other => distance(table, other)).sort((a, b) => a - b)
    if (count >= 3) expect(nearest[1] - nearest[0]).toBeLessThanOrEqual(.00500001)
    else expect(nearest).toHaveLength(Math.max(0, count - 1))
  }
})

it('旧布局吸附到整数格，键盘一次移动一格', () => {
  const marker = movePlazaMarker({ x: .263421, y: .473723 }, 'table')
  const grid = plazaGridCoordinates(marker)
  expect(movePlazaMarker(marker, 'table')).toEqual(marker)
  expect(plazaGridCoordinates(movePlazaMarker(marker, 'table', 1, -1))).toEqual({ x: grid.x + 1, y: grid.y - 1 })
})

it('以当前的三角形和人机桌位置为依据整理六桌，不按桌号换位', () => {
  const tables = [
    { id: 1, x: .5, y: .257 },
    { id: 2, x: .703, y: .866 },
    { id: 3, x: .51, y: .863 },
    { id: 4, x: .3, y: .871 },
    { id: 5, x: .396, y: .558, ai: true },
    { id: 6, x: .606, y: .571, ai: true },
  ]
  const layout = organizePlazaLayout({ ...defaultPlazaLayout, tables })
  expect(layout.tables.map(table => table.id)).toEqual([1, 2, 3, 4, 5, 6])
  expect(layout.tables[4].y).toBe(layout.tables[5].y)
  expect(layout.tables[4].y).toBeGreaterThan(layout.tables[0].y)
  expect(layout.tables[4].y).toBeLessThan(layout.tables[1].y)
  expect(layout.tables[4].x).toBeLessThan(.5)
  expect(layout.tables[5].x).toBeGreaterThan(.5)
  for (const [index, table] of layout.tables.entries()) expect(distance(table, tables[index])).toBeLessThan(.025)
  expect(organizePlazaLayout(layout)).toEqual(layout)
})

it.each([
  { name: '两行三列', rows: [3, 3], points: [[.34, .383], [.503, .379], [.664, .382], [.333, .666], [.499, .661], [.662, .665]] },
  { name: '三行两列', rows: [2, 2, 2], points: [[.43, .271], [.563, .270], [.428, .503], [.573, .500], [.441, .735], [.57, .737]] },
  { name: '平顶六边形环', rows: [2, 2, 2], points: [[.416, .29], [.583, .290], [.327, .552], [.671, .552], [.416, .815], [.588, .811]] },
  { name: '尖顶六边形环', rows: [1, 2, 2, 1], points: [[.5, .271], [.372, .4], [.628, .408], [.37, .666], [.629, .661], [.498, .799]] },
])('就近保留六桌的 $name，整理两次结果一致', ({ rows, points }) => {
  const tables = points.map(([x, y], index) => ({ id: [5, 2, 3, 6, 1, 4][index], x, y, ai: index === 0 || index === 3 }))
  const layout = organizePlazaLayout({ ...defaultPlazaLayout, tables })
  expect(layout.tables.map(({ id, ai }) => ({ id, ai }))).toEqual(tables.map(({ id, ai }) => ({ id, ai })))
  for (const [index, table] of layout.tables.entries()) {
    expect(distance(table, tables[index])).toBeLessThan(.018)
    const nearest = layout.tables.filter(other => other.id !== table.id).map(other => distance(table, other)).sort((a, b) => a - b)
    expect(nearest[1] - nearest[0]).toBeLessThanOrEqual(.00500001)
  }
  const rowSizes = [...new Set(layout.tables.map(table => table.y))].sort((a, b) => a - b)
    .map(y => layout.tables.filter(table => table.y === y).length)
  expect(rowSizes).toEqual(rows)
  expect(organizePlazaLayout(layout)).toEqual(layout)
})

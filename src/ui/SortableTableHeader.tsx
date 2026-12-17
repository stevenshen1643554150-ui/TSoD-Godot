import type { ReactNode } from 'react'
import './sortable-table.css'

type Direction = 'ascending' | 'descending'
export type TableSort<Column extends string> = { column: Column; direction: Direction }
export type SortValue = number | string | undefined

export function compareSortValues(a: SortValue, b: SortValue, direction: Direction) {
  if (a === undefined) return b === undefined ? 0 : 1
  if (b === undefined) return -1
  const order = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'zh-CN')
  return direction === 'ascending' ? order : -order
}

export function SortableTableHeader<Column extends string>({ column, sort, onSort, first = 'descending', children }: {
  column: Column
  sort: TableSort<Column> | null
  onSort: (sort: TableSort<Column>) => void
  first?: Direction
  children: ReactNode
}) {
  const direction = sort?.column === column ? sort.direction : undefined
  return <th scope="col" aria-sort={direction}>
    <button type="button" className="table-sort-button" onClick={() => onSort({
      column, direction: direction === 'ascending' ? 'descending' : direction === 'descending' ? 'ascending' : first,
    })}>
      {children}<span aria-hidden="true">{direction === 'ascending' ? '↑' : direction === 'descending' ? '↓' : '↕'}</span>
    </button>
  </th>
}

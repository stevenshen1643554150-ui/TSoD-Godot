import { expect, it } from 'vitest'
import { lifeInterval } from './LifeChange'

const player = { seat: 'p2', health: 30, maximum: 40 }

it('marks only visible damage, including a lethal hit', () => {
  expect(lifeInterval(player, { ...player, health: 24 })).toEqual({ left: 60, width: 15, heal: false })
  expect(lifeInterval(player, { ...player, health: -7 })).toEqual({ left: 0, width: 75, heal: false })
})

it('limits recovery to the missing health and handles nonstandard caps', () => {
  expect(lifeInterval(player, { ...player, health: 47 })).toEqual({ left: 75, width: 25, heal: true })
  const short = { ...player, maximum: 20, health: 5 }
  expect(lifeInterval(short, { ...short, health: 15 })).toEqual({ left: 25, width: 50, heal: true })
})

it('does not animate a viewpoint change, cap adjustment or unchanged reading', () => {
  expect(lifeInterval(player, { ...player, seat: 'p3', health: 2 })).toBeUndefined()
  expect(lifeInterval(player, { ...player, maximum: 15, health: 15 })).toBeUndefined()
  expect(lifeInterval(player, player)).toBeUndefined()
  expect(lifeInterval({ ...player, health: 0 }, { ...player, health: -1 })).toBeUndefined()
})


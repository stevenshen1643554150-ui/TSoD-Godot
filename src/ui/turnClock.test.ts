import { expect, it, vi } from 'vitest'
import { readTurnTimes, rewindTurnTime, timeForTurn, validSeconds, writeTurnTimes } from './turnClock'

it('首回合 15 秒、第二到第四回合 30 秒、第五回合起 60 秒', () => {
  const defaults = readTurnTimes()
  expect([1, 2, 3, 4, 5, 99].map(turn => timeForTurn(defaults, turn))).toEqual([15, 30, 30, 30, 60, 60])
  expect([0, 1, 600, 601, 2.3].map(validSeconds)).toEqual([false, true, true, false, false])
})

it('回溯在保存时的毫秒数上加首回合时限，并且不超出所回到的回合上限', () => {
  expect(rewindTurnTime(8000, 15000, 30000)).toBe(23000)
  expect(rewindTurnTime(19000, 15000, 30000)).toBe(30000)
  expect(rewindTurnTime(8000, 15000, 15000)).toBe(15000)
  expect(rewindTurnTime(0, 15000, 60000)).toBe(15000)
  expect(rewindTurnTime(undefined, 15000, 60000)).toBe(60000)
})

it('保留先前的开发者时间配置，本地和发布读取同一份设置', () => {
  const storage = new Map([['dimension-summon.turn-times.local', '{"first":5}'],
    ['dimension-summon.turn-times.network', '{"first":18}']])
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key),
    setItem: (key: string, value: string) => storage.set(key, value) })
  try {
    expect(readTurnTimes()).toEqual({ first: 18, early: 30, later: 60 })
    const updated = { first: 20, early: 25, later: 80 }
    writeTurnTimes(updated)
    expect(readTurnTimes()).toEqual(updated)
  } finally { vi.unstubAllGlobals() }
})

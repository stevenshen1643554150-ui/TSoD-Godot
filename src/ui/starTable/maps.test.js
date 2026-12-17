import { afterEach, expect, it, vi } from 'vitest'
import { createStarMapSlot, createFabricCache, fabricKey } from './maps.js'

afterEach(() => vi.useRealTimers())

it('a quick return reuses the map and cancels its pending disposal', () => {
  vi.useFakeTimers()
  const slot = createStarMapSlot()
  const map = { dispose: vi.fn() }
  slot.keep(map)
  vi.advanceTimersByTime(11999)
  expect(slot.take()).toBe(map)
  expect(slot.take()).toBeUndefined()
  vi.advanceTimersByTime(12000)
  expect(map.dispose).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

it('expires only the parked map and releases it once on teardown', () => {
  vi.useFakeTimers()
  const first = createStarMapSlot()
  const second = createStarMapSlot()
  const a = { dispose: vi.fn() }
  const b = { dispose: vi.fn() }
  first.keep(a)
  second.keep(b)
  second.clear()
  expect(b.dispose).toHaveBeenCalledOnce()
  expect(a.dispose).not.toHaveBeenCalled()
  vi.advanceTimersByTime(12000)
  expect(first.take()).toBeUndefined()
  first.clear()
  expect(a.dispose).toHaveBeenCalledOnce()
  expect(b.dispose).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('matches only the decoded fabric, theme and fit mode', () => {
  const tile = { id: 'paper', cover: false, image: { src: '/tile.svg' } }
  expect(fabricKey({ id: 'paper' })).toBeNull()
  expect(fabricKey(null)).toBeNull()
  expect(fabricKey({ ...tile, image: { src: '/tile.svg' } })).toBe(fabricKey(tile))
  for (const change of [{ id: 'cute' }, { cover: true }, { image: { src: '/new.svg' } }])
    expect(fabricKey({ ...tile, ...change })).not.toBe(fabricKey(tile))
})

it('only retains two spare cloths and never disposes the one back on the table', () => {
  vi.useFakeTimers()
  const cache = createFabricCache()
  const [a, b, c, d] = Array.from({ length: 4 }, () => ({ dispose: vi.fn() }))
  cache.keep('a', a)
  cache.keep('b', b)
  cache.keep('c', c)
  expect(a.dispose).toHaveBeenCalledOnce()
  expect(cache.take('a')).toBeUndefined()
  expect(cache.take('b')).toBe(b)
  cache.keep('c', d)
  expect(c.dispose).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(12000)
  expect(d.dispose).toHaveBeenCalledOnce()
  cache.keep('b', b)
  cache.clear()
  expect(b.dispose).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})


it('rasterizes the felt shadow once without retaining a GPU texture per seat', async () => {
  const { cardShadow } = await import('./maps.js')
  const ctx = { fillRect: vi.fn() }
  const canvas = { getContext: vi.fn(() => ctx), toDataURL: vi.fn(() => 'data:image/png;base64,test') }
  vi.stubGlobal('document', { createElement: () => canvas })
  try {
    expect(cardShadow()).toBe('url("data:image/png;base64,test")')
    expect(cardShadow()).toBe(cardShadow())
    expect(canvas.getContext).toHaveBeenCalledWith('2d', { willReadFrequently: true })
    expect(ctx.fillRect).toHaveBeenCalledOnce()
    expect(canvas.toDataURL).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
  }
})

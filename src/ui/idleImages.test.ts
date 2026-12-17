import { releaseIdle } from './performancePolicy'
import { afterEach, expect, it, vi } from 'vitest'
import { idleImages, prepareImage, previewBytes, warmupLimits } from './idleImages'

function simulate(cores = 8, saveData = false) {
  vi.useFakeTimers()
  const pending: (() => void)[] = []
  const started: string[] = []
  class TestImage {
    naturalWidth = 512
    naturalHeight = 512
    src = ''
    decode() {
      started.push(this.src)
      return new Promise<void>(resolve => pending.push(resolve))
    }
  }
  vi.stubGlobal('Image', TestImage)
  vi.stubGlobal('navigator', { hardwareConcurrency: cores, connection: { saveData } })
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }), setTimeout, clearTimeout })
  const doc = { hidden: false, querySelector: vi.fn(() => false), addEventListener: vi.fn(), removeEventListener: vi.fn() }
  vi.stubGlobal('document', doc)
  return { pending, started, doc }
}

afterEach(() => {
  releaseIdle()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('limits decoding, yields during attacks and cancels outstanding work on exit', async () => {
  const { started, pending, doc } = simulate()
  const done = vi.fn()
  doc.querySelector.mockReturnValue(true)
  const stop = idleImages(['a', 'b', 'c', 'd'], 120, done)
  await vi.advanceTimersByTimeAsync(500)
  expect(started).toEqual([])
  doc.querySelector.mockReturnValue(false)
  await vi.advanceTimersByTimeAsync(600)
  expect(started).toEqual(['a', 'b'])
  pending.shift()!()
  await vi.advanceTimersByTimeAsync(100)
  expect(started).toEqual(['a', 'b', 'c'])
  stop!()
  pending.forEach(resolve => resolve())
  await vi.advanceTimersByTimeAsync(500)
  expect(done).toHaveBeenCalledTimes(1)
  expect(started).toHaveLength(3)
})

it('resumes when visible and only starts one decode on limited hardware', async () => {
  const { started, pending, doc } = simulate(4)
  doc.hidden = true
  idleImages(['a', 'b'], 120, vi.fn())
  await vi.advanceTimersByTimeAsync(500)
  expect(started).toEqual([])
  doc.hidden = false
  doc.addEventListener.mock.calls[0][1]()
  await vi.advanceTimersByTimeAsync(500)
  expect(started).toEqual(['a'])
  expect(warmupLimits().count).toBe(6)
  pending.shift()!()
  await vi.advanceTimersByTimeAsync(0)
})

it('does not request speculative artwork in data saver mode', async () => {
  const { started } = simulate(8, true)
  idleImages(['a'], 0, vi.fn())
  await vi.advanceTimersByTimeAsync(500)
  expect(started).toEqual([])
})

it('shares a pending decode between idle work and an incoming hand', async () => {
  const { started, pending } = simulate()
  const first = prepareImage('draw')
  const next = prepareImage('draw', 'high')
  expect(started).toEqual(['draw'])
  pending.shift()!()
  expect(await next).toBe(await first)
})

it('backs off after a slow frame before starting an idle decode', async () => {
  const { started, pending } = simulate()
  let gap = 38
  window.requestAnimationFrame = cb => window.setTimeout(() => cb(Date.now()), gap)
  idleImages(['next'], 0, vi.fn())
  await vi.advanceTimersByTimeAsync(300)
  expect(started).toEqual([])
  gap = 16
  await vi.advanceTimersByTimeAsync(350)
  expect(started).toEqual(['next'])
  pending.shift()!()
  await vi.advanceTimersByTimeAsync(0)
})

it('drops retained previews, cancels queued work and rejects late cache writes', async () => {
  const { pending, started } = simulate()
  const a = prepareImage('/a.webp?art-preview=512')
  pending.shift()!()
  await a
  expect(previewBytes()).toBe(1048576)
  const b = prepareImage('/b.webp?art-preview=512')
  idleImages(['never'], 200, vi.fn())
  releaseIdle()
  expect(previewBytes()).toBe(0)
  pending.shift()!()
  await b
  await vi.advanceTimersByTimeAsync(500)
  expect(previewBytes()).toBe(0)
  expect(started).toHaveLength(2)
})


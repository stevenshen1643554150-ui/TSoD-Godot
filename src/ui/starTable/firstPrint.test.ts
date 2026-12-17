import { afterEach, expect, it, vi } from 'vitest'
import { decodePortrait, firstPrint } from './firstPrint'

function fixture() {
  vi.useFakeTimers()
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  const face = { complete: false, decode: vi.fn(() => pending) }
  const cached = { complete: true, decode: vi.fn() }
  const host = { querySelectorAll: vi.fn(() => [face, cached]) } as unknown as HTMLElement
  return { host, face, cached, release, show: vi.fn() }
}

afterEach(() => vi.useRealTimers())

it('joins the mounted portrait decode and reveals the table once', async () => {
  const { host, face, cached, release, show } = fixture()
  void decodePortrait(face as unknown as HTMLImageElement)
  firstPrint(host, show)
  expect(host.querySelectorAll).toHaveBeenCalledWith('.slot-wrap .unit-art-window img')
  expect(face.decode).not.toHaveBeenCalled()
  await Promise.resolve()
  expect(face.decode).toHaveBeenCalledOnce()
  expect(cached.decode).not.toHaveBeenCalled()
  expect(show).not.toHaveBeenCalled()
  release()
  await vi.advanceTimersByTimeAsync(0)
  expect(show).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('does not delay a cached board or wait for a failed image until the deadline', async () => {
  const { host, face, show } = fixture()
  face.complete = true
  firstPrint(host, show)
  expect(show).toHaveBeenCalledOnce()
  face.complete = false
  face.decode.mockRejectedValueOnce(new Error('missing art'))
  firstPrint(host, show)
  await vi.advanceTimersByTimeAsync(0)
  expect(show).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

it('caps waiting and ignores late completions after reveal or cancellation', async () => {
  const { host, release, show } = fixture()
  const stale = vi.fn()
  firstPrint(host, stale)?.()
  firstPrint(host, show)
  await vi.advanceTimersByTimeAsync(240)
  expect(show).toHaveBeenCalledOnce()
  release()
  await vi.advanceTimersByTimeAsync(500)
  expect(show).toHaveBeenCalledOnce()
  expect(stale).not.toHaveBeenCalled()
})

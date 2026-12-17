import { afterEach, expect, test, vi } from 'vitest'
import type { FireJob } from './fire.worker'
import { createFireRenderer } from './fireRenderer'

afterEach(() => vi.unstubAllGlobals())

function setup() {
  const sink = { transferFromImageBitmap: vi.fn() }
  const screen = { style: {}, remove: vi.fn(), getContext: () => sink }
  const layer = { style: { visibility: 'visible' }, after: vi.fn() }
  const worker = { postMessage: vi.fn(), terminate: vi.fn(), onmessage: (_: { data: unknown }) => {}, onerror: () => {} }
  vi.stubGlobal('document', { createElement: () => screen })
  vi.stubGlobal('OffscreenCanvas', class {})
  vi.stubGlobal('Worker', class { constructor() { return worker } })
  const renderer = createFireRenderer(layer as unknown as HTMLCanvasElement)!
  const frame = (time: number) => renderer.submit({ frame: { time } } as FireJob)
  const reply = (data: unknown) => worker.onmessage({ data })
  return { renderer, worker, layer, screen, sink, frame, reply }
}

test('retains the current drawing during startup, then drops queued intermediate frames', () => {
  const { worker, layer, sink, frame, reply } = setup()
  expect(frame(0)).toBe(false)
  expect(worker.postMessage).not.toHaveBeenCalled()
  reply(null)
  expect(frame(1)).toBe(false)
  reply({ width: 10, height: 20 })
  expect(layer.style.visibility).toBe('hidden')
  expect(frame(2)).toBe(true)
  frame(3)
  frame(4)
  expect(worker.postMessage).toHaveBeenCalledTimes(2)
  reply({})
  expect(worker.postMessage.mock.calls.map(([job]) => job.frame.time)).toEqual([1, 2, 4])
  expect(sink.transferFromImageBitmap).toHaveBeenCalledTimes(2)
})

test('old target bitmaps cannot appear after a turn or an unmount', () => {
  const { renderer, worker, layer, sink, frame, reply } = setup()
  reply(null)
  frame(1)
  frame(2)
  renderer.reset()
  frame(3)
  const close = vi.fn()
  reply({ close })
  expect(sink.transferFromImageBitmap).not.toHaveBeenCalled()
  expect(worker.postMessage.mock.calls.map(([job]) => job.frame.time)).toEqual([1, 3])
  renderer.dispose()
  reply({ close })
  expect(close).toHaveBeenCalledTimes(2)
  expect(layer.after).not.toHaveBeenCalled()
  expect(worker.terminate).toHaveBeenCalledOnce()
})

test('worker failure restores the synchronous surface for the rest of the cast', () => {
  const { worker, layer, screen, frame, reply } = setup()
  reply(null)
  frame(1)
  reply({})
  worker.onerror()
  expect(layer.style.visibility).toBe('visible')
  expect(screen.remove).toHaveBeenCalledOnce()
  expect(frame(2)).toBe(false)
})

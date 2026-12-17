import { afterEach, expect, it, vi } from 'vitest'
import { uiThemes } from '../themes/uiTheme'
import { warmTiles } from './tiles'
import { loadFinish, readyFinish, switchFinish } from './finishes.js'

function setup() {
  vi.useFakeTimers()
  let release, reject
  const image = new Promise((ok, fail) => { release = ok; reject = fail })
  vi.stubGlobal('document', { documentElement: {} })
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => 'url("/tile.svg")' }))
  vi.stubGlobal('Image', class {
    decode() { return image }
  })
  return { release, reject }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('uses a warm texture on the first frame and cancels the deadline', async () => {
  const { release } = setup()
  const pending = loadFinish('armored')
  release()
  const finish = await pending
  expect(finish.image.src).toBe('/tile.svg')
  expect(vi.getTimerCount()).toBe(0)
})

it('can draw the engraved table before a slow texture, then update just its fabric', async () => {
  const { release } = setup()
  const pending = loadFinish('paper')
  await vi.advanceTimersByTimeAsync(100)
  const finish = await pending
  expect(finish.image).toBeUndefined()
  const refresh = vi.fn()
  finish.onWeave = refresh
  await vi.advanceTimersByTimeAsync(6000)
  release()
  await vi.advanceTimersByTimeAsync(0)
  expect(finish.image.src).toBe('/tile.svg')
  expect(refresh).toHaveBeenCalledOnce()
})

it('keeps the engraved base when optional image decoding fails', async () => {
  const { reject } = setup()
  const pending = loadFinish('cute')
  reject(new Error('invalid image'))
  const finish = await pending
  expect(finish.id).toBe('cute')
  expect(finish.image).toBeUndefined()
  expect(vi.getTimerCount()).toBe(0)
})

it('commits only decoded patterns and leaves other finishes on the slow path', async () => {
  vi.stubGlobal('document', { documentElement: {}, baseURI: 'http://localhost/' })
  const requests = []
  vi.stubGlobal('Image', class {
    decode() {
      requests.push(this.src)
      return gate
    }
  })
  let resolve
  const gate = new Promise(done => { resolve = done })
  vi.stubGlobal('navigator', { connection: { saveData: true } })
  warmTiles('halloween')
  expect(requests).toHaveLength(0)
  vi.stubGlobal('navigator', { connection: { saveData: false } })
  warmTiles('sci-fi')
  expect(requests).toHaveLength(0)
  warmTiles('halloween')
  warmTiles('halloween')
  expect(requests).toHaveLength(1)
  expect(readyFinish('halloween')).toBeUndefined()
  // Switch while preload is still in flight, leave, and switch back.
  const retired = switchFinish('halloween')
  const live = switchFinish('halloween')
  expect(live.id).toBe('halloween')
  expect(live.image).toBeUndefined()
  expect(switchFinish('sci-fi')).toBeNull()
  const refresh = vi.fn()
  retired.onWeave = refresh
  delete retired.onWeave
  live.onWeave = refresh
  expect(requests).toHaveLength(1)
  warmTiles()
  expect(requests.length).toBeGreaterThan(0)
  const count = requests.length
  warmTiles()
  expect(requests).toHaveLength(count)
  const readStyle = vi.fn()
  vi.stubGlobal('getComputedStyle', readStyle)
  expect(readyFinish('sci-fi')).toBeNull()
  expect(readyFinish('paper')).toBeUndefined()
  resolve()
  await gate
  const expected = uiThemes.filter(theme => theme.id !== 'sci-fi')
  expect(requests).toHaveLength(expected.length)
  for (const { id } of expected) {
    const finish = readyFinish(id)
    expect(finish.image.src).toBeTruthy()
    expect(finish.cover).toBe(id === 'modern-city' || id === 'cyberpunk')
    expect(finish).not.toBe(readyFinish(id))
  }
  expect(readyFinish('halloween').image.src).toBe(requests[0])
  warmTiles('halloween')
  expect(requests).toHaveLength(count)
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce())
  expect(live.image).toBe(switchFinish('halloween').image)
  expect(readStyle).not.toHaveBeenCalled()
})

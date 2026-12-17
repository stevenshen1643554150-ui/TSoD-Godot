import { afterEach, expect, it, vi } from 'vitest'
import { uiThemes } from '../themes/uiTheme'
import { readyRims, warmRims } from './rimPresets'

const view = { angle: 22, light: 0 }

afterEach(() => vi.unstubAllGlobals())

it('never waits for optional frames and respects the data saver and graphics mode', async () => {
  expect(readyRims('pixel', view)).toBeUndefined()
  vi.stubGlobal('navigator', { connection: { saveData: true } })
  expect(warmRims(view, 'high')).toBeUndefined()
  vi.unstubAllGlobals()
  expect(warmRims(view, 'smooth')).toBeUndefined()
  for (const change of [{ light: 1 }, { angle: 34 }, { antialias: false }, { antialias: true }]) {
    expect(warmRims({ ...view, ...change }, 'standard')).toBeUndefined()
  }
  await warmRims(view, 'standard')
  for (const { id } of uiThemes) {
    const rims = readyRims(id, view)
    expect(rims, id).toHaveLength(3)
    const dimensions = rims.map(css => {
      const encoded = css.match(/^url\("data:image\/png;base64,([A-Za-z0-9+/=]+)"\)$/)[1]
      const png = Buffer.from(encoded, 'base64')
      return [png.readUInt32BE(16), png.readUInt32BE(20), png[25]]
    })
    expect(dimensions).toEqual([[288, 384, 6], [432, 576, 6], [432, 576, 6]])
    for (const change of [{ light: 2 }, { angle: 6 }, { antialias: true }, { antialias: false }]) {
      expect(readyRims(id, { ...view, ...change })).toBeUndefined()
    }
  }
  expect(readyRims('unknown', view)).toBeUndefined()
})


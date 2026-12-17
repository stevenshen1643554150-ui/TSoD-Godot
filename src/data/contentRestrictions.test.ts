import { describe, expect, it } from 'vitest'
import { effectiveContentRestrictions, readContentRestrictions, skinsAboveSexinessLimit } from './contentRestrictions'

const registry = [
  { id: 'same', name: '改过名', artwork: '暮雨朝云', contentRating: null },
  { id: 'high', name: '丽莎', artwork: '丽莎', contentRating: null },
  { id: 'new', name: '新皮肤', artwork: '新皮肤', contentRating: null },
]

describe('skin sexiness restrictions', () => {
  it('bans only registered skins strictly above the limit and reads edits by artwork', () => {
    expect(skinsAboveSexinessLimit(registry, {}, 5).map(skin => skin.id)).toEqual(['high'])
    expect(skinsAboveSexinessLimit(registry, { 暮雨朝云: { sexiness: 6 }, 丽莎: { sexiness: 5 } }, 5)
      .map(skin => skin.id)).toEqual(['same'])
    expect(skinsAboveSexinessLimit(registry, { 新皮肤: { sexiness: 10 } }, null)).toEqual([])
  })

  it('keeps manual bans when the limit is removed and publishes the combined IDs once', () => {
    const settings = { cards: ['card'], skins: ['same'], skinSexinessLimit: 5 }
    expect(effectiveContentRestrictions(settings, ['same', 'high']))
      .toEqual({ cards: ['card'], skins: ['same', 'high'] })
    expect(effectiveContentRestrictions({ ...settings, skinSexinessLimit: null }, []))
      .toEqual({ cards: ['card'], skins: ['same'] })
  })

  it('loads legacy settings and accepts only integer limits from 1 to 10', () => {
    const read = (value: object) => readContentRestrictions({ getItem: () => JSON.stringify(value) })
    expect(read({ skins: ['same'] })).toEqual({ cards: [], skins: ['same'], skinSexinessLimit: null })
    expect(read({ skinSexinessLimit: 5 }).skinSexinessLimit).toBe(5)
    for (const invalid of [0, 11, 2.5, '5']) {
      expect(read({ skinSexinessLimit: invalid }).skinSexinessLimit).toBeNull()
    }
  })
})

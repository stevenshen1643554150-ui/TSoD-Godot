import { afterEach, expect, it, vi } from 'vitest'
import { applyGraphicsQuality, graphicsQualityStorageKey, saveGraphicsQuality, storedGraphicsQuality } from '../data/graphicsQuality'
import { animationStorageKey } from '../data/animationSpeed'
import { transitionPage } from './pageMotion'
import { effectFrameClock, visualBudgetFor } from './presentation/visualBudget'

it.each([60, 90, 120, 144, 240])('targets 60 effect frames on a %i Hz screen', hz => {
  const due = effectFrameClock()
  const times = Array.from({ length: hz }, (_, i) => i * 1000 / hz)
  expect(times.filter(due)).toHaveLength(60)
  expect(due(2500)).toBe(true)
  expect(due(2501)).toBe(false)
  expect(due(0)).toBe(true)
})

afterEach(() => vi.unstubAllGlobals())

it('defaults to standard and restores a device preference without writing animation speed', () => {
  const store = new Map<string, string>([[animationStorageKey, 'fast']])
  const root = { dataset: {} as DOMStringMap }
  vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key), setItem: (key: string, value: string) => store.set(key, value) })
  vi.stubGlobal('document', { documentElement: root })
  applyGraphicsQuality()
  expect(root.dataset.graphicsQuality).toBe('standard')
  saveGraphicsQuality('smooth')
  expect(root.dataset.graphicsQuality).toBe('smooth')
  expect(storedGraphicsQuality()).toBe('smooth')
  expect(store.get(animationStorageKey)).toBe('fast')
  store.set(graphicsQualityStorageKey, 'invalid')
  expect(storedGraphicsQuality()).toBe('standard')
})

it('commits immediately and fades in without a page snapshot or scale in smooth mode', async () => {
  const animate = vi.fn(() => ({ cancel: vi.fn(), finished: Promise.resolve() }))
  const snapshot = vi.fn()
  const commit = vi.fn()
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
  vi.stubGlobal('document', {
    visibilityState: 'visible', documentElement: { dataset: { graphicsQuality: 'smooth' } },
    getElementById: () => ({ animate }), startViewTransition: snapshot,
  })
  expect(await transitionPage('settle', commit)).toBe(true)
  expect(commit).toHaveBeenCalledOnce()
  expect(snapshot).not.toHaveBeenCalled()
  expect(animate).toHaveBeenCalledExactlyOnceWith([{ opacity: 0 }, { opacity: 1 }], expect.anything())
})

it('gives each preset a distinct effect budget on a touch device', () => {
  const targets = ['smooth', 'standard', 'high'] as const
  const [smooth, standard, high] = targets.map(quality => visualBudgetFor(quality, true, 2_000_000))
  expect(smooth).toMatchObject({ jetSamples: 0, effectLayers: 1, recentImpacts: 0, useDisplacement: false })
  expect(standard).toMatchObject({ jetSamples: 30, effectLayers: 2, useDisplacement: false })
  expect(high).toMatchObject({ jetSamples: 62, effectLayers: Infinity, useDisplacement: true })
  expect(smooth.maxCanvasPixels).toBeLessThan(standard.maxCanvasPixels)
  expect(standard.maxCanvasPixels).toBeLessThan(high.maxCanvasPixels)
  expect(visualBudgetFor('high', true, 4_000_000).useDisplacement).toBe(false)
})

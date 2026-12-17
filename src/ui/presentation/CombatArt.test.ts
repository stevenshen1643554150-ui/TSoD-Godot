import { describe, expect, it } from 'vitest'
import { paintCombat, usesCombatArt } from './CombatArt'
import { visualEffects, type VisualEffect } from './visualEffects'

describe('combat artwork', () => {
  it('keeps the original portal and crossed sword strokes', () => {
    expect(usesCombatArt('portal')).toBe(false)
    expect(usesCombatArt('sword')).toBe(false)
  })
  const effects = (Object.keys(visualEffects) as VisualEffect[]).filter(usesCombatArt)
  it('routes both extraction and contact effects to the new artwork', () => {
    expect(effects).toEqual(expect.arrayContaining(['steal', 'block-break', 'hammer', 'quake-fissure', 'wake', 'mark']))
  })

  it('varies the smoke on adjacent targets without randomizing a replay', () => {
    const trace = (variation: number) => {
      const points: unknown[][] = []
      const gradient = { addColorStop() {} }
      const c = new Proxy({ globalAlpha: 1 }, {
        get: (target, key) => Reflect.get(target,key) ?? ((...args: unknown[]) => {
          if (key === 'translate') points.push(args)
          return gradient
        }),
      }) as unknown as CanvasRenderingContext2D
      paintCombat(c, 'large-blast', .48, 0, 0, 10, variation)
      return points
    }
    const a=trace(-1)
    expect(a).toEqual(trace(-1))
    expect(a).not.toEqual(trace(1))
  })

  it.each(effects)('keeps %s finite at contact and at both ends of a flight', effect => {
    let depth = 0
    const check = (...args: unknown[]) => {
      if (args.some(arg => typeof arg === 'number' && !Number.isFinite(arg))) throw Error('Invalid canvas coordinate')
      return { addColorStop: check }
    }
    const ctx = new Proxy({
      globalAlpha: 1,
      save: () => { depth++ },
      restore: () => { depth-- },
    }, {
      get: (target, key) => Reflect.get(target, key) ?? check,
    }) as unknown as CanvasRenderingContext2D
    for (const t of [0, 0.1, 0.35, 0.53, 0.87, 1]) {
      for (const count of [10, 24]) {
        ctx.globalAlpha = 1
        paintCombat(ctx, effect, t, count === 10 ? 0 : -275, count === 10 ? 0 : 95, count)
        expect(depth).toBe(0)
        expect(Number.isFinite(ctx.globalAlpha)).toBe(true)
      }
    }
  })
})


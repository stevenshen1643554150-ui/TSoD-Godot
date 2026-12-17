import { expect, it } from 'vitest'
import { burnFront } from './CardBurn'
import { projectedMotion } from './playback'
import { attackApproach, attackRecoil, attackShake, impactMotion } from './impactMotion'

it('burns the whole face before the ember tail and never restores burnt paper', () => {
  for (let x = 0; x <= 100; x++) {
    const heights = Array.from({length: 101}, (_, i) => burnFront(x / 100, i / 100))
    expect(heights[0]).toBeGreaterThan(1)
    expect(heights[76]).toBeLessThan(0)
    expect(heights.every((h, i) => !i || h <= heights[i - 1])).toBe(true)
  }
})

it.each([0, Math.PI / 2, Math.PI])('keeps the table plane through recoil at %f', angle => {
  const frames = projectedMotion(attackRecoil(7, angle))
  for (const frame of frames) {
    expect(frame.transform).toContain('var(--table-plane')
    expect(frame.transformOrigin).toBe('50% 50%')
    expect(frame.transform).not.toContain('NaN')
  }
  expect(frames[0].transform).toEqual(frames.at(-1)?.transform)
})

it('varies the weight of the approach while preserving contact and release timing', () => {
  const approach = (id: string) => attackApproach({x:0,y:0},{x:0,y:-160}, 7, 210, 319, -Math.PI / 2, undefined, id)
  const heavy = approach('knights-gaowen')
  const agile = approach('knights-jielante')
  const magic = approach('avalon-merlin')
  expect(Number(heavy[4].offset)).toBeGreaterThan(Number(agile[4].offset))
  expect(Number(heavy[4].offset)).toBeLessThan(Number(heavy[5].offset))
  expect(heavy[2].rotate).toBe('0deg')
  expect(agile[2].rotate).not.toBe(heavy[2].rotate)
  expect(Number(magic[2].scale)).toBeGreaterThan(Number(agile[2].scale))
  for (const frames of [heavy,agile,magic]) {
    expect(frames[3]).toMatchObject({offset:210/319, translate:'0px -160px'})
    expect(frames[4].translate).toBe(frames[3].translate)
    expect(frames.at(-1)).toMatchObject({offset:1, scale:'1', rotate:'0deg'})
  }
})
it('damps each camera kick and returns to a neutral origin even during fast playback', () => {
  for (const factor of [1, .6, .38]) for (const angle of [0, Math.PI/3, Math.PI/2, Math.PI]) {
    const { frames, duration } = attackShake(12, factor, 168, angle)!
    const radii = frames.map(frame => Math.hypot(...String(frame.translate).split(' ').map(parseFloat)))
    expect(duration).toBeLessThanOrEqual(168)
    expect(radii[0]).toBe(0)
    expect(radii.at(-1)).toBe(0)
    expect(radii[1]).toBeLessThan(9)
    expect(radii.slice(2).every((v,i) => v < radii[i+1])).toBe(true)
  }
  for (const style of ['virgo','mordred'] as const) {
    const frames = impactMotion(3000, 1, {style})
    expect(frames.at(-1)?.translate).toBe('0px 0px')
  }
})

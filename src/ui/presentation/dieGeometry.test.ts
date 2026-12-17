import { expect, it } from 'vitest'
import { diceSizes } from '../../engine/dice'
import { dieMotion, diePose, standardDice, dieLanding, resultReveal } from './dieGeometry'

it('each playable face has a distinct tumble, upright landing and stable hold', () => {
  expect(standardDice).toEqual(diceSizes)
  const paths = new Set<string>()
  for (const size of diceSizes) for (let result = 1; result <= size; result++) {
    const m = dieMotion(size, result)
    expect(m.faces).toHaveLength(size)
    const landing = diePose(m, .65)
    const front = m.faces.slice().sort((a,b) => landing.project(b.n)[2] - landing.project(a.n)[2])[0]
    expect(front.number).toBe(result)
    expect(front.corners).toHaveLength(size === 6 ? 4 : size === 12 ? 5 : 3)
    expect(landing.project(front.y)[1]).toBeLessThan(-.9)
    expect(landing.project(front.x)[0]).toBeGreaterThan(.8)
    expect(diePose(m,1).project(front.n)).toEqual(landing.project(front.n))
    paths.add(JSON.stringify(diePose(m,.24).project(front.n)))
  }
  expect(paths.size).toBe(50)
})

it('custom rolls keep bounded geometry for large values', () => {
  const m = dieMotion(1000000, 999999)
  expect(m.standard).toBe(false)
  expect(m.faces).toHaveLength(12)
  expect(diePose(m,1).project(m.stop.n)[2]).toBeGreaterThan(.95)
})

it('the result is fully legible on the landing frame and remains visible', () => {
  expect(resultReveal(.52)).toBe(0)
  expect(resultReveal(.59)).toBeCloseTo(.5)
  expect(resultReveal(dieLanding)).toBe(1)
  expect(resultReveal(1)).toBe(1)
})

it('the bottom vertex meets the ground on both bounces and at rest', () => {
  for (const size of [...diceSizes, 100]) {
    for (let result = 1; result <= Math.min(size, 20); result++) {
      const m = dieMotion(size, result)
      for (const t of [.57, .84, 1]) {
        const { altitude, project, scale } = diePose(m, t * dieLanding)
        const bottom = Math.max(...m.faces.flatMap(f => f.corners.map(p => project(p)[1])))
        expect(altitude).toBeCloseTo(bottom * scale)
      }
    }
  }
})

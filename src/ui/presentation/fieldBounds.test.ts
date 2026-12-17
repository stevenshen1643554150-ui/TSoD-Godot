import { afterEach, expect, it, vi } from 'vitest'
import { fieldBounds } from './fieldBounds'

afterEach(() => vi.unstubAllGlobals())

it('keeps weather inside the selected seats and skips hidden lanes', () => {
  class Box {
    constructor(public left:number, public top:number, public width:number, public height:number) {}
    get bottom() { return this.top + this.height }
  }
  vi.stubGlobal('DOMRect', Box)
  const bounds = new DOMRect(700, 120, 600, 540)
  const lanes = (...rows: Box[]) => ({
    querySelectorAll: () => rows.map(rect => ({getBoundingClientRect: () => rect})),
  }) as unknown as Element
  const top = new Box(750, 160, 122, 200)
  const bottom = new Box(800, 370, 122, 190)
  expect(fieldBounds(lanes(bottom, new Box(0,0,0,0), top), bounds)).toEqual(new Box(700,160,600,400))
  expect(fieldBounds(lanes(new Box(730, 80, 50, 900)), bounds)).toEqual(bounds)
  expect(fieldBounds(lanes(), bounds)).toBe(bounds)
})


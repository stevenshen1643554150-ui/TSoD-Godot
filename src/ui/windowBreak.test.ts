import { expect, it } from 'vitest'
import { battleSamples } from './soundMaterials'

it('keeps the window impact centred and the quieter shards spread across the tail', () => {
  const channels: Float32Array[] = []
  let rate = 0
  battleSamples['glass-window-break'].render({
    createBuffer(count: number, length: number, hz: number) {
      rate = hz
      for (let i=0; i<count; i++) channels.push(new Float32Array(length))
      return { getChannelData: (i: number) => channels[i] }
    },
  } as unknown as BaseAudioContext)
  expect(rate).toBe(48000)
  expect(channels).toHaveLength(2)
  const [left,right] = channels
  const peak = (data: Float32Array) => data.reduce((p,x) => Math.max(p, Math.abs(x)),0)
  expect(peak(left)).toBeLessThan(1)
  expect(peak(right)).toBeLessThan(1)
  expect(left.slice(0,rate*.005)).toEqual(right.slice(0,rate*.005))
  const tail = left.slice(rate*.35)
  expect(peak(tail)).toBeGreaterThan(.001)
  expect(peak(tail)).toBeLessThan(peak(left.slice(0,rate*.06))*.5)
  expect(peak(tail.map((x,i) => x-right[i+Math.floor(rate*.35)]))).toBeGreaterThan(.001)
  expect(peak(left.slice(-60))).toBeLessThan(.001)
})

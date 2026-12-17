import { afterEach, expect, it, vi } from 'vitest'
import { pressureMeter, profile, choosePerformance, initializePerformance, policy, onRelease, releaseIdle } from './performancePolicy'
import { clearArtworkRecord } from './onlineArtworkCache'

afterEach(() => vi.unstubAllGlobals())

it('protects mobile memory and keeps confirmed cards independent of speculative preloading', () => {
  expect(profile('smart', true, false)).toMatchObject({ memory:8, hall:15, effects:false, cards:true })
  expect(profile('smart', false, false).memory).toBe(24)
  expect(profile('smart', true, true)).toMatchObject({ memory:0, hall:0, effects:false, cards:false })
  expect(profile('eco', false, false)).toMatchObject({ memory:0, fps:30, rehearsal:false, originals:false })
})
it('reacts to sustained pressure and uses longer recovery windows', () => {
  const meter = pressureMeter()
  expect(meter(.5, false)).toBe(false)
  expect(meter(0, false)).toBe(false)
  expect(meter(.4, false)).toBe(false)
  expect(meter(.4, false)).toBe(true)
  for (let i=0;i<9;i++) expect(meter(.04, true)).toBe(true)
  expect(meter(0, true)).toBe(false)
})
it('retains individual choices and clears only managed artwork records', () => {
  const items = new Map([['tsod.preloaded-online-artwork.v1','[]'],['deck','keep']])
  vi.stubGlobal('localStorage',{ getItem:(k:string)=>items.get(k), setItem:(k:string,v:string)=>items.set(k,v), removeItem:(k:string)=>items.delete(k) })
  vi.stubGlobal('window',{matchMedia:()=>({matches:true})})
  vi.stubGlobal('document',{documentElement:{dataset:{}}})
  choosePerformance('eco')
  choosePerformance({memory:8, cards:true})
  const clear = vi.fn()
  const off = onRelease(clear)
  releaseIdle()
  off()
  expect(clear).toHaveBeenCalledOnce()
  expect(clearArtworkRecord()).toBe(true)
  expect(items.has('tsod.preloaded-online-artwork.v1')).toBe(false)
  expect(items.get('deck')).toBe('keep')
  initializePerformance()
  expect(policy()).toMatchObject({mode:'eco', memory:8, cards:true, customized:true})
  choosePerformance('eco')
  expect(policy()).toMatchObject({memory:0, cards:false, customized:false})
})


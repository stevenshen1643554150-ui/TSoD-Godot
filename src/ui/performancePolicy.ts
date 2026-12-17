import { useSyncExternalStore } from 'react'
import { applyGraphicsQuality, graphicsQualityStorageKey, type GraphicsQuality } from '../data/graphicsQuality'

export type Mode = 'smart' | 'ultra' | 'balanced' | 'fast' | 'eco'
export type Options = {
  quality: GraphicsQuality
  memory: 0 | 8 | 24 | 48
  cards: boolean
  effects: boolean
  rehearsal: boolean
  originals: boolean
  hall: 0 | 15 | 30 | 60
  guardians: boolean
  lighting: boolean
  particles: boolean
  cleanup: boolean
  fps: 30 | 60
  resolution: 'low' | 'auto' | 'high'
}
const balanced: Options = { quality:'standard', memory:24, cards:true, effects:true, rehearsal:true,
  originals:true, hall:30, guardians:true, lighting:true, particles:true, cleanup:true, fps:60, resolution:'auto' }
const fast: Options = { ...balanced, quality:'smooth', memory:8, effects:false, originals:false,
  hall:15, lighting:false, particles:false, resolution:'low' }
const presets: Record<Exclude<Mode, 'smart'>, Options> = {
  ultra:{ ...balanced, quality:'high', memory:48, hall:60, resolution:'high' }, balanced, fast,
  eco:{ ...fast, cards:false, memory:0, rehearsal:false, hall:0, guardians:false, fps:30 },
}
export function touchDevice() {
  return typeof window !== 'undefined' && (window.matchMedia?.('(any-pointer: coarse)').matches ||
    navigator.maxTouchPoints > 1 || (navigator.hardwareConcurrency || 8) <= 4)
}
export function profile(mode: Mode, mobile: boolean, stressed: boolean): Options {
  if (mode !== 'smart') return presets[mode]
  const base = mobile ? fast : balanced
  return stressed ? { ...base, cards:false, effects:false, rehearsal:false, hall:0, guardians:false,
    lighting:false, particles:false, fps:30, memory:mobile ? 0 : 8, originals:false } : base
}
const key = 'tsod.performance.v1'
const listeners = new Set<() => void>()
const releasers = new Set<() => void>()
let mode: Mode = 'smart'
let changes: Partial<Options> = {}
let stressed = false
let current: Options & { mode:Mode; stressed:boolean; customized:boolean } = { ...balanced, mode, stressed, customized:false }
export const policy = () => current
export function usePolicy() {
  return useSyncExternalStore(subscribe, policy, policy)
}
function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
export function onRelease(fn: () => void) {
  releasers.add(fn)
  return () => { releasers.delete(fn) }
}
export function releaseIdle() {
  for (const fn of [...releasers]) fn()
}
function apply() {
  current = { ...profile(mode, touchDevice(), stressed), ...changes, mode, stressed, customized:!!Object.keys(changes).length }
  const data = document.documentElement.dataset
  data.hallFps = String(current.hall)
  data.guardians = String(current.guardians)
  data.lighting = String(current.lighting)
  data.particles = String(current.particles)
  data.resolution = current.resolution
  if (data.graphicsQuality !== current.quality) applyGraphicsQuality(current.quality)
  listeners.forEach(fn => fn())
}
export function choosePerformance(value: Mode | Partial<Options>) {
  if (typeof value === 'string') {
    mode = value
    changes = {}
    stressed = false
  } else changes = { ...changes, ...value }
  if (typeof value === 'string' || Object.keys(value).some(k => ['memory','cards','effects','rehearsal','originals','cleanup','quality'].includes(k))) releaseIdle()
  apply()
  try { localStorage.setItem(key, JSON.stringify({mode, changes})) } catch { /* session only */ }
}

export function initializePerformance() {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (saved && (saved.mode === 'smart' || Object.hasOwn(presets, saved.mode))) {
      mode = saved.mode
      const valid = Object.values(presets)
      for (const k of Object.keys(balanced) as (keyof Options)[]) {
        const value = saved.changes?.[k]
        if (typeof balanced[k] === 'boolean' ? typeof value === 'boolean' : valid.some(p => p[k] === value)) {
          Object.assign(changes, { [k]:value })
        }
      }
    } else {
      const legacy = localStorage.getItem(graphicsQualityStorageKey)
      if (legacy === 'high' || legacy === 'smooth' || legacy === 'standard') changes.quality = legacy
    }
  } catch { /* defaults */ }
  apply()
}

// Evaluate consecutive 1s windows, ignoring tab suspension and isolated stalls.
// Keep the WebGL renderer mounted when load changes.
export function pressureMeter() {
  let bad = 0, good = 0
  return (slowFraction: number, active: boolean) => {
    bad = slowFraction >= .25 ? bad + 1 : 0
    good = slowFraction < .08 ? good + 1 : 0
    return active ? good < 10 : bad >= 2
  }
}
export function managePerformance() {
  let frame = 0, last = 0, start = 0, count = 0, slow = 0
  let meter = pressureMeter()
  function tick(now: number) {
    if (last && now - last < 1000) {
      count++
      if (now - last > 25) slow++
    }
    last = now
    if (!start) start = now
    if (now - start >= 1000) {
      const next = meter(count ? slow / count : 0, stressed)
      count = slow = 0
      start = now
      if (stressed !== next) {
        stressed = next
        if (next) releaseIdle()
        apply()
        return
      }
    }
    frame = requestAnimationFrame(tick)
  }
  function reset() {
    cancelAnimationFrame(frame)
    last = start = count = slow = 0
    meter = pressureMeter()
    if (!document.hidden && mode === 'smart') frame = requestAnimationFrame(tick)
    if (document.hidden && current.cleanup) releaseIdle()
  }
  const off = subscribe(reset)
  document.addEventListener('visibilitychange', reset)
  reset()
  return () => { off(); cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', reset) }
}

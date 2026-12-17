import { onRelease, policy } from '../performancePolicy'
import { animating, warmupLimits } from '../idleImages'
import { prepareBattleSounds } from '../clickSound'
import { attackApproach, attackRecoil } from './impactMotion'
import { entryFrames, swapFrames } from './actionFrames'
import { prepareEntryHalo } from './GlowReplacement'
import { paintCombat, usesCombatArt } from './CombatArt'
import { visualSound } from './battleAudio'
import { effectRows, readEffectAssignments, visualEffects, type VisualEffect } from './visualEffects'
import type { Catalog } from '../../engine/model'

const practiced = new Set<string>()
const painted = new Set<VisualEffect>()

// Idle work never calls the engine, attaches a battle listener or plays audio.
// Request one job at a time and back off if the previous frame was slow.
function idleSteps(jobs: Array<() => void>, delay: number, lobbyOnly = false) {
  let timer: number, idle: number | undefined, frame = 0
  let stopped = false
  const schedule = (ms: number) => {
    if (!jobs.length || stopped) { off(); return }
    timer = window.setTimeout(() => {
      if (document.hidden || animating() || (lobbyOnly && document.querySelector('main.game'))) return schedule(600)
      frame = requestAnimationFrame(start => {
        frame = requestAnimationFrame(now => {
          if (now - start > 24) return schedule(500)
          if (window.requestIdleCallback) idle = window.requestIdleCallback(run)
          else run()
        })
      })
    }, ms)
  }
  function run(deadline?: IdleDeadline) {
    if (stopped) return
    if (document.hidden || animating() || (deadline && deadline.timeRemaining() < (lobbyOnly ? 1.5 : 3))) return schedule(300)
    const work = jobs.shift()
    try { work?.() } catch { /* Optional preparation must never block the game. */ }
    schedule(110)
  }
  const off = onRelease(stop)
  schedule(delay)
  return stop
  function stop() {
    off()
    stopped = true
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    if (idle !== undefined) window.cancelIdleCallback?.(idle)
  }
}

export function rehearseActions() {
  if (warmupLimits().skip || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const jobs: Array<() => void> = [() => { if (policy().effects) prepareEntryHalo() },
    () => prepareBattleSounds([{ tone: 'attack-windup' }, { tone: 'impact' }]),
    () => prepareBattleSounds([{ tone: 'enter' }, { tone: 'draw' }, { tone: 'damage-light' }])]
  const tracks: Record<string, Keyframe[]> = {
    entry: entryFrames(true), attack: attackApproach({ x: 0, y: 6 }, { x: 3, y: -15 }, 1, 168, 260, -Math.PI / 2),
    recoil: attackRecoil(5, Math.PI / 2), swap: swapFrames(22, 0), return: [{ translate: '3px -15px' }, { translate: '0px 0px' }],
  }
  for (const [name, keys] of Object.entries(tracks)) jobs.push(() => {
    if (practiced.has(name) || !Element.prototype.animate) return
    const node = document.createElement('div')
    node.setAttribute('aria-hidden', 'true')
    node.style.cssText = 'position:fixed;left:-120px;top:-120px;width:24px;height:32px;contain:strict;pointer-events:none;background:#fff'
    document.body.append(node)
    try {
      const motion = node.animate(keys, { duration: 96, easing: name === 'swap' ? 'cubic-bezier(.36,0,.24,1)' : 'linear' })
      void motion.finished.then(() => { practiced.add(name) }, () => {}).finally(() => node.remove())
    } catch { node.remove() }
  })
  return idleSteps(jobs, 50, true)
}

export function prepareVisibleEffects(catalog: Catalog, ids: Set<string>) {
  if (!ids.size || warmupLimits().skip || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const jobs = [() => {
    const overrides = readEffectAssignments()
    const picks = new Set<VisualEffect>()
    for (const row of effectRows(catalog)) {
      if (!ids.has(row.definitionId)) continue
      const fx = overrides[row.key] ?? row.defaultFx
      if (fx && Object.hasOwn(visualEffects, fx) && !painted.has(fx as VisualEffect)) picks.add(fx as VisualEffect)
    }
    const limited = warmupLimits().parallel === 1
    for (const effect of [...picks].slice(0, limited ? 4 : 12)) jobs.push(() => {
      if (painted.has(effect)) return
      prepareBattleSounds([{ tone: visualSound[effect] }])
      if (usesCombatArt(effect) && document.documentElement.dataset.graphicsQuality !== 'smooth') {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 96
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return
        ctx.translate(48, 48)
        ctx.scale(.18, .18)
        paintCombat(ctx, effect, .56, 20, 120, 10)
        canvas.width = 0
      }
      painted.add(effect)
    })
  }]
  return idleSteps(jobs, 250)
}

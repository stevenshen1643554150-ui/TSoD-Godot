import { policy, usePolicy } from '../performancePolicy'
import { warmRims } from './rimPresets'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useGraphicsQuality } from '../artworkPreview'
import { readUiTheme } from '../themes/uiTheme'
import { t } from '../language'
import type { TableOptions, attach } from './render'
import './star-table.css'
import './halloween.css'

import './guardian.css'
import { TableGuardian } from './TableGuardian'
import './themeMeters.css'
import type { PresentationStep } from '../presentation/records'

const storageKey = 'tsod.star-table.v1'
const listeners = new Set<() => void>()
const angles = [22, 6, 34, 0]
const lights = ['星蓝', '暮金', '极夜'] as const
const labels = ['斜俯', '俯视', '低角', '平面'] as const
function loadOptions(): TableOptions {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
    if (angles.includes(saved.angle) && [0, 1, 2].includes(saved.light)) {
      return { angle: saved.angle, light: saved.light, antialias: typeof saved.antialias === 'boolean' ? saved.antialias : undefined }
    }
  } catch {
    /* Device storage may be unavailable. */
  }
  return { angle: angles[0], light: 0 }
}
let current = loadOptions()
function save(update: Partial<TableOptions>) {
  current = { ...current, ...update }
  try {
    localStorage.setItem(storageKey, JSON.stringify(current))
  } catch {
    /* Session only. */
  }
  listeners.forEach((fn) => fn())
}
function subscribe(fn: () => void) {
  listeners.add(fn)
  const observer = new MutationObserver(fn)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ui-theme'] })
  return () => {
    observer.disconnect()
    listeners.delete(fn)
  }
}
const options = () => current
const server = () => null

// Share the loaded module, never the canvas or scene, across battle mounts.
let loadedRenderer: typeof import('./render') | undefined

// Warm the selected finish while browsing modes or tables, without allocating a WebGL context.
export function useTablePreload() {
  const quality = useGraphicsQuality()
  const view = useSyncExternalStore(subscribe, options, server)
  const theme = useSyncExternalStore(subscribe, readUiTheme, readUiTheme)
  useEffect(() => {
    if (!policy().cards || !view?.angle || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return
    void warmRims(view, quality)
    void import('./tiles').then(({ warmTiles }) => warmTiles(theme)).catch(() => undefined)
    void import('./render').then(module => { loadedRenderer = module }).catch(() => undefined)
  }, [view, quality, theme])
}

export function TableSettings() {
  const view = useSyncExternalStore(subscribe, options, server)
  if (!view) return null
  return (
    <div className="star-options">
      <label>
        {t('牌桌视角')}
        <select value={view.angle} onChange={(e) => save({ angle: Number(e.target.value) })}>
          {angles.map((a, i) => (
            <option value={a} key={a}>
              {t(labels[i])}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('牌桌灯光')}
        <select disabled={!view.angle} value={view.light} onChange={(e) => save({ light: Number(e.target.value) })}>
          {lights.map((name, i) => (
            <option value={i} key={name}>
              {t(name)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('牌桌抗锯齿')}
        <select disabled={!view.angle} value={view.antialias === undefined ? 'auto' : view.antialias ? 'on' : 'off'}
          onChange={e => save({ antialias: e.target.value === 'auto' ? undefined : e.target.value === 'on' })}>
          <option value="auto">{t('跟随画质')}</option>
          <option value="on">{t('开启抗锯齿')}</option>
          <option value="off">{t('关闭抗锯齿')}</option>
        </select>
      </label>
    </div>
  )
}

export function StarTable({ step, allies, players }: {
  step?: PresentationStep
  allies: readonly string[]
  players: readonly { id: string; health: number; maxHealth: number }[]
}) {
  const theme = useSyncExternalStore(subscribe, readUiTheme, readUiTheme)
  const holder = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLCanvasElement | undefined>(undefined)
  const table = useRef<ReturnType<typeof attach>>(undefined)
  const quality = useGraphicsQuality()
  const { resolution } = usePolicy()
  const view = useSyncExternalStore(subscribe, options, server)
  const [failed, setFailed] = useState(false)
  const enabled = !!view?.angle && !failed
  useEffect(() => {
    if (enabled) void warmRims(view, quality)
  }, [enabled, view, quality])
  // React commits the artwork and its guardians together. Keep the current
  // renderer subscribed to live play while the next texture is decoding.
  const [prepared, setPrepared] = useState<{ theme: typeof theme; attach: typeof attach; finish: unknown }>()
  const displayedTheme = prepared?.theme ?? theme
  const home = allies.join(',')
  useEffect(() => {
    if (!policy().guardians || !step || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const players = Object.values(step.frame.players)
    // A team shares a mascot, but only the affected player's life track pulses.
    const pulse = (id: string, heal: boolean) => {
      if (displayedTheme !== 'halloween' || !players.some(player => player.id === id)) return
      const track = holder.current?.closest('.game')?.querySelector<HTMLElement>(`[data-life-seat="${CSS.escape(id)}"]`)
      if (!track?.animate) return
      for (const animation of track.getAnimations()) if (animation.id === 'jack-life') animation.cancel()
      const shadow = heal ? '0 0 14px #76ff9a, inset 0 0 10px #229d74' : '0 0 14px #ff632e, inset 0 0 10px #d93425'
      track.animate([{ boxShadow: shadow, offset: 0 }, {}], {
        id: 'jack-life', duration: heal ? 720 : 640, easing: 'ease-out',
      })
    }
    const react = (id: string, face: string, target?: string) => {
      if (face === 'hurt' || face === 'heal') pulse(id, face === 'heal')
      const owner = players.find(p => p.id === id || p.units.some(u => u.id === id))
      if (owner) table.current?.reactToBattle(home.split(',').includes(owner.id) ? 'home' : 'away', face, target)
    }
    for (const cue of step.cues) {
      if (cue.kind === 'attack-windup' || cue.kind === 'attack') react(cue.source, 'attack', cue.targets[0])
      if (cue.kind === 'damage' && (cue.value ?? 0) > 0) {
        react(cue.source, 'grin')
        cue.targets.forEach(id => react(id, 'hurt'))
      }
      if (cue.kind === 'heal' && (cue.value ?? 0) > 0) cue.targets.forEach(id => react(id, 'heal'))
    }
  }, [step, home, displayedTheme])
  useLayoutEffect(() => {
    if (!enabled) {
      setPrepared(undefined)
      return
    }
    // A live table must switch in the same commit, even with cold textures.
    if (loadedRenderer) {
      const finish = table.current ? loadedRenderer.switchFinish(theme) : loadedRenderer.readyFinish(theme)
      if (finish !== undefined) {
        const preparedTable = { theme, attach: loadedRenderer.attach, finish }
        // Let the browser dispatch the mounted image requests before WebGL
        // setup occupies the main thread. A finish switch stays synchronous.
        if (!table.current) {
          const launch = window.setTimeout(() => setPrepared(preparedTable), 0)
          return () => window.clearTimeout(launch)
        }
        setPrepared(preparedTable)
        return
      }
    }
    let cancelled = false
    const fallback = () => {
      if (!cancelled) setFailed(true)
    }
    const timeout = window.setTimeout(fallback, 5000)
    import('./render')
      .then(async module => {
        if (cancelled) return
        loadedRenderer = module
        const { attach, loadFinish } = module
        const ready = module.readyFinish(theme)
        const finish = ready === undefined ? await loadFinish(theme) : ready
        if (!cancelled) {
          window.clearTimeout(timeout)
          setPrepared({ theme, attach, finish })
        }
      })
      .catch(fallback)
    return () => {
      cancelled = true
      window.clearTimeout(timeout)
    }
  }, [enabled, theme])
  useLayoutEffect(() => () => {
    table.current?.dispose()
    table.current = undefined
    surface.current?.remove()
    surface.current = undefined
  }, [enabled, quality, view?.antialias, resolution])
  useLayoutEffect(() => {
    const node = holder.current
    if (!node || !enabled || !prepared) return
    const fallback = () => setFailed(true)
    try {
      if (table.current) table.current.show(prepared.finish, current)
      else {
        const canvas = document.createElement('canvas')
        surface.current = canvas
        node.appendChild(canvas)
        table.current = prepared.attach(canvas, quality, current, fallback, prepared.finish)
        if (!table.current) fallback()
      }
    } catch {
      fallback()
    }
    const timeout = window.setTimeout(() => {
      if (!node.parentElement?.hasAttribute('data-star-table')) fallback()
    }, 5000)
    return () => window.clearTimeout(timeout)
  }, [enabled, quality, prepared, view?.antialias, resolution])
  useEffect(() => {
    if (view) table.current?.update(view)
  }, [view])
  return enabled ? <div ref={holder} data-finish={displayedTheme} className="star-table" aria-hidden="true">
    {(['home', 'away'] as const).map(side =>
      <TableGuardian theme={displayedTheme} key={side} side={side} critical={players.some(p =>
        allies.includes(p.id) === (side === 'home') && p.health > 0 && p.health <= p.maxHealth / 4
      )} />
    )}
  </div> : null
}

import { useLayoutEffect, useRef, useState } from 'react'

export type TimerMode = 'local' | 'network'
type PagePause = 'hidden' | 'unfocused' | 'never'
export type TurnTimes = Record<'first' | 'early' | 'later', number>
export const defaultTurnTimes: Readonly<TurnTimes> = { first: 15, early: 30, later: 60 }
// Keep the previous developer setting as the common value for local play and publishing.
const storageKey = 'dimension-summon.turn-times.network'
export const validSeconds = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 600

export function readTurnTimes() {
  const result = { ...defaultTurnTimes }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    for (const phase of Object.keys(result) as (keyof TurnTimes)[]) {
      if (validSeconds(saved?.[phase])) result[phase] = saved[phase]
    }
  } catch { /* The default time limits are always available. */ }
  return result
}

export function writeTurnTimes(times: TurnTimes) {
  localStorage.setItem(storageKey, JSON.stringify(times))
}

export function timeForTurn(times: TurnTimes, turn: number) {
  return turn <= 1 ? times.first : turn <= 4 ? times.early : times.later
}

export function rewindTurnTime(recordedMs: number | undefined, firstTurnMs: number, turnLimitMs: number) {
  return recordedMs === undefined ? turnLimitMs : Math.min(turnLimitMs, recordedMs + firstTurnMs)
}

export function useTurnClock(turn: string, limit: number, running: boolean, pauseFor: PagePause, timeout: () => void,
  { minimum = 0, runKey, initialMs }: { minimum?: number; runKey?: number; initialMs?: number } = {}) {
  const full = initialMs ?? limit * 1000
  const clock = useRef({ turn, left: full })
  const remainingMs = useRef(() => clock.current.left)
  const onTimeout = useRef(timeout)
  const [display, setDisplay] = useState(Math.ceil(full / 1000))
  const [pagePaused, setPagePaused] = useState(false)
  useLayoutEffect(() => { onTimeout.current = timeout }, [timeout])
  useLayoutEffect(() => {
    if (clock.current.turn !== turn) clock.current = { turn, left: full }
    clock.current.left = Math.max(clock.current.left, minimum * 1000)
    const pageIsActive = () => pauseFor === 'never' || (!document.hidden && (pauseFor !== 'unfocused' || document.hasFocus()))
    let active = pageIsActive()
    let last = performance.now()
    remainingMs.current = () => Math.max(0, clock.current.left - (running && active ? performance.now() - last : 0))
    const advance = () => {
      const now = performance.now()
      if (running && active) clock.current.left = Math.max(0, clock.current.left - (now - last))
      last = now
    }
    const update = () => {
      advance()
      active = pageIsActive()
      setPagePaused(!active)
      setDisplay(Math.ceil(clock.current.left / 1000))
    }
    update()
    const interval = running ? window.setInterval(() => {
      update()
      if (active && clock.current.left <= 0) {
        window.clearInterval(interval)
        onTimeout.current()
      }
    }, 100) : undefined
    if (pauseFor !== 'never') document.addEventListener('visibilitychange', update)
    if (pauseFor === 'unfocused') {
      window.addEventListener('blur', update)
      window.addEventListener('focus', update)
    }
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', update)
      if (pauseFor === 'unfocused') {
        window.removeEventListener('blur', update)
        window.removeEventListener('focus', update)
      }
      advance()
    }
  }, [turn, full, running, pauseFor, minimum, runKey])
  return { seconds: clock.current.turn === turn ? display : Math.ceil(full / 1000), pagePaused, remainingMs }
}

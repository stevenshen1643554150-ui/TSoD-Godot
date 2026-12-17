import { useEffect, useRef } from 'react'
import { playBattleSound } from './clickSound'

export function useCountdownTick(phase: string, seconds: number | undefined, running: boolean) {
  const lastTick = useRef('')
  useEffect(() => {
    if (!running || seconds === undefined || seconds < 1 || seconds > 10) return
    const tick = `${phase}:${seconds}`
    if (lastTick.current === tick) return
    lastTick.current = tick
    playBattleSound('turn-tick')
  }, [phase, running, seconds])
}

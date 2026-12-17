import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { roundNumber, type GameState } from '../engine/model'
import { t } from './language'
import type { PlayerNames } from './playerSkins'

// Use the displayed frame. Network updates may already be several turns ahead.
// A camera change must not replay the announcement, but an extra turn should.
export function SpectatorTurnNotice({ frame, names }: { frame: GameState; names: PlayerNames }) {
  if (frame.phase !== 'action' || frame.opening) return null
  return <TurnBanner frame={frame} names={names} />
}

function TurnBanner({ frame, names }: { frame: GameState; names: PlayerNames }) {
  // Replacing a descendant here invalidates the board's :has() rules on
  // Chromium. Keep both text nodes and the banner mounted between turns.
  const turn = frame.id + ':' + frame.turn + ':' + frame.active
  const banner = useRef<HTMLDivElement>(null)
  const [dismissed, dismiss] = useState<string>()
  const previous = useRef<string | undefined>(undefined)
  useLayoutEffect(() => {
    // At fast replay speeds a new turn can arrive before the last banner hid.
    const wasShowing = previous.current !== undefined && previous.current !== dismissed
    previous.current = turn
    if (!wasShowing) return
    for (const animation of banner.current?.getAnimations?.() ?? []) {
      if ('animationName' in animation && animation.animationName === 'spectator-turn') animation.currentTime = 0
    }
  }, [turn])
  useEffect(() => {
    dismiss(undefined)
    // Initial table texture uploads can delay the first paint. Start the
    // dismissal clock on a frame, and cancel a pending start on fast replay.
    let timer: number | undefined
    const start = requestAnimationFrame(() => {
      timer = window.setTimeout(() => dismiss(turn), 1600)
    })
    return () => {
      cancelAnimationFrame(start)
      window.clearTimeout(timer)
    }
  }, [turn])
  return <div ref={banner} style={dismissed === turn || frame.pendingChoice ? { display: 'none' } : undefined}
    className="turn-notice spectator-turn-notice" role="status" aria-atomic="true"
    data-team-owner={frame.teamBattle ? frame.active : undefined}>
    <small>{t('第 {round} 轮', { round: roundNumber(frame) })}</small>
    <strong>{t('{player}的回合', { player: names[frame.active] })}</strong>
  </div>
}


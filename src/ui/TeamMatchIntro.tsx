import { Initiative } from './Initiative'
import { Astrolabe } from './themes/Astrolabe'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { displaySkinName } from './displayNames'
import type { PlayerId } from '../engine/events'
import { useLanguage, t } from './language'
import { MatchVersus } from './MatchIntro'
import { PlayerSkinAvatar } from './PlayerSkin'
import type { PlayerNames, PlayerSkins } from './playerSkins'
import { playBattleSound } from './clickSound'
import { TeamMatchLineup, type MatchTeams } from './TeamMatchLineup'

export function TeamMatchIntro({ teams, skins, names, controllers, first, spectating, factor, finish }: {
  teams: MatchTeams
  skins: PlayerSkins
  names?: PlayerNames
  controllers: Record<PlayerId, 'human' | 'ai'>
  first: PlayerId
  spectating: boolean
  factor: number
  finish: () => void
}) {
  useLanguage()
  const [reduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const duration = Math.max(850, Math.round((reduced ? 1150 : 3000) * factor))
  const transition = Math.round(duration * .23)
  const completed = useRef(false)
  const entranceSoundPlayed = useRef(false)
  const finishOnce = useCallback(() => {
    if (completed.current) return
    completed.current = true
    finish()
  }, [finish])

  useEffect(() => {
    const timer = window.setTimeout(finishOnce, duration)
    const sound = window.setTimeout(() => {
      if (completed.current || entranceSoundPlayed.current) return
      entranceSoundPlayed.current = true
      playBattleSound('match-thunder')
    }, Math.round(duration * .1))
    return () => { window.clearTimeout(timer); window.clearTimeout(sound) }
  }, [duration, finishOnce])

  const title = t('已找到对局')
  const timeline = {
    '--queue-arrival-delay': '0ms',
    '--team-intro-duration': duration + 'ms',
    '--queue-blackout-at': duration - transition + 'ms',
  } as CSSProperties
  return createPortal(<div className="queue-match-intro team-match-intro" role="dialog" aria-modal="true"
    aria-labelledby="team-match-intro-title" style={timeline}
    onClick={event => { if (event.target instanceof Element && !event.target.closest('button')) finishOnce() }}
    onKeyDown={event => { if (event.key === 'Escape') finishOnce() }}>
    <div className="queue-match-stage">
        <Astrolabe />
      <header><p>2v2</p><h1 id="team-match-intro-title">{title}</h1></header>
      <TeamMatchLineup teams={teams} center={<MatchVersus />} first={spectating ? first : undefined} fighter={(seat, side, slot) =>
        <div key={seat} className={'queue-match-fighter queue-match-' + side} data-team-slot={slot}>
          <div className="queue-match-portrait"><PlayerSkinAvatar skin={skins[seat]} /></div>
          <div className="queue-match-fighter-details">
            <h3 title={names?.[seat]}>{names?.[seat] ?? displaySkinName(skins[seat])}</h3>
            <p>{t(controllers[seat] === 'human' ? '真人' : 'AI')}</p>
          </div>
        </div>
      } />
      {!spectating && <p className="team-match-first"><Initiative first={teams[0].includes(first)} /></p>}
    </div>
    <button type="button" className="lobby-button quiet animation-skip" autoFocus onClick={finishOnce}>{t('跳过动画')}</button>
  </div>, document.body)
}

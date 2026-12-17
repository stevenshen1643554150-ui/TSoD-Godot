import { Astrolabe, Laurels, coordinates, ornament } from './themes/Astrolabe'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import type { PlayerId } from '../engine/events'
import { playerTitleName, type PlayerTitle } from '../data/playerTitles'
import type { FrameId } from '../data/playerCosmetics'
import type { PlayerNames, PlayerSkins } from './playerSkins'
import { PlayerSkinAvatar } from './PlayerSkin'
import { playBattleSound } from './clickSound'
import { t } from './language'
import { matchOutcome } from './matchResult'
import { teamOf } from '../engine/teamBattle'
import { TeamMatchLineup, type MatchTeams } from './TeamMatchLineup'
import { transitionPage } from './pageMotion'
import './queue-match-intro.css'
import './match-outro.css'

function OutcomeMark({ fallen }: { fallen: boolean }) {
  if (fallen) return <svg className="outro-fracture" viewBox="0 0 100 100" aria-hidden="true">
    <g fill="none" strokeLinejoin="bevel" strokeLinecap="round">
      {['M70 97 64 84 68 79 60 60 70 66 73 60 88 55 96 42',
        'M60 60 58 51 49 46 45 37 37 36 27 16 15 9',
        'M60 60 48 64 40 77 30 77 18 90',
        'M60 60 67 46 64 39 74 28 79 11 86 8',
        'M49 46 39 50 32 48 21 55 5 55 M68 79 79 85 85 83 92 87'].map((d, i) =>
        <g key={i} opacity={i === 0 ? 1 : .68}>
          <path d={d} stroke="#080f21" strokeWidth={i ? 1 : 1.8} />
          <path d={d} transform="translate(-.45 .65)" stroke="#d8efff" strokeWidth={i ? .4 : .75} />
        </g>)}
    </g>
    <path d="M56 59 64 55 62 62 66 67Z M71 72 77 74 73 78Z M47 68 55 65 53 73Z" fill="#dbeaff" opacity=".55" />
  </svg>
  return <svg className="outro-medal" viewBox="-60 -20 120 40" aria-hidden="true">
    {[-1, 1].map(side => <g key={side} transform={'scale(' + side + ' 1)'}>
      <path d="M8 1 57 -11 48 0 16 8 40 6 30 12 9 10Z" fill="#bb7832" stroke="#382117" strokeWidth="2" />
      <path d="M10 0 57 -11 47 -5 14 5Z M15 8 40 6 29 10Z" fill="#fff2b0" />
      <path d="M0 -18 19 0 0 18" fill="#ba782e" stroke="#fff1ac" strokeWidth="1.5" />
    </g>)}
    <path d="M0 -15 15 0 0 15 -15 0Z" fill="#432416" />
    <path d="M0 -14 3 -3 13 0 3 3 0 14 -3 3 -13 0 -3 -3Z" fill="#ffe293" />
    <path d="M0 -14 3 -3 0 0 -13 0 -3 -3Z M0 0 13 0 3 3 0 14Z" fill="#fffcef" />
  </svg>
}

function radialPath(part: 'wide' | 'thin' | 'tip') {
  return ornament(36, i => {
    const length = 176 + (i*83)%210
    const width = i%3 ? 5 : 18
    const p = coordinates(i*Math.PI/18)
    if (part === 'tip') {
      return `M${p(0,length-24)}L${p(4,length-10)} ${p(0,length+13)} ${p(-4,length-10)}Z`
    }
    if ((part === 'wide') !== (width === 18)) return ''
    return `M${p(0,70)}L${p(width,length)} ${p(0,length+56)} ${p(-width,length)}Z`
  })
}
const rays = { wide: radialPath('wide'), thin: radialPath('thin'), tips: radialPath('tip') }

export function MatchOutro({ winner, viewer, names, titles, avatarFrames, skins, teams, factor, finish }: {
  winner: PlayerId | null
  viewer: PlayerId
  names: PlayerNames
  titles?: Partial<Record<PlayerId, PlayerTitle>>
  avatarFrames?: Partial<Record<PlayerId, FrameId>>
  skins: PlayerSkins
  teams?: MatchTeams
  factor: number
  finish: () => void
}) {
  const [reduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const finishRef = useRef(finish)
  const completed = useRef(false)
  useLayoutEffect(() => { finishRef.current = finish }, [finish])
  const finishOnce = useCallback(() => {
    if (completed.current) return
    completed.current = true
    void transitionPage('settle', () => finishRef.current())
  }, [])
  const outcome = matchOutcome(teams && winner && teams[0].includes(winner) ? viewer : winner, viewer)
  const title = t(outcome.title)
  const duration = Math.max(600, Math.round((reduced ? 1150 : winner ? 3600 : 1750) * factor))

  useEffect(() => {
    const end = window.setTimeout(finishOnce, duration)
    const contact = winner && !reduced ? window.setTimeout(() => playBattleSound('impact', 0, undefined, 1), duration * .34) : undefined
    return () => {
      window.clearTimeout(end)
      if (contact !== undefined) window.clearTimeout(contact)
    }
  }, [duration, finishOnce, reduced, winner])

  const fighter = (seat: PlayerId, side: 'self' | 'opponent', fallen: boolean, slot?: number) =>
    <div key={seat} className={'queue-match-fighter match-outro-fighter queue-match-' + side} data-team-slot={slot}>
      <div className="match-outro-anchor">
        <div className="match-outro-frame" data-fallen={fallen || undefined}>
          <div className="queue-match-portrait"><PlayerSkinAvatar skin={skins[seat]} frame={avatarFrames?.[seat]} /></div>
          {winner && !fallen && !reduced && <span className="outro-glint" aria-hidden="true" />}
          {winner && <OutcomeMark fallen={fallen} />}
        </div>
      </div>
      <h2 className="match-outro-name" data-fallen={fallen || undefined}>{names[seat]}</h2>
      {!teams && <small className="match-fighter-title">{t(playerTitleName(titles?.[seat]))}</small>}
    </div>
  const center = <div className="match-outro-center" aria-hidden="true"><span>VS</span></div>
  const opponent = viewer === 'p1' ? 'p2' : 'p1'
  return createPortal(<div className="queue-match-intro match-outro" data-outcome={outcome.kind} data-team-outro={!!teams || undefined}
    style={{ '--outro-duration': duration + 'ms' } as CSSProperties} role="status" aria-label={title}
    onClick={event => { if (event.target instanceof Element && !event.target.closest('button, a')) finishOnce() }}>
    <div className="queue-match-stage match-outro-stage">
      <Astrolabe />
      {winner && !reduced && <svg className="outcome-rays" viewBox="-500 -500 1000 1000" aria-hidden="true">
        <path d={rays.thin} opacity=".13" />
        <path d={rays.wide} opacity=".21" />
        <path d={rays.tips} />
      </svg>}
      <header><Laurels /><h1 className="match-outro-title">{title}</h1>
        {teams && winner && <p className="team-match-winner">{t('{team} 队获胜', { team: teamOf(winner) })}</p>}
      </header>
      {teams ? <TeamMatchLineup teams={teams} center={center} winner={winner}
        fighter={(seat, side, slot) => fighter(seat, side, !!winner && teamOf(seat) !== teamOf(winner), slot)} />
        : <div className="queue-match-duel match-outro-duel">
          {fighter(viewer, 'self', !!winner && winner !== viewer)}
          {fighter(opponent, 'opponent', !!winner && winner !== opponent)}
          {center}
        </div>}
    </div>
    <button type="button" className="lobby-button quiet animation-skip" onClick={finishOnce}>{t('跳过动画')}</button>
  </div>, document.body)
}

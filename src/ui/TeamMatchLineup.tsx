import { Initiative } from './Initiative'
import type { ReactNode } from 'react'
import type { PlayerId } from '../engine/events'
import { teamOf } from '../engine/teamBattle'
import { t } from './language'
import './team-match-presentation.css'

export type MatchTeams = readonly [readonly [PlayerId, PlayerId], readonly [PlayerId, PlayerId]]

export function TeamMatchLineup({ teams, center, winner, first, fighter }: {
  teams: MatchTeams
  center: ReactNode
  winner?: PlayerId | null
  first?: PlayerId
  fighter: (seat: PlayerId, side: 'self' | 'opponent', slot: number) => ReactNode
}) {
  return <div className="team-match-lineup">
    {teams.map((seats, index) => {
      const team = teamOf(seats[0])
      const side = index === 0 ? 'self' : 'opponent'
      const result = winner ? seats.includes(winner) ? 'win' : 'loss' : undefined
      return <section key={team} className={'team-match-side queue-match-' + side} data-team-result={result}
        aria-label={t('{team} 队', { team })}>
        <h2 className="team-match-label">{t('{team} 队', { team })}</h2>
        <div className="team-match-members">{seats.map((seat, slot) => fighter(seat, side, slot))}</div>
        {first && <p className="team-match-first"><Initiative first={seats.includes(first)} /></p>}
      </section>
    })}
    {center}
  </div>
}

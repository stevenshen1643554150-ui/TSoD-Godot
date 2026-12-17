import { useId, type CSSProperties } from 'react'
import { ImpactFragments } from './ImpactFragments'
import './fang-bite.css'

export function FangBite({ at, duration }: { at: { x: number; y: number; size: number }; duration: number }) {
  const id = useId()
  const size = Math.max(100, at.size * 1.65)
  return <div className="fang-bite" data-effect="fang-bite" aria-hidden="true"
    style={{ left: at.x, top: at.y, '--fang-time': duration + 'ms' } as CSSProperties}>
    <svg viewBox="0 0 120 126" width={size}>
      <defs>
        <linearGradient id={id}>
          <stop stopColor="#854762"/><stop offset=".24" stopColor="#f4bca1"/>
          <stop offset=".48" stopColor="#fffdec"/><stop offset=".78" stopColor="#edd5c6"/><stop offset="1" stopColor="#ab6577"/>
        </linearGradient>
        <linearGradient id={id+'root'} x2="0" y2="1">
          <stop stopColor="#2f0b22"/><stop offset=".46" stopColor="#98324b"/>
          <stop offset="1" stopColor="#ff9379"/>
        </linearGradient>
        <radialGradient id={id+'gum'}>
          <stop stopColor="#250f26"/><stop offset=".7" stopColor="#681535"/><stop offset="1" stopColor="#ef4854" stopOpacity="0"/>
        </radialGradient>
      </defs>
      {[false,true].map(lower => <g key={String(lower)} className={lower ? 'fang-lower' : 'fang-upper'}>
        <g transform={lower ? 'translate(60 126) scale(.86 -1) translate(-60 0)' : undefined}>
          <ellipse cx="60" cy="47" rx="56" ry="20" fill={`url(#${id}gum)`}/>
          <path d="M5 56Q9 23 60 28T115 56Q98 31 60 40T5 56" fill={`url(#${id}root)`} opacity=".82"/>
          {[1,-1].map(side => <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
            <path d="M4 50Q11 38 18 42Q16 54 21 65Q9 61 4 50" fill={`url(#${id})`} opacity=".8"/>
            {[0,1,2].map(n => <g key={n} transform={`translate(${32+n*9} ${42-n}) rotate(${n*4-12})`}>
              <path d="M0 0Q5 -3 10 0Q11 10 6 18Q0 14 0 0" fill={`url(#${id})`}/>
              <path d="M1 1L4 3 6 16Q2 12 1 1" fill="#722c50" opacity=".34"/>
            </g>)}
            <path d="M14 45Q23 37 34 41Q26 61 36 81Q15 70 14 45" fill={`url(#${id})`}/>
            <path d="M14 45Q19 40 34 41L32 46Q24 42 15 50Z" fill="#862e49" opacity=".6"/>
            <path d="M32 46Q25 61 36 81Q22 64 32 46" fill="#91445b" opacity=".58"/>
            <path d="M16 48Q20 65 32 76Q19 70 16 48" fill="#ff6470"/>
            <path d="M20 46Q24 43 29 44L23 47Q21 54 25 61Q20 55 20 46" fill="#fffdf3"/>
          </g>)}
        </g>
      </g>)}
    </svg>
    <ImpactFragments kind="fang-bite" size={size} duration={duration} contact={.31}/>
  </div>
}

import { ImpactFragments } from './ImpactFragments'
import { useId, type CSSProperties } from 'react'
import type { DriftStyle } from './visualEffects'
import './drifting-effect.css'

type Point = { x: number; y: number }

export function DriftingEffect({ style, from, at, duration }: { style: DriftStyle; from?: Point; at: Point & { size: number }; duration: number }) {
  const tint = useId()
  const heart = style === 'drift-heart'
  const origin = from ?? { x: at.x - Math.max(75, at.size), y: at.y + 24 }
  const dx = origin.x - at.x
  const dy = origin.y - at.y
  const size = Math.max(32, Math.min(92, at.size * (heart ? .82 : 1.01)))
  return <div className="drifting-effect" data-effect={style} aria-hidden="true" style={{
    left: at.x, top: at.y, '--drift-x': dx + 'px', '--drift-y': dy + 'px',
    '--drift-rise': Math.min(115, 30 + Math.abs(dx) * .17) + 'px',
    '--drift-size': size + 'px', '--sway': (dx > 0 ? 1 : -1) * Math.min(72, Math.hypot(dx, dy) * .17) + 'px',
    '--drift-time': duration + 'ms',
  } as CSSProperties}>
    <ImpactFragments kind={style} size={size} duration={duration} contact={.76}/>
    <span className="drifting-reception" />
    {[1,2,3,4,5].map(i=><span className="drifting-travel drift-tail" key={i}
      style={{animationDelay:duration*i*.021+'ms',scale:1-i*.14, '--tail-opacity': .43-i*.059} as CSSProperties}/>)}

    <div className="drifting-travel">
      <div className="drifting-art">
        <svg viewBox="0 0 84 92" fill="none" aria-hidden="true">
          <defs><linearGradient id={tint} x1="20" y1="16" x2="65" y2="84" gradientUnits="userSpaceOnUse">
            {heart ? <><stop stopColor="#ffe7de" /><stop offset=".47" stopColor="#ff788f" /><stop offset="1" stopColor="#c52660" /></>
              : <><stop stopColor="#f2ffff" /><stop offset=".38" stopColor="#abefef" stopOpacity=".91" />
                <stop offset="1" stopColor="#668dec" stopOpacity=".10" /></>}
          </linearGradient>
          <radialGradient id={tint+'facet'} cx=".26" cy=".2" r=".8">
            <stop stopColor="#ffffff" stopOpacity=".84"/>
            <stop offset=".37" stopColor="#f8dbff" stopOpacity=".08"/>
            <stop offset=".8" stopColor="#a01860" stopOpacity=".18"/>
            <stop offset="1" stopColor="#ffc688" stopOpacity=".72"/>
          </radialGradient></defs>
          {heart ? <>
            <path d="M42 77C35 70 11 56 8 38 3 19 25 10 34 19c4 3 7 9 8 11 2-3 5-9 10-12 13-9 29 1 27 16-2 19-24 36-37 43Z"
              fill={`url(#${tint})`} stroke="#ffe0db" strokeWidth="1.5" />
            <path d="M42 77C35 70 11 56 8 38 3 19 25 10 34 19c4 3 7 9 8 11 2-3 5-9 10-12 13-9 29 1 27 16-2 19-24 36-37 43Z" fill={'url(#'+tint+'facet)'} />
            <path d="M12 38Q13 7 37 25Q29 19 23 43Z" fill="#fff7ec6e"/>
            <path d="M21 56Q48 78 76 35Q73 51 42 74Z" fill="#8d104d61"/>
            <path d="M15 31c2-7 11-11 17-6" stroke="#fff9f3" strokeWidth="3" strokeLinecap="round" />
            <path d="M55 60c8-6 14-13 17-19" stroke="#ffc2ce" strokeWidth="1.4" strokeLinecap="round" />
          </> : <>
            <path d="M41 8c17-2 31 12 30 28-2 17-11 20-9 31 1 7 8 10 10 17-9-5-17-2-26 4 3-10-8-10-13-6-8 7-16 7-23 6 14-10 14-17 8-27-7-11-8-25-3-36C20 15 31 9 41 8Z"
              fill={`url(#${tint})`} stroke="#d7fbffaf" strokeWidth="1.4" />
            <path d="M20 36Q21 14 47 12Q70 21 63 42Q67 65 40 77Q51 64 30 55Z" fill="#e1fffbb3"/>
            <path d="M6 80Q20 64 11 43M56 88Q88 83 72 56" stroke="#88fff9" strokeWidth="2"/>
            <path d="M22 33c3-10 12-17 20-17M19 80c15-7 17-13 13-27m16 26c11-9 7-17 3-22" stroke="#f1ffffb3" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M30 41q5 3 8-1m10 0q4 4 9 0" stroke="#396783b5" strokeWidth="2" strokeLinecap="round" />
          </>}
        </svg>
      </div>
      {Array.from({ length: 7 }, (_, index) => <i className="drifting-mote" key={index} style={{
        '--mote-lane': (index % 2 ? 1 : -1) * (12 + index * 6) + 'px',
        '--mote-fall': (heart ? 17 + index * 4 : -16 - index * 4) + 'px',
        '--mote-delay': duration * (.05 + index * .071) + 'ms',
      } as CSSProperties} />)}
    </div>
  </div>
}

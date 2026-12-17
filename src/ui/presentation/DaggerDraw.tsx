import { useId, type CSSProperties } from 'react'
import { daggerFlightShare } from './visualEffects'
import './dagger-draw.css'

type Point = { x: number; y: number }

export function DaggerDraw({ at, from, duration }: { at: Point & { size: number }; from?: Point; duration: number }) {
  const id = useId()
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const flight = reduced ? 0 : duration * daggerFlightShare
  const source = from ?? { x: at.x - Math.max(75, at.size * 1.21), y: at.y + 38 }
  const dx = source.x - at.x
  const dy = source.y - at.y
  return <div className="dagger-draw" data-effect="dagger-draw" aria-hidden="true" style={{
    left: at.x, top: at.y, '--dagger-time': duration - flight + 'ms', '--dagger-flight': flight + 'ms',
    '--dagger-from-x': dx + 'px', '--dagger-from-y': dy + 'px',
    '--dagger-arc': Math.min(68, 15 + Math.abs(dx) * .15) + 'px',
    '--dagger-size': Math.max(104, Math.min(187, at.size * 1.7)) + 'px',
  } as CSSProperties}>
    <div className="dagger-arrival">
    <span className="dagger-knife-track">
      <svg viewBox="0 0 142 62" className="dagger-knife">
        <defs>
          <linearGradient id={id + '-steel'} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop stopColor="#e9f4f4" /><stop offset=".43" stopColor="#91a8b5" /><stop offset=".51" stopColor="#4a6276" />
            <stop offset=".66" stopColor="#91acbc" /><stop offset="1" stopColor="#d3edf5" />
          </linearGradient>
          <linearGradient id={id + '-gold'} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop stopColor="#ffe7ad" /><stop offset=".55" stopColor="#bd8d50" /><stop offset="1" stopColor="#735237" />
          </linearGradient>
        </defs>
        <path d="M56 22q25-1 48 3l28 6-28 7q-20 3-48 2Z" fill={`url(#${id}-steel)`} stroke="#283b4c" strokeWidth="1.5" />
        <path d="M61 29q25 0 43 2h24m-71 8q28 1 48-2l24-5" fill="none" stroke="#e9fafb" strokeWidth="1" strokeLinecap="round" />
        <path d="M18 26h34v11H18l-5-5Z" fill="#38272b" stroke="#201c26" strokeWidth="1.4" />
        <path d="m22 27-4 9m11-9-4 9m11-9-4 9m11-9-4 9m11-9-4 9" stroke="#a77c62" strokeWidth="1.8" />
        <path d="M51 18q3-3 6 0l1 11-1 16q-3 3-6 0l2-14Z" fill={`url(#${id}-gold)`} stroke="#765533" strokeWidth="1.2" />
        <path d="m12 25 6 1v11l-6 2-3-7Z" fill={`url(#${id}-gold)`} stroke="#735239" strokeWidth="1.1" />
        <g className="dagger-glint">
          <path d="M64 37q38 0 65-6" fill="none" stroke="#fffce8" strokeWidth="2.1" strokeLinecap="round" pathLength="1" />
          <path d="m116 17 2 11 11 3-11 3-2 12-3-12-11-3 11-3Z" fill="#fffdf3" />
        </g>
      </svg>
    </span>
    <span className="dagger-sheath-track">
      <svg viewBox="0 0 142 62" className="dagger-sheath">
        <defs><linearGradient id={id + '-hide'} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop stopColor="#946b54" /><stop offset=".29" stopColor="#644b40" /><stop offset=".68" stopColor="#3b2b30" /><stop offset="1" stopColor="#50403d" />
        </linearGradient></defs>
        <path d="M57 19q34-1 59 4l21 8-20 10q-24 4-60 2Z" fill={`url(#${id}-hide)`} stroke="#281f28" strokeWidth="2" />
        <path d="M63 22q30 0 52 4l15 5-15 7q-22 4-52 2Z" fill="none" stroke="#a67f61" strokeWidth="1.1" strokeDasharray="2 2.4" />
        <path d="M55 19h8v24h-8l-1-3V22Z" fill="#b28a60" stroke="#5d4338" strokeWidth="1.25" />
        <path d="m56 22 3-1v20l-3-1Z" fill="#3c2931" />
        <path d="m122 25 15 6-15 8 3-7Z" fill="#a88363" stroke="#5d4338" strokeWidth="1.25" />
      </svg>
    </span>
    </div>
  </div>
}

import { useId, type CSSProperties } from 'react'
import './signature-effects.css'

const maskShape = 'M56 81 64 51 83 64Q100 58 117 64l19-13 8 30-10 30-17 16-17-7-17 7-17-16Z'
const maskEyes = 'M67 87q16-6 25 8-16 2-25-8Zm66 0q-16-6-25 8 16 2 25-8Z'

function Cunning() {
  return <>
    <g className="vfx-cunning-veil" fill="none">
      <path d="M17 123c35-29 56-23 79-25 35-3 63-16 87-36M24 139c62-8 112-29 148-58M32 107c48-29 102-21 137-42" />
      <path d="M14 101c37 6 47 30 85 31 35 0 62-12 87-36M26 119c44 7 83 24 119 11" />
    </g>
    {[-1, 1].map(side => <g className="vfx-cunning-echo" key={side} style={{ '--echo-side': side } as CSSProperties}
      fill="#191534" stroke={side < 0 ? '#73f1d6' : '#bb8bf8'}>
      <path d={maskShape} strokeWidth="1.6" strokeDasharray={side < 0 ? '7 3' : undefined} />
      <path d={maskEyes} fill={side < 0 ? '#a2ffeb' : '#e7c6ff'} stroke="none" />
    </g>)}
    <g className="vfx-cunning-mask">
      <path d={maskShape} fill="#252041" stroke="#ded1ff" strokeWidth="1.7" />
      <path d="m56 81 23-2 12-12-8-3-19-13Zm88 0-23-2-12-12 8-3 19-13ZM68 103l22 2 10 15-17 7Zm64 0-22 2-10 15 17 7Z" fill="#432d68" />
      <path d="m62 75 5-16 18 11m53 5-5-16-18 11M80 83l20 18 20-18m-28 26 8 4 8-4" fill="none" stroke="#ad88ed" strokeWidth="1.7" />
      <path d={maskEyes} fill="#aeffe7" />
    </g>
    <path className="vfx-cunning-glint" d="M49 104 148 75l-35 14 48-7-54 12-45 16 26-14Z" fill="#d2fff5" />
  </>
}

function Frenzy({ gradient }: { gradient: string }) {
  return <>
    <g className="vfx-frenzy-ring" fill="none" stroke="#ff9861">
      <ellipse cx="100" cy="122" rx="71" ry="34" strokeWidth="2" />
      <ellipse cx="100" cy="122" rx="62" ry="27" opacity=".4" strokeWidth="5" />
      <path d="M35 139 20 145m28 9-7 13m122-26 17 6m-29 9 9 13" strokeWidth="2.8" />
    </g>
    <g className="vfx-frenzy-fire" fill={gradient}>
      <path d="M40 167C9 142 25 113 13 83c16 12 18 20 25 22-17-37 8-62 12-86 14 29 6 58 23 71-3-29 16-45 24-65-1 32-5 61-23 86-15 21-30 29-34 56Z" />
      <path d="M160 167c31-25 15-54 27-84-16 12-18 20-25 22 17-37-8-62-12-86-14 29-6 58-23 71 3-29-16-45-24-65 1 32 5 61 23 86 15 21 30 29 34 56Z" />
      <path d="M22 112c12 26 3 29 22 43 8-27 22-34 32-56-1 30-13 51-32 60-19-3-24-16-22-47Zm156 0c-12 26-3 29-22 43-8-27-22-34-32-56 1 30 13 51 32 60 19-3 24-16 22-47Z"
        fill="#ffe0a1" opacity=".68" />
    </g>
    <path className="vfx-frenzy-eyes" d="m61 79 34 17-12 4-15-5Zm78 0-34 17 12 4 15-5Z" fill="#fff0b4" />
    <g className="vfx-frenzy-sparks" fill="#ffd179">
      <path d="m15 74 1-16 5 12ZM35 54l3-19 5 12Zm41 6 5-23 3 16Zm109 14-1-16-5 12Zm-20-20-3-19-5 12Zm-41 6-5-23-3 16ZM50 176l-8 9 2-11Zm100 0 8 9-2-11Z" />
    </g>
  </>
}

const meteorFragments = [[37, 103, -34, -14], [53, 112, -23, -42], [78, 106, -20, -51],
  [119, 104, 21, -57], [139, 113, 31, -39], [157, 114, 36, -17], [132, 121, 34, 7], [70, 120, -38, 11]]

function Meteor({ gradient }: { gradient: string }) {
  return <>
    <g className="vfx-meteor-body">
      <path d="M87 102C50 65 38 49 7 8c29 13 55 32 81 56L67 34c31 12 49 38 62 66-5 20-32 24-42 2Z" fill="#91362d" opacity=".85" />
      <path d="M88 99C63 80 44 58 31 35c20 6 46 23 56 34L75 48c20 8 40 26 48 50-3 16-22 21-35 1Z" fill={gradient} />
      <path d="M87 89 98 79l18 4 12 13-1 13-14 12-20-4-11-14Z" fill="#391e20" stroke="#ffc879" strokeWidth="2" />
      <path d="m87 89 13 3 13-3 3-6 12 13-12-2-4 12-10-3-9 14-11-14Zm15 14 12 13 13-7" fill="#713b32" stroke="#ff9a5a" strokeWidth="1.6" />
      <path d="M28 36 9 17m49 33L48 37m7 37L36 62m51 3-10-9" stroke="#ffc480" strokeWidth="2" strokeLinecap="round" />
    </g>
    <ellipse className="vfx-meteor-flash" cx="100" cy="109" rx="42" ry="26" fill="#fff3bc" />
    <g className="vfx-meteor-rings" fill="none">
      <ellipse cx="100" cy="110" rx="69" ry="29" stroke="#ffa25e" strokeWidth="7" opacity=".48" />
      <ellipse cx="100" cy="110" rx="64" ry="25" stroke="#ffdd94" strokeWidth="2" />
      <ellipse cx="100" cy="110" rx="46" ry="15" stroke="#ffad65" strokeWidth="2" />
    </g>
    <g className="vfx-meteor-dust" fill="none" stroke="#ac6b69" strokeWidth="7" strokeLinecap="round">
      <path d="M32 115q8-9 18-7m-2 17q12 6 25 4m54 1q14 0 24-5m0-17q10-2 18 7" />
    </g>
    {meteorFragments.map(([x, y, dx, dy], index) => <g key={x} className="vfx-meteor-fragment" style={{
      '--fragment-x': dx + '%', '--fragment-y': dy + '%', '--fragment-turn': index % 2 ? '95deg' : '-80deg',
    } as CSSProperties}>
      <path d={`M${x} ${y}l4-5 5 3-2 6Z`} fill={index % 2 ? '#ffc582' : '#823e36'} stroke="#ff9d5e" strokeWidth="1" />
    </g>)}
  </>
}

export function SignatureEffect({ effect, at, duration, area }: {
  effect: 'cunning' | 'frenzy' | 'meteor'; at: { x: number; y: number; size: number }; duration: number; area?: boolean;
}) {
  const paint = useId()
  const meteor = effect === 'meteor'
  const gradient = 'url(#' + paint + ')'
  return <svg className="signature-vfx" viewBox="0 0 200 200" data-effect={effect} aria-hidden="true"
    style={{ left: at.x, top: at.y, width: at.size * (meteor ? 1.7 : 1.55), '--signature-life': duration + 'ms',
      '--meteor-contact': (area ? .17 : .29) + '' } as CSSProperties}>
    {effect !== 'cunning' && <defs><linearGradient id={paint} x1="0%" x2="70%" y1={meteor ? '0%' : '85%'} y2={meteor ? '100%' : '8%'}>
      <stop offset="0" stopColor={meteor ? '#e55448' : '#fff4c6'} stopOpacity={meteor ? '.35' : '.94'} />
      <stop offset={meteor ? '.55' : '.37'} stopColor={meteor ? '#ff883e' : '#ff7c49'} />
      <stop offset="1" stopColor={meteor ? '#fff0b8' : '#c83b35'} stopOpacity={meteor ? '1' : '.45'} />
    </linearGradient></defs>}
    {effect === 'cunning' ? <Cunning /> : meteor ? <Meteor gradient={gradient} /> : <Frenzy gradient={gradient} />}
  </svg>
}

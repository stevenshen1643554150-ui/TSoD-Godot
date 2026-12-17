import { useId, type CSSProperties } from 'react'
import './element-effects.css'

type Point = { x: number; y: number }
type Element = 'fire' | 'ice' | 'poison' | 'lightning'
export type ElementStyle = Element | 'cloak' | 'taunt'

const arc = 'M0 36 19 27 42 40 63 23 88 35 113 26 136 47 158 32 182 39 203 21 221 45 240 36'

function Stream({ element, from, at, duration }: { element: Element; from: Point; at: Point; duration: number }) {
  const paint = useId()
  const length = Math.hypot(at.x - from.x, at.y - from.y)
  const angle = Math.atan2(at.y - from.y, at.x - from.x)
  const height = element === 'fire' ? 54 : 46
  return <svg className="element-stream" viewBox="0 0 240 72" preserveAspectRatio="none" data-effect={element} aria-hidden="true"
    style={{ left: from.x, top: from.y - height / 2, width: length, height, rotate: angle + 'rad',
      '--element-life': duration + 'ms' } as CSSProperties}>
    <defs>
      {element === 'fire' && <linearGradient id={paint}>
        <stop stopColor="#fff4b9" stopOpacity=".18"/><stop offset=".36" stopColor="#fff7cc"/>
        <stop offset=".74" stopColor="#ff9a3d"/><stop offset="1" stopColor="#ff5430" stopOpacity=".38"/>
      </linearGradient>}
      {element === 'poison' && <radialGradient id={paint}>
        <stop stopColor="#b8ea54" stopOpacity=".75"/><stop offset=".65" stopColor="#78ac2d" stopOpacity=".56"/>
        <stop offset="1" stopColor="#4a761d" stopOpacity="0"/>
      </radialGradient>}
    </defs>
    {element === 'fire' && <g className="element-fire-trail">
      <path d="M0 36c30-12 59-10 97-21 35-10 66 5 83-4l-8 12c28-16 43 6 61 0l-3 9 10 3-11 4 8 12c-33-3-37 14-69 7l8-10c-55 21-73-8-119-6-23 1-35-3-57-6Z"
        fill="#ff6235" opacity=".55"/>
      <path d="M0 36c42-6 57-7 101-15 35-7 48 8 75 5-4 4-6 6-15 8 35-8 57-4 79 1-32 8-65 15-89 11C99 32 64 38 0 36Z" fill={'url(#' + paint + ')'}/>
      <path d="M25 34c44-11 77-3 110-8m18 18 32 4m4-32 33 6m-14 25 22-6" stroke="#ffd198" strokeWidth="2" fill="none"/>
    </g>}
    {element === 'poison' && <g className="element-poison-trail">
      {[[32, 40, 34, 16], [69, 32, 46, 22], [114, 43, 53, 25], [161, 28, 49, 26], [204, 44, 57, 29]].map(([x,y,rx,ry]) =>
        <ellipse key={x} cx={x} cy={y} rx={rx} ry={ry} fill={'url(#' + paint + ')'}/>)}
      <path d="M25 39q23-15 50-3t46-4 54 6 53-7m-104 17q21 10 52 0" fill="none" stroke="#d3f761" strokeOpacity=".53" strokeWidth="2" strokeLinecap="round"/>
      <path d="m77 18 5 5-6 2zm65 29 5 6-6 3zm38-21 6 4-5 4zm40 20 7 3-5 4z" fill="#e9f9a4"/>
    </g>}
    {element === 'ice' && <g className="element-ice-trail">
      <path d="M0 36 205 13l-25 12 60 11-60 13 25 10Z" fill="#72bcf3" opacity=".31"/>
      <path d="m3 37 229 0-40-10 14 9-19 6Z" fill="#e7fcff"/>
      {[[48,29,12], [88,43,15], [111,25,17], [143,49,14], [173,19,22], [197,52,18], [219,27,18]].map(([x,y,size]) =>
        <path key={x} d={`M${x-size} ${y+3} ${x+size} ${y-5} ${x+2} ${y+6}Z`} fill="#98dafd" stroke="#edfaff" strokeWidth="1"/>)}
    </g>}
    {element === 'lightning' && <g className="element-bolt-trail" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={arc} stroke="#635cea" strokeWidth="15" opacity=".49"/>
      <path d={arc} stroke="#a99aff" strokeWidth="7"/>
      <path d={arc} stroke="#fcf5ff" strokeWidth="2.6"/>
      <path d="m42 40 14 15 19-5 15 13m23-37 14-13 17 3 12-13m26 36 14 16 11-4 15 15" stroke="#bfc4ff" strokeWidth="2.3"/>
    </g>}
  </svg>
}

function Fire() {
  return <>
    <g className="element-target-core">
      <path d="M100 144c-37 3-60-22-48-46 7-14 18-17 24-32 8 10 8 20 6 28 14-13 16-38 30-52-5 20 8 29 17 44l8-15c14 16 24 30 17 46-7 16-28 29-54 27Z" fill="#fa6c36" stroke="#ffb45f" strokeWidth="3"/>
      <path d="M103 135c-25 0-38-13-30-24 7 0 11-5 16-13l4 10c12-7 15-19 20-31 3 13 16 25 16 34 0 14-12 24-26 24Z" fill="#fff0ab"/>
    </g>
    <path className="element-target-fragments" d="m62 72-13-16m78 17 13-20m-88 59-19 5m118-7 21 5M81 52l-4-12m38 10 4-14"
      fill="none" stroke="#ffc879" strokeWidth="4" strokeLinecap="round"/>
  </>
}

function Poison({ gradient }: { gradient: string }) {
  return <>
    <g className="element-poison-mist">
      <ellipse cx="95" cy="111" rx="83" ry="41" fill={gradient}/>
      <ellipse cx="122" cy="97" rx="58" ry="39" fill={gradient}/>
      <path d="M29 112q15-24 39-12t36-14 37 15 30-4M32 124q27-13 58 1t73-11" fill="none" stroke="#d0f56b" strokeWidth="2" strokeLinecap="round"/>
    </g>
    <g className="element-target-fragments" fill="#cce86d" stroke="#e4fab0" strokeWidth="1.6">
      <path d="M53 88c-8-9-4-15 2-24 8 11 11 22-2 24Zm23-28c-5-5-3-10 3-19 7 8 7 18-3 19Zm70 28c-7-7-3-14 3-23 7 10 9 22-3 23Zm-15-26c-5-4-4-9 2-17 5 6 7 16-2 17Z"/>
    </g>
  </>
}

function Ice() {
  return <>
    <g className="element-target-core" stroke="#f1fbff" strokeWidth="2" strokeLinejoin="round">
      <path d="M103 147 90 131 99 62l15-25 11 28-9 64Z" fill="#a4e9ff"/>
      <path d="m94 145-24-2-17-33-3-27 27 17Zm23-1 14-25 14-19 25-13-8 27-21 22Z" fill="#6fbaea"/>
      <path d="m107 134 5-72 2-25M57 96l23 35m58-5 28-33m-56 19 12 12" stroke="#def8ff" fill="none"/>
    </g>
    <path className="element-target-fragments" fill="#e2f8ff" d="m38 86-11-15 15 7Zm37-11 7-17 4 21Zm62-21 9-17-5 24Zm25 12 19-8-16 17Zm-3 71 17-1-13 9Zm-111 0-18 4 14-11Z"/>
  </>
}

function Lightning() {
  return <g className="element-target-electric" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d="M101 54 87 79l13 10-9 13 15 11-14 33m-3-65-20 4-8-14-21 6m63 18 17-11 11 9 17-17 12 2m-64 36-20 9-8-7-19 13m62-14 17-2 11 13 20-3"
      stroke="#8580f7" strokeWidth="8" opacity=".58"/>
    <path d="M101 54 87 79l13 10-9 13 15 11-14 33m-3-65-20 4-8-14-21 6m63 18 17-11 11 9 17-17 12 2m-64 36-20 9-8-7-19 13m62-14 17-2 11 13 20-3"
      stroke="#f2ebff" strokeWidth="2.5"/>
  </g>
}

function Cloak({ gradient }: { gradient: string }) {
  return <>
    <g className="element-cloak-fabric">
      <path d="M99 43 119 38q22 7 40 28-10 22-5 48l21 43q-42 17-76-3-38 20-76 1l22-41q5-26-5-48 18-21 40-28Z" fill={gradient} stroke="#dccbff" strokeWidth="3"/>
      <path d="M80 40q5 11 19 16 14-5 20-16m-79 26q22 7 23 36t-15 49m111-85q-22 7-23 36t15 49M99 58q-18 43 0 95" fill="none" stroke="#b3a0ef" strokeWidth="2"/>
      <path d="m99 91 13 15-13 16-13-16Z" fill="#e8deff" stroke="#faf3ff" strokeWidth="1.7"/>
    </g>
    <path className="element-cloak-ring" d="M36 86c12-24 110-29 126 3s-89 54-122 24c-12-11-14-18-4-27Z"
      fill="none" stroke="#d7cbff" strokeWidth="2" strokeDasharray="5 7"/>
  </>
}

function Taunt({ aspect }: { aspect: number }) {
  // Keep the tip outside the central seal, including at maximum compression.
  const angle = Math.atan(aspect) * 180 / Math.PI
  return <>
    <g className="element-taunt-seal" fill="none" stroke="#eacc9b">
      <circle cx="100" cy="100" r="30" strokeWidth="2"/>
      <circle cx="100" cy="100" r="49" strokeDasharray="2 5" strokeWidth="1.5"/>
      <path d="m100 80 20 20-20 20-20-20Z" fill="#663050" stroke="#ffd8c1" strokeWidth="2"/>
      <path d="M86 100q14-14 28 0-14 14-28 0Z" fill="#ffa6a0" stroke="none"/>
    </g>
    {[angle, 180 - angle, 180 + angle, -angle].map(rotation =>
      <g key={rotation} transform={`translate(100 100) rotate(${rotation})`}>
        <g className="element-taunt-pincer">
          <path d="M-89 -6L-65 -6 -69 -14 -40 0 -69 14 -65 6 -89 6 -83 0Z"
            fill="#a84949" stroke="#ffe1a1" strokeWidth="2.2" strokeLinejoin="round"/>
          <path d="M-84 -4H-61L-64 -10 -45 0H-80Z" fill="#ffcc87"/>
          <path d="M-62 2L-48 1 -65 10Z" fill="#ed805a"/>
        </g>
      </g>)}
  </>
}

export function ElementEffect({ effect, at, from, duration, area }: {
  effect: ElementStyle; at: Point & { size: number; width?: number; height?: number }; from?: Point; duration: number; area?: boolean;
}) {
  const id = useId()
  const gradient = 'url(#' + id + ')'
  const width = effect === 'taunt' ? Math.max(58, (at.width || at.size) * 1.38) : at.size * 1.75
  const direction = from && Math.hypot(at.x - from.x, at.y - from.y) > 22
    ? Math.atan2(at.y - from.y, at.x - from.x) : .14
  const source = area || !from || Math.hypot(at.x - from.x, at.y - from.y) <= 22
    ? { x: at.x - Math.cos(direction) * at.size * 1.2, y: at.y - Math.sin(direction) * at.size * 1.2 } : from
  return <>
    {effect !== 'taunt' && effect !== 'cloak' && <Stream at={at} from={source} element={effect} duration={duration}/>}
    <svg className="element-effect" data-effect={effect} viewBox="0 0 200 200" aria-hidden="true"
      style={{ left: at.x, top: at.y, width, '--element-life': duration + 'ms' } as CSSProperties}>
      {effect === 'poison' && <defs><radialGradient id={id}>
        <stop stopColor="#b9e35e" stopOpacity=".8"/><stop offset=".58" stopColor="#6f9f38" stopOpacity=".68"/>
        <stop offset="1" stopColor="#436a28" stopOpacity="0"/>
      </radialGradient></defs>}
      {effect === 'cloak' && <defs><linearGradient id={id} x2="1" y2="1">
        <stop stopColor="#f1dcff" stopOpacity=".74"/><stop offset=".55" stopColor="#7161c8" stopOpacity=".64"/>
        <stop offset="1" stopColor="#47336e" stopOpacity=".22"/>
      </linearGradient></defs>}
      {effect === 'fire' ? <Fire/> : effect === 'poison' ? <Poison gradient={gradient}/> : effect === 'ice' ? <Ice/>
        : effect === 'lightning' ? <Lightning/> : effect === 'cloak' ? <Cloak gradient={gradient}/>
          : <Taunt aspect={Math.min(1.65, Math.max(.72, (at.height || at.size) / (at.width || at.size || 1)))} />}
    </svg>
  </>
}

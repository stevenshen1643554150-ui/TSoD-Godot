import type { CSSProperties } from 'react'
import { CharacterChainLayer } from '../CharacterKeywordLayers'
import './impact-effects.css'

type Point = { x: number; y: number }
export type ImpactStyle = 'tough' | 'heavy' | 'sweep' | 'chain' | 'gold-chain' | 'rune-chain'

function Tough() {
  return <>
    <g className="impact-tough-ward">
      <path d="M100 24 156 49v53c0 30-22 54-56 75-34-21-56-45-56-75V49Z" fill="#70461c45" stroke="#ffda8a" strokeWidth="3"/>
      <path d="M100 39 143 58v44c0 22-16 43-43 61-27-18-43-39-43-61V58Z" fill="#ffbb4828" stroke="#fff1b3" strokeWidth="1.8"/>
      <path d="m46 54 15 12-2 29-14 6m72-70-5 18 21 10m9 51 14 5-4 17-12-4M75 146l-9 10 17 13 8-11" fill="none" stroke="#efa561" strokeWidth="2"/>
      <path d="M100 58v27l-12 13 13 11-3 31m2-55 14-9m-13 33 19 6 4 15" fill="none" stroke="#fff7ce" strokeWidth="2.6"/>
    </g>
    <g className="impact-tough-heart">
      <path d="M100 118c-28-17-31-35-18-40 7-3 13 1 18 8 5-7 11-11 18-8 13 5 10 23-18 40Z" fill="#ffcb69" stroke="#fff7cf" strokeWidth="2"/>
      <path d="M97 88h6v7h7v6h-7v7h-6v-7h-7v-6h7Z" fill="#fffdec"/>
    </g>
    <path className="impact-tough-burst" d="m38 68-17-10m20 61-22 6m42 32-12 15M161 68l17-10m-18 61 21 6m-40 32 12 15M100 28V14"
      fill="none" stroke="#ffe7a2" strokeWidth="4" strokeLinecap="round"/>
  </>
}

function Heavy() {
  return <>
    <g className="impact-heavy-fall">
      <path d="m77 38 13 13 9-44 9 44 15-13-9 42-15 28-15-28Z" fill="#ea622b" opacity=".65"/>
      <path d="m99 26 13 40-13 28-13-28Z" fill="#ffbd68" stroke="#fff2be" strokeWidth="3"/>
      <path d="m63 47 9 19m63-26-9 25M52 77l11 13m85-13-11 13" fill="none" stroke="#ffc286" strokeWidth="4" strokeLinecap="round"/>
    </g>
    <g className="impact-heavy-crack">
      <ellipse cx="100" cy="105" rx="79" ry="27" fill="#d5543055" stroke="#f48a54" strokeWidth="5"/>
      <ellipse cx="100" cy="105" rx="66" ry="20" fill="none" stroke="#ffdf98" strokeWidth="2"/>
      <path d="m14 107 38-4 18 8 29-18 23 15 18-6 47 9m-117 0-12 14-24 5m88-22 14 16 23 3m-60-34 4-13-7-7"
        fill="none" stroke="#ffbf74" strokeWidth="3"/>
    </g>
    <g className="impact-heavy-stars" stroke="#fff0ae" strokeWidth="2" strokeLinejoin="round" fill="#ef9c50">
      <path d="m60 59 4 8 9 2-7 5 1 9-7-4-8 4 2-9-7-5 9-2Zm82-7 4 9 10 1-7 7 2 10-9-5-9 5 2-10-8-7 10-1Zm18 58 3 6 6 1-4 4 1 6-6-3-5 3 1-6-5-4 7-1Z"/>
    </g>
  </>
}

function Sweep({ reverse }: { reverse: boolean }) {
  return <g transform={reverse ? 'translate(200 0) scale(-1 1)' : undefined}>
    <g className="impact-sweep-cut">
      <path d="M-7 140C30 82 109 42 205 59c-48 6-78 21-103 38-42 0-75 18-109 43Z" fill="#3679a7" opacity=".65"/>
      <path d="M-7 138C38 87 111 51 205 59c-74 11-136 36-197 75Z" fill="#82e2f4" opacity=".86"/>
      <path d="M-5 138C55 91 124 66 205 59" fill="none" stroke="#f1fdff" strokeWidth="3"/>
      <path d="M9 151c45-23 93-44 173-58m-47-43 42-6m-37 74 26-8" fill="none" stroke="#abedff" strokeWidth="2" opacity=".68"/>
    </g>
    <path className="impact-sweep-air" d="M22 135c50-22 89-28 154-41m-99 47 80-24m-112-13c44-31 91-48 157-55"
      fill="none" stroke="#a3e8fc" strokeWidth="2" strokeLinecap="round"/>
  </g>
}

function ChainLine({ from, at, distance, duration, gold }: { from: Point; at: Point; distance: number; duration: number; gold: boolean }) {
  const rotation = Math.atan2(at.y - from.y, at.x - from.x)
  const count = Math.max(2, Math.min(32, Math.ceil(distance / 19)))
  return <svg className="impact-chain-line" data-chain-tone={gold ? 'gold' : 'silver'} aria-hidden="true" viewBox={`0 0 ${distance} 34`}
    style={{ left: from.x, top: from.y - 17, width: distance, rotate: rotation + 'rad', '--impact-life': duration + 'ms' } as CSSProperties}>
    <path d={`M0 17H${distance}`} fill="none" stroke={gold ? '#ffcb5c' : '#7be9ff'} strokeWidth="1.6" opacity=".58"/>
    {Array.from({ length: count }, (_, index) => {
      const x = (index + .5) * distance / count
      return <g key={index} transform={`translate(${x} 17) rotate(${index % 2 ? -23 : 23})`}>
        <rect x="-11" y={index % 2 ? -3 : -6} width="22" height={index % 2 ? 6 : 12} rx="3"
          fill="none" stroke={gold ? '#a26321' : '#275473'} strokeWidth="5"/>
        <rect x="-11" y={index % 2 ? -3 : -6} width="22" height={index % 2 ? 6 : 12} rx="3"
          fill="none" stroke={gold ? '#fff1aa' : '#b6eaff'} strokeWidth="2"/>
      </g>
    })}
  </svg>
}

const runeShapes = ['M-4 5l4-9 4 9m-6-4h4', 'M-4-4h8L-4 4h8', 'M0-5v10m-4-6 4-3 4 3', 'M-4 3l4-8 4 8-4 2z']

function RuneRibbon({ from, at, distance, duration }: { from: Point; at: Point; distance: number; duration: number }) {
  const horizontal = distance < 28
  const length = horizontal ? distance + 76 : distance
  const start = horizontal ? { x: at.x - length / 2, y: at.y } : from
  const rotation = horizontal ? 0 : Math.atan2(at.y - from.y, at.x - from.x)
  const count = Math.max(3, Math.min(28, Math.floor(length / 24)))
  return <svg className="impact-chain-line impact-rune-ribbon" aria-hidden="true" viewBox={`0 0 ${length} 34`}
    style={{ left: start.x, top: start.y - 17, width: length, rotate: rotation + 'rad', '--impact-life': duration + 'ms' } as CSSProperties}>
    <path className="impact-rune-glow" d={`M0 17H${length}`} />
    <path className="impact-rune-edges" d={`M0 10H${length}M0 24H${length}`} />
    {Array.from({ length: count }, (_, index) => <path key={index} className="impact-rune-sign"
      d={runeShapes[index % runeShapes.length]} transform={`translate(${(index + .5) * length / count} 17)`}
      style={{ '--rune-delay': index / count * .24 } as CSSProperties} />)}
  </svg>
}

export function ImpactEffect({ effect, at, from, duration }: {
  effect: ImpactStyle; at: Point & { size: number; width?: number }; from?: Point; duration: number;
}) {
  const distance = from ? Math.hypot(at.x - from.x, at.y - from.y) : 0
  if (effect === 'rune-chain') return <RuneRibbon at={at} from={from ?? at} distance={distance} duration={duration} />
  if (effect === 'chain' || effect === 'gold-chain') return <>
    {from && distance > 28 && <ChainLine at={at} from={from} distance={distance} duration={duration} gold={effect === 'gold-chain'} />}
    <span className="impact-chain-wrap" data-chain-tone={effect === 'gold-chain' ? 'gold' : 'silver'} style={{ left: at.x, top: at.y, width: at.width ?? at.size,
      '--impact-life': duration + 'ms' } as CSSProperties}><CharacterChainLayer /></span>
  </>
  return <>
    <svg className="impact-effect" viewBox="0 0 200 200" data-effect={effect} aria-hidden="true" style={{
      left: at.x, top: at.y, width: at.size * (effect === 'sweep' ? 2.05 : 1.65), '--impact-life': duration + 'ms',
    } as CSSProperties}>
      {effect === 'tough' ? <Tough/> : effect === 'heavy' ? <Heavy/> : <Sweep reverse={!!from && from.x > at.x}/>}
    </svg>
  </>
}

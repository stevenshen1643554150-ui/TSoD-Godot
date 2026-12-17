import { memo, useId } from 'react'
import { HalloweenGuardian } from './HalloweenGuardian'
import type { UiThemeId } from '../themes/uiTheme'
import './tableGuardian.css'

import { HeraldicFigure, hasPaintedPair } from './HeraldicFigure'
import { ThemeFigure } from './ThemeFigure'

// Independent SVG surfaces let the compositor move the iris and the ring
// without rerasterizing the steel gradients on every idle frame.
function Lens({ steel, glass }: { steel: string; glass: string }) {
  return <div className="guardian-face">
    <svg viewBox="0 0 180 140">
      <path d="M5 55L31 34H149L175 55V85L149 106H31L5 85Z" fill={steel} stroke="#102435" strokeWidth="4"/>
      <path d="M7 64H173V77H7Z" fill="#091e30"/>
      <path d="M11 70H169" stroke="currentColor" strokeWidth="4" strokeDasharray="9 3"/>
      <circle cx="90" cy="70" r="66" fill={steel} stroke="#172639" strokeWidth="4"/>
      <circle cx="90" cy="70" r="58" fill="#091725" stroke="#30455b" strokeWidth="5"/>
    </svg>
    <svg viewBox="0 0 180 140" className="lens-ring">
      <circle cx="90" cy="70" r="53" fill="none" stroke="currentColor" strokeWidth="4" strokeDasharray="62 6 4 5 4 30"/>
      {Array.from({length:12},(_,i)=><path key={i} d="M80 21L99 21 112 40 95 39Z" transform={'rotate('+i*30+' 90 70)'} fill={steel} stroke="#192834" />)}
    </svg>
    <svg viewBox="0 0 180 140"><circle cx="90" cy="70" r="37" fill="#061325" stroke="#000814" strokeWidth="4"/></svg>
    <svg viewBox="0 0 180 140" className="lens-pupil">
      <circle cx="90" cy="70" r="29" fill={glass}/>
      <circle cx="90" cy="70" r="22" fill="none" stroke="#d4ffff" strokeDasharray="2 3" strokeWidth="4"/>
      <circle cx="90" cy="70" r="14" fill="#020919" stroke="currentColor" strokeWidth="2"/>
      <ellipse cx="81" cy="56" rx="9" ry="5" fill="#fff" opacity=".86" transform="rotate(-32 81 56)"/>
      <circle cx="98" cy="78" r="3" fill="white"/>
    </svg>
    <svg viewBox="0 0 180 140"><path d="M52 32 Q86 5 126 32 Q84 21 52 32" fill="#ecffff" opacity=".48"/></svg>
  </div>
}

export const TableGuardian = memo(function TableGuardian({theme,side,critical}: {
  theme: UiThemeId; side: 'home'|'away'; critical: boolean
}) {
  const id = useId()
  if (theme === 'halloween') return <HalloweenGuardian side={side} critical={critical}/>
  const paint = (key:string) => 'url(#'+id+key+')'
  const base = <>
    <defs>
      <linearGradient id={id+'metal'} x2=".28" y2="1">
        { (['#f4fcff','#819fb3','#334660','#11243c','#7a96a5']).map((color,i)=>
          <stop key={color} offset={i/4} stopColor={color}/>) }
      </linearGradient>
      <radialGradient id={id+'glass'} cx=".6" cy=".35" r=".7">
        <stop stopColor="#fff"/><stop offset=".34" stopColor="currentColor"/><stop offset=".77" stopColor="currentColor" stopOpacity=".7"/><stop offset="1" stopColor="#102235"/>
      </radialGradient>
    </defs>
    <ellipse cx="90" cy="118" rx="68" ry="16" fill="#0b1019" opacity=".29"/>
  </>
  const props = { className:'guardian desk-figure guardian-'+side, 'data-critical':critical || undefined }
  if (hasPaintedPair(theme)) return <div {...props} data-painted-pair="">
    <HeraldicFigure key={theme} theme={theme} home={side === 'home'}/>
  </div>
  if (theme === 'sci-fi') return <div {...props}>
    <svg viewBox="0 0 180 140">{base}</svg>
    <Lens steel={paint('metal')} glass={paint('glass')}/>
  </div>
  return <svg {...props} viewBox="0 0 180 140">
    {base}
    <g className="guardian-face">
      <ThemeFigure theme={theme} home={side==="home"} glass={paint("glass")}/>
      {theme==='paper' && <g stroke="#394a49" strokeWidth="2.5" strokeLinejoin="round">
        <path d="M8 48L170 14 99 126 72 92 45 111 48 71Z" fill="#fffdf3"/>
        <path d="M48 71L170 14 65 81 45 111Z" fill="#9eb4ad"/>
        <path d="M45 111L65 81 84 87Z" fill="#48655f"/>
        <path d="M65 81L170 14 99 126Z" fill="#e1e9e1"/>
        <path d="M37 41L60 53 74 47 54 37ZM86 107L115 84 109 96 92 114Z" fill="currentColor" stroke="none"/>
      </g>}
      {theme==='pixel' && <g shapeRendering="crispEdges">
        <path fill="#122019" d="M20 120V80H30V60H40V50H60V40H80V20H100V40H120V50H140V60H150V80H160V120H140V130H40V120Z"/>
        <path fill="currentColor" d="M30 110V80H40V60H60V50H80V40H100V50H120V60H140V80H150V110H130V120H50V110Z"/>
        <path fill="#134462" opacity=".44" d="M30 90H40V100H60V110H120V100H140V80H150V110H130V120H50V110H30Z"/>
        <path fill="white" d="M50 70H70V60H50ZM40 90H50V80H40Z"/>
        <path fill="#151d2b" d="M80 70H90V90H80ZM120 70H130V90H120ZM90 90H120V100H90Z"/>
        <path fill="#ff8796" d="M60 90H75V98H60ZM130 90H145V98H130Z"/>
      </g>}
    </g>
  </svg>
})

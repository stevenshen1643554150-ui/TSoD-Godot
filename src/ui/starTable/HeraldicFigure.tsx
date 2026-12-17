import { useId } from 'react'
import griffin from './guardian-griffin.webp'
import lion from './guardian-lion.webp'
import dragon from './guardian-dragon.webp'
import tiger from './guardian-tiger.webp'
import onyx from './guardian-onyx.webp'
import ivory from './guardian-ivory.webp'

import type { UiThemeId } from '../themes/uiTheme'
import dolphin from './guardian-dolphin.webp'
import whale from './guardian-whale.webp'
import frost from './guardian-frost.webp'
import berry from './guardian-berry.webp'
import frog from './guardian-frog.webp'
import snail from './guardian-snail.webp'
import sunset from './guardian-sunset.webp'
import twilight from './guardian-twilight.webp'
import aqua from './guardian-aqua.webp'
import neon from './guardian-neon.webp'
import cobalt from './guardian-cobalt.webp'
import pearl from './guardian-pearl.webp'

// Anchors use the original 512px art grid, so highlights stay on the
// painted eyes as the board changes size or the guardian leans.
const figures = {
  'summer-beach': [{ art: dolphin, eyes: [[354, 108]] }, { art: whale, eyes: [[190, 133]] }],
  'winter-snow': [{ art: frost, eyes: [[312, 163], [359, 152]] }, { art: berry, eyes: [[151, 152], [199, 163]] }],
  'rainy-courtyard': [{ art: frog, eyes: [[350, 177]] }, { art: snail, eyes: [[70, 157], [133, 154]] }],
  'modern-city': [{ art: sunset, eyes: [[258, 40]] }, { art: twilight, eyes: [[272, 35]] }],
  cyberpunk: [{ art: aqua, eyes: [[85, 40]] }, { art: neon, eyes: [[429, 40]] }],
  armored: [{ art: cobalt, eyes: [] }, { art: pearl, eyes: [] }],
  'european-classical': [
    { art: griffin, eyes: [[333, 165]] },
    { art: lion, eyes: [[186, 176]] },
  ],
  'chinese-classical': [
    { art: dragon, eyes: [[332, 219]] },
    { art: tiger, eyes: [[185, 202]] },
  ],
  'dark-magic': [
    { art: onyx, eyes: [[283, 254], [405, 260]] },
    { art: ivory, eyes: [[106, 262], [229, 259]] },
  ],
}

export function hasPaintedPair(theme: UiThemeId): theme is keyof typeof figures {
  return Object.hasOwn(figures, theme)
}

// The mount stays on the rail while the visor turns with the helmet.
function HelmetMount({ home }: { home: boolean }) {
  const edge = home ? '#76dce2' : '#ffc16a'
  return <g strokeLinejoin="round">
    <path d="M37 118 52 108H128L143 118V126L127 135H53L37 126Z" fill="#141820" stroke="#10151b" strokeWidth="2"/>
    <path d="M37 118 52 108H128L143 118 126 127H54Z" fill="#737775" stroke="#c3b699" strokeWidth="1.5"/>
    <path d="M43 118 55 111H125L137 118 124 124H56Z" fill="#1c2431"/>
    <path d="M54 128H126V132H54Z" fill="#444953"/>
    <path d="M38 120 52 128V133L38 125ZM142 120 128 128V133L142 125Z" fill="#80684d"/>
    <path d="M56 126H76M104 126H124" stroke={edge} strokeWidth="2"/>
    <path d="M62 118 70 95H110L118 118 108 122H72Z" fill="#252532"/>
    <path d="M63 117 70 98M117 117 110 98" stroke="#807770" strokeWidth="3"/>
  </g>
}

export function HeraldicFigure({ theme, home }: { theme: keyof typeof figures; home: boolean }) {
  const id = useId()
  const { art, eyes } = figures[theme][home ? 0 : 1]
  const city = theme === 'modern-city'
  const skull = theme === 'dark-magic'
  return <>
    <svg viewBox="0 0 180 140" aria-hidden="true">
      <defs>
        <radialGradient id={id + 'shadow'}>
          <stop stopColor="#0d0819" stopOpacity=".62"/>
          <stop offset="1" stopColor="#0d0819" stopOpacity="0"/>
        </radialGradient>
      </defs>
      <ellipse cx="92" cy="127" rx={theme === 'chinese-classical' ? 85 : 65} ry="13" fill={'url(#' + id + 'shadow)'}/>
      {theme === 'armored' && <HelmetMount home={home}/>}
    </svg>
    <div className="guardian-face">
      <svg viewBox={theme === 'armored' ? '-12 16 536 536' : '0 0 512 512'} aria-hidden="true">
        <defs>
          <radialGradient id={id}>
            <stop stopColor="#ffffed"/>
            <stop offset=".35" stopColor={skull ? '#ffaeff' : '#ffe880'}/>
            <stop offset="1" stopColor="currentColor" stopOpacity="0"/>
          </radialGradient>
        </defs>
        <image href={art} width="512" height="512"/>
        {eyes.map(([x, y], i) =>
          <circle key={x} className={skull ? 'soul-fire' : city ? 'sky-light' : 'heraldic-eye'}
            cx={x} cy={y} r={skull ? (home === (i === 0) ? 58 : 35) : city ? 26 : 22} fill={'url(#' + id + ')'}/>
        )}
        <FigureDetails theme={theme} home={home}/>
      </svg>
    </div>
  </>
}

function FigureDetails({ theme, home }: { theme: keyof typeof figures; home: boolean }) {
  // The screens and helmet visors share mirrored contours in the source atlas.
  const mirror = home ? undefined : 'translate(512 0) scale(-1 1)'
  switch (theme) {
    case 'armored':
      return <g transform={mirror}>
        <path className="visor" fill="#ffffdd" d="M214 197L254 174Q341 192 435 236Q429 299 389 359L325 303L232 256Z"/>
        <path className="visor-crack" d="M304 191L347 244 337 267 368 336M347 244L394 248 417 227M347 244L308 247 285 278"
          fill="none" stroke="#fffbe7" strokeWidth="5"/>
        <g className="visor-smoke" fill="#a2a3ae">
          <circle cx="158" cy="73" r="28"/><circle cx="190" cy="47" r="26"/><circle cx="140" cy="20" r="17"/>
        </g>
      </g>
    case 'cyberpunk':
      return <g transform={mirror}>
        <g transform="translate(309 238) rotate(6) scale(1.18 1.32) translate(-312 -226)" fill="none" stroke="currentColor"
          strokeWidth="13" strokeLinejoin="miter" shapeRendering="crispEdges">
          <path className="screen-normal" d={home
            ? 'M236 224V210H250V196H264V210H278V224M346 224V210H360V196H374V210H388V224M290 244V258H332V244'
            : 'M236 191H250V205H264V219H278M388 191H374V205H360V219H346M292 241V255H332V241'}/>
          <path className="screen-strike" d="M242 191L282 214 249 228M374 191L345 214 382 228M282 251V264H353V251"/>
          <path className="screen-hit" d="M244 190L282 228M282 190L244 228M341 190L379 228M379 190L341 228M285 268V253H345V268"/>
          <path className="screen-love" d="M245 207V191H259V202H270V191H284V207L265 229ZM339 207V191H353V202H365V191H379V207L359 229ZM290 250V263H347V250"/>
        </g>
      </g>
    case 'modern-city':
      return <path className="city-windows" stroke="currentColor" strokeWidth="10" strokeDasharray="9 5"
        d={home ? 'M221 126L258 108M221 141L258 123M118 207L159 191M118 222L159 206M376 219L399 227'
          : 'M154 220L181 211M154 238L181 229M381 240L408 231M381 255L408 246M82 304L100 297'}/>
    case 'rainy-courtyard':
      return <path className="leaf-drop" fill="#abf7ff" d="M82 339Q55 380 82 380Q109 380 82 339Z"/>
    case 'summer-beach':
      return <g className="whale-spray" fill="#bbfaff" stroke="#3788b7" strokeWidth="2">
        <path d={home ? 'M52 256Q31 192 14 223Q9 237 52 256M60 221Q88 172 64 169Q45 173 60 221'
          : 'M116 97Q82 35 65 51Q58 67 116 97M121 93Q136 14 153 38Q163 51 121 93'}/>
      </g>
    case 'winter-snow':
      return <path className="scarf-spark" fill="#fff" transform={home ? 'translate(192 268)' : 'translate(319 268)'}
        d="M0 -28L6 -6 25 0 6 6 0 28 -6 6 -25 0 -6 -6Z"/>
    default: return null
  }
}


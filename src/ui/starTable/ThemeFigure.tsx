import type { UiThemeId } from '../themes/uiTheme'

const mirrored = ['translate(0)', 'translate(180) scale(-1 1)']
function Eyes({ y=71, gap=26, x=90 }:{ y?: number; gap?: number; x?: number }) {
  return <g className="figure-eyes">{[-1,1].map(n=><g key={n} transform={'translate('+(x+gap*n)+' '+y+')'}>
    <ellipse rx="6" ry="8" fill="#281d30" stroke="none"/><circle cx="-2" cy="-3" r="2.6" fill="white" stroke="none"/>
  </g>)}</g>
}

export function ThemeFigure({theme,home,glass}:{theme:UiThemeId;home:boolean;glass:string}) {
  switch(theme) {
    case 'cute':
      if (home) return <g stroke="#763c55" strokeWidth="3" strokeLinejoin="round">
        {mirrored.map(t=><g key={t} transform={t}>
          <g className="plush-ear">
            <path fill="#fff9f3" d="M51 64C38 38 41 9 54 7C69 4 77 30 77 58Z"/>
            <path fill="#ffb5c7" stroke="none" d="M59 57C51 39 48 17 55 17S68 39 69 55Z"/>
          </g>
        </g>)}
        <ellipse cx="90" cy="90" rx="50" ry="43" fill="#fffaf5"/>
        <path d="M43 98Q56 123 90 123T137 98Q131 130 90 131T43 98" fill="#f3d9dc" stroke="none"/>
        <Eyes y={88} gap={21}/>
        <g fill="#ffa8ba" stroke="none">
          <ellipse cx="57" cy="102" rx="9" ry="5"/><ellipse cx="123" cy="102" rx="9" ry="5"/>
        </g>
        <path d="M81 103Q85 109 90 100Q95 109 99 103" fill="none" strokeLinecap="round"/>
        <path d="M85 96Q90 93 95 96L90 101Z" fill="#e27891" strokeWidth="2"/>
        <path fill="#ff8bab" d="M122 56Q102 39 104 61Q107 72 123 63Q141 76 143 57Q141 42 122 56Z"/>
        <circle cx="123" cy="60" r="6" fill="#ffdd8e"/>
      </g>
      return <g stroke="#743e4d" strokeWidth="3" strokeLinejoin="round">
        {mirrored.map(t=><g key={t} transform={t}>
          <g className="plush-ear">
            <circle cx="43" cy="38" r="29" fill="#ca855c"/><circle cx="43" cy="38" r="17" fill="#ffcead"/>
          </g>
        </g>)}
        <path d="M29 79Q27 25 90 23Q153 25 151 79Q160 129 90 128Q20 129 29 79Z" fill="#d99b69"/>
        <path d="M33 88Q88 142 147 88Q138 126 90 126Q41 126 33 88" stroke="none" fill="#a24b4c" opacity=".17"/>
        <ellipse cx="90" cy="94" rx="22" ry="18" stroke="none" fill="#ffe5c7"/>
        <Eyes y={76} gap={29}/>
        <path d="M84 87Q90 83 96 87L90 92ZM90 92Q85 104 79 96M90 92Q95 104 101 96" fill="#693a36"/>
        <path d="M43 92H56M124 92H137" stroke="#f1889e" strokeWidth="7" strokeLinecap="round"/>
        <path fill="currentColor" d="M116 22Q84 0 98 38L116 33Q148 56 142 20Z"/><circle cx="117" cy="28" r="8" fill="#ffcb80"/>
      </g>
    case 'christmas':
      return <g stroke="#593336" strokeWidth="3" strokeLinejoin="round">
        {home ? <>
          {mirrored.map(t=><g key={t} transform={t}>
            <path d="M62 65L40 40 39 10M41 38L17 23M47 48L61 24" fill="none" stroke="#80411f" strokeWidth="10" strokeLinecap="round"/>
            <path d="M61 60Q36 38 12 53Q25 80 62 70" fill="#bc7141"/>
          </g>)}
          <ellipse cx="90" cy="80" rx="48" ry="49" fill="#bf7540"/>
          <ellipse cx="90" cy="101" rx="35" ry="25" fill="#ffe4ab"/>
          <circle className="rudolph" cx="90" cy="93" r="16" fill="#fc262e"/>
          <ellipse cx="85" cy="87" rx="6" ry="4" fill="white" stroke="none"/>
        </> : <>
          <path d="M31 51Q45 21 91 23Q157 20 149 83Q167 105 137 110Q125 134 90 134Q61 134 47 110Q15 105 31 51Z" fill="#fffae5"/>
          <ellipse cx="90" cy="72" rx="47" ry="32" fill="#ffbe92"/>
          <path d="M32 44Q84 -28 158 30L165 60 136 41Z" fill="#d13539"/>
          <circle cx="161" cy="57" r="14" fill="#fff"/>
          <rect x="30" y="34" width="116" height="22" rx="10" fill="#fff9ee"/>
          <path d="M90 85Q64 79 46 99Q74 112 90 96Q111 114 136 99Q113 78 90 85" fill="#fff"/>
          <ellipse cx="90" cy="85" rx="12" ry="8" fill="#f07862"/>
        </>}
        <Eyes y={69} gap={22}/>
        <circle cx="90" cy="124" r="10" fill={glass}/>
      </g>
    case 'valentines': {
      const feathers = home?'#fffbef':'#3e2d4d'
      return <g stroke={home?'#ae5267':'#ead1c1'} strokeWidth="3" strokeLinejoin="round">
        <path d="M10 60Q41 81 80 77Q93 77 103 89C93 7 125 -12 153 38L144 51Q114 25 124 72Q152 135 72 127Q25 123 10 60Z" fill={feathers}/>
        <path className="swan-wing" d="M104 99Q91 62 26 24L44 62 20 50 42 84 26 76Q62 129 104 99Z" fill={feathers}/>
        <path d="M144 40L171 61 142 52Z" fill="#fa8054"/>
        <circle cx="136" cy="34" r="4" fill={home?'#452634':'#fff'} stroke="none"/>
        <path d="M76 90C35 62 76 48 76 66C91 41 110 67 76 90Z" fill="currentColor"/>
      </g>
    }
    default: return null
  }
}

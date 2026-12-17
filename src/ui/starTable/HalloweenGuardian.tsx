import shell from './jack-shell.webp'
import collar from './jack-collar.webp'
import { memo, useId } from 'react'

const eyes = {
  idle: 'M35 55 Q46 59 83 68 Q48 93 35 55Z',
  attack: 'M29 42 Q49 62 84 67 Q42 95 29 42Z',
  grin: 'M35 73 Q47 34 79 70 Q52 55 35 73Z',
  hurt: 'M35 44 L79 63 39 80 58 63Z',
  heal: 'M38 61 C31 41 55 40 57 53 C72 32 91 59 57 77Z',
}

export const HalloweenGuardian = memo(function HalloweenGuardian({ side, critical }: {
  side: 'home' | 'away'
  critical: boolean
}) {
  const id = useId()
  const unavailable = (event: React.SyntheticEvent<SVGImageElement>) => {
    event.currentTarget.style.visibility = 'hidden'
  }
  const paint = (key: string) => 'url(#' + id + key + ')'
  const frame = {viewBox: '0 0 180 140', preserveAspectRatio: 'none'}
  return <div className={'guardian jack guardian-' + side} data-critical={critical || undefined}>
    <svg {...frame}>
      <defs>
        <linearGradient id={id+'fire'} x2="0" y2="1">
          <stop stopColor="var(--coal)"/><stop offset=".42" stopColor="var(--flame)"/>
          <stop offset=".85" stopColor="#fffcc9"/><stop offset="1" stopColor="var(--flame)"/>
        </linearGradient>
        <radialGradient id={id+'aura'}>
          <stop stopColor="var(--flame)" stopOpacity=".88"/><stop offset="1" stopColor="var(--coal)" stopOpacity="0"/>
        </radialGradient>
      </defs>
      <ellipse cx="90" cy="89" rx="82" ry="48" fill="#10091e" opacity=".8"/>
    </svg>
    <svg {...frame} className="guardian-aura"><ellipse cx="90" cy="74" rx="121" ry="87" fill={paint('aura')}/></svg>
    <svg {...frame}><image onError={unavailable} href={collar} width="180" height="140" /></svg>
    <div className="guardian-head">
      <svg {...frame}>
        {/* The solid core remains behind the opaque lobes even on a failed or late download. */}
        <path d="M88 36L83 11 92 8 97 36" fill="#613848" />
        <path d="M90 24C122 24 161 31 163 75C162 111 139 118 117 113Q90 139 63 113C40 118 18 111 17 75C19 31 58 24 90 24Z" fill="#ca521c" />
        <image onError={unavailable} href={shell} width="180" height="140" />
      </svg>
      <svg {...frame} className="guardian-eyes" stroke="#43152a" strokeWidth="5" strokeLinejoin="round" fill={paint('fire')} paintOrder="stroke">
        {Object.entries(eyes).map(([mood,d])=><g key={mood} className={'expression '+mood}>
          <path d={d}/><path d={d} transform="translate(180) scale(-1 1)"/>
        </g>)}
      </svg>
      <svg {...frame} className="guardian-face" stroke="#43152a" strokeWidth="5" strokeLinejoin="round" fill={paint('fire')} paintOrder="stroke">
        <path d="M85 79 L90 70 95 79Z" strokeWidth="3"/>
        <path className="guardian-smile" d="M28 74 Q42 87 59 87 L62 94 72 95 73 89 Q93 94 111 88 L112 94 122 90 123 85 Q138 83 152 69 Q145 100 110 110 L108 102 98 104 98 113 Q76 115 58 105 L62 99 53 94 49 99 Q34 89 28 74Z"/>
        <path className="guardian-wince" d="M44 102 L66 84 78 92 90 85 105 93 115 83 137 101 116 97 105 106 88 99 74 105 65 96Z"/>
      </svg>
    </div>
    {[18,153,46,168].map((x,i)=><svg {...frame} className="guardian-spark" key={x} style={{animationDelay:-i*.67+'s'}}>
      <path d={'M'+x+' '+(i%2?48:70)+'l3 7 -3 5 -3 -5Z'} fill="#fff5aa"/>
    </svg>)}
  </div>
})



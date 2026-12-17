// Bake repeated ornaments into compound paths once. Keep each independently
// animated ring in its own group so rotation never rebuilds the geometry.
export function ornament(count: number, draw: (i: number) => string) {
  return Array.from({ length: count }, (_, i) => draw(i)).join('')
}

export function coordinates(angle: number, x = 0, y = 0, scale = 1) {
  const c = Math.cos(angle) * scale
  const s = Math.sin(angle) * scale
  return (u: number, v: number) =>
    (x + u * c - v * s).toFixed(2) + ' ' + (y + u * s + v * c).toFixed(2)
}

const rim = ornament(12, i => {
  const p = coordinates(i*Math.PI/6)
  return `M${p(-50,-215)}Q${p(-38,-206)} ${p(-14,-208)}L${p(0,-220)} ${p(14,-208)}Q${p(38,-206)} ${p(50,-215)}M${p(-5,-230)}L${p(0,-238)} ${p(5,-230)} ${p(0,-224)}ZM${p(0,-184)}m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z`
})
const needles = ornament(12, i => {
  const p = coordinates(i*Math.PI/6)
  return `M${p(0,-216)}L${p(4,-209)} ${p(0,-194)} ${p(-4,-209)}Z`
})
const dust = Array.from({length:4}, (_, group) => ornament(9, j => {
  const i = j*4 + group
  const angle = i*137.5*Math.PI/180
  const radius = 128+i*79%115
  const p = coordinates(angle, -Math.sin(angle)*radius, Math.cos(angle)*radius, group*.23+.32)
  return 'M'+[p(0,-7),p(1,-1),p(5,0),p(1,1),p(0,7),p(-1,1),p(-5,0),p(-1,-1)].join(' ')+'Z'
}))
function leaf(i: number) {
  const t = i/10
  return coordinates(Math.atan2(66-332*t,172-10*t),92+172*t-5*t*t,54+66*t-166*t*t,.56+Math.sin(Math.PI*t)*.52)
}
const leaves = ornament(10, i => {
  const p = leaf(i)
  return `M${p(0,0)}Q${p(-1,-14)} ${p(15,-31)}Q${p(19,-14)} ${p(0,0)}M${p(4,2)}Q${p(14,15)} ${p(36,11)}Q${p(28,1)} ${p(4,2)}`
})
const veins = ornament(10, i => {
  const p = leaf(i)
  return `M${p(1,-4)}L${p(12,-24)}M${p(9,5)}L${p(27,10)}`
})

// Concentric, independently driven rings. No IDs or paint servers shared by
// the loading screen, the prize room and the match portals.
export function Astrolabe() {
  return <svg className="astrolabe" viewBox="-250 -250 500 500" fill="none" stroke="currentColor"
    strokeWidth=".8" aria-hidden="true" focusable="false">
    <g className="orbit-bezel">
      <circle r="232" strokeWidth="3" strokeDasharray=".8 5.274" />
      <circle r="224" /><circle r="221" opacity=".5" />
      <path d={rim} />
      <path d={needles} fill="currentColor" />
    </g>
    <g className="orbit-compass">
      <circle r="174" strokeDasharray="1 3" strokeWidth="4"/><circle r="169" />
      {[0,45,90,135].map(angle => <g key={angle} transform={'rotate('+angle+')'}>
        <path d="M0 -202 119 -119 202 0 119 119 0 202 -119 119 -202 0 -119 -119Z" opacity=".44" />
        <ellipse rx="101" ry="170" opacity=".55" />
      </g>)}
      <circle r="107" /><circle r="104" strokeWidth="2" strokeDasharray="28 6 2 6" />
    </g>
    <g className="orbit-dust" fill="currentColor">
      {dust.map((d,i)=><path key={i} d={d} strokeWidth={.8*(i*.23+.32)} />)}
    </g>
  </svg>
}

const marks: Record<string,string> = {
  dev:'M7 6 1 12 7 18M17 6 23 12 17 18M15 3 9 21',
  casual:'M2 12 8 5 14 12 8 19ZM10 12 16 5 22 12 16 19Z',
  ranked:'M4 20H20M12 17V21M6 4H18V9A6 6 0 0 1 6 9ZM6 6H2Q2 12 7 12M18 6H22Q22 12 17 12',
  arena:'M3 21 9 15M4 13 11 20M7 16 18 3H21V6L10 17M3 3H6L10 8 8 10 3 6ZM14 13 21 20M14 19 20 13',
  challenge:'M12 2 21 6V12Q19 19 12 22Q5 19 3 12V6ZM12 6 14 10 17 11 14 12 12 17 10 12 7 11 10 10Z',
  activity:'M3 6H21V21H3ZM7 3V8M17 3V8M3 11H21M9 16H15M12 13V19',
  lock:'M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7V10M12 14V17',
  next:'M9 5 16 12 9 19',
  tutorial:'M2 5Q8 3 12 7Q16 3 22 5V19Q16 17 12 21Q8 17 2 19ZM12 7V21',
  training:'M9 4A8 8 0 1 0 20 15M12 12 21 3M17 2V7H22M10 9A4 4 0 1 0 15 14',
  publish:'M4 13V20H20V13M12 15V3M6 9 12 3 18 9',
  artCrop:'M2 6H18V22M6 2V18H22M10 14 22 2',
  play:'M3 11 12 2 21 11 12 22Z M10 8 16 11 10 15Z',
  plaza:'M2 20H22M4 17V9L12 3 20 9V17M8 17V13A4 4 0 0 1 16 13V17M2 9H22',
  builder:'M7 17 2 15 6 3 10 5M17 17 22 15 18 3 14 5M8 7H16V21H8ZM12 10 14 14 12 17 10 14Z',
  lottery:'M12 2Q13 11 21 12Q13 13 12 22Q11 13 3 12Q11 11 12 2ZM4 3V7M2 5H6M19 17V21M17 19H21',
  backpack:'M3 10Q3 5 7 5H17Q21 5 21 10V19H3ZM3 11H10M14 11H21M10 10H14V14H10ZM7 5V19M17 5V19',
  replay:'M3 9A9 9 0 1 1 4 16M2 4 3 10 8 9M10 8 16 12 10 16Z',
  settings:'M9 3 15 3 16 6 20 7 22 12 20 17 16 18 15 21H9L8 18 4 17 2 12 4 7 8 6Z M16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12Z',
}

function GateMark({ play }: { play: boolean }) {
  return <svg className="menu-mark gate-mark" aria-hidden="true" viewBox="0 0 64 64" fill="none"
    stroke="currentColor" strokeLinejoin="round" strokeLinecap="round">
    <circle cx="32" cy="32" r="27" strokeOpacity=".36" />
    <path d="M5 25A28 28 0 0 1 25 5M39 5A28 28 0 0 1 59 25M59 39A28 28 0 0 1 39 59M25 59A28 28 0 0 1 5 39" strokeWidth="2"/>
    <path fill="currentColor" d="M32 1l4 4-4 4-4-4ZM32 55l4 4-4 4-4-4ZM1 32l4-4 4 4-4 4ZM55 32l4-4 4 4-4 4Z"/>
    {play ? <>
      <path d="M32 12L49 32 32 52 15 32Z" strokeWidth="1.8"/>
      <path fill="currentColor" stroke="none" d="M28 23L41 32 28 41ZM15 32L32 12 23 32ZM49 32L32 52 41 32Z"/>
      <path d="M15 32H23L32 52M49 32H41L32 12" opacity=".65"/>
    </> : <>
      <path d="M14 27L32 16 50 27ZM17 30H47M19 43H45M15 47H49" strokeWidth="2"/>
      <path d="M21 33V40M28 33V40M36 33V40M43 33V40" strokeWidth="3.3"/>
      <path fill="currentColor" d="M32 20L35 23 32 26 29 23Z"/>
    </>}
  </svg>
}

export function MenuMark({ name }: { name: string }) {
  if (name === 'play' || name === 'plaza') return <GateMark play={name === 'play'} />
  return <svg className="menu-mark" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.55" strokeLinejoin="round" strokeLinecap="round"><path d={marks[name === 'decks' ? 'builder' : name] ?? marks.dev}/></svg>
}

// Decorative relief only. Keep the centre clear of portraits and the title.
export function Laurels() {
  return <svg className="match-laurels" viewBox="-320 -112 640 224" fill="none" stroke="currentColor"
    aria-hidden="true" focusable="false">
    {[-1,1].map(side=><g key={side} transform={'scale('+side+' 1) translate(49 0) scale(.84 1)'}>
      <path d="M92 54 Q178 87 259 -46 M118 68 Q171 81 206 51 M152 64H276l9 -9h23" />
      <path d="M286 55l9 -3 9 3 -9 3Z M196 64l6 -5 6 5 -6 5Z" fill="currentColor"/>
      <path d={leaves} fill="currentColor" />
      <path d={veins} stroke="#382020" opacity=".52"/>
      <path d="M251 -53l8 -13 8 13 -8 13Z M265 -53h26" />
      <circle cx="259" cy="-53" r="3" fill="currentColor"/>
    </g>)}
  </svg>
}

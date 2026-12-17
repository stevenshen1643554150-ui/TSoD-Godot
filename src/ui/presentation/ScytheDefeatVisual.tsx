import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { PlayerSkinAvatar } from '../PlayerSkin'
import './scythe-defeat.css'

// Paint the multi-stop light masks once per appearance. Their transforms
// stay on the compositor and never require a full-screen gradient repaint.
function ReaperLight({ eclipse = false }: { eclipse?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current
    const c = canvas?.getContext('2d', { willReadFrequently: true })
    if (!canvas || !c) return
    const size = canvas.width
    const middle = size / 2
    // The eclipse has a 20% bleed outside the ring for the soft halo.
    const radius = middle * Math.SQRT2 / (eclipse ? 1.2 : 1)
    const g = c.createRadialGradient(middle, middle, 0, middle, middle, radius)
    if (eclipse) {
      g.addColorStop(0, '#080808')
      g.addColorStop(.58, '#080808')
      g.addColorStop(.66, '#333')
      g.addColorStop(.68, '#eee')
      g.addColorStop(.69, '#242424')
      g.addColorStop(.71, '#ffffff38')
      g.addColorStop(.81, '#ffffff00')
    } else {
      g.addColorStop(0, '#050505')
      g.addColorStop(.32, '#090909f5')
      g.addColorStop(.7, '#111111ce')
      g.addColorStop(1, '#070707ac')
    }
    c.fillStyle = g
    c.fillRect(0, 0, size, size)
  }, [eclipse])
  const size = eclipse ? 512 : 160
  return <canvas aria-hidden="true" ref={ref} className={eclipse ? 'reaper-eclipse' : 'reaper-shroud'}
    width={size} height={size} />
}

// Grip and cutting edge in the 320-unit blade illustration.
const pivot = { x: 244, y: 368 }
const contact = { x: 146, y: 74 }
// Coordinates are relative to the portrait centre. The blade and glove
// are rigidly attached to the forearm. Keep angles in sync with the CSS.
const shoulder = [480, -10]
const grip = turn([pivot.x-contact.x, pivot.y-contact.y],[0,0],-62)
function turn([x,y]: number[], [cx,cy]: number[], degrees: number) {
  const rad = degrees * Math.PI / 180
  return [cx+(x-cx)*Math.cos(rad)-(y-cy)*Math.sin(rad), cy+(x-cx)*Math.sin(rad)+(y-cy)*Math.cos(rad)]
}
export function reaperPose(p: number) {
  // -1 is the rear hold, 0 is contact, 1 ends the follow-through.
  const rotation = p < 0 ? -134*p : -66*p
  return { angle:rotation-62, grip:turn(grip,shoulder,rotation), edge:turn([0,0],shoulder,rotation) }
}
const arc = Array.from({length:65},(_,i) => (i ? 'L' : 'M') + reaperPose(i/32-1).edge.join(' ')).join(' ')
const svgUnit = (coordinate: number) => coordinate / 320 * 100 + '%'
const origin = ([x,y]: number[]) => svgUnit(x)+' '+svgUnit(y)
const bladeTranslation = origin([-contact.x,-contact.y])
const cutRise = .12
const cutLow = (50 - cutRise * 50)+'%'
const cutHigh = (50 + cutRise * 50)+'%'
const sparks = [
  [-110, -67], [-148, 14], [-96, 61], [-43, -91], [-28, 105], [45, -107],
  [82, -56], [132, -43], [121, 24], [74, 76], [31, 111], [-91, 28],
]

export function ScytheDefeatVisual({ skin, flipX }: { skin: string; flipX: boolean }) {
  const [low, high] = flipX ? [cutHigh, cutLow] : [cutLow, cutHigh]
  const cut = [`polygon(0 0, ${low} 0, ${high} 100%, 0 100%)`, `polygon(${low} 0, 100% 0, 100% 100%, ${high} 100%)`]
  const cutAngle = Math.atan2(1,cutRise) * (flipX ? -1 : 1)
  return <>
    <ReaperLight />
    <div className="reaper-spirit" aria-hidden="true" data-right={flipX || undefined}>
      <ReaperLight eclipse />
      <div className="reaper-cloak"><i /><i /></div>
    </div>
    <div className="defeat-portrait reaper-portrait">
      <div className="reaper-fragment reaper-fragment-top" style={{ clipPath: cut[0] }}><PlayerSkinAvatar skin={skin} /></div>
      <div className="reaper-fragment reaper-fragment-bottom" style={{ clipPath: cut[1] }}><PlayerSkinAvatar skin={skin} /></div>
    </div>
    <div className="reaper-swing" aria-hidden="true" style={{ transform: `scaleX(${flipX ? -1 : 1})` }}>
      <svg className="reaper-trail" viewBox="0 0 320 320">
        <path className="reaper-mist" d={arc} pathLength="1" />
        <path className="reaper-arc" d={arc} pathLength="1" />
        <path className="reaper-edge" d={arc} pathLength="1" />
      </svg>
      <div className="reaper-upper" style={{transformOrigin:origin(shoulder)}}>
        <svg className="reaper-sleeve" viewBox="0 0 320 320">
          <g transform="translate(305 51) rotate(-19)">
            <path fill="#101016" d="M8 -14 Q74 -26 133 -44 Q180 -53 193 -7 Q198 26 162 44 L174 32 Q118 57 77 30 L92 45 Q53 22 8 15Z"/>
            <path fill="#36363c" d="M16 -14 Q76 -24 137 -43 Q166 -49 179 -27 Q129 -36 84 -13 L113 -14 Q66 -1 16 -3Z"/>
            <path fill="#85858d" d="M21 -14 Q86 -28 131 -42 Q156 -48 169 -38 Q149 -42 125 -34 L78 -21 96 -29Z"/>
            <path fill="#24242a" d="M26 3 Q89 1 159 -21 Q128 1 93 5 Q136 6 172 -3 Q136 22 75 13 L99 24Z"/>
            <path fill="#07070b" d="M18 11 Q100 23 146 16 L123 26 Q172 23 191 1 Q188 30 157 34 L164 27 Q117 46 86 31Z"/>
            <path fill="#505058" d="M28 0 Q73 -1 106 -10 Q76 2 28 0 M73 14 Q134 28 166 10 Q132 34 73 14"/>
            <path fill="#292930" stroke="#babac2" d="M11 -19 L26 -20 Q37 0 24 20 L10 18 Q22 0 11 -19Z"/>
            <path fill="#eee" d="M12 -18 L26 -19 29 -9 24 -14 15 -13Z"/>
          </g>
        </svg>
        <div className="reaper-scythe" style={{translate:bladeTranslation,transformOrigin:origin([contact.x,contact.y]),rotate:"-62deg"}}>
          <i className="reaper-shaft" />
          <i className="reaper-hand" />
          <i className="reaper-jewel" />
        </div>
      </div>
    </div>
    <div className="reaper-soul" aria-hidden="true">
      <svg viewBox="0 0 100 170">
        <path fill="#83838c" d="M50 9 C16 8 24 54 14 74 Q33 66 34 56 C34 95 82 96 41 163 C94 119 51 84 78 61 L90 70 C75 46 87 11 50 9"/>
        <path fill="#cacacf" d="M50 10 C17 10 34 50 19 68 Q35 57 38 43 C33 90 76 90 51 142 C85 83 55 96 70 46 L82 60 C71 33 82 12 50 10"/>
        <path fill="#f3f3f5" d="M32 37 C31 5 71 4 70 37 Q69 51 57 57 Q47 66 54 87 Q38 74 42 56 Q32 50 32 37"/>
        <path fill="#55555d" d="M38 31 C46 26 46 45 40 44 Q36 39 38 31 M57 31 C65 26 65 45 59 44 Q55 39 57 31"/>
        <path fill="#ddd" d="M19 93 Q21 77 29 70 Q23 84 19 93 M80 115 Q77 94 87 84 Q82 97 80 115 M35 132 Q49 113 37 97 Q43 111 35 132"/>
      </svg>
    </div>
    <div className="reaper-impact" aria-hidden="true">
      <i className="reaper-cut" style={{ rotate: `${cutAngle}rad` }} />
      <i className="reaper-halo" />
      {sparks.map(([x, y], index) => <i className="reaper-spark" key={x} style={{
        '--spark-x': x / 160, '--spark-y': y / 160, '--spark-size': (index % 3 + 2) + 'px',
        '--spark-angle': Math.atan2(y, x) + 'rad',
      } as CSSProperties} />)}
    </div>
  </>
}

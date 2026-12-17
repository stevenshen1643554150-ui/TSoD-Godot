import type { CSSProperties } from 'react'
import { PlayerSkinAvatar } from '../PlayerSkin'
import { mordredAngles, mordredTimeline, virgoBeamEnd, virgoHold, virgoImpact } from './defeat'

type Point = { x: number; y: number }
type Finish = { target: Point; skin: string }

const portraitEdges = [[0, 0], [41, 0], [100, 0], [100, 43], [100, 100], [63, 100], [0, 100], [0, 49]]
const embers = Array.from({ length: 30 }, (_, index) => {
  const angle = index * 2.39996
  const reach = .65 + (index % 7) * .23
  return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach, size: 2 + index % 5 }
})
const beamSparks = Array.from({ length: 16 }, (_, index) => {
  const angle = index * 2.39996
  const reach = 58 + index % 5 * 21
  return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach, delay: index * .013 }
})

export const casterScale = 1.14

export function casterLift(rect: Pick<DOMRect, 'top' | 'height'>) {
  const headroom = rect.top - rect.height * (casterScale - 1) / 2 - 4
  return Math.max(0, Math.min(90, headroom, (rect.top + rect.height / 2) * .38))
}

function casterSpotlight(rect: DOMRect) {
  const lift = casterLift(rect)
  const x = rect.left + rect.width / 2
  const y = rect.top + rect.height / 2 - lift * .72
  return {
    '--caster-x': x + 'px', '--caster-y': y + 'px',
    '--caster-rx': rect.width * .92 + 'px',
    '--caster-ry': rect.height * .87 + lift / 2 + 'px',
  } as CSSProperties
}

export function MordredDefeatVisual({ target, viewport, skin, skipRise, caster }: Finish & {
  viewport: { width: number; height: number }; skipRise?: boolean; caster?: DOMRect
}) {
  const { actionShare, cutSpan, cuts, lead, shatter } = mordredTimeline(skipRise)
  const lineWidth = Math.hypot(viewport.width, viewport.height) * 2
  return <div className="defeat-mordred" style={{ '--action-share': actionShare, '--cut-span': cutSpan,
    '--shatter-beat': shatter } as CSSProperties}>
    {/* Keep the board in its original stacking context. The aperture spans
        the raised card and its path back to the slot. */}
    <div className="defeat-mordred-dark" data-spotlight={caster ? true : undefined}
      style={caster && casterSpotlight(caster)} />
    {cuts.map((beat, index) => <div key={beat} className="defeat-mordred-cut"
      style={{ left: target.x, top: target.y, width: lineWidth,
        rotate: mordredAngles[index] + 'deg',
        '--cut-start': beat - lead,
        '--cut-weight': index === cuts.length - 1 ? 1.5 : 1,
      } as CSSProperties}><i /></div>)}
    <div className="defeat-mordred-break">
      <div className="defeat-portrait defeat-mordred-intact"><PlayerSkinAvatar skin={skin} />
        <div className="seven-scars" aria-hidden="true">
          {cuts.map((beat, i) => <i key={beat} style={{
            rotate: mordredAngles[i] + 'deg',
            backgroundPositionY: (100 * i / (cuts.length - 1)) + '%',
            animationDelay: 'calc(var(--finish-time) * ' + beat + ')',
          }} />)}
        </div>
        <i className="seven-flare" aria-hidden="true" />
      </div>
      <div className="defeat-portrait defeat-mordred-shards">
        {portraitEdges.map(([x, y], index) => {
          const [nextX, nextY] = portraitEdges[(index + 1) % portraitEdges.length]
          return <div key={index} style={{
            clipPath: `polygon(53% 47%, ${x}% ${y}%, ${nextX}% ${nextY}%)`,
            '--shard-x': ((x + nextX) / 2 - 53) / 23,
            '--shard-y': ((y + nextY) / 2 - 47) / 23,
            '--shard-angle': (index % 2 ? -1 : 1) * (45 + index * 17) + 'deg',
          } as CSSProperties}><PlayerSkinAvatar skin={skin} /></div>
        })}
      </div>
      <div className="defeat-mordred-sparks">
        {embers.map(({ x, y, size }, index) => <i key={index} style={{
          '--spark-x': x, '--spark-y': y, '--spark-size': size + 'px',
        } as CSSProperties} />)}
      </div>
    </div>
  </div>
}

export function VirgoDefeatVisual({ source, target, skin }: Finish & { source?: Point }) {
  const origin = source && Math.hypot(source.x - target.x, source.y - target.y) > 1 ? source : { x: target.x, y: -50 }
  const dx = target.x - origin.x
  const dy = target.y - origin.y
  return <div className="defeat-virgo" style={{ '--beam-beat': virgoImpact,
    '--beam-hold-beat': virgoHold, '--beam-end-beat': virgoBeamEnd } as CSSProperties}>
    <div className="defeat-virgo-wash" />
    <div className="virgo-astrolabe" aria-hidden="true" />
    <div className="virgo-pillar" />
    <div className="defeat-portrait defeat-virgo-portrait"><PlayerSkinAvatar skin={skin} /></div>
    <div className="defeat-virgo-ray" style={{
      left: origin.x, top: origin.y, width: 'calc(' + Math.hypot(dx, dy) + 'px + var(--portrait-size) * .46)',
      rotate: Math.atan2(dy, dx) + 'rad',
    }}>
      <i className="defeat-virgo-filaments" />
    </div>
    <div className="defeat-virgo-impact"><i /><b /></div>
    <div className="defeat-virgo-embers">
      {beamSparks.map(({ x, y, delay }, index) => <i key={index} style={{
        '--ember-x': x + 'px', '--ember-y': y + 'px', '--ember-delay': delay,
      } as CSSProperties} />)}
    </div>
  </div>
}

import type { CSSProperties, ReactNode } from 'react'
import { ReplacementLandingDust } from './EarthReplacement'
import { MistDensity } from './MistDensity'
import { mistSwapBeat, rappelImpactBeat } from './visualEffects'
import './covered-replacement.css'

type Viewport = { width: number; height: number }
type Target = { x: number; y: number; width: number; height: number }

function MistLayers({ at, viewport, duration }: { at: Target; viewport: Viewport; duration: number }) {
  const bankWidth = Math.min(viewport.width, Math.max(at.width * 2.6, viewport.width * .46))
  const bankHeight = Math.min(viewport.height, Math.max(at.height * 1.65, viewport.height * .42))
  const left = Math.max(0, Math.min(viewport.width - bankWidth, at.x - bankWidth / 2))
  const top = Math.max(0, Math.min(viewport.height - bankHeight, at.y - bankHeight / 2))
  const originX = at.x - at.width / 2
  const originY = at.y - at.height / 2
  return <>
    <span className="replacement-mist-bank" style={{
      left: left - originX, top: top - originY, width: bankWidth, height: bankHeight,
      '--mist-travel': Math.max(viewport.width - left, left + bankWidth) + 'px',
    } as CSSProperties}>
      <MistDensity x={(at.x - left) / bankWidth} y={(at.y - top) / bankHeight}
        halfWidth={at.width / bankWidth / 2} halfHeight={at.height / bankHeight / 2} />
    </span>
    {['front', 'tail'].flatMap(phase => Array.from({ length: 7 }, (_, index) => {
      const front = phase === 'front'
      const width = bankWidth * (.38 + (index * 7 % 9) * .05)
      const spread = (index * 31 % 73 / 100 + .14) * bankHeight
      return <i className="replacement-mist-stream" data-mist-phase={phase} key={phase + index} style={{
        left: viewport.width - originX,
        top: top - originY + spread,
        width,
        '--mist-stream-time': duration * (front ? .48 : .39) + 'ms',
        '--mist-stream-at': duration * ((front ? 0 : .49) + index * .017) + 'ms',
        '--mist-stream-travel': -(viewport.width + width) + 'px',
        '--mist-stream-lift': (index * 17 % 41 - 20) + 'px',
      } as CSSProperties} />
    }))}
  </>
}

export function CoveredReplacement({ animation, at, viewport, duration, outgoing, incoming, player = false }: {
  animation: 'mist' | 'rappel'
  at: Target
  viewport: Viewport
  duration: number
  outgoing?: ReactNode
  incoming?: ReactNode
  player?: boolean
}) {
  const mist = animation === 'mist'
  const beat = mist ? mistSwapBeat : rappelImpactBeat
  const swapAt = duration * beat
  const width = Math.max(50, at.width)
  const anchorY = -Math.max(28, viewport.height * .08)
  const ropePivot = at.y - at.height / 2 - anchorY
  const ropeRetract = Math.min(ropePivot * .29, at.height * .64)
  const style = {
    left: at.x, top: at.y, width: at.width, height: at.height,
    '--replacement-time': duration + 'ms', '--cover-at': swapAt + 'ms',
    '--cover-tail': duration - swapAt + 'ms',
    '--rope-pivot': ropePivot + 'px', '--rope-retract': ropeRetract + 'px',
  } as CSSProperties
  return <div className={'replacement-covered replacement-' + animation} data-effect={'replacement-' + animation}
    data-player={player || undefined} aria-hidden="true" style={style}>
    {outgoing && <span className="covered-card covered-outgoing">{outgoing}</span>}
    {mist ? <>
      {incoming && <span className="covered-card covered-incoming">{incoming}</span>}
      <MistLayers at={at} viewport={viewport} duration={duration} />
    </> : <>
      <div className="replacement-rappel-descent">
        <div className="replacement-rappel-swing">
          <span className="replacement-rappel-rope" />
          <div className="replacement-rappel-lowering">
            <span className="covered-card replacement-rappel-card">{incoming}</span>
          </div>
        </div>
      </div>
      <ReplacementLandingDust width={width} duration={duration} impact={beat} />
    </>}
  </div>
}

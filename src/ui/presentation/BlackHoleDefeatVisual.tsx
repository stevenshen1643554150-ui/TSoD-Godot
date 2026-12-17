import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { PlayerSkinAvatar } from '../PlayerSkin'
import { blackHoleSwallow } from './defeat'
import './black-hole-defeat.css'

type Point = { x: number; y: number }
const pullStarts = .17
const sparks = Array.from({ length: 22 }, (_, index) => ({
  angle: (index * 137.508) % 360 + 'deg',
  radius: 32 + index % 8 * 2.4 + 'cqw',
  delay: index % 9 * .023,
  size: 1 + index % 4 * .65 + 'px',
}))

export function blackHolePortraitFrames(start: Point): Keyframe[] {
  const radius = Math.hypot(start.x, start.y)
  const startingAngle = Math.atan2(start.y, start.x)
  const resting = { transform: `translate(${start.x}px, ${start.y}px)`, opacity: 1 }
  const frames: Keyframe[] = [{ offset: 0, ...resting }, { offset: pullStarts, ...resting }]
  for (let step = 1; step <= 54; step++) {
    const progress = step / 54
    const angle = startingAngle + Math.PI * 2 * (.18 * progress + 1.88 * progress ** 2)
    const distance = radius * (1 - progress) ** .9 * (1 + .72 * Math.sin(Math.PI * progress))
    const x = Math.cos(angle) * distance
    const y = Math.sin(angle) * distance
    const scale = Math.max(.015, (1 - progress) ** .89)
    frames.push({ offset: pullStarts + (blackHoleSwallow - pullStarts) * progress,
      transform: `translate(${x}px, ${y}px) rotate(${305 * progress ** 1.45}deg) scale(${scale})`,
      opacity: (1 - progress * .65) * Math.min(1, (1 - progress) * 5) })
  }
  const swallowed = frames.at(-1)!
  return [...frames, { ...swallowed, offset: 1 }]
}

export function BlackHoleDefeatVisual({ target, portraitSize, viewport, skin, duration }: {
  target: Point; portraitSize: number; viewport: { width: number; height: number }; skin: string; duration: number
}) {
  const portrait = useRef<HTMLDivElement>(null)
  const dx = (target.x < viewport.width / 2 ? -1 : 1) * portraitSize * .54
  const dy = (target.y < viewport.height / 2 ? -1 : 1) * portraitSize * .22
  useLayoutEffect(() => {
    const animation = portrait.current?.animate?.(blackHolePortraitFrames({ x: dx, y: dy }), { duration, fill: 'both' })
    return () => animation?.cancel()
  }, [dx, dy, duration])
  const diameter = Math.min(Math.max(205, portraitSize * 5.2), viewport.width * .76, viewport.height * 1.45)
  return <div className="black-hole-defeat" style={{
    '--hole-x': target.x - dx + 'px', '--hole-y': target.y - dy + 'px', '--hole-size': diameter + 'px',
    '--hole-swallow': blackHoleSwallow,
  } as CSSProperties}>
    <div className="black-hole-dim" />
    <div className="black-hole-position">
      <div className="black-hole-mouth">
        <div className="black-hole-disk" />
        <div className="black-hole-echo" />
        <div className="black-hole-ring" />
        <div className="accretion-plane"><i /><i /><i /></div>
        <div className="black-hole-core" />
        <div className="accretion-plane near"><i /><i /><i /></div>
        <div className="black-hole-grit">{sparks.map(spark =>
          <i key={spark.angle} style={{ '--spark-angle': spark.angle, '--spark-radius': spark.radius,
            '--spark-delay': spark.delay, '--spark-size': spark.size } as CSSProperties} />)}</div>
      </div>
      <div ref={portrait} className="black-hole-portrait">
        <PlayerSkinAvatar skin={skin} />
      </div>
      <div className="black-hole-flash" />
    </div>
  </div>
}

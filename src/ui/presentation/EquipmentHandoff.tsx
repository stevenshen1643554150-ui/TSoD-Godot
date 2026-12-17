import type { CSSProperties } from 'react'
import './equipment-handoff.css'

type Point = { x: number; y: number }

export function EquipmentHandoff({ effect, at, from, duration }: {
  effect: 'sword-handoff' | 'shield-handoff'; at: Point & { size: number }; from?: Point; duration: number;
}) {
  const source = from && Math.hypot(from.x - at.x, from.y - at.y) > 24
    ? from : { x: at.x - Math.max(75, at.size * 1.3), y: at.y + at.size * .18 }
  const dx = source.x - at.x
  const dy = source.y - at.y
  const direction = dx > 0 ? -1 : 1
  const sword = effect === 'sword-handoff'
  return <div className="equipment-handoff" data-effect={effect} aria-hidden="true" style={{
    left: at.x, top: at.y, '--handoff-time': duration + 'ms', '--gear-size': Math.max(80, at.size * 1.22) + 'px',
    '--travel-x': dx + 'px', '--travel-y': dy + 'px', '--overshoot': direction * 9 + 'px',
    '--tilt': direction * (sword ? 26 : 17) + 'deg',
  } as CSSProperties}>
    <span className="handoff-ring" />
    <span className="handoff-travel">
      {sword ? <span className="handoff-metal handoff-sword">
        <span className="handoff-sword-art">
          <i className="handoff-blade" /><i className="handoff-grip" /><i className="handoff-guard" /><i className="handoff-pommel" />
        </span>
      </span> : <span className="handoff-metal handoff-shield">
        <i className="handoff-shield-face" /><i className="handoff-shield-border" /><i className="handoff-shield-boss" />
        {[0, 1, 2, 3].map(index => <i className="handoff-rivet" key={index} />)}
      </span>}
    </span>
  </div>
}

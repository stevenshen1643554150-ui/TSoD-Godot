import type { Unit } from '../engine/model'
import { UnitStats } from './PrintedStat'
import { UnitArt } from './unitArt'

export function DraggedUnitFace({ artId, status, sleep, attack, health }: {
  artId: string; status: Unit['status']; sleep: number; attack: number | string; health: string
}) {
  return <div className="replacement-art-face">
    <div className="unit-drag-print">
      <div className="portrait card-art">
        <UnitArt unitId={artId} surface="board" fallback={<span className="sigil">◇</span>} />
        {status === 'DORMANT' && <span className="unit-sleep-count">{sleep}</span>}
      </div>
      <UnitStats attack={attack} health={health} />
    </div>
  </div>
}


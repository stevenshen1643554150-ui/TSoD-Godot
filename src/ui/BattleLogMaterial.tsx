import deck from './log-icons/deck.png'
import discard from './log-icons/scraps.png'
import exile from './log-icons/exile.png'
import mark from './log-icons/mark.png'
import plugin from './log-icons/plugin.png'
import silence from './log-icons/silence.png'
import stun from './log-icons/stun.png'

const materials = { deck, discard, exile, mark, plugin, silence, stun }
export type BattleLogMaterialName = keyof typeof materials

export function BattleLogMaterial({ name }: { name: BattleLogMaterialName }) {
  return <img className="log-material" data-log-material={name} src={materials[name]} alt="" draggable={false} />
}

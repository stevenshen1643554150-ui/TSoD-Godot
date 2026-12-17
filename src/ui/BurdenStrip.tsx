import { memo } from 'react'
import { preventsPlayBurden, preventsSwapBurden } from '../engine/auras'
import { commands, effectiveBurdenCost, hasFreePlay, isBurdenIncreaseBlocked, type Catalog, type GameState, type Player } from '../engine/model'
import { t, useLanguage } from './language'
import { BattleIcon, type BattleIconName } from './BattleIcon'

const burdenName = { PLAY_CARD: '出牌', ATTACK: '攻击', SWAP: '换位', ENTER: '入场' }
const burdenIcon = {
  PLAY_CARD: 'playCard', ATTACK: 'attack', SWAP: 'swap', ENTER: 'deploy',
} satisfies Record<(typeof commands)[number], BattleIconName>

export const BurdenStrip = memo(function BurdenStrip({ player, state, catalog, name }: { player: Player; state: GameState; catalog: Catalog; name: string }) {
  useLanguage()
  return <section className="burden-strip" aria-label={t('{player}的行动负担', { player: name })}>
    <dl className="burden-list">
      {commands.map(command => {
        const free = command === 'PLAY_CARD' && hasFreePlay(state, player)
        const phantomOnly = command === 'PLAY_CARD' && player.freezePhantomBurdenTurn === state.turn
        const blocked = phantomOnly || free || isBurdenIncreaseBlocked(player, command) ||
          (command === 'PLAY_CARD' && preventsPlayBurden(player, catalog)) ||
          (command === 'SWAP' && preventsSwapBurden(player, catalog))
        const cost = effectiveBurdenCost(state, player, command)
        const label = t('{action} · {cost} 能量', { action: t(burdenName[command]), cost })
        const note = phantomOnly ? t('幻影牌不增加负担') : blocked ? t('不增加负担') : ''
        return <div key={command} className={'burden-item' + (blocked ? ' burden-item-blocked' : '')}
          title={note ? label + ' · ' + note : label}>
          <dt><BattleIcon name={burdenIcon[command]} /><span className="sr-only">{t(burdenName[command])}</span></dt>
          <dd key={cost}>{cost}{note && <span className="sr-only"> · {note}</span>}</dd>
        </div>
      })}
    </dl>
  </section>
})

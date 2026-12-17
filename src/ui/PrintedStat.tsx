import { memo } from 'react'
import { BattleIcon } from './BattleIcon'
import { t, useLanguage } from './language'

export const UnitStats = memo(function UnitStats({ attack, health, heart }: {
  attack: string | number; health: string; heart?: boolean
}) {
  useLanguage()
  return <div className="stats unit-stat-line" aria-label={t('攻击 {attack}，生命 {health}', { attack, health })}>
    <span title={t('攻击')}><BattleIcon name="attack" /><b>{attack}</b></span>
    <span title={t('生命')}><BattleIcon name={heart ? 'heart' : 'health'} /><b>{health}</b></span>
  </div>
})

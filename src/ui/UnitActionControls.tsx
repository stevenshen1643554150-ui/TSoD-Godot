import type { ReactNode } from 'react'
import { BattleIcon } from './BattleIcon'
import { t } from './language'

export function UnitActionControls({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={'drawer unit-drawer ' + className}
    data-action-ui role="group" aria-label={t('随从操作')}>{children}</div>
}

const marks = { ATTACK: 'attack', ENTER: 'deploy', SWAP: 'swap', ACTIVE_SKILL: 'spark' } as const

export function UnitActionLabel({ action, label, direction }: {
  action: keyof typeof marks
  label: string
  direction?: number
}) {
  if (direction !== undefined) return <span className="swap-arrow" aria-hidden="true">{direction < 0 ? '←' : '→'}</span>
  return <span className="unit-action-label"><BattleIcon name={marks[action]} />{t(label)}</span>
}

export function UnitAttackCount({ used, limit }: { used: number; limit: number }) {
  const title = t('{used}/{limit} 次', { used, limit })
  return <b title={title} aria-label={title}>{used}/{limit}</b>
}

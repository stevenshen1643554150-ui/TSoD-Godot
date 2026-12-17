import { useEffect, useRef, useState } from 'react'
import { consecutiveOperationLimit, type GameState } from '../engine/model'
import type { SeatMap } from '../engine/events'
import { t } from './language'

type Notice = NonNullable<GameState['operationLimitNotice']>

export function OperationLimitNotice({ notice, names }: { notice?: Notice; names: SeatMap<string> }) {
  const lastSeen = useRef(notice?.sequence)
  const [shown, setShown] = useState<Notice>()
  useEffect(() => {
    if (!notice) {
      lastSeen.current = undefined
      setShown(undefined)
      return
    }
    if (notice.sequence === lastSeen.current) return
    lastSeen.current = notice.sequence
    setShown(notice)
  }, [notice])
  useEffect(() => {
    if (!shown) return
    const timer = window.setTimeout(() => setShown(undefined), 1150)
    return () => window.clearTimeout(timer)
  }, [shown])
  if (!shown) return null
  return <div className="operation-limit-notice" key={shown.sequence} role="status">
    {shown.count === consecutiveOperationLimit ? t('已达操作上限，自动结束回合')
      : t('{player} · 连续操作 {count}/{limit}', { player: names[shown.playerId], count: shown.count, limit: consecutiveOperationLimit })}
  </div>
}

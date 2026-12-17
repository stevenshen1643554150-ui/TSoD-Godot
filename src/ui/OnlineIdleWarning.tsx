import { useEffect, useRef, useState } from 'react'
import type { IdleSessionStatus } from '../online/accountData'
import { t } from './language'

export type IdleClock = IdleSessionStatus & { localDeadline: number | null }

export function OnlineIdleWarning({ clock, onDeadline }: { clock?: IdleClock; onDeadline: () => void }) {
  const [seconds, setSeconds] = useState(0)
  const checked = useRef<number>(undefined)
  const { deadline, localDeadline, warningSeconds = 0 } = clock ?? {}
  useEffect(() => {
    if (localDeadline == null || deadline == null) { setSeconds(0); return }
    let timer: number
    function tick() {
      window.clearTimeout(timer)
      const remaining = localDeadline! - Date.now()
      const seconds = Math.ceil(remaining / 1000)
      setSeconds(seconds > 0 && seconds <= warningSeconds ? seconds : 0)
      if (remaining <= 0) {
        if (checked.current !== deadline) {
          checked.current = deadline!
          onDeadline()
        }
        return
      }
      const next = seconds > warningSeconds ? remaining - warningSeconds * 1000 : remaining - (seconds - 1) * 1000
      timer = window.setTimeout(tick, Math.min(60_000, Math.max(10, next)))
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('pageshow', tick)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('pageshow', tick)
    }
  }, [deadline, localDeadline, onDeadline, warningSeconds])
  if (!seconds || localDeadline == null || !warningSeconds) return null
  return <div className="online-idle-warning" role="timer" aria-label={t('闲置退登倒计时')}>
    {t('您已闲置太久，将于{seconds}秒后断开连接', { seconds })}
  </div>
}

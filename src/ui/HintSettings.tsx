import { useState } from 'react'
import { hintsKey, readHints } from './battleHints'
import { t } from './language'
import { setStevenAdvice, useStevenAdvice } from './stevenAdvicePreference'

export function HintSettings({ online = false, quick = false }: { online?: boolean; quick?: boolean }) {
  const [enabled, setEnabled] = useState(readHints)
  const steven = useStevenAdvice()
  const [error, setError] = useState(false)
  return <section className="lobby-panel settings-panel">
    <h2>{t('提示功能')}</h2>
    {!online && !quick && <label className="hint-option"><input type="checkbox" checked={enabled} onChange={event => {
      try {
        localStorage.setItem(hintsKey, String(event.target.checked))
        setEnabled(event.target.checked)
        setError(false)
      } catch { setError(true) }
    }} /><span>{t('在本地对局中显示最优与次选行动，可展开查看理由')}</span></label>}
    <label className="hint-option"><input type="checkbox" checked={steven} onChange={event => {
      try { setStevenAdvice(event.currentTarget.checked); setError(false) }
      catch { setError(true) }
    }} /><span>{t(online ? '在联机 AI 对局中显示史蒂文的详细提示' : '在本地对局中显示史蒂文的详细提示')}</span></label>
    {error && <p role="alert">{t('浏览器未能保存提示设置。')}</p>}
  </section>
}

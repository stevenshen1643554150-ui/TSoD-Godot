import { t } from './language'
import { useState } from 'react'
import type { AccountView } from '../online/accountData'

export function BattleConsoleSettings({ online, enabled, blocked, unlock, toggle, open }: {
  online?: AccountView['battleConsole']; enabled: boolean; blocked?: boolean
  unlock?: (password: string) => Promise<void>; toggle: (enabled: boolean) => void | Promise<void>; open: () => void | Promise<void>
}) {
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function run(action: () => void | Promise<void>) {
    if (pending) return
    setPending(true)
    setError('')
    try { await action() }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法更新对局控制台。') }
    finally { setPending(false) }
  }
  return <section className="lobby-panel" aria-label={t("对局控制台设置")}>
    <h2>{t("对局控制台")}</h2>
    {unlock && !online?.granted ? online?.revoked ? <p>{t("该账号的控制台权限已撤销。")}</p>
      : !online?.configured ? <p>{t("联机服尚未设置控制台密码。")}</p>
      : <form className="deck-buttons" onSubmit={event => {
        event.preventDefault()
        void run(async () => { await unlock(password); setPassword('') })
      }}>
        <label>{t("控制台密码")}<input type="password" value={password} required minLength={8} maxLength={128} autoComplete="off"
          onChange={event => setPassword(event.target.value)} /></label>
        <button className="lobby-button" disabled={pending || !password}>{t("解锁控制台")}</button>
      </form> : <div className="deck-buttons">
        <label><input type="checkbox" checked={enabled} disabled={pending}
          onChange={event => { const checked = event.target.checked; void run(() => toggle(checked)) }} /> {t("启用对局控制台")}</label>
        {enabled && <button type="button" className="lobby-button" disabled={pending || blocked}
          onClick={() => void run(open)}>{t("打开对局控制台")}</button>}
      </div>}
    {error && <p role="alert">{t(error)}</p>}
  </section>
}

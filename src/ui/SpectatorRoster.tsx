import { useRef } from 'react'
import { t } from './language'
import { useDialogBackdrop } from './useDialogBackdrop'

export function SpectatorRoster({ names }: { names: readonly string[] }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const close = () => dialog.current?.close()
  const backdrop = useDialogBackdrop(close)
  return <>
    <button type="button" className="lobby-button quiet spectator-roster-button" aria-haspopup="dialog"
      aria-label={t('观众 {count} 人', { count: names.length })} title={t('观众 {count} 人', { count: names.length })}
      onClick={() => dialog.current?.showModal()}>
      <span className="team-toolbar-label">{t('观众 {count} 人', { count: names.length })}</span><span className="team-toolbar-compact" aria-hidden="true">◉ {names.length}</span>
    </button>
    <dialog ref={dialog} className="lobby-panel spectator-roster" aria-labelledby="spectator-roster-title" {...backdrop}>
      <header className="spectator-roster-heading">
        <h2 id="spectator-roster-title">{t('当前观战的其他玩家')}</h2>
        <button type="button" className="lobby-button quiet" onClick={close}>{t('关闭')}</button>
      </header>
      {names.length ? <ul>{names.map((name, index) => <li key={index}>{name}</li>)}</ul>
        : <p>{t('目前只有你在观战。')}</p>}
    </dialog>
  </>
}

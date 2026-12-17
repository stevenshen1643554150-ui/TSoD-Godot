import { useEffect, useId, useRef, useState } from 'react'
import { t } from './language'
import './online-test-notice.css'

const sections = [
  ['AI 辅助创作', '本作品的程序框架、美术及音乐均借助人工智能技术生成或制作。'],
  ['非商业性删档测试', '测试数据可能随时重置或删除，不保证继承至后续版本。'],
  ['年龄限制', '本游戏包含部分不适宜未成年人接触的内容，仅面向年满18周岁的玩家开放。'],
  ['测试风险', '测试期间可能出现程序错误、数据异常及服务器中断。'],
] as const

type Props = {
  pending?: boolean
  error?: string
} & (
  { onConfirm: (adult: boolean, agreed: boolean) => void; onLeave: () => void; onClose?: never } |
  { onClose: () => void; onConfirm?: never; onLeave?: never }
)

export function OnlineTestNotice({ pending, error, onConfirm, onLeave, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [adult, setAdult] = useState(false)
  const [agreed, setAgreed] = useState(false)

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  return <dialog ref={dialog} className="online-test-notice" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose?.() }}>
    <header className="online-test-notice-heading">
      <p className="online-test-notice-brand">{t('次元召唤')}</p>
      <p className="online-test-notice-subtitle">The Spark of Dimensions</p>
      <p className="online-test-notice-phase">{t('CLOSED ALPHA · 删档测试')}</p>
    </header>
    <h1 id={titleId}>{t('测试须知')}</h1>
    <dl className="online-test-notice-sections">
      {sections.map(([heading, description]) => <div key={heading}>
        <dt>{t(heading)}</dt>
        <dd>{t(description)}</dd>
      </div>)}
    </dl>
    <div className="online-test-notice-age">
      <strong>18+</strong>
      <span>{t('仅限成年人参与')}</span>
    </div>
    {onConfirm ? <form onSubmit={event => {
      event.preventDefault()
      if (!pending && adult && agreed) onConfirm(adult, agreed)
    }}>
      <label><input type="checkbox" required checked={adult} disabled={pending}
        onChange={event => setAdult(event.currentTarget.checked)} />{t('我确认自己已年满18周岁。')}</label>
      <label><input type="checkbox" required checked={agreed} disabled={pending}
        onChange={event => setAgreed(event.currentTarget.checked)} />{t('我已阅读并同意完整测试须知。')}</label>
      {error && <p className="online-error" role="alert">{t(error)}</p>}
      <button className="lobby-button accent" disabled={pending || !adult || !agreed}>{t('确认并进入游戏')}</button>
      <button className="lobby-button quiet" type="button" disabled={pending} onClick={onLeave}>{t('退出登录')}</button>
    </form> : <button className="lobby-button quiet" type="button" onClick={onClose}>{t('关闭')}</button>}
  </dialog>
}

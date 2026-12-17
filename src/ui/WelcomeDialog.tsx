import { t } from "./language"
import { useEffect, useId, useRef, useState } from 'react'
import { nicknameLimit } from '../data/playerProfile'
import { tutorialFirstClearGold } from '../data/tutorialCourse'

export function WelcomeDialog({ step, saveNickname, chooseTutorial }: {
  step: 'nickname' | 'tutorial-choice'
  saveNickname: (nickname: string) => Promise<void>
  chooseTutorial: (start: boolean) => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const [nickname, setNickname] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  async function submit(action: () => Promise<void>) {
    if (pending) return
    setPending(true)
    setError('')
    try { await action() }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法保存，请重试。') }
    finally { setPending(false) }
  }

  return <dialog className="lobby-panel welcome-dialog" ref={dialog} aria-labelledby={title}
    onCancel={event => event.preventDefault()}>
    {step === 'nickname' ? <>
      <h2 id={title}>{t("给自己起个昵称")}</h2>
      <form onSubmit={event => {
        event.preventDefault()
        if (nickname.trim()) void submit(() => saveNickname(nickname.trim()))
      }}>
        <label>{t("昵称")}<input required maxLength={nicknameLimit} value={nickname} onChange={event => setNickname(event.target.value)} /></label>
        <button className="lobby-button accent" disabled={pending || !nickname.trim()}>{t("确认昵称")}</button>
      </form>
    </> : <>
      <h2 id={title}>{t("你会玩次元召唤吗？")}</h2>
      <p className="muted">{t('跟着史蒂文从看懂战场开始，练习随从动作、用牌和关键词，最后打一场自由对局。')}</p>
      <p>{t('首次完成第 5 关可获得 {gold} 金币。', { gold: tutorialFirstClearGold.toLocaleString('en-US') })}</p>
      <div className="welcome-actions">
        <button type="button" className="lobby-button accent" disabled={pending}
          onClick={() => { void submit(() => chooseTutorial(true)) }}>{t("开始新手教学")}</button>
        <button type="button" className="lobby-button quiet" disabled={pending}
          onClick={() => { void submit(() => chooseTutorial(false)) }}>{t("我会玩，进入大厅")}</button>
      </div>
    </>}
    <p className="profile-error" role="alert">{error}</p>
  </dialog>
}

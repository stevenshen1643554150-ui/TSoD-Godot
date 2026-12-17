import { useEffect, useId, useRef, useState } from 'react'
import type { OnlineFriend, OnlinePlayerProfile, OnlinePlayerProfileTarget } from '../data/onlineProtocol'
import { rankName } from '../data/rank'
import { playerTitleName } from '../data/playerTitles'
import type { FrameId } from '../data/playerCosmetics'
import { t } from './language'
import type { RoomTransport } from './OnlineLobby'
import { PlayerSkinAvatar } from './PlayerSkin'
import { useDialogBackdrop } from './useDialogBackdrop'

export function PlayerProfileAvatar({ skin, name, open, frame }: { skin: string; name: string; open?: () => void; frame?: FrameId }) {
  if (!open) return <PlayerSkinAvatar skin={skin} frame={frame} />
  return <button type="button" className="player-profile-avatar" aria-haspopup="dialog"
    aria-label={t('查看 {name} 的个人信息', { name })} onClick={open}>
    <PlayerSkinAvatar skin={skin} frame={frame} />
  </button>
}

export function OnlinePlayerProfileDialog({ target, request, close, resolved }: {
  target: OnlinePlayerProfileTarget; request: RoomTransport; close: () => void; resolved: (username: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const backdrop = useDialogBackdrop(close)
  const title = useId()
  const [profile, setProfile] = useState<OnlinePlayerProfile>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => node?.close()
  }, [])
  useEffect(() => {
    let active = true
    request<OnlinePlayerProfile>({ command: 'player-profile', ...target }).then(result => {
      if (active) setProfile(result)
    }, failure => {
      if (active) setError(failure instanceof Error ? failure.message : '暂时无法查看该玩家的资料。')
    })
    return () => { active = false }
  }, [target, request])

  async function addFriend() {
    if (!profile || pending) return
    const command = profile.relation === 'incoming' ? 'friend-accept' : 'friend-request'
    setPending(true)
    setError('')
    try {
      const friends = await request<OnlineFriend[]>({ command, friend: profile.username })
      setProfile({ ...profile, relation: friends.find(friend => friend.username === profile.username)?.relation ?? null })
      if (command === 'friend-accept') resolved(profile.username)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '好友操作失败。')
    } finally { setPending(false) }
  }

  return <dialog ref={dialog} className="lobby-panel online-player-profile" aria-labelledby={title} {...backdrop}
    onCancel={event => { event.preventDefault(); close() }}>
    <header className="online-friends-heading">
      <h2 id={title}>{t('个人信息')}</h2>
      <button type="button" className="lobby-button quiet" onClick={close}>{t('关闭')}</button>
    </header>
    {!profile && !error && <p role="status">{t('正在读取玩家资料…')}</p>}
    {profile && <>
      <div className="online-player-profile-identity">
        <PlayerSkinAvatar skin={profile.skin} frame={profile.avatarFrame} />
        <div className="online-friend-name">
          <strong data-copyable-player>{profile.name}</strong>
          <small>{t(playerTitleName(profile.title))}</small>
          <small>{t('玩家账号')} <span data-copyable-player>{profile.username}</span></small>
          <small className="online-friend-presence" data-online={profile.online}>{t(profile.online ? '在线' : '离线')}</small>
        </div>
      </div>
      <dl className="online-player-profile-stats">
        <div><dt>{t('排位段位')}</dt><dd>{t(rankName(profile.rank ?? 0))}</dd></div>
        <div><dt>{t('排位胜率')}</dt><dd>{profile.winRate === null ? '—' : (profile.winRate / 100).toFixed(1) + '%'}</dd></div>
      </dl>
      {profile.relation === 'friend' ? <p role="status">{t('已是好友')}</p>
        : profile.relation === 'outgoing' ? <p role="status">{t('申请已发送')}</p>
        : <button type="button" className="lobby-button accent" disabled={pending} onClick={() => void addFriend()}>
          {t(profile.relation === 'incoming' ? '接受好友申请' : '加好友')}
        </button>}
    </>}
    {error && <p className="online-error" role="alert">{t(error)}</p>}
  </dialog>
}

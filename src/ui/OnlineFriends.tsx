import { t } from "./language"
import { useEffect, useRef, useState } from 'react'
import { queueModeName, type OnlineFriend, type OnlineMode } from '../data/onlineProtocol'
import { useGameConfirm } from './GameConfirm'
import { PlayerProfileAvatar } from './OnlinePlayerProfile'
import { useDialogBackdrop } from './useDialogBackdrop'
import type { RoomTransport } from './OnlineLobby'

const modeName: Record<OnlineMode, string> = { ...queueModeName, plaza: '广场', ai: '人机', tutorial: '新手教学', challenge: '挑战' }

export function OnlineFriends({ username, request, watch, close, resolved, openProfile }: {
  username: string; request: RoomTransport; watch: (friend: OnlineFriend) => Promise<void>; close: () => void
  resolved: (username: string) => void
  openProfile: (username: string) => void
}) {
  const [friends, setFriends] = useState<OnlineFriend[]>()
  const [target, setTarget] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const { confirm, confirming } = useGameConfirm()
  const dialog = useRef<HTMLDialogElement>(null)
  const backdrop = useDialogBackdrop(close)
  const polling = useRef(false)
  const mutation = useRef({ running: false, version: 0 })

  useEffect(() => {
    let open = true
    async function read() {
      if (polling.current || mutation.current.running) return
      polling.current = true
      const version = mutation.current.version
      try {
        const next = await request<OnlineFriend[]>({ command: 'friends' })
        if (open && version === mutation.current.version) setFriends(next)
      } catch (failure) {
        if (open && version === mutation.current.version) setError(failure instanceof Error ? failure.message : '无法读取好友列表。')
      } finally { polling.current = false }
    }
    void read()
    const timer = window.setInterval(read, 3200)
    return () => { open = false; window.clearInterval(timer) }
  }, [request])
  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => node?.close()
  }, [])

  async function change(command: 'friend-request' | 'friend-accept' | 'friend-remove', friend: string) {
    if (mutation.current.running) return
    mutation.current = { running: true, version: mutation.current.version + 1 }
    setPending(true)
    setError('')
    try {
      setFriends(await request<OnlineFriend[]>({ command, friend }))
      if (command === 'friend-request') setTarget('')
      else resolved(friend)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '好友操作失败。')
    } finally {
      mutation.current.running = false
      setPending(false)
    }
  }

  async function remove(friend: OnlineFriend) {
    if (friend.relation === 'friend' && !await confirm({
      title: '删除好友？',
      description: t('确定将 {name}（{username}）从好友列表中移除吗？', { name: friend.name, username: friend.username }),
      confirmLabel: '确认删除好友',
    })) return
    await change('friend-remove', friend.username)
  }

  async function spectate(friend: OnlineFriend) {
    setPending(true)
    setError('')
    try { await watch(friend) }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法开始观战。') }
    finally { setPending(false) }
  }

  return <dialog ref={dialog} className="lobby-panel online-friends" aria-labelledby="online-friends-title" {...backdrop}
    onCancel={event => { event.preventDefault(); close() }}>
    <header className="online-friends-heading">
      <div><h2 id="online-friends-title">{t("好友")}</h2><small>{t("我的账号")} <span data-copyable-player>{username}</span></small></div>
      <button type="button" className="lobby-button quiet" onClick={close}>{t("关闭")}</button>
    </header>
    <form className="online-actions" onSubmit={event => { event.preventDefault(); void change('friend-request', target) }}>
      <label>{t("好友账号")}<input value={target} onChange={event => setTarget(event.target.value)} maxLength={24} required autoComplete="off" /></label>
      <button type="submit" className="lobby-button accent" disabled={pending || !target.trim()}>{t("发送申请")}</button>
    </form>
    <div className="online-friend-list">
      {!friends ? <p role="status">{t("正在加载好友…")}</p> : !friends.length ? <p>{t("暂无好友或申请。")}</p>
        : <ul>{[...friends].sort((a, b) => Number(b.relation === 'incoming') - Number(a.relation === 'incoming')).map(friend =>
          <li key={friend.username}><PlayerProfileAvatar skin={friend.skin} name={friend.name} frame={friend.avatarFrame} open={() => openProfile(friend.username)} />
            <div className="online-friend-name">
              <div className="online-friend-heading"><strong data-copyable-player>{friend.name}</strong>
                {friend.relation === 'friend' && <small className="online-friend-presence" data-online={friend.online}>
                  {friend.online ? t('在线') : t('离线')}
                </small>}
              </div>
              <small><span data-copyable-player>{friend.username}</span></small>
              {friend.relation === 'incoming' ? <small>{t("待接受申请")}</small> : friend.relation === 'outgoing' ? <small>{t("申请已发送")}</small>
                : friend.match && <small>{friend.match.opponent ? t('与你对战中') : t('{mode}对战中', { mode: t(modeName[friend.match.mode]) })}</small>}
            </div>
            <div className="online-actions">
              <button type="button" className="lobby-button quiet" aria-haspopup="dialog"
                onClick={() => openProfile(friend.username)}>{t('查看资料')}</button>
              {friend.relation === 'incoming' && <button type="button" className="lobby-button accent" disabled={pending}
                onClick={() => void change('friend-accept', friend.username)}>{t("接受")}</button>}
              {friend.match && <button type="button" className="lobby-button accent" disabled={pending || friend.match.opponent}
                onClick={() => void spectate(friend)}>{t("观战")}</button>}
              <button type="button" className="lobby-button quiet" disabled={pending || confirming} onClick={() => void remove(friend)}>
                {friend.relation === 'friend' ? t('移除') : friend.relation === 'incoming' ? t('拒绝') : t('撤回')}
              </button>
            </div>
          </li>)}</ul>}
    </div>
    {error && <p className="online-error" role="alert">{error}</p>}
  </dialog>
}

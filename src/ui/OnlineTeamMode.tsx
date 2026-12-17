import { Spark } from './themes/Spark'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { type AnimationSpeed } from '../data/animationSpeed'
import type { SavedDeck } from '../data/localDecks'
import { battleCatalog, collectionEntries } from '../data/collection'
import type { TeamLobbyView, TeamMode, TeamRequest, TeamRoomView } from '../data/onlineTeam'
import type { OnlineFriend } from '../data/onlineProtocol'
import type { MatchReplay } from '../data/matchReplay'
import { LocalTeamBattle } from './LocalTeamBattle'
import { ArenaDraftScreen, ArenaSpectatorDraftScreen } from './ArenaDraft'
import { displayCardName } from './cardLanguage'
import { displayBattlePlayerName, displayDeckName } from './displayNames'
import { t, useLanguage } from './language'
import { onlineModeEntries } from './OnlineModeEntry'
import { PlayerSkinAvatar } from './PlayerSkin'
import { useDialogBackdrop } from './useDialogBackdrop'
import { useGameConfirm } from './GameConfirm'
import { TeamQueueDock } from './MatchResumeDock'

const modeLabel = (mode: TeamMode) => t(onlineModeEntries[mode][0])
const showError = (reason: unknown) => reason instanceof Error ? reason.message : String(reason)

function TeamInviteDialog({ friends, sending, error, close, invite }: {
  friends: (signal?: AbortSignal) => Promise<OnlineFriend[]>
  sending: boolean
  error: string
  close: () => void
  invite: (friend: OnlineFriend) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const backdrop = useDialogBackdrop(close)
  const [friendList, setFriendList] = useState<OnlineFriend[]>()
  const [loadError, setLoadError] = useState('')
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  useEffect(() => {
    const abort = new AbortController()
    void friends(abort.signal).then(result => {
      if (!abort.signal.aborted) setFriendList(result.filter(friend => friend.relation === 'friend'))
    }).catch(reason => {
      if (!abort.signal.aborted) setLoadError(showError(reason))
    })
    return () => abort.abort()
  }, [friends])

  return <dialog ref={dialog} className="lobby-panel online-friends team-invite-dialog" aria-labelledby="team-invite-title" {...backdrop}
    onCancel={event => { event.preventDefault(); close() }}>
    <header className="online-friends-heading">
      <h2 id="team-invite-title">{t('邀请好友')}</h2>
      <button type="button" className="lobby-button quiet" onClick={close}>{t('关闭')}</button>
    </header>
    {friendList?.length ? <div className="team-invite-friends">
      {friendList.map(friend => <button key={friend.username} type="button" className="lobby-button" disabled={sending}
        onClick={() => invite(friend)} aria-label={t('邀请 {player}', { player: friend.name })}>
        <PlayerSkinAvatar skin={friend.skin} frame={friend.avatarFrame} />
        <strong>{friend.name}</strong>
        <small>{t(friend.online ? '在线' : '离线')}</small>
      </button>)}
    </div> : !loadError && <p role="status">{t(friendList ? '暂无好友可邀请。' : '正在加载好友…')}</p>}
    {(error || loadError) && <p role="alert" className="online-error">{t(error || loadError)}</p>}
  </dialog>
}

export function OnlineTeamMode({ username, decks, speed, activityOpen, request, friends, initialMode, initialParty, onBack, onExit, onLeave, plaza, returnToPlaza, headerControls, hiddenLogTypes }: {
  username: string
  decks: readonly Pick<SavedDeck, 'id' | 'name' | 'englishName'>[]
  speed: AnimationSpeed
  activityOpen: boolean
  request: <T>(body: TeamRequest, signal?: AbortSignal) => Promise<T>
  friends: (signal?: AbortSignal) => Promise<OnlineFriend[]>
  initialMode?: TeamMode
  initialParty?: TeamLobbyView['party']
  onBack?: (status: TeamLobbyView) => void
  onExit: (status: TeamLobbyView) => void
  onLeave?: (status: TeamLobbyView) => void
  returnToPlaza?: boolean
  headerControls?: ReactNode
  hiddenLogTypes?: Parameters<typeof LocalTeamBattle>[0]['hiddenLogTypes']
  plaza?: { room: string; spectating: boolean }
}) {
  useLanguage()
  const { confirm, confirming } = useGameConfirm()
  const [lobby, setLobby] = useState<TeamLobbyView>({ invitations: [], room: plaza?.room, party: initialParty })
  const [view, setView] = useState<TeamRoomView>()
  const [deckId, setDeckId] = useState(() => decks[0]?.id ?? '')
  const [inviteParty, setInviteParty] = useState<string>()
  const [sentTo, setSentTo] = useState<{ party: string; name: string }>()
  const [aiPartner, setAiPartner] = useState(false)
  const [allowComputer, setAllowComputer] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [checkedStatus, setCheckedStatus] = useState(false)
  const busy = useRef(false)
  const current = useRef<TeamRoomView>(undefined)
  const latest = useRef(lobby)
  const mutation = useRef(0)
  const triedInitialMode = useRef(false)
  const setStatus = useCallback((status: TeamLobbyView) => {
    latest.current = status
    setLobby(status)
    setCheckedStatus(true)
    if (!status.room && current.current) { current.current = undefined; setView(undefined) }
  }, [])
  const readRoom = useCallback((frame: TeamRoomView) => {
    current.current = frame
    setView(frame)
  }, [])
  const perform = useCallback(async (body: TeamRequest) => {
    if (busy.current) return
    busy.current = true
    mutation.current++
    setSending(true)
    try {
      if (body.command === 'team-act' || body.command === 'team-draft') readRoom(await request<TeamRoomView>(body))
      else setStatus(await request<TeamLobbyView>(body))
      setError('')
      return true
    } catch (reason) { setError(showError(reason)) }
    finally { busy.current = false; setSending(false) }
  }, [readRoom, request, setStatus])
  useEffect(() => {
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      if (abort.signal.aborted) return
      if (!busy.current) {
        const version = mutation.current
        try {
          const room = latest.current.room
          if (room) {
            const result = await request<TeamRoomView>({ command: plaza?.spectating ? 'team-watch' : 'team-poll',
              room, revision: current.current?.revision ?? 0 }, abort.signal)
            if (version === mutation.current) readRoom(result)
          } else {
            const result = await request<TeamLobbyView>({ command: 'team-status' }, abort.signal)
            if (version === mutation.current) setStatus(result)
          }
        } catch (reason) { if (!abort.signal.aborted && version === mutation.current) setError(showError(reason)) }
      }
      if (!abort.signal.aborted) timer = setTimeout(poll, latest.current.room ? 450 : 1200)
    }
    void poll()
    return () => { abort.abort(); clearTimeout(timer) }
  }, [readRoom, request, setStatus, plaza])

  const modeOpen = initialMode !== 'activity' || activityOpen
  useEffect(() => {
    if (!initialMode || !checkedStatus || !modeOpen || triedInitialMode.current || plaza) return
    triedInitialMode.current = true
    if (!latest.current.party && !latest.current.room) void perform({ command: 'team-create', mode: initialMode })
  }, [checkedStatus, initialMode, modeOpen, perform, plaza])

  async function leaveRoom() {
    if (latest.current.party?.joinedAt !== undefined) return
    if (await perform({ command: 'team-leave' })) (onLeave ?? onExit)(latest.current)
  }

  async function back() {
    if (!latest.current.party) return (onBack ?? onExit)(latest.current)
    if (busy.current || confirming) return
    if (latest.current.party.joinedAt !== undefined) return (onLeave ?? onExit)(latest.current)
    const leave = await confirm({ title: '离开房间？', description: '保留房间后，可从右上角返回。',
      confirmLabel: '离开房间', cancelLabel: '保留房间' })
    if (leave && latest.current.party) await leaveRoom()
    else (onLeave ?? onExit)(latest.current)
  }

  const room = lobby.room
  if (room && view?.game) return <LocalTeamBattle key={room} catalog={battleCatalog} speed={speed}
    headerControls={headerControls} hiddenLogTypes={hiddenLogTypes}
    remote={{ view: { ...view, game: view.game }, sending, error,
      send: action => void perform({ command: 'team-act', room, revision: view.revision, action }),
      downloadReplay: () => request<MatchReplay>({ command: plaza?.spectating ? 'team-watch-replay' : 'team-replay', room }) }}
    onExit={() => {
      if (view.game?.phase === 'ended' && !plaza?.spectating) {
        void perform({ command: 'team-result', room }).then(done => { if (done) onExit(latest.current) })
      } else onExit(latest.current)
    }} />

  const draft = view?.draft
  const header = <header className="lobby-top">
    <div className="settings-nav">
      <span className="lobby-wordmark"><Spark /> {t("次元召唤")}</span>
      <button className="lobby-button quiet" data-click-sound="back" disabled={sending || confirming} onClick={() => void back()}>
        {t((plaza || returnToPlaza) && !lobby.party ? '返回广场' : '返回开始游戏')}
      </button>
    </div>
  </header>
  if (room && view?.spectatorDraft) return <main className="lobby online-shell">
    {header}
    <ArenaSpectatorDraftScreen draft={view.spectatorDraft.map(entry => ({
      ...entry, name: displayBattlePlayerName(entry.name, view.skins[entry.seat], undefined, view.controllers[entry.seat] === 'ai'),
    }))} />
    {error && <p role="alert">{t(error)}</p>}
  </main>
  if (room && draft && view) {
    const [left, right] = view.seat === 'p1' || view.seat === 'p2' ? ['p1', 'p2'] as const : ['p3', 'p4'] as const
    const names = {
      p1: displayBattlePlayerName(draft.names.p1, view.skins[left], undefined, view.controllers[left] === 'ai'),
      p2: displayBattlePlayerName(draft.names.p2, view.skins[right], undefined, view.controllers[right] === 'ai'),
    }
    return <main className="lobby online-shell">
      {header}
      <h1 className="team-mode-title"><span className="menu-icon" aria-hidden="true">{onlineModeEntries.arena[2]}</span> {modeLabel('arena')} · 2v2</h1>
      <details className="online-card">
        <summary>{t('队友正在构筑的套牌')} · {draft.teammate.units.length}/3 · {draft.teammate.cards.length}/20</summary>
        <ul>{[...draft.teammate.units, ...draft.teammate.cards].map((id, index) => {
          const label = collectionEntries.get(id)?.name ?? id
          return <li key={id + ':' + index}>{displayCardName(label, id)}</li>
        })}</ul>
      </details>
      <p>{t('已完成的半场 {done}/2', { done: draft.lanesReady.filter(Boolean).length })}</p>
      <ArenaDraftScreen draft={draft.view} seat={draft.seat} names={names} pending={sending}
        move={move => void perform({ command: 'team-draft', room, move })} />
      {error && <p role="alert">{t(error)}</p>}
    </main>
  }

  const party = lobby.party
  const host = party?.host === username
  const queued = party?.joinedAt !== undefined
  const hasDeck = party?.mode === 'arena' || decks.some(deck => deck.id === deckId)
  const canStart = host && hasDeck && party.members.every(member => member.username === username || member.ready)
  const canInvite = host && party.members.length === 1
  const inviteOpen = canInvite && !queued && inviteParty === party.id
  return <main className="lobby online-shell team-mode-page">
    {header}
    <section className={'online-card' + (party ? ' lobby-panel team-party' : '')}>
      {room ? <p role="status">{t('正在连接对局…')}</p> : party ? <>
        <h1 className="team-mode-title"><span className="menu-icon" aria-hidden="true">{onlineModeEntries[party.mode][2]}</span> {modeLabel(party.mode)} · 2v2</h1>
        {initialMode && initialMode !== party.mode && <p>{t('切换模式前，请先离开当前房间。')}</p>}
        <ul className="team-party-seats">
          {party.members.map(member => <li key={member.username}>
            <strong>{member.username}</strong><span data-ready={member.username !== party.host && member.ready}>
              {t(member.username === party.host ? '房主' : member.ready ? '已准备' : '未准备')}</span>
          </li>)}
          {party.members.length === 1 && <li className="team-party-empty">
            {canInvite ? <button type="button" className="team-party-add" aria-label={t('邀请好友')} aria-haspopup="dialog" disabled={sending || queued}
              onClick={() => { setError(''); setInviteParty(party.id) }}>
              <span aria-hidden="true">+</span><small>{t('邀请好友')}</small>
            </button> : t('空位')}
          </li>}
        </ul>
        {sentTo?.party === party.id && party.members.length === 1 && <p role="status">{t('已向 {player} 发送邀请。', { player: sentTo.name })}</p>}
        {(party.mode !== 'arena' || !host) && <div className="team-party-field">
            {party.mode !== 'arena' && <label>{t('套牌')} <select value={deckId} disabled={sending || queued} onChange={event => setDeckId(event.target.value)}>
              {decks.map(deck => <option key={deck.id} value={deck.id}>{displayDeckName(deck)}</option>)}
            </select></label>}
            {!host && <button className="lobby-button" disabled={sending || queued || !hasDeck}
              onClick={() => void perform({ command: 'team-ready', deckId })}>{t('准备')}</button>}
          </div>}
          {host && party.mode === 'casual' && <>
            {party.members.length === 1 && <label className="queue-computer-option"><input type="checkbox" checked={aiPartner} disabled={sending || queued} onChange={event => setAiPartner(event.target.checked)} />{t('使用 AI 队友')}</label>}
            <label className="queue-computer-option"><input type="checkbox" checked={allowComputer} disabled={sending || queued} onChange={event => setAllowComputer(event.target.checked)} />{t('允许排到人机对手')}</label>
          </>}
        <div className="online-actions team-party-actions">
          {host && <button className="lobby-button accent" disabled={sending || queued || !canStart}
            onClick={() => void perform({ command: 'team-start', deckId, aiPartner: aiPartner || undefined, allowComputer: allowComputer || undefined })}>
            {t(party.mode === 'ai' ? '开始训练' : '开始排队')}
          </button>}
          <button className="lobby-button quiet" disabled={sending || queued} onClick={() => void leaveRoom()}>{t('离开房间')}</button>
        </div>
      </> : <>
        <h1 className="team-mode-title">{initialMode ? <>
          <span className="menu-icon" aria-hidden="true">{onlineModeEntries[initialMode][2]}</span> {modeLabel(initialMode)} · 2v2
        </> : '2v2'}</h1>
        {lobby.invitations.map(invite => <p key={invite.party}>
          {t('{player} 邀请你参加 2v2', { player: invite.fromName ?? invite.from })} · {modeLabel(invite.mode)}
          <button className="lobby-button" disabled={sending} onClick={() => void perform({ command: 'team-join', party: invite.party })}>{t('接受邀请')}</button>
        </p>)}
        {initialMode && (!checkedStatus && !error || sending) ? <p role="status">{t('正在连接联机服务器…')}</p>
          : initialMode && checkedStatus && <button className="lobby-button accent" disabled={!modeOpen}
            onClick={() => void perform({ command: 'team-create', mode: initialMode })}>
            {t(modeOpen ? '创建房间' : '活动尚未开放')}
          </button>}
      </>}
      {error && !inviteOpen && <p role="alert">{t(error)}</p>}
    </section>
    {party && queued && <TeamQueueDock party={party} serverTime={lobby.serverTime ?? Date.now()}
      pending={sending} cancel={() => void perform({ command: 'team-cancel-queue' })} />}
    {inviteOpen && <TeamInviteDialog friends={friends} sending={sending} error={error} close={() => setInviteParty(undefined)}
      invite={friend => void perform({ command: 'team-invite', friend: friend.username }).then(sent => {
        if (!sent) return
        setSentTo({ party: party.id, name: friend.name })
        setInviteParty(undefined)
      })} />}
  </main>
}

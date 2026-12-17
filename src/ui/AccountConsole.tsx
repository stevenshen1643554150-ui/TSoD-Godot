import { currentLanguage, t } from "./language"
import { useEffect, useRef, useState } from 'react'
import { runAccountCommand } from '../data/accountCommands'
import type { UpdateEconomy } from './useEconomy'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import { moderationReason, type ManagedPlayer, type PlayerManagementStatus } from '../data/playerModeration'
import { useGameConfirm } from './GameConfirm'

async function accountManagement<T>(request: Record<string, unknown>): Promise<T> {
  const response = await fetch('/__local-online-account', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request), signal: AbortSignal.timeout(10000) })
  if (!response.headers.get('Content-Type')?.includes('application/json')) throw new Error('请用 start.bat 启动本地开发版。')
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? '命令执行失败。')
  return data
}

export function AccountConsole({ updateEconomy, challengeProgress }: { updateEconomy: UpdateEconomy; challengeProgress: readonly string[] }) {
  const { registry } = usePlayerSkinRegistry()
  const [mode, setMode] = useState<'local' | 'online'>('local')
  const [account, setAccount] = useState('')
  const [command, setCommand] = useState('')
  const [feedback, setFeedback] = useState<{ status: 'running' | 'success' | 'error'; target: string; detail?: string }>()
  const [busy, setBusy] = useState(false)
  async function run(line: string) {
    if (!line || busy || mode === 'online' && !account.trim()) return
    const target = mode === 'online' ? account.trim() : t('本地玩家')
    setBusy(true)
    setFeedback({ status: 'running', target })
    try {
      const result = mode === 'online'
        ? await accountManagement<{ username: string; result: string }>({ username: target, line })
        : await updateEconomy(current => runAccountCommand(current, line, registry, undefined,
          new Set([...challengeProgress, ...(current.clearedChallenges ?? [])]).size)).then(result => ({ username: target, result }))
      const detail = result.result?.split('\n').map(row => row.split(' · ').map(part => t(part)).join(' · ')).join('\n')
      setFeedback({ status: 'success', target: result.username ?? target, detail })
      setCommand('')
    } catch (error) {
      const detail = error instanceof Error ? t(error.message) : t('命令执行失败。')
      setFeedback({ status: 'error', target, detail })
    } finally { setBusy(false) }
  }
  const feedbackLabel = feedback?.status === 'running' ? '正在执行命令…'
    : feedback?.status === 'error' ? '命令执行失败。' : '命令执行成功。'
  return <section className="lobby-panel dev-panel account-console" aria-labelledby="account-console-title">
    <h2 id="account-console-title">{t("账户控制台")}</h2>
    <div className="account-console-command">
      <form className="deck-buttons" onSubmit={event => {
        event.preventDefault()
        void run(command.trim())
      }}>
        <label>{t("目标账户")}<select value={mode} disabled={busy} onChange={event => {
          setMode(event.target.value === 'online' ? 'online' : 'local')
          setCommand('')
          setFeedback(undefined)
        }}><option value="local">{t("本地玩家")}</option><option value="online">{t("联机玩家")}</option></select></label>
        {mode === 'online' && <label>{t("联机注册账号")}<input value={account} required maxLength={24}
          disabled={busy} autoComplete="off" spellCheck={false} onChange={event => { setAccount(event.target.value); setFeedback(undefined) }} /></label>}
        <label>{t("账户命令")}<input value={command} disabled={busy} onChange={event => setCommand(event.target.value)}
          placeholder="grant gold 1000" autoComplete="off" spellCheck={false} /></label>
        <button type="submit" className="lobby-button" disabled={busy || !command.trim() || mode === 'online' && !account.trim()}>{t("执行命令")}</button>
        <button type="button" className="lobby-button quiet" disabled={busy || mode === 'online' && !account.trim()} onClick={() => void run('show')}>{t("查看账户")}</button>
      </form>
      <output className="account-command-result" data-status={feedback?.status}
        role="status" aria-live={feedback?.status === 'error' ? 'assertive' : 'polite'} aria-atomic="true">
        {feedback && <>
          <strong>{t(feedbackLabel)} · {feedback.target}</strong>
          {feedback.detail && <span>{feedback.detail}</span>}
        </>}
      </output>
    </div>
    <p className="muted"><code>help</code> {t('查看用法')} · <code>show</code> {t('查看账户')} · <code>set duration 3600</code> {t("将累计时长设为 1 小时")}</p>
    {mode === 'online' && <>
      <p><code>revoke console</code> {t('撤销指定账号的对局控制台权限')} · <code>allow console</code> {t("允许用密码重新解锁")}</p>
      <PlayerPasswordReset key={account.trim().toLowerCase()} username={account.trim()} />
    </>}
    <ConsolePassword />
    <PlayerManagement />
    <RegisteredAccounts />
    <AnnouncementEditor />
  </section>
}

type RegisteredPlayer = { username: string; lastLoginAt: number | null; administrator?: boolean }
type RegisteredPage = { players: RegisteredPlayer[]; page: number; pages: number; total: number }
type RetirementPreview = { token: string; count: number; names: string[]; blocked: number; unknown: number }
type RetirementResult = { removed: number; skipped: number; failed: number }

function RegisteredAccounts() {
  const { confirm } = useGameConfirm()
  const [results, setResults] = useState<RegisteredPage>()
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  const [cutoff, setCutoff] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  useEffect(() => {
    if (!open) return
    let active = true
    setResults(undefined)
    setError('')
    const timer = window.setTimeout(async () => {
      try {
        const next = await accountManagement<RegisteredPage>({ command: 'player-management', action: 'registered-accounts', query, page })
        if (active) setResults(next)
      } catch (failure) {
        if (active) setError(failure instanceof Error ? failure.message : '无法读取注册账号。')
      }
    }, 200)
    return () => { active = false; window.clearTimeout(timer) }
  }, [open, query, page, refresh])

  async function changeAdministrator(player: RegisteredPlayer) {
    if (busy) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const { username, administrator } = await accountManagement<{ username: string; administrator: boolean }>({
        command: 'player-management', action: 'set-administrator', username: player.username, administrator: !player.administrator,
      })
      setResults(current => current && { ...current, players: current.players.map(entry =>
        entry.username === username ? { ...entry, administrator } : entry) })
      setStatus(t(administrator ? '已将 {player} 设为管理员。' : '已取消 {player} 的管理员身份。', { player: username }))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '无法设置管理员。')
    } finally { setBusy(false) }
  }

  async function retire(username?: string) {
    if (busy || !username && !cutoff) return
    setBusy(true)
    setError('')
    setStatus('')
    const send = <T,>(action: string, fields: Record<string, unknown>) =>
      accountManagement<T>({ command: 'player-management', action, ...fields })
    try {
      const plan = await send<RetirementPreview>('retirement-preview', username ? { username } : { beforeDate: cutoff })
      const { count, names, blocked, unknown, token } = plan
      const excluded = t('跳过未结算账号 {blocked} 个，登录时间无记录 {unknown} 个。', { blocked, unknown })
      if (!plan.count) {
        setStatus(t('没有可以注销的账号。') + ' ' + excluded)
        return
      }
      const description = username ? username : t('截止日期为北京时间 {date}，匹配 {count} 个账号。', {
        date: cutoff, count,
      }) + ' ' + names.join('、') + (count > names.length ? '…' : '') + ' ' + excluded
      if (!await confirm({ title: '核对要注销的账号', description, confirmLabel: '继续' })) return
      await send('retirement-confirm', { token })
      if (!await confirm({ title: '最终确认注销', confirmLabel: '永久注销',
        description: t('将永久删除 {count} 个账号及其存档。', { count }) })) return
      const result = await send<RetirementResult>('retirement-execute', { token })
      setStatus(t('已注销 {removed} 个，确认后状态变化跳过 {skipped} 个，失败 {failed} 个。', result))
      setRefresh(current => current + 1)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '账号注销失败。')
    } finally { setBusy(false) }
  }

  const timeFormat = new Intl.DateTimeFormat(currentLanguage(), {
    dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Shanghai',
  })
  return <details onToggle={event => {
    if (event.target === event.currentTarget) setOpen(event.currentTarget.open)
  }}>
    <summary>{t('联机注册账号')}</summary>
    {open && <>
      <div className="online-actions">
        <label>{t('搜索账号')}<input value={query} maxLength={24} disabled={busy}
          onChange={event => { setQuery(event.target.value); setPage(1) }} /></label>
        <button type="button" className="lobby-button" disabled={busy} onClick={() => setRefresh(current => current + 1)}>{t('刷新')}</button>
      </div>
      <form className="online-actions" onSubmit={event => { event.preventDefault(); void retire() }}>
        <label>{t('最后登录早于（北京时间）')}<input type="date" value={cutoff} required disabled={busy}
          onChange={event => setCutoff(event.target.value)} /></label>
        <button className="lobby-button" disabled={busy || !cutoff}>{t('批量注销账号')}</button>
      </form>
      <p>{t('批量注销按日期筛选所有注册账号，截止当天及登录时间无记录的账号会保留。')}</p>
      <p>{t('管理员不会因闲置而自动退出登录。')}</p>
      {results ? <>
        <p>{t('共 {total} 个账号 · 第 {page} / {pages} 页', { total: results.total, page: results.page, pages: results.pages })}</p>
        {results.players.length > 0 && <div className="card-statistics-scroll"><table>
          <thead><tr><th scope="col">{t('账号')}</th><th scope="col">{t('最后登录（北京时间）')}</th>
            <th scope="col">{t('身份')}</th><th scope="col">{t('操作')}</th></tr></thead>
          <tbody>{results.players.map(player => <tr key={player.username}>
            <th scope="row">{player.username}</th>
            <td>{player.lastLoginAt === null ? t('无记录') : timeFormat.format(player.lastLoginAt)}</td>
            <td>{t(player.administrator ? '管理员' : '普通玩家')}</td>
            <td><div className="online-actions">
              <button type="button" className="lobby-button" disabled={busy}
                onClick={() => void changeAdministrator(player)}>{t(player.administrator ? '取消管理员' : '设为管理员')}</button>
              <button type="button" className="lobby-button" aria-label={t('注销账号 {player}', { player: player.username })}
                disabled={busy} onClick={() => void retire(player.username)}>{t('注销账号')}</button>
            </div></td>
          </tr>)}</tbody>
        </table></div>}
        {results.pages > 1 && <div className="online-actions">
          <button type="button" className="lobby-button" disabled={busy || results.page <= 1} onClick={() => setPage(results.page - 1)}>{t('上一页')}</button>
          <button type="button" className="lobby-button" disabled={busy || results.page >= results.pages} onClick={() => setPage(results.page + 1)}>{t('下一页')}</button>
        </div>}
      </> : !error && <p>{t('正在读取注册账号…')}</p>}
      {error && <p role="alert">{t(error)}</p>}
      {status && <p role="status">{status}</p>}
    </>}
  </details>
}

function AnnouncementEditor() {
  const [zh, setZh] = useState('')
  const [en, setEn] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  async function send() {
    if (busy || !zh.trim() && !en.trim()) return
    setBusy(true)
    setStatus('')
    setError('')
    try {
      await accountManagement({ command: 'player-management', action: 'announce', reason: { zh, en } })
      setZh('')
      setEn('')
      setStatus(t('服务器通告已发送。'))
    } catch (error) {
      setError(t(error instanceof Error ? error.message : '服务器通告发送失败。'))
    } finally { setBusy(false) }
  }
  return <details>
    <summary>{t('服务器通告')}</summary>
    <form className="player-moderation-form" onSubmit={event => { event.preventDefault(); void send() }}>
      <fieldset disabled={busy}>
        <legend>{t('向所有玩家发送通告')}</legend>
        <label>{t('中文通告')}<textarea rows={2} maxLength={300} value={zh} onChange={event => setZh(event.currentTarget.value)} /></label>
        <label>{t('英文通告')}<textarea rows={2} maxLength={300} value={en} onChange={event => setEn(event.currentTarget.value)} /></label>
        <p>{t('至少填写一种语言。玩家优先看到游戏语言对应的通告。')}</p>
        <div><button className="lobby-button accent" disabled={!zh.trim() && !en.trim()}>{t('发送通告')}</button></div>
      </fieldset>
    </form>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert">{error}</p>}
  </details>
}

function PlayerManagement() {
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<PlayerManagementStatus>()
  const [form, setForm] = useState<{ player: ManagedPlayer; action: 'kick' | 'ban' }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const revision = useRef(0)
  useEffect(() => {
    if (!open || busy) return
    let active = true
    let polling = false
    async function refresh() {
      if (polling) return
      polling = true
      const request = ++revision.current
      try {
        const next = await accountManagement<PlayerManagementStatus>({ command: 'player-management', action: 'list' })
        if (active && request === revision.current) { setStatus(next); setError('') }
      } catch (error) {
        if (active && request === revision.current) {
          setStatus(undefined)
          setError(error instanceof Error ? error.message : '无法读取在线玩家。')
        }
      } finally { polling = false }
    }
    void refresh()
    const timer = window.setInterval(refresh, 3000)
    return () => { active = false; window.clearInterval(timer) }
  }, [open, busy])

  async function apply(player: ManagedPlayer, action: 'kick' | 'ban' | 'unban', fields?: FormData) {
    if (busy) return
    const reason = { zh: String(fields?.get('zh') ?? '').trim(), en: String(fields?.get('en') ?? '').trim() }
    if (action !== 'unban' && !reason.zh && !reason.en) { setError('请填写至少一种语言的理由。'); return }
    const unit = String(fields?.get('unit') ?? '')
    const duration = Number(fields?.get('duration'))
    const multiplier = unit === 'days' ? 86400 : unit === 'hours' ? 3600 : 60
    if (action === 'ban' && unit !== 'permanent' && (!Number.isSafeInteger(duration * multiplier) || duration < 1)) {
      setError('封禁时长无效。')
      return
    }
    revision.current++
    setBusy(true)
    setError('')
    setFeedback('')
    try {
      const next = await accountManagement<PlayerManagementStatus>({
        command: 'player-management', action, username: player.username, reason,
        ...(action === 'ban' && { seconds: unit === 'permanent' ? null : duration * multiplier }),
      })
      setStatus(next)
      setForm(undefined)
      setFeedback(t(action === 'kick' ? '已踢下线 {player}。' : action === 'ban' ? '已封禁 {player}。' : '已解封 {player}。', { player: player.username }))
    } catch (error) {
      setFeedback(t(error instanceof Error ? error.message : '玩家管理操作失败。'))
    } finally { setBusy(false) }
  }

  function actions(player: ManagedPlayer) {
    return <div className="online-actions">
      <button type="button" className="lobby-button" disabled={busy} onClick={() => setForm({ player, action: 'kick' })}>{t('踢下线')}</button>
      <button type="button" className="lobby-button" disabled={busy} onClick={() => setForm({ player, action: 'ban' })}>{t('封禁')}</button>
    </div>
  }

  return <details onToggle={event => {
    if (event.target === event.currentTarget) setOpen(event.currentTarget.open)
  }}>
    <summary>{t('联机玩家管理')}</summary>
    {open && <>
      <p>{status ? t('当前在线 {count} 人', { count: status.players.length }) : !error && t('正在读取在线玩家…')}</p>
      {status?.players.length ? <div className="card-statistics-scroll"><table>
        <thead><tr><th scope="col">{t('昵称')}</th><th scope="col">{t('账号')}</th><th scope="col">{t('操作')}</th></tr></thead>
        <tbody>{status.players.map(player => <tr key={player.username}>
          <th scope="row">{player.name}</th><td>{player.username}</td><td>{actions(player)}</td>
        </tr>)}</tbody>
      </table></div> : null}
      {form && <ModerationForm key={form.player.username + form.action} player={form.player} action={form.action} busy={busy}
        onSubmit={fields => void apply(form.player, form.action, fields)} onCancel={() => setForm(undefined)} />}
      <h3>{t('封禁中的账号')}</h3>
      {status?.bans.length ? <div className="card-statistics-scroll"><table>
        <thead><tr><th scope="col">{t('账号')}</th><th scope="col">{t('封禁到期')}</th><th scope="col">{t('理由')}</th><th scope="col">{t('操作')}</th></tr></thead>
        <tbody>{status.bans.map(ban => <tr key={ban.username}>
          <th scope="row">{ban.name} · {ban.username}</th>
          <td>{ban.until === null ? t('永久') : new Date(ban.until).toLocaleString(currentLanguage())}</td>
          <td>{moderationReason(ban.reason, currentLanguage())}</td>
          <td><button type="button" className="lobby-button" disabled={busy} onClick={() => void apply(ban, 'unban')}>{t('解封')}</button></td>
        </tr>)}</tbody>
      </table></div> : status && <p>{t('当前没有封禁中的账号。')}</p>}
      {error && <p role="alert">{t(error)}</p>}
      {feedback && <p role="status">{feedback}</p>}
    </>}
  </details>
}

function ModerationForm({ player, action, busy, onSubmit, onCancel }: {
  player: ManagedPlayer; action: 'kick' | 'ban'; busy: boolean; onSubmit: (fields: FormData) => void; onCancel: () => void
}) {
  const [unit, setUnit] = useState('hours')
  const [zh, setZh] = useState('')
  const [en, setEn] = useState('')
  return <form className="player-moderation-form" onSubmit={event => {
    event.preventDefault()
    onSubmit(new FormData(event.currentTarget))
  }}>
    <fieldset disabled={busy}>
      <legend>{t(action === 'kick' ? '踢下线 {player}' : '封禁 {player}', { player: player.username })}</legend>
      {action === 'ban' && <div className="online-actions">
        {unit !== 'permanent' && <label>{t('封禁时长')}<input name="duration" type="number" min={1} step={1} defaultValue={1} required /></label>}
        <label>{t('时间单位')}<select name="unit" value={unit} onChange={event => setUnit(event.currentTarget.value)}>
          <option value="minutes">{t('分钟')}</option><option value="hours">{t('小时')}</option>
          <option value="days">{t('天数')}</option><option value="permanent">{t('永久')}</option>
        </select></label>
      </div>}
      <label>{t('中文理由')}<textarea name="zh" rows={2} maxLength={300} value={zh} onChange={event => setZh(event.currentTarget.value)} /></label>
      <label>{t('英文理由')}<textarea name="en" rows={2} maxLength={300} value={en} onChange={event => setEn(event.currentTarget.value)} /></label>
      <p>{t('至少填写一种语言。玩家优先看到游戏语言对应的理由。')}</p>
      <div className="online-actions">
        <button className="lobby-button accent" disabled={!zh.trim() && !en.trim()}>{t(action === 'kick' ? '确认踢下线' : '确认封禁')}</button>
        <button type="button" className="lobby-button quiet" onClick={onCancel}>{t('取消')}</button>
      </div>
    </fieldset>
  </form>
}

function PlayerPasswordReset({ username }: { username: string }) {
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState('')
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  async function reset() {
    if (pending) return
    setPending(true)
    setStatus('')
    try {
      const { result } = await accountManagement<{ result: string }>({ command: 'reset-player-password', username, password })
      setPassword('')
      setStatus(result)
      setFailed(false)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '登录密码重设失败。')
      setFailed(true)
    } finally { setPending(false) }
  }
  return <fieldset>
    <legend>{t("重设玩家登录密码")}</legend>
    <form className="deck-buttons" onSubmit={event => { event.preventDefault(); void reset() }}>
      <label>{t("新登录密码")}<input type="password" value={password} required minLength={8} maxLength={128}
        autoComplete="new-password" disabled={pending || !username} onChange={event => setPassword(event.target.value)} /></label>
      <button className="lobby-button" disabled={pending || !/^[a-z0-9_]{3,24}$/i.test(username) || password.length < 8}>{t("重设登录密码")}</button>
    </form>
    {status && <p role={failed ? 'alert' : 'status'}>{t(status)}</p>}
  </fieldset>
}

function ConsolePassword() {
  const [configured, setConfigured] = useState(false)
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState('')
  const [pending, setPending] = useState(false)
  useEffect(() => {
    let active = true
    void accountManagement<{ configured: boolean }>({ command: 'battle-console-status' })
      .then(result => { if (active) setConfigured(result.configured) }).catch(() => {})
    return () => { active = false }
  }, [])
  async function save(value: string) {
    setPending(true)
    try {
      const result = await accountManagement<{ configured: boolean }>({ command: 'battle-console-password', password: value })
      setConfigured(result.configured)
      setPassword('')
      setStatus('已保存新密码。旧授权失效，玩家下次需重新解锁。')
    } catch (error) { setStatus(error instanceof Error ? error.message : '密码保存失败。') }
    finally { setPending(false) }
  }
  return <fieldset>
    <legend>{t("联机对局控制台密码")}</legend>
    <form className="deck-buttons" onSubmit={event => { event.preventDefault(); void save(password) }}>
      <label>{configured ? t("更换密码") : t("设置密码")}<input type="password" required minLength={8} maxLength={128}
        autoComplete="new-password" disabled={pending} value={password} onChange={event => setPassword(event.target.value)} /></label>
      <button className="lobby-button" disabled={pending || password.length < 8}>{t("保存密码")}</button>
    </form>
    {status && <p role="status">{t(status)}</p>}
  </fieldset>
}

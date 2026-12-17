import { currentLanguage, t } from './language'
import { useEffect, useId, useRef, useState } from 'react'
import { formatBattleDuration, nicknameLimit, profileMatchFormats, profileModes, profileModeName, type MatchFormat, type PlayerProfile, type ProfileMode } from '../data/playerProfile'
import { emptyRank, type RankedRating, type RankStats } from '../data/rank'
import { RankScreen } from './EconomyViews'
import { signedRating } from './RankedRating'
import { type Unlocks } from '../data/contentUnlocks'
import { PlayerSkinPicker } from './PlayerSkin'
import { currentTitleId, playerTitleName, type PlayerTitle } from '../data/playerTitles'
import { achievementsFor } from '../data/achievements'
import { unlockedPlayerTitles, type Economy } from '../data/economy'
import { displayChallengeReward } from './displayNames'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'

const outcomeName = { win: '获胜', loss: '失败', draw: '平局' }
const achievementGoal = { wins: '累计赢得 {count} 场有效对局。', matches: '累计完成 {count} 场有效对局。',
  challenges: '累计首次通关 {count} 个挑战关卡。', jackpot: '在老虎机获得一次 777 头奖。',
  comeback: '估计胜率曾低于 20%，最终获胜。', letItSlip: '估计胜率曾高于 80%，最终落败。',
  tutorialCompleted: '完成新手教学的前五关。' } as const
const modeName = { ...profileModeName, 'local-ai': '本地人机', 'local-duel': '本地双人', online: '联网对战', 'online-ai': '训练模式' }
const matchDateOptions = { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const
const matchDates = { 'zh-CN': new Intl.DateTimeFormat('zh-CN', matchDateOptions), en: new Intl.DateTimeFormat('en-US', matchDateOptions) }

function achievementOrder(item: ReturnType<typeof achievementsFor>[number]) {
  if (item.claimed) return 3
  if (item.progress >= item.target) return 0
  return item.progress > 0 ? 1 : 2
}

function displayDuration(milliseconds: number) {
  if (currentLanguage() === 'zh-CN') return formatBattleDuration(milliseconds)
  const seconds = Math.floor(milliseconds / 1000)
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds % 3600 / 60)
  return [hours ? `${hours}h` : '', hours || minutes ? `${minutes}m` : '', `${seconds % 60}s`].filter(Boolean).join(' ')
}

export function PlayerProfileDialog({ profile, rank, rating, online = false, close, rename, avatar, progression }: {
  profile: PlayerProfile; rank: RankStats; rating?: RankedRating; online?: boolean; close: () => void; rename: (nickname: string) => Promise<void>
  avatar?: { unlocks: Unlocks; excluded: readonly string[]; save: (skin: string) => Promise<void> }
  progression?: { economy: Economy; clearedChallengeCount: number; equip: (id: PlayerTitle | '') => Promise<void>;
    claim: (id: string) => Promise<void> }
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const [nickname, setNickname] = useState(profile.nickname)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const { registry } = usePlayerSkinRegistry()
  const achievements = progression && achievementsFor(progression.economy, progression.clearedChallengeCount).sort((a, b) => {
    const group = achievementOrder(a)
    return group - achievementOrder(b) || (group === 1 ? a.progress / a.target - b.progress / b.target : 0)
  })
  const [mode, setMode] = useState<ProfileMode>('ranked')
  const [format, setFormat] = useState<MatchFormat>('1v1')
  const formats = online ? profileMatchFormats(profile, mode) : undefined
  const modeStats = formats?.[format]
  const recent = online ? modeStats?.recent ?? [] : profile.recent
  const stats = online ? modeStats?.stats ?? emptyRank : rank
  const ranked = online && mode === 'ranked'
  const ratingByMatch = new Map(ranked ? rating?.history.map(result => [result.matchId, result.change]) : [])
  async function saveProgress(action: () => Promise<void>) {
    setPending(true)
    setError('')
    try { await action() }
    catch (failure) { setError(failure instanceof Error ? failure.message : '保存个人资料失败。') }
    finally { setPending(false) }
  }
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  return <dialog ref={dialog} className="lobby-panel profile-dialog" aria-labelledby={title}
    onCancel={event => { event.preventDefault(); close() }} onClick={event => { if (event.target === event.currentTarget) close() }}>
    <header className="panel-heading"><h2 id={title}>{t("个人信息")}</h2>
      <button type="button" className="lobby-button quiet" onClick={close}>{t("关闭")}</button>
    </header>
    <form className="profile-nickname" onSubmit={async event => {
      event.preventDefault()
      const name = nickname.trim()
      if (!name || pending) return
      setPending(true)
      try { await rename(name); setNickname(name); setError('') }
      catch (failure) { setError(failure instanceof Error ? failure.message : '保存昵称失败。') }
      finally { setPending(false) }
    }}>
      <label>{t("昵称")}<input required maxLength={nicknameLimit} value={nickname} onChange={event => setNickname(event.target.value)} /></label>
      <button className="lobby-button" disabled={pending || !nickname.trim() || nickname.trim() === profile.nickname}>{t("保存昵称")}</button>
    </form>
    {avatar && <PlayerSkinPicker label={t("广场头像")} selected={profile.avatarSkin} unlocks={avatar.unlocks} excluded={avatar.excluded}
      frame={progression?.economy.cosmetics?.equipped?.frame}
      onSelect={skin => {
        setError('')
        void avatar.save(skin).catch(failure => setError(failure instanceof Error ? failure.message : '保存头像失败。'))
      }} />}
    {progression && <div className="profile-title-control">
      <label>{t('个人称号')} <select value={currentTitleId(progression.economy.equippedTitle) ?? ''} disabled={pending}
        onChange={event => {
          const id = event.target.value as PlayerTitle | ''
          void saveProgress(() => progression.equip(id))
        }}>
        <option value="">{t('无称号')}</option>
        {unlockedPlayerTitles(progression.economy).map(id => <option key={id} value={id}>{t(playerTitleName(id))}</option>)}
      </select></label>
      <small>{t(playerTitleName(progression.economy.equippedTitle))}</small>
    </div>}
    <p className="profile-error" role="alert">{t(error)}</p>
    <RankScreen rank={stats} rating={ranked ? rating : undefined} mode={online ? profileModeName[mode] : undefined}
      filters={online && <div className="profile-rank-filters">
        <select aria-label={t("战绩模式")} value={mode} onChange={event => setMode(event.target.value as ProfileMode)}>
          {profileModes.map(item => <option key={item} value={item}>{t(profileModeName[item])}</option>)}
        </select>
        <select aria-label={t('对战人数')} value={format} onChange={event => setFormat(event.target.value as MatchFormat)}>
          <option value="1v1">1v1</option><option value="2v2">2v2</option>
        </select>
      </div>} />
    <p>{t("累计对战时长")} <strong>{displayDuration(online ? modeStats?.totalBattleMs ?? 0 : profile.totalBattleMs)}</strong></p>
    {formats?.unclassified && <p className="muted">{t('另有 {count} 场旧战绩未记录对战人数', { count: formats.unclassified.played })}
      {' · ' + displayDuration(formats.unclassified.totalBattleMs)}</p>}
    <section className="profile-section" aria-label={t("最近战绩")}>
      <h2>{t("最近战绩")}</h2>
      {recent.length ? <ul className="profile-matches">
        {recent.map(match => <li key={match.id}><b>{t(outcomeName[match.outcome])}</b>
          <span>{t(modeName[match.mode])}{match.durationMs !== undefined && ' · ' + displayDuration(match.durationMs)}
            {ratingByMatch.has(match.id) && ' · ' + signedRating(ratingByMatch.get(match.id)!) + ' RP'}</span>
          <time dateTime={new Date(match.time).toISOString()}>{matchDates[currentLanguage()].format(match.time)}</time>
        </li>)}
      </ul> : <p className="muted">{t("暂无近期对局记录")}</p>}
    </section>
    <section className="profile-section" aria-label={t("成就")}>
      <h2>{t("成就")}</h2>
      {achievements && progression && <ul className="profile-achievements">{achievements.map(item => <li key={item.id}>
        <div><strong>{t(item.name)}</strong>
          <p>{t(achievementGoal[item.metric], { count: item.target })}</p>
          <small>{displayChallengeReward(item.reward, registry)}</small>
        </div>
        <div><progress value={item.progress} max={item.target} aria-label={t(item.name)} />
          <small>{item.progress} / {item.target}</small></div>
        {item.claimed ? <small>{t('已领取')}</small> : item.progress === item.target
          ? <button type="button" className="lobby-button" disabled={pending} onClick={() => void saveProgress(() => progression.claim(item.id))}>
            {t('领取奖励')}
          </button> : <small>{t('未达成')}</small>}
      </li>)}</ul>}
      {profile.achievements.length > 0 && <ul>{profile.achievements.map(item => <li key={item.id}>{t(item.name)}</li>)}</ul>}
      {!achievements && !profile.achievements.length && <p className="muted">{t("暂无已获得的成就")}</p>}
    </section>
  </dialog>
}

import { t } from "./language"
import { useEffect, useState } from 'react'
import { maxMatchReward, onlineMatchGold, readMatchRewards, rewardOutcomes, validMatchRewards, writeMatchRewards } from '../data/matchRewards'
import { readSharedReleaseSettings, saveSharedReleaseSettings } from './sharedReleaseSettings'

const labels = { casual: '匹配', ranked: '排位', arena: '传统', activity: '活动',
  plaza: '广场经典', plazaArena: '广场传统', plazaActivity: '广场活动', localAi: '本地人机' }
const outcomes = { win: '胜利', loss: '失败', draw: '平局' }
const lobbyModes = ['casual', 'ranked', 'arena', 'activity'] as const
const plazaModes = ['plaza', 'plazaArena', 'plazaActivity'] as const

export function MatchRewardsEditor() {
  const [rewards, setRewards] = useState(readMatchRewards)
  const [status, setStatus] = useState('')
  useEffect(() => {
    let active = true
    void readSharedReleaseSettings().then(({ settings, saved }) => {
      if (active && saved && settings.matchRewards) setRewards(settings.matchRewards)
    }).catch(() => undefined)
    return () => { active = false }
  }, [])

  function outcomeFields(mode: keyof typeof labels) {
    return <fieldset key={mode} className="online-deck-tools">
      <legend>{labels[mode]}</legend>
      {(mode === 'activity' || mode === 'plazaActivity') && <p>玩家有效对局</p>}
      <div className="online-actions">{rewardOutcomes.map(outcome => <label key={outcome}>{outcomes[outcome]}
        <input type="number" required min={0} max={maxMatchReward} step={1} value={Number.isNaN(rewards[mode][outcome]) ? '' : rewards[mode][outcome]}
          onChange={event => {
            const value = event.currentTarget.valueAsNumber
            setStatus('')
            setRewards(current => ({ ...current, [mode]: { ...current[mode], [outcome]: value } }))
          }} /></label>)}</div>
      {(mode === 'casual' || mode === 'arena' || mode === 'activity') && <p>
        {mode === 'activity' ? '人机有效对局' : '人机对局（双方档位均为 1）'} · {rewardOutcomes.map(outcome => {
        const gold = onlineMatchGold(rewards, mode, outcome, 2, true)
        return outcomes[outcome] + ' ' + (Number.isNaN(gold) ? '—' : gold)
      }).join(' · ')} {t("金币")}</p>}
    </fieldset>
  }

  return <form className="lobby-panel settings-panel match-rewards-editor" onSubmit={async event => {
    event.preventDefault()
    try { await saveSharedReleaseSettings({ matchRewards: rewards }); writeMatchRewards(rewards); setStatus('已保存。联机奖励在更新联机服后生效。') }
    catch (error) { setStatus(error instanceof Error ? error.message : '无法保存金币奖励。') }
  }}>
    <h2>{t("对局金币奖励")}</h2>
    <p>匹配、排位、传统、广场经典和广场传统填写奖励基数。结算时乘以双方奖励档位的平均值，再向下取整。</p>
    <p>匹配和传统的人机对局按 AI 档位 1 计算，结算金币减半。</p>
    <label className="online-actions">{t('主动投降发奖起始轮数')}
      <input type="number" required min={1} step={1}
        value={Number.isNaN(rewards.surrenderRewardRound) ? '' : rewards.surrenderRewardRound}
        onChange={event => {
          const surrenderRewardRound = event.currentTarget.valueAsNumber
          setStatus('')
          setRewards(current => ({ ...current, surrenderRewardRound }))
        }} />
    </label>
    <p>{t('在此轮之前主动投降，双方均无法获得对局金币奖励。填 1 可关闭此限制。卡牌效果导致的投降照常结算。')}</p>
    {lobbyModes.map(outcomeFields)}
    <fieldset className="match-rewards-plaza">
      <legend>{t("广场")}</legend>
      {plazaModes.map(outcomeFields)}
      <label className="online-actions">获胜牌手小费比例
        <input type="number" required min={0} max={100} step={0.1}
          value={Number.isNaN(rewards.plazaTipPercent) ? '' : rewards.plazaTipPercent}
          onChange={event => {
            const plazaTipPercent = event.currentTarget.valueAsNumber
            setStatus('')
            setRewards(current => ({ ...current, plazaTipPercent }))
          }} /> %
      </label>
      <p>双方都有下注且真人牌手获胜时，小费从输方下注池扣除。填 0 可关闭小费。</p>
    </fieldset>
    {outcomeFields('localAi')}
    <button className="lobby-button accent" disabled={!validMatchRewards(rewards)}>{t("保存金币奖励")}</button>
    {status && <p role="status">{status}</p>}
  </form>
}

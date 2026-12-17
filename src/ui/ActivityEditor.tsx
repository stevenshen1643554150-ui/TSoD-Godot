import { useEffect, useState } from 'react'
import { activityRules, readActivity, writeActivity, type ActivityConfig, type ActivityRule } from '../data/activity'
import type { SavedDeck } from '../data/localDecks'
import { DeckSelect } from './DeckSelect'
import { readSharedReleaseSettings, saveSharedReleaseSettings } from './sharedReleaseSettings'

export function ActivityEditor({ decks, test }: { decks: readonly SavedDeck[]; test: (activity: ActivityConfig, mode: 'pve' | 'pvp') => void }) {
  const [config, setConfig] = useState(readActivity)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let active = true
    void readSharedReleaseSettings().then(({ settings, saved }) => {
      if (active && saved && settings.activity) setConfig(settings.activity)
    }).catch(() => undefined)
    return () => { active = false }
  }, [])
  function update(change: Partial<ActivityConfig>) {
    setConfig(current => ({ ...current, ...change }))
    setNotice('')
  }
  return <section className="lobby-panel settings-panel">
    <h2>活动模式配置</h2>
    <label>开放状态<select value={Number(config.open)} onChange={event => update({ open: event.target.value === '1' })}>
      <option value="0">0 · 锁定</option><option value="1">1 · 开放</option>
    </select></label>
    <label>关卡名称<input maxLength={50} value={config.title} onChange={event => update({ title: event.target.value })} /></label>
    <DeckSelect label="人机对手套牌" value={config.opponentId ?? ''} groups={[{ decks }]} allowEmpty
      placeholder="第一套可用示例套牌" choose={id => update({ opponentId: id || undefined })} />
    <label>特殊规则<select value={config.rule} onChange={event => update({ rule: event.target.value as ActivityRule })}>
      {Object.entries(activityRules).map(([key, description], index) => <option key={key} value={key}>{index + 1}. {description}</option>)}
    </select></label>
    <div className="online-actions">
      <button className="lobby-button accent" disabled={!config.title.trim()} onClick={async () => {
        const activity = { ...config, title: config.title.trim() }
        try { await saveSharedReleaseSettings({ activity }); writeActivity(activity); setNotice('已保存，更新联机服后生效。') }
        catch (error) { setNotice(error instanceof Error ? error.message : '无法保存活动配置。') }
      }}>保存活动</button>
      <button className="lobby-button quiet" onClick={() => test(config, 'pve')}>试跑人机活动</button>
      <button className="lobby-button quiet" onClick={() => test(config, 'pvp')}>试跑双人活动</button>
    </div>
    <p role="status">{notice}</p>
  </section>
}

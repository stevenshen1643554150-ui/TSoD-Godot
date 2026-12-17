import { useEffect, useRef, useState } from 'react'
import { matchSurrenderRewardRound, validRewardRound } from '../data/matchRewards'
import { isMatchStatistics, matchStatisticModes, matchStatisticTypes, summarizeMatchStatistics,
  type MatchStatisticMode, type MatchStatisticType, type MatchStatisticsSnapshot } from '../data/onlineMatchStatistics'
import { useGameConfirm } from './GameConfirm'
import { t } from './language'
import { requestOnlinePublisher } from './requestOnlinePublisher'

type Response = { snapshot: MatchStatisticsSnapshot }
const empty: MatchStatisticsSnapshot = { version: 1, modes: {} }
const fields = [
  ['surrender', '主动投降率'], ['humanWin', '玩家对 AI 胜率'], ['healthGap', '对局最高牌手生命差'],
  ['winnerHealth', '获胜方剩余生命'], ['rounds', '结束轮数'],
] as const

function formatValue(value: number | null, percent = false, variance = false) {
  if (value === null) return '—'
  if (percent) return value.toLocaleString(undefined, { style: 'percent', maximumFractionDigits: 2 })
  return value.toLocaleString(undefined, { maximumFractionDigits: variance ? 4 : 2 })
}

export default function OnlineMatchStatisticsPanel() {
  const [open, setOpen] = useState(false)
  const [local, setLocal] = useState<MatchStatisticsSnapshot>()
  const [imported, setImported] = useState<{ name: string; snapshot: MatchStatisticsSnapshot }>()
  const [source, setSource] = useState<'local' | 'imported'>('local')
  const [mode, setMode] = useState<MatchStatisticMode | 'all'>('all')
  const [type, setType] = useState<MatchStatisticType | 'all'>('all')
  const [includeEarly, setIncludeEarly] = useState(false)
  const [earlyBefore, setEarlyBefore] = useState(String(matchSurrenderRewardRound))
  const [clearing, setClearing] = useState(false)
  const [error, setError] = useState('')
  const [fileError, setFileError] = useState('')
  const [notice, setNotice] = useState('')
  const revision = useRef(0)
  const { confirm, confirming } = useGameConfirm()

  useEffect(() => {
    if (!open || clearing || source !== 'local') return
    async function refresh() {
      const request = ++revision.current
      try {
        const { snapshot } = await requestOnlinePublisher<Response>({ command: 'online-match-statistics' })
        if (request === revision.current) { setLocal(snapshot); setError('') }
      } catch (error) {
        if (request === revision.current) setError(error instanceof Error ? error.message : t('无法读取联机对局统计。'))
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 5000)
    return () => { revision.current++; window.clearInterval(timer) }
  }, [open, clearing, source])

  const snapshot = source === 'local' ? local : imported?.snapshot
  const cutoff = Number(earlyBefore)
  const summary = summarizeMatchStatistics(snapshot ?? empty, { mode, type, includeEarly,
    earlyBefore: validRewardRound(cutoff) ? cutoff : matchSurrenderRewardRound })
  const combatSamples = summary.combat[0].values.count
  const metrics = [
    ...fields.map(([key, label]) => ({ key, label, values: summary[key], percentage: key === 'surrender' || key === 'humanWin', showTotal: false })),
    ...summary.combat.map(metric => ({ ...metric, percentage: false, showTotal: true })),
  ]

  async function importSnapshot(file: File) {
    setFileError('')
    try {
      const value: unknown = JSON.parse(await file.text())
      if (!isMatchStatistics(value)) throw new Error()
      setImported({ name: file.name, snapshot: value })
      setSource('imported')
      setNotice('')
    } catch { setFileError(t('无法读取此统计文件，请选择导出的联机对局统计 JSON。')) }
  }

  function exportSnapshot() {
    if (!snapshot) return
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'tsod-online-match-statistics.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function clearStatistics() {
    const name = mode === 'all' ? undefined : t(matchStatisticModes[mode])
    if (!await confirm({
      title: name ? t('清空「{mode}」的联机对局统计？', { mode: name }) : t('清空本机所有联机对局统计？'),
      description: name ? t('会清空所选模式下所有对局类型的统计。此操作无法撤销。')
        : t('所有模式的累计统计将清空，新结算的对局会重新累计。此操作无法撤销。'),
      confirmLabel: t('清空统计'),
    })) return
    revision.current++
    setClearing(true)
    setNotice('')
    try {
      const { snapshot } = await requestOnlinePublisher<Response>({ command: 'reset-online-match-statistics', mode: mode === 'all' ? undefined : mode })
      setLocal(snapshot)
      setError('')
      setNotice(name ? t('已清空「{mode}」的联机对局统计。', { mode: name }) : t('已清空本机联机对局统计。'))
    } catch (error) {
      setError(error instanceof Error ? error.message : t('无法清空联机对局统计。'))
    } finally { setClearing(false) }
  }

  return <section className="lobby-panel ai-tools">
    <details onToggle={event => {
      if (event.target === event.currentTarget) setOpen(event.currentTarget.open)
    }}>
      <summary>{t('联机对局统计')}</summary>
      {open && <>
        <p>{t('累计正式开战并正常结算的联机对局。挑战、教程、娱乐桌、断线判负及异常中止不计入。')}</p>
        <div className="lobby-actions card-statistics-filters">
          <label>{t('数据来源')}<select value={source} onChange={event => setSource(event.currentTarget.value === 'imported' ? 'imported' : 'local')}>
            <option value="local">{t('本机联机服')}</option>
            {imported && <option value="imported">{t('已导入的统计')} · {imported.name}</option>}
          </select></label>
          <label>{t('对局模式')}<select value={mode} onChange={event => setMode(event.currentTarget.value as typeof mode)}>
            <option value="all">{t('全部模式')}</option>
            {Object.entries(matchStatisticModes).map(([key, name]) => <option value={key} key={key}>{t(name)}</option>)}
          </select></label>
          <label>{t('对局类型')}<select value={type} onChange={event => setType(event.currentTarget.value as typeof type)}>
            <option value="all">{t('全部类型')}</option>
            {Object.entries(matchStatisticTypes).map(([key, name]) => <option value={key} key={key}>{t(name)}</option>)}
          </select></label>
          <label>{t('提前投降轮数阈值')}<input type="number" min={1} step={1} value={earlyBefore}
            onChange={event => setEarlyBefore(event.currentTarget.value)} onBlur={() => {
              if (!validRewardRound(cutoff)) setEarlyBefore(String(matchSurrenderRewardRound))
            }} /></label>
        </div>
        <label className="online-actions"><input type="checkbox" checked={includeEarly}
          onChange={event => setIncludeEarly(event.currentTarget.checked)} />
          {t('显示第 {round} 轮前主动投降的对局', { round: validRewardRound(cutoff) ? cutoff : matchSurrenderRewardRound })}</label>
        <div className="lobby-actions card-statistics-filters">
          <button type="button" className="lobby-button" onClick={exportSnapshot} disabled={!snapshot}>{t('导出统计 JSON')}</button>
          <label>{t('导入统计 JSON')}<input type="file" accept=".json,application/json" onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void importSnapshot(file)
          }} /></label>
          <button type="button" className="lobby-button" disabled={source !== 'local' || clearing || confirming}
            onClick={() => void clearStatistics()}>{t(mode === 'all' ? '清空全部联机对局统计' : '清空所选模式统计')}</button>
        </div>
        {(source === 'local' && error || fileError) && <p role="alert">{source === 'local' && error || fileError}</p>}
        {notice && <p role="status">{notice}</p>}
        {snapshot ? <>
          <p>{t('符合筛选的对局 {count} 局', { count: summary.matches })}
            {!includeEarly && ' · ' + t('已排除提前投降 {count} 局', { count: summary.earlyExcluded })}
            {snapshot.updatedAt && ' · ' + t('最后更新 {time}', { time: new Date(snapshot.updatedAt).toLocaleString() })}</p>
          <p>{t('轮数达到上限而平局：{count}', { count: combatSamples ? summary.limitDraws.rounds : '—' })}
            {' · '}{t('牌手回合数达到上限而平局：{count}', { count: combatSamples ? summary.limitDraws.turns : '—' })}</p>
          <div className="card-statistics-scroll"><table>
            <thead><tr>{['指标', '样本', '合计', '平均数', '中位数', '方差'].map(label => <th scope="col" key={label}>{t(label)}</th>)}</tr></thead>
            <tbody>{metrics.map(({ key, label, values, percentage, showTotal }) => {
              const { count, total, mean, median, variance } = values
              return <tr key={key}><th scope="row">{t(label)}</th><td>{count}</td><td>{formatValue(showTotal ? total : null)}</td>
                <td>{formatValue(mean, percentage)}</td><td>{formatValue(median, percentage)}</td><td>{formatValue(variance, false, true)}</td></tr>
            })}</tbody>
          </table></div>
          <p>{t('平局没有获胜方生命样本。胜负和投降按 0／1 计算方差。')}</p>
          <p>{t('战斗指标合计双方的结算结果。有效治疗扣除溢出，有效伤害扣除过量伤害。旧对局没有这些新增数据。')}</p>
          {summary.groups.length > 0 && <div className="card-statistics-scroll"><table>
            <thead><tr>{['对局模式', '对局类型', '对局数'].map(label => <th scope="col" key={label}>{t(label)}</th>)}</tr></thead>
            <tbody>{summary.groups.map(group => <tr key={group.mode + group.type}>
              <th scope="row">{t(matchStatisticModes[group.mode])}</th><td>{t(matchStatisticTypes[group.type])}</td><td>{group.count}</td>
            </tr>)}</tbody>
          </table></div>}
        </> : !error && <p>{t('正在加载联机对局统计…')}</p>}
      </>}
    </details>
  </section>
}

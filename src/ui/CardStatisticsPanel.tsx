import { t } from './language'
import { useEffect, useMemo, useRef, useState } from 'react'
import { battleCatalog } from '../data/collection'
import { onlineCardStatModes, trainingCardStatSources, type CardStatistics, type CardStatRow, type OnlineCardStatMode,
  type OnlineCardStatSource } from '../data/cardStatistics'
import { matchStatisticModes, matchStatisticTypes, type MatchStatisticType } from '../data/onlineMatchStatistics'
import { displayCardName } from './cardLanguage'
import { useGameConfirm } from './GameConfirm'
import { requestOnlinePublisher } from './requestOnlinePublisher'
import { compareSortValues, SortableTableHeader, type TableSort } from './SortableTableHeader'

const trainingNames = {
  'training-heavy': '本地重训练', 'training-medium': '本地中训练', 'training-light': '本地轻训练',
}
type OnlineGroup = { mode: OnlineCardStatMode; type: MatchStatisticType; key: OnlineCardStatSource }
const onlineGroups = (Object.keys(onlineCardStatModes) as OnlineCardStatMode[]).flatMap(mode =>
  Object.entries(onlineCardStatModes[mode]).map(([type, key]) => ({ mode, type, key }) as OnlineGroup))
const cards = [
  ...Object.values(battleCatalog.units).map(card => ({ ...card, kind: 'unit' as const })),
  ...Object.values(battleCatalog.cards).map(card => ({ ...card, kind: 'card' as const })),
]
const knownCardIds = new Set(cards.map(card => card.id))
const rate = (n: number, total: number) => total ? n / total : undefined
const percent = (n: number, total: number) => total ? (100 * n / total).toFixed(1) + '%' : '—'
const metrics = {
  included: { label: '携带样本', value: (row: CardStatRow) => row.included },
  inclusionRate: { label: '携带率', value: (row: CardStatRow) => rate(row.included, row.seats) },
  includedWinRate: { label: '携带胜率', value: (row: CardStatRow) => rate(row.includedWins, row.included) },
  played: { label: '登场／打出样本', value: (row: CardStatRow) => row.played },
  playRate: { label: '登场／打出率', value: (row: CardStatRow) => rate(row.played, row.seats) },
  playedWinRate: { label: '登场／打出胜率', value: (row: CardStatRow) => rate(row.playedWins, row.played) },
  firstRound: { label: '平均首次轮数', value: (row: CardStatRow) => rate(row.firstRoundSum, row.played) },
}
type StatColumn = 'name' | keyof typeof metrics
type Response = { sources: CardStatistics }

export default function CardStatisticsPanel() {
  const [open, setOpen] = useState(false)
  const [source, setSource] = useState<'training' | 'online'>('training')
  const [mode, setMode] = useState<OnlineCardStatMode | 'all'>('all')
  const [type, setType] = useState<MatchStatisticType | 'all'>('all')
  const [tier, setTier] = useState<typeof trainingCardStatSources[number] | 'all'>('all')
  const [kind, setKind] = useState<'all' | 'unit' | 'card'>('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const [showEmpty, setShowEmpty] = useState(false)
  const [sort, setSort] = useState<TableSort<StatColumn>>({ column: 'played', direction: 'descending' })
  const [statistics, setStatistics] = useState<CardStatistics>()
  const [clearing, setClearing] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const revision = useRef(0)
  const { confirm, confirming } = useGameConfirm()

  async function refresh() {
    const request = ++revision.current
    try {
      const { sources } = await requestOnlinePublisher<Response>({ command: 'card-statistics' })
      if (request === revision.current) {
        setStatistics(sources)
        setError('')
      }
    } catch (error) {
      if (request === revision.current) setError(error instanceof Error ? error.message : '无法读取卡牌统计。')
    }
  }

  useEffect(() => {
    if (!open || clearing) return
    void refresh()
    const timer = window.setInterval(() => void refresh(), 5000)
    return () => { revision.current++; window.clearInterval(timer) }
  }, [open, clearing])

  const groups = useMemo(() => onlineGroups.filter(group => (mode === 'all' || group.mode === mode) &&
    (type === 'all' || group.type === type)), [mode, type])
  const buckets = useMemo(() => (source === 'training' ? tier === 'all' ? trainingCardStatSources : [tier] : groups.map(group => group.key))
    .flatMap(key => statistics?.[key] ?? []), [source, tier, groups, statistics])
  const onlineBreakdown = source === 'online' ? groups.flatMap(group => {
    const seats = statistics?.[group.key]?.seats
    return seats ? [{ ...group, seats }] : []
  }) : []
  const resetMode = source === 'training' ? 'training' : mode === 'all' ? undefined : mode
  const search = query.trim().toLowerCase()
  const rows = useMemo(() => {
    const retiredCards = [...new Set(Object.values(statistics ?? {}).flatMap(bucket => Object.keys(bucket.cards)))]
      .filter(id => !knownCardIds.has(id)).map(id => ({ id, name: id, kind: 'retired' as const }))
    return [...cards, ...retiredCards].flatMap(card => {
      const name = displayCardName(card.name, card.id)
      if (kind !== 'all' && card.kind !== kind || search &&
          ![name, card.name, card.id].some(value => value.toLowerCase().includes(search))) return []
      const row: CardStatRow = { seats: 0, included: 0, includedWins: 0, played: 0, playedWins: 0, firstRoundSum: 0 }
      for (const bucket of buckets) {
        const stat = bucket.cards[card.id]
        row.seats += stat?.seats ?? bucket.seats
        if (stat) {
          row.included += stat.included
          row.includedWins += stat.includedWins
          row.played += stat.played
          row.playedWins += stat.playedWins
          row.firstRoundSum += stat.firstRoundSum
        }
      }
      return showEmpty || search || row.included || row.played ? [{ ...row, name, id: card.id }] : []
    }).sort((a, b) => {
      const column = sort.column
      const av = column === 'name' ? a.name : metrics[column].value(a)
      const bv = column === 'name' ? b.name : metrics[column].value(b)
      return compareSortValues(av, bv, sort.direction) || a.name.localeCompare(b.name, 'zh-CN')
    })
  }, [statistics, buckets, kind, search, sort, showEmpty])

  async function clearStatistics(request: { command: 'reset-card-statistics'; id: string } |
    { command: 'reset-card-statistics-mode'; mode: 'training' | OnlineCardStatMode }, message: string) {
    revision.current++
    setClearing(true)
    setError('')
    setNotice('')
    try {
      const { sources } = await requestOnlinePublisher<Response>(request)
      setStatistics(sources)
      setNotice(message)
      if (request.command === 'reset-card-statistics') setSelected('')
    } catch (error) {
      setError(error instanceof Error ? error.message : '无法清除卡牌统计。')
    } finally { setClearing(false) }
  }

  async function clearSelected() {
    const card = rows.find(row => row.id === selected)
    if (!card || !await confirm({
      title: t('清除「{card}」的卡牌统计？', { card: card.name }),
      description: t('会清除这张牌在所有来源里的历史样本。此后结算的新对局会重新累计。'),
      confirmLabel: t('清除全部样本'),
    })) return
    await clearStatistics({ command: 'reset-card-statistics', id: card.id },
      t('已清除「{card}」的全部卡牌统计样本。', { card: card.name }))
  }

  async function clearMode() {
    if (!resetMode) return
    const name = t(resetMode === 'training' ? '本地训练' : matchStatisticModes[resetMode])
    if (!await confirm({
      title: t('清空「{mode}」的卡牌统计？', { mode: name }),
      description: t(resetMode === 'training' ? '会清空本地训练所有档位的卡牌统计。此操作无法撤销。'
        : '会清空所选模式下所有卡牌和对局类型的统计。此操作无法撤销。'),
      confirmLabel: t('清空统计'),
    })) return
    await clearStatistics({ command: 'reset-card-statistics-mode', mode: resetMode },
      t('已清空「{mode}」的卡牌统计。', { mode: name }))
  }

  return <section className="lobby-panel ai-tools">
    <details onToggle={event => {
      if (event.target === event.currentTarget) setOpen(event.currentTarget.open)
    }}>
      <summary>{t("卡牌统计")}</summary>
      {open && <>
        <p>{t("每局双方各计一个样本。同一张牌在同一方一局内只计一次，轮数取首次。登场和打出包括通过效果生成、置场或释放的牌。")}</p>
        <div className="lobby-actions card-statistics-filters">
          <label>{t("数据来源")}<select value={source} onChange={event => setSource(event.currentTarget.value as typeof source)}>
            <option value="training">{t('本地训练')}</option>
            <option value="online">{t('本机联机服')}</option>
          </select></label>
          {source === 'training' ? <label>{t('训练档位')}<select value={tier} onChange={event => setTier(event.currentTarget.value as typeof tier)}>
            <option value="all">{t('全部档位')}</option>
            {trainingCardStatSources.map(key => <option key={key} value={key}>{t(trainingNames[key])}</option>)}
          </select></label> : <>
            <label>{t('对局模式')}<select value={mode} onChange={event => setMode(event.currentTarget.value as typeof mode)}>
              <option value="all">{t('全部模式')}</option>
              {(Object.keys(onlineCardStatModes) as OnlineCardStatMode[]).map(key =>
                <option key={key} value={key}>{t(matchStatisticModes[key])}</option>)}
            </select></label>
            <label>{t('对局类型')}<select value={type} onChange={event => setType(event.currentTarget.value as typeof type)}>
              <option value="all">{t('全部类型')}</option>
              {Object.entries(matchStatisticTypes).map(([key, name]) => <option value={key} key={key}>{t(name)}</option>)}
            </select></label>
          </>}
          <label>{t("牌型")}<select value={kind} onChange={event => setKind(event.currentTarget.value as typeof kind)}>
            <option value="all">{t("全部")}</option><option value="unit">{t("随从")}</option><option value="card">{t("游戏牌")}</option>
          </select></label>
          <label>{t("搜索牌名")}<input type="search" value={query} onChange={event => setQuery(event.currentTarget.value)} /></label>
        </div>
        <label className="ai-training-totals"><input type="checkbox" checked={showEmpty}
          onChange={event => setShowEmpty(event.currentTarget.checked)} /><span>{t("显示无样本的牌")}</span></label>
        <div className="lobby-actions card-statistics-filters">
          <button type="button" className="lobby-button" disabled={clearing} onClick={() => void refresh()}>{t("刷新数据")}</button>
          <button type="button" className="lobby-button" disabled={!resetMode || clearing || confirming}
            onClick={() => void clearMode()}>{t(source === 'online' ? '清空所选模式统计' : '清空本地训练卡牌统计')}</button>
        </div>
        {error && <p role="alert">{t(error)}</p>}
        {notice && <p role="status">{notice}</p>}
        {statistics && <p>{t('当前来源共有 {count} 个席位样本。胜率按胜局计，平局纳入分母。',
          { count: buckets.reduce((sum, item) => sum + item.seats, 0).toLocaleString() })}</p>}
        {rows.length ? <>
          <div className="lobby-actions">
            <label>{t("要清除样本的卡牌")}<select value={rows.some(row => row.id === selected) ? selected : ''}
              onChange={event => setSelected(event.currentTarget.value)}>
              <option value="">{t("选择卡牌")}</option>
              {rows.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
            </select></label>
            <button type="button" className="lobby-button quiet" disabled={clearing || confirming || !rows.some(row => row.id === selected)}
              onClick={() => void clearSelected()}>{t("清除所选卡牌样本")}</button>
          </div>
          <div className="card-statistics-scroll"><table>
            <thead><tr>
              <SortableTableHeader column="name" sort={sort} onSort={setSort} first="ascending">{t("卡牌")}</SortableTableHeader>
              {(Object.keys(metrics) as (keyof typeof metrics)[]).map(column =>
                <SortableTableHeader key={column} column={column} sort={sort} onSort={setSort}
                  first={column === 'firstRound' ? 'ascending' : 'descending'}>{t(metrics[column].label)}</SortableTableHeader>)}
            </tr></thead>
            <tbody>{rows.map(row => <tr key={row.id}><th scope="row">{row.name}</th>
              <td>{row.included}</td><td>{percent(row.included, row.seats)}</td><td>{percent(row.includedWins, row.included)}</td>
              <td>{row.played}</td><td>{percent(row.played, row.seats)}</td><td>{percent(row.playedWins, row.played)}</td>
              <td>{row.played ? (row.firstRoundSum / row.played).toFixed(1) : '—'}</td>
            </tr>)}</tbody>
          </table></div>
        </> : statistics && <p>{t("当前筛选没有卡牌样本。")}</p>}
        {onlineBreakdown.length > 0 && <div className="card-statistics-scroll"><table>
          <thead><tr>{['对局模式', '对局类型', '席位样本'].map(label => <th scope="col" key={label}>{t(label)}</th>)}</tr></thead>
          <tbody>{onlineBreakdown.map(group => <tr key={group.key}>
            <th scope="row">{t(matchStatisticModes[group.mode])}</th><td>{t(matchStatisticTypes[group.type])}</td><td>{group.seats}</td>
          </tr>)}</tbody>
        </table></div>}
      </>}
    </details>
  </section>
}

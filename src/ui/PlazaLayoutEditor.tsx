import { useEffect, useRef, useState } from 'react'
import { defaultFourSymbolRules, type FourSymbolRules } from '../data/fourSymbols'
import { defaultGameHallWalkers, defaultPlazaDwell, defaultPlazaEntrances, defaultPlazaLayout, movePlazaMarker, organizePlazaLayout, plazaEntrances, plazaExitLayouts,
  plazaGridCoordinates, plazaTableGameNames, plazaTableGames, plazaTableModeNames, plazaTableModes, plazaTableName, snapPlazaLayout, validPlazaLayout,
  type PlazaEntrance, type PlazaLayout, type PlazaPoint, type PlazaTableGame, type PlazaTableMode } from '../data/plazaLayout'
import { queueModeName } from '../data/onlineProtocol'
import { requestOnlinePublisher } from './OnlinePublisher'
import { PlazaEdgeExit, PlazaMap, PlazaPortalFace, PlazaTableFace, plazaPlacement, pointOnPlaza } from './PlazaMap'
import { orderPlazaGuests, type PlazaQueueControls, type PlazaQueueEntry } from '../data/plazaQueue'
import { PlazaQueuePanel } from './PlazaQueuePanel'
import { displayTableName } from './displayNames'
import { t } from './language'

type Marker = number | PlazaEntrance
type LayoutStep = { layout: PlazaLayout; selected?: Marker }

const fourSymbolOptions = [
  ['showHand', '起手可查看全部主牌'], ['extraTurn', '抢牌者获得额外回合'],
  ['claimWin', '抢牌可直接胡牌'], ['recycle', '牌池耗尽时洗回展示区'],
] as const
const exitLabels = { top: '上侧', right: '右侧', bottom: '下侧', left: '左侧' } as const

export function PlazaLayoutEditor({ onSaved, guests, localQueue }: {
  onSaved?: (layout: PlazaLayout) => void; guests: readonly Omit<PlazaQueueEntry, 'status'>[]; localQueue?: PlazaQueueControls
}) {
  const [draft, setDraft] = useState<PlazaLayout>()
  const [selected, setSelected] = useState<Marker>()
  const [inGameHall, setGameHall] = useState(false)
  const [exitPreview, setExitPreview] = useState(-1)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [history, setHistory] = useState<LayoutStep[]>([])
  const current = useRef<PlazaLayout>(undefined)
  const drag = useRef<{ id: Marker; dx: number; dy: number; bounds: DOMRect; before: LayoutStep } | undefined>(undefined)

  function remember(step: LayoutStep) {
    setHistory(steps => [...steps.slice(-59), step])
  }

  function edit(next: PlazaLayout, track = true) {
    if (track && current.current) {
      if (JSON.stringify(current.current) === JSON.stringify(next)) return
      remember({ layout: current.current, selected })
    }
    current.current = next
    setDraft(next)
    setStatus('')
  }

  function undo() {
    const step = history.at(-1)
    if (!step || drag.current || busy) return
    edit(step.layout, false)
    setSelected(step.selected)
    if (step.selected !== undefined) setGameHall(!!step.layout.tables.find(table => table.id === step.selected)?.game)
    setHistory(history.slice(0, -1))
  }

  useEffect(() => {
    let disposed = false
    void requestOnlinePublisher<{ layout?: PlazaLayout }>({ command: 'plaza-draft' }).then(({ layout }) => {
      if (!disposed) {
        current.current = snapPlazaLayout(validPlazaLayout(layout) ? layout : defaultPlazaLayout)
        setDraft(current.current)
      }
    }, failure => { if (!disposed) setError(failure.message) })
    return () => { disposed = true }
  }, [])

  function move(id: Marker, point: PlazaPoint, track = true, dx = 0, dy = 0) {
    const layout = current.current
    if (!layout) return
    const to = movePlazaMarker(point, typeof id === 'number' ? 'table' : 'entrance', dx, dy)
    edit(typeof id === 'number' ? { ...layout, tables: layout.tables.map(table => table.id === id ? { ...table, ...to } : table) }
      : { ...layout, entrances: { ...(layout.entrances ?? defaultPlazaEntrances), [id]: to } }, track)
  }

  async function save() {
    if (!validPlazaLayout(draft)) return
    setBusy(true)
    setStatus('')
    setError('')
    try {
      const { layout } = await requestOnlinePublisher<{ layout: PlazaLayout }>({ command: 'save-plaza-draft', layout: draft })
      current.current = layout
      setDraft(layout)
      onSaved?.(layout)
      setStatus('广场布局已保存。可到本地广场试玩，点击「更新联机服」可同步至联机版。')
    } catch (failure) { setError(failure instanceof Error ? failure.message : '无法保存广场布局。') }
    finally { setBusy(false) }
  }

  const selectedTable = draft?.tables.find(table => table.id === selected)
  const fourSymbolRules = selectedTable?.game === 'four-symbols' ? selectedTable.fourSymbolRules ?? defaultFourSymbolRules : undefined
  const dwell = draft?.dwell ?? defaultPlazaDwell
  const entrances = draft?.entrances ?? defaultPlazaEntrances
  const areaTables = (draft?.tables ?? []).filter(table => !!table.game === inGameHall)
  const walkerField = inGameHall ? 'gameHallWalkers' : 'walkers'
  const previewExits = plazaExitLayouts[exitPreview] ?? [inGameHall ? 'left' : 'right'] as const
  const markers = [...areaTables.map(table => ({ ...table, kind: 'table' as const,
    label: table.game ? t(plazaTableGameNames[table.game]) : displayTableName(plazaTableName(table)) })),
    ...(inGameHall ? [] : plazaEntrances.map(id => ({ ...entrances[id], id, kind: 'entrance' as const, label: t(queueModeName[id]) })))]
  const marker = markers.find(item => item.id === selected)
  const coordinates = marker && plazaGridCoordinates(marker)

  function addTable(game?: PlazaTableGame) {
    if (!draft || draft.tables.length >= 24) return
    const id = draft.tables.reduce((highest, table) => Math.max(highest, table.id), 0) + 1
    setGameHall(!!game)
    setSelected(id)
    edit({ ...draft, tables: [...draft.tables, { id, ...movePlazaMarker({ x: .5, y: .49 }, 'table'), game }] })
  }

  function editFourSymbolRules(rules: FourSymbolRules) {
    if (draft) edit({ ...draft, tables: draft.tables.map(table => table.id === selected ? { ...table, fourSymbolRules: rules } : table) })
  }

  return <section className="lobby-panel settings-panel plaza-editor" aria-label={t('联机广场编辑')}>
    <h2>{t('联机广场编辑')}</h2>
    {draft && <fieldset disabled={busy}>
      <div className="online-actions">
        <label>{t(inGameHall ? '游戏厅人机总数' : '广场人机总数')} <input key={walkerField} type="number"
          min={0} max={20} value={draft[walkerField] ?? defaultGameHallWalkers}
          onChange={event => edit({ ...draft, [walkerField]: Math.max(0, Math.min(20, Math.trunc(event.target.valueAsNumber || 0))) })} /></label>
        <button type="button" className="lobby-button" disabled={draft.tables.length >= 24} onClick={() => addTable()}>{t('新建牌桌')}</button>
        <button type="button" className="lobby-button" disabled={draft.tables.length >= 24} onClick={() => addTable(plazaTableGames[0])}>{t('新建游戏桌')}</button>
        <button type="button" className="lobby-button quiet" disabled={!selectedTable}
          onClick={() => { edit({ ...draft, tables: draft.tables.filter(table => table.id !== selected) }); setSelected(undefined) }}>{t('删除所选桌子')}</button>
        <button type="button" className="lobby-button quiet" disabled={!history.length} onClick={undo}>{t('撤销一步')}</button>
        <button type="button" className="lobby-button" onClick={() => {
          const organized = organizePlazaLayout({ ...draft, tables: areaTables })
          const positions = new Map(organized.tables.map(table => [table.id, table]))
          edit({ ...draft, entrances: inGameHall ? draft.entrances : organized.entrances,
            tables: draft.tables.map(table => positions.get(table.id) ?? table) })
        }}>{t(inGameHall ? '一键整理游戏厅' : '一键整理广场')}</button>
        <button type="button" className="lobby-button accent" disabled={!validPlazaLayout(draft)} onClick={() => void save()}>{t('保存广场布局')}</button>
      </div>
      <div className="online-actions">
        {(['min', 'max'] as const).map(limit => <label key={limit}>{t(limit === 'min' ? '最短游荡秒数' : '最长游荡秒数')} <input
          type="number" min={1} max={600} value={dwell[limit] || ''} onChange={event =>
            edit({ ...draft, dwell: { ...dwell, [limit]: Math.trunc(event.target.valueAsNumber || 0) } })} /></label>)}
        {selectedTable?.game ? <label>{t('游戏桌内容')} <select value={selectedTable.game} onChange={event => {
          const game = event.currentTarget.value as PlazaTableGame
          edit({ ...draft, tables: draft.tables.map(table => table.id === selected ? {
            ...table, game, fourSymbolRules: game === 'four-symbols' ? table.fourSymbolRules : undefined,
          } : table) })
        }}>{plazaTableGames.map(game => <option key={game} value={game}>{t(plazaTableGameNames[game])}</option>)}</select></label> : <>
        <label><input type="checkbox" disabled={!selectedTable} checked={!!selectedTable?.ai}
          onChange={event => edit({ ...draft, tables: draft.tables.map(table => table.id === selected
            ? { ...table, ai: event.target.checked } : table) })} />{t('所选桌为人机专用桌')}</label>
        <label><input type="checkbox" disabled={!selectedTable} checked={!!selectedTable?.team}
          onChange={event => edit({ ...draft, tables: draft.tables.map(table => table.id === selected
            ? { ...table, team: event.target.checked || undefined } : table) })} />{t('所选桌为 2v2 牌桌')}</label>
        <label>{t('所选桌模式')} <select disabled={!selectedTable} value={selectedTable?.mode ?? 'classic'} onChange={event => {
          const mode = event.currentTarget.value as PlazaTableMode
          edit({ ...draft, tables: draft.tables.map(table => table.id === selected ? { ...table, mode } : table) })
        }}>{plazaTableModes.map(mode => <option key={mode} value={mode}>{t(plazaTableModeNames[mode])}</option>)}</select></label></>}
      </div>
      {fourSymbolRules && <fieldset className="plaza-game-rules">
        <legend>{t('四象数字博弈规则')}</legend>
        <div className="online-actions">
          <label>{t('胡牌门槛')} <input type="number" min={1000} max={100000} step={1000} value={fourSymbolRules.threshold || ''}
            onChange={event => editFourSymbolRules({ ...fourSymbolRules, threshold: Number(event.target.value) })} /></label>
          <label>{t('每次行动秒数')} <input type="number" min={5} max={120} step={1} value={fourSymbolRules.seconds || ''}
            onChange={event => editFourSymbolRules({ ...fourSymbolRules, seconds: Number(event.target.value) })} /></label>
          {fourSymbolOptions.map(([key, label]) => <label key={key}><input type="checkbox" checked={fourSymbolRules[key]}
            onChange={event => editFourSymbolRules({ ...fourSymbolRules, [key]: event.target.checked })} />{t(label)}</label>)}
        </div>
      </fieldset>}
      <p className="page-note">{t('桌子和传送门会吸附到整数格点，也可用方向键逐格移动。')}
        {coordinates && <output> {t('当前坐标（{x}，{y}）', coordinates)}</output>}</p>
      <p className="page-note">{t('一键整理会从交错、矩形和环形中选择最接近当前摆位的一种，传送门会恢复默认位置。')}</p>
      {!inGameHall && areaTables.reduce((count, table) => count + (table.ai ? table.team ? 4 : 2 : 0), 0) > draft.walkers &&
        <p className="page-note">{t('当前人机数量无法坐满所有人机桌。人机会优先坐满 1v1 桌。')}</p>}
      {dwell.min < 1 || dwell.max < dwell.min || dwell.max > 600 ? <p className="profile-error">{t('游荡时间须为 1–600 秒，最短时间不能超过最长时间。')}</p> : null}
      <div className="online-actions">{([false, true] as const).map(hall => <button key={String(hall)} type="button"
        className="lobby-button" aria-pressed={hall === inGameHall} onClick={() => { setSelected(undefined); setGameHall(hall) }}>
        {t(hall ? '游戏厅' : '广场')}
      </button>)}
        <label>{t('出口布局预览')} <select value={exitPreview} onChange={event => setExitPreview(Number(event.target.value))}>
          <option value={-1}>{t('当前地图出口')}</option>
          {plazaExitLayouts.map((exits, index) => <option key={index} value={index}>{exits.map(edge => t(exitLabels[edge])).join(' / ')}</option>)}
        </select></label>
      </div>
      <div data-plaza-area={inGameHall ? 'game-hall' : 'square'}><PlazaMap tableCount={areaTables.length}>
        {previewExits.map(edge => <PlazaEdgeExit key={edge} edge={edge} />)}
        {markers.map(table => <button type="button" className={table.kind === 'table' ? 'plaza-table-marker' : 'plaza-entrance'} key={table.id}
        style={plazaPlacement(table)} aria-label={table.label} title={table.label} aria-pressed={selected === table.id}
        onClick={() => setSelected(table.id)}
        onPointerDown={event => {
          if (event.button !== 0 || !current.current) return
          const bounds = event.currentTarget.parentElement!.getBoundingClientRect()
          const point = pointOnPlaza(event.clientX, event.clientY, bounds)
          drag.current = { id: table.id, dx: table.x - point.x, dy: table.y - point.y, bounds,
            before: { layout: current.current, selected: table.id } }
          setSelected(table.id)
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={event => {
          const current = drag.current
          if (current?.id !== table.id || !event.currentTarget.hasPointerCapture(event.pointerId)) return
          const point = pointOnPlaza(event.clientX, event.clientY, current.bounds)
          move(table.id, { x: point.x + current.dx, y: point.y + current.dy }, false)
        }}
        onLostPointerCapture={() => {
          const before = drag.current?.before
          drag.current = undefined
          if (before && JSON.stringify(before.layout) !== JSON.stringify(current.current)) remember(before)
        }}
        onKeyDown={event => {
          const shifts: Record<string, PlazaPoint> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
            ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } }
          const shift = shifts[event.key]
          if (!shift) return
          event.preventDefault()
          move(table.id, table, true, shift.x, shift.y)
        }}>{table.kind === 'table' ? <PlazaTableFace table={table} /> : <PlazaPortalFace mode={table.id} />}</button>)}</PlazaMap></div>
      <PlazaQueuePanel draft={orderPlazaGuests(guests, draft.queueOrder).map(guest => ({ ...guest, status: 'waiting' }))}
        local={localQueue} onDraft={queueOrder => edit({ ...draft, queueOrder })} />
    </fieldset>}
    {status && <p role="status">{t(status)}</p>}
    {error && <p className="profile-error" role="alert">{t(error)}</p>}
  </section>
}

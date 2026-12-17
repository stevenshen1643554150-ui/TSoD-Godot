import { t } from "./language"
import { useRef, useState } from 'react'
import { damageOutcomesOf } from '../engine/damageOutcome'
import type { EventStage, EventTrace, GameEvent, PlayerId } from '../engine/events'
import type { Catalog, GameState } from '../engine/model'
import type { DeckList } from '../engine/setup'
import {
  createTesterMatch, exportTesterSnapshot, importTesterSnapshot, manualEventNames, runTesterEvent, testerSubjects,
  type ManualEventType,
} from '../engine/tester'
import { displayCardName } from './cardLanguage'
import { createPresentationRecorder, type PresentationStep } from './presentation/records'

const stages: Record<EventStage, string> = {
  numeric: '数值处理', when: '事件发生时', resolve: '事件结算', after: '事件发生后', post: '事后处理',
}
const traceLabels: Record<EventTrace['kind'], string> = {
  stage: '进入', paused: '暂停', resumed: '恢复', resolved: '完成', skipped: '取消', value: '数值修改',
}
const statusLabels: Record<GameEvent['status'], string> = {
  queued: '等待', running: '执行中', paused: '暂停', resolved: '完成', skipped: '取消',
}
const snapshotKey = 'dimension-summon.event-tester.v1'

function EventTree({ state }: { state: GameState }) {
  const children = new Map<number | null, GameEvent[]>()
  const timeline = new Map<number, { trace: EventTrace; order: number }[]>()
  for (const item of [...state.history, ...state.eventQueue]) {
    const siblings = children.get(item.parentId) ?? []
    siblings.push(item)
    children.set(item.parentId, siblings)
  }
  for (const [index, trace] of state.eventTrace.entries()) {
    const rows = timeline.get(trace.eventId) ?? []
    rows.push({ trace, order: index + 1 })
    timeline.set(trace.eventId, rows)
  }
  const roots = children.get(null) ?? []
  const visibleRoot = state.eventStack[0] ?? roots.at(-1)?.id

  function branch(record: GameEvent, expanded: boolean) {
    const numbers = record.originalValue !== undefined
      ? ' ' + t('· 原始 {original} → 待结算 {pending} → 实际 {settled}',
        { original: record.originalValue, pending: record.pendingValue, settled: record.settledValue ?? '—' }) : ''
    return <li key={record.id}>
      <details open={expanded || undefined}>
        <summary>#{record.id} {t(manualEventNames[record.type as ManualEventType] ?? record.type)} · {t(statusLabels[record.status])} · {t(stages[record.stage])}{numbers}</summary>
        <p>{t('来源 {source} · 目标 {targets} · 父事件 {parent} · 创建顺序 {sequence}',
          { source: record.sourceId, targets: record.targets.join(', ') || '—', parent: record.parentId ?? '—', sequence: record.sequence })}</p>
        {damageOutcomesOf(state, record).map(hit => <p key={hit.eventId}>{t('伤害 #{id}', { id: hit.eventId })} · {hit.targetId} {t("· 生命")} {hit.healthBefore} → {hit.healthAfterDamage}
          {hit.reflected && (' · ' + t('反伤'))}
          {hit.savedByTough && (' · ' + t('坚韧抵挡致死伤害'))}
          {hit.kill ? ' · ' + (hit.kill.exact ? '刚好击杀' : '击杀') + ' · 确认事件 #' + hit.kill.eventId : ' · ' + t('无已确认击杀')}
        </p>)}
        {record.result && <p>{t("结算结果")} <code>{JSON.stringify(record.result)}</code></p>}
        {record.handledTriggers.length > 0 && <ul aria-label={t("本事件触发源")}>{record.handledTriggers.map(item =>
          <li key={item.eventId}>{t(stages[item.stage])} · {item.sourceId} → #{item.eventId}</li>)}</ul>}
        <ol aria-label={t("本事件时间线")}>{timeline.get(record.id)?.map(({ trace, order }) =>
          <li key={order}>#{order} {t(traceLabels[trace.kind])} · {t(stages[trace.stage])} · {t('位置 {position}', { position: trace.position })}
            {trace.kind === 'value' && ` · ${trace.sourceId} · ${trace.before} → ${trace.after}`}</li>)}</ol>
        {!!children.get(record.id)?.length && <ol>{children.get(record.id)?.map(child => branch(child, expanded))}</ol>}
      </details>
    </li>
  }
  return <ol className="event-tree" aria-label={t("事件嵌套树")}>{roots.map(root => branch(root, root.id === visibleRoot))}</ol>
}

export function EventTester({ state, catalog, deck, onState, onHalt, busy, authorize }: {
  state: GameState; catalog: Catalog; deck: DeckList
  onState: (state: GameState, steps?: PresentationStep[]) => void
  onHalt: () => void
  busy: boolean
  authorize?: () => Promise<void>
}) {
  const [type, setType] = useState<ManualEventType>('RECEIVE_DAMAGE')
  const [playerId, setPlayerId] = useState<PlayerId>('p1')
  const [targetId, setTargetId] = useState('p1-unit-0')
  const [amount, setAmount] = useState('4')
  const [seed, setSeed] = useState('32')
  const [snapshot, setSnapshot] = useState('')
  const [message, setMessage] = useState('')
  const checking = useRef(false)
  const latest = useRef(state)
  latest.current = state
  const targets = testerSubjects(state, playerId, type, catalog)
  const target = targets.find(item => item.id === targetId)?.id ?? targets[0]?.id ?? ''
  const hasAmount = type === 'RECEIVE_DAMAGE' || type === 'DEAL_DAMAGE' || type === 'HEAL'

  async function attempt(work: () => void) {
    if (checking.current) return
    checking.current = true
    setMessage('')
    try {
      if (authorize) await authorize()
      if (latest.current !== state) throw new Error('场面已经更新，请重试。')
      work()
    }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)) }
    finally { checking.current = false }
  }

  return <details className="event-tester" open>
    <summary>{t("对局控制台")}</summary>
    <section aria-label={t("事件调试器")}>
      <form onSubmit={submit => {
        submit.preventDefault()
        attempt(() => {
          const recorder = createPresentationRecorder(state, catalog)
          onState(runTesterEvent(state, catalog, { type, playerId, targetId: target, amount: Number(amount) }, recorder.observe),
            recorder.steps)
        })
      }}>
        <label>{t("事件")}<select value={type} onChange={change => setType(change.target.value as ManualEventType)}>
          {Object.entries(manualEventNames).map(([id, name]) => <option value={id} key={id}>{t(name)}</option>)}
        </select></label>
        <label>{t("牌手")}<select value={playerId} onChange={change => setPlayerId(change.target.value as PlayerId)}>
          <option value="p1">{t("玩家一")}</option><option value="p2">{t("玩家二")}</option>
        </select></label>
        <label>{t("目标")}<select value={target} onChange={change => setTargetId(change.target.value)}>
          {targets.map(item => <option value={item.id} key={item.id}>{item.id === playerId ? t(item.name) : displayCardName(item.name)}</option>)}
        </select></label>
        {hasAmount && <label>{t("数值")}<input type="number" min="1" required value={amount} onChange={change => setAmount(change.target.value)} /></label>}
        <button disabled={!target || !!state.pendingChoice || busy}>{t("执行事件")}</button>
      </form>
      <div className="tester-controls">
        <button type="button" disabled={!!state.pendingChoice || state.phase === 'ended' || state.eventsHalted} onClick={() => void attempt(onHalt)}>{t("终结事件")}</button>
        <label>{t("开局种子")}<input type="number" min="0" max="4294967295" value={seed} onChange={change => setSeed(change.target.value)} /></label>
        <button onClick={() => attempt(() => {
          if (!seed.trim()) throw new Error('请输入开局种子。')
          onState(createTesterMatch(catalog, deck, Number(seed)))
        })}>{t("按种子新开")}</button>
        <button onClick={() => attempt(() => {
          const encoded = exportTesterSnapshot(state)
          setSnapshot(encoded)
          localStorage.setItem(snapshotKey, encoded)
          setMessage('已保存快照。')
        })}>{t("保存当前快照")}</button>
        <button onClick={() => attempt(() => {
          const encoded = localStorage.getItem(snapshotKey)
          if (!encoded) throw new Error('当前浏览器没有已保存的快照。')
          onState(importTesterSnapshot(encoded, catalog))
          setSnapshot(encoded)
        })}>{t("恢复本地快照")}</button>
        <button disabled={!snapshot.trim()} onClick={() => attempt(() => onState(importTesterSnapshot(snapshot, catalog)))}>{t("从 JSON 恢复")}</button>
      </div>
      <details><summary>{t("快照 JSON")}</summary>
        <textarea aria-label={t("快照 JSON")} value={snapshot} onChange={change => setSnapshot(change.target.value)} />
      </details>
      <p role="status">{message ? t(message) : t('随机数状态 {state}', { state: state.randomState })}</p>
      <EventTree state={state} />
    </section>
  </details>
}

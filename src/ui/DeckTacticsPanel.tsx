import { t } from './language'
import { useEffect, useMemo, useRef, useState } from 'react'
import { battleCatalog } from '../data/collection'
import type { SavedDeck } from '../data/localDecks'
import { deckErrors } from '../engine/deck'
import { aiDeckSignature, createAiExperience, estimatedTrainingWork, forecastGamesForGoal, maxAiTrainingGoal, maxTrainingDepth, totalTraining, trainingRemaining,
  trainingTiers, trainingWeights, validationGameWork, validTrainingDepth, validTrainingLimit, type TrainingCounts, type TrainingTier } from '../engine/aiExperience'
import { discoverRepeatablePayoffs } from '../engine/aiPayoffs'
import { readAiPolicy } from '../engine/aiPolicy'
import type { TacticMatch, TacticTrace } from '../engine/deckTacticAudit'
import { simulationTurnLimit, type SimulationStopReason } from '../engine/simulateMatch'
import { analyzeDeckTactics } from '../engine/deckTactics'
import { turnSearchBudget } from '../engine/aiTurnSearch'
import { matchRoundLimit } from '../engine/model'
import type { BatchTrainingCheckpoint, TacticWorkerRequest, TacticWorkerResponse } from '../engine/deckTactics.worker'
import { aiTrainingStorageKey, clearLocalDeckExperience, readAiTraining, readAiTrainingDepths, readAiTrainingLimits, replaceLocalDeckExperience,
  readTrainingIssues, recordTrainingIssue, saveAiTrainingDepths, saveAiTrainingLimits, trainingIssuesStorageKey, type TrainingIssues } from './localAiTraining'
import { requestOnlinePublisher } from './requestOnlinePublisher'
import { displayDeckName } from './displayNames'
import { useGameConfirm } from './GameConfirm'
import { clearBatchTraining, readBatchTraining, writeBatchTraining } from './batchTrainingStorage'
import { compareSortValues, SortableTableHeader, type SortValue, type TableSort } from './SortableTableHeader'
import './training-progress-overlay.css'

const failures: Record<NonNullable<TacticTrace['failure']>, string> = {
  component: '未拿到关键牌', unit: '核心随从未能有效入场', threshold: '印记技能未用完',
  spent: '技能已用完，未完成替换', bootstrap: '未启动额外回合', deck: '启动后牌堆未抽空', interrupted: '循环未维持三回合',
  'empty-draw': '循环准备期间空抽判负',
}
const modes = { search: '通用搜索', analysis: '启用战术分析', training: '学习对局' }
const tierNames = { heavy: '重训练', medium: '中训练', light: '轻训练' }
type ExperienceColumn = 'name' | 'local' | 'server' | 'progress' | 'status' | 'winRate' | 'forecast' | 'unfinished'
const experienceStates = ['当前不可训练', '未设置局数', '尚未积累', '积累中', '已达标'] as const
const stopLabels: Record<SimulationStopReason, string> = {
  actions: '行动数到上限', turns: '回合数到上限', both: '同时达到行动和回合上限',
  'no-action': '无可继续执行的操作', rejected: '引擎拒绝操作', 'event-chain': '事件链保护',
}
const stopReasons = Object.keys(stopLabels) as SimulationStopReason[]
type TierSelection = { tier: TrainingTier; one: boolean }
const winRate = (wins: number | undefined, games: number | undefined) =>
  wins !== undefined && games ? Math.round(wins * 100 / games) + '%' : '—'

export default function DeckTacticsPanel({ personal, examples, banned, focus, retrain, onRetrainHandled }: {
  personal: readonly SavedDeck[]; examples: readonly SavedDeck[]; banned: readonly string[]; focus?: SavedDeck
  retrain?: SavedDeck; onRetrainHandled?: () => void
}) {
  const eligible = (deck: SavedDeck) => !deck.invalidCode && !deckErrors(battleCatalog, deck).length &&
    !deck.cards.some(id => banned.includes(id))
  const pool = [...new Map(examples.filter(eligible).map(deck => [aiDeckSignature(deck), deck])).values()]
  const decks = [...pool, ...personal.filter(eligible)]
  const [selected, setSelected] = useState('')
  const [pairs, setPairs] = useState(4)
  const [limits, setLimits] = useState(readAiTrainingLimits)
  const [limitInputs, setLimitInputs] = useState(() => ({ heavy: String(limits.heavy), medium: String(limits.medium), light: String(limits.light) }))
  const [depths, setDepths] = useState(readAiTrainingDepths)
  const [depthInputs, setDepthInputs] = useState(() => ({ heavy: String(depths.heavy), medium: String(depths.medium), light: String(depths.light) }))
  const [depthSaveFailed, setDepthSaveFailed] = useState(false)
  const [showTotals, setShowTotals] = useState(false)
  const [experienceSort, setExperienceSort] = useState<TableSort<ExperienceColumn> | null>(null)
  const [status, setStatus] = useState<'idle' | 'audit' | 'train' | 'pausing' | 'paused'>('idle')
  const [entries, setEntries] = useState<TacticMatch[]>([])
  const [completed, setCompleted] = useState(0)
  const [rotation, setRotation] = useState<Extract<TacticWorkerResponse, { kind: 'rotation' }>>()
  const [forecastProgress, setForecastProgress] = useState<Extract<TacticWorkerResponse, { kind: 'forecast' }>>()
  const [rotationComplete, setRotationComplete] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const [singleTier, setSingleTier] = useState(false)
  const [validatingOnly, setValidatingOnly] = useState(false)
  const [batch, setBatch] = useState(false)
  const [checkpoint, setCheckpoint] = useState<BatchTrainingCheckpoint | null>()
  const [checkpointError, setCheckpointError] = useState('')
  const [showExperience, setShowExperience] = useState(false)
  const [showPriorityPicker, setShowPriorityPicker] = useState(false)
  const [priorityDeckId, setPriorityDeckId] = useState('')
  const [priorityNotice, setPriorityNotice] = useState('')
  const [interrupted, setInterrupted] = useState(false)
  const [error, setError] = useState('')
  const [statisticsError, setStatisticsError] = useState(false)
  const [open, setOpen] = useState(!!focus)
  const [online, setOnline] = useState<readonly [string, number][]>()
  const [onlineReadError, setOnlineReadError] = useState(false)
  const [storage, setStorage] = useState(() => createAiExperience(readAiTraining()).snapshot())
  const [trainingIssues, setTrainingIssues] = useState(readTrainingIssues)
  const { confirm, confirming } = useGameConfirm()
  const worker = useRef<Worker | undefined>(undefined)
  const savedBatch = useRef<BatchTrainingCheckpoint | undefined>(undefined)
  const handledRetrain = useRef<SavedDeck>(undefined)
  const unsavedIssues = useRef<TrainingIssues>(undefined)
  const deck = focus ?? decks.find(item => item.id === selected) ?? decks[0]
  const plans = useMemo(() => deck && !focus ? analyzeDeckTactics(battleCatalog, deck) : [], [deck, focus])
  const payoffs = useMemo(() => deck && open && !focus ? discoverRepeatablePayoffs(battleCatalog, deck) : [], [deck, open, focus])
  const busy = status !== 'idle'
  const localProfiles = new Map(storage.profiles)
  const goal = totalTraining(limits)
  const onlineCounts = new Map(online)
  const experienceFor = (item: SavedDeck) => {
    const id = aiDeckSignature(item)
    const saved = localProfiles.get(id)
    const local = saved?.trainingGames ?? saved?.games ?? 0
    const server = onlineCounts.get(id) ?? 0
    const counts = saved?.trainingByTier
    const old = local - (counts ? totalTraining(counts) : 0)
    return { local, server, counts, old, remaining: trainingRemaining(limits, counts), saved, forecast: saved?.forecast }
  }
  const ready = goal ? pool.filter(item => !experienceFor(item).remaining).length : 0
  const batchReplacement = !!checkpoint && (!busy || batch && replacing)
  const batchCounts = checkpoint ? Object.fromEntries(checkpoint.request.decks.map((item, index) =>
    [aiDeckSignature(item), checkpoint.training[index].counts])) : {}
  const batchLimits = checkpoint?.request.limits ?? limits
  const batchGoal = totalTraining(batchLimits)
  const replacementProgressFor = (item: SavedDeck) => {
    const signature = aiDeckSignature(item)
    if (batchReplacement) return batchCounts[signature]
    if (busy && replacing && !batch && rotation?.signature === signature) return rotation.counts
  }
  const progressFor = (item: SavedDeck) => replacementProgressFor(item) ?? experienceFor(item).counts
  const priorityDecks = pool.filter(item => trainingRemaining(batchReplacement ? batchLimits : limits, progressFor(item)))
  const batchGames = checkpoint?.training.reduce((sum, entry) => sum + totalTraining(entry.counts), 0) ?? 0
  const batchWork = checkpoint ? estimatedTrainingWork(batchLimits, undefined, checkpoint.request.depths) * checkpoint.request.decks.length : 0
  const batchWorkRemaining = checkpoint?.training.reduce((sum, entry) =>
    sum + estimatedTrainingWork(batchLimits, entry.counts, checkpoint.request.depths), 0) ?? 0
  const validationPerDeck = forecastGamesForGoal(batchGoal)
  const batchValidation = (checkpoint?.deckIndex ?? 0) * validationPerDeck + (checkpoint?.estimate.attempts ?? 0)
  const displayedLimits = batchReplacement ? batchLimits : limits
  const displayedGoal = totalTraining(displayedLimits)
  const experienceRows = examples.map(item => {
    const experience = experienceFor(item)
    const replacement = replacementProgressFor(item)
    const { counts } = experience
    const remaining = trainingRemaining(displayedLimits, counts)
    const status = !eligible(item) ? 0 : !displayedGoal ? 1 : !remaining ? 4 : counts ? 3 : 2
    return { item, ...experience, replacement, name: displayDeckName(item), progress: displayedGoal - remaining, status }
  })
  if (experienceSort) {
    const sortValue = (row: typeof experienceRows[number]): SortValue => {
      switch (experienceSort.column) {
        case 'server': return online ? row.server : undefined
        case 'winRate': return row.saved?.trainingWinGames ? (row.saved.trainingWins ?? 0) / row.saved.trainingWinGames : undefined
        case 'forecast': return row.forecast?.games ? row.forecast.wins / row.forecast.games : undefined
        case 'unfinished': return Object.values(trainingIssues[aiDeckSignature(row.item)] ?? {}).reduce((sum, record) =>
          sum + Object.values(record.counts).reduce((total, count) => total + count, 0), 0)
        default: return row[experienceSort.column]
      }
    }
    experienceRows.sort((a, b) => compareSortValues(sortValue(a), sortValue(b), experienceSort.direction))
  }
  const canPrioritize = pool.length >= 2 && !!priorityDecks.length && (!busy ? !checkpoint : batch && !forecastProgress && status !== 'pausing')
  const bytes = new TextEncoder().encode(JSON.stringify(storage)).length
  const searchResults = entries.flatMap(entry => entry.searchStats ? [entry.searchStats] : [])
  const searchSummary = searchResults.length > 0 && <p>最近 {searchResults.length} 场训练共试算 {searchResults.reduce((sum, stats) => sum + stats.explored, 0).toLocaleString('zh-CN')} 个动作，
    最深完整试算 {Math.max(...searchResults.map(stats => stats.maxDepth))} 步，
    {searchResults.reduce((sum, stats) => sum + stats.limited, 0)} / {searchResults.reduce((sum, stats) => sum + stats.decisions, 0)} 次搜索达到上限。</p>
  function terminateWorker() {
    const current = worker.current
    worker.current = undefined
    if (!current) return
    current.onmessage = null
    current.onerror = null
    current.terminate()
  }

  useEffect(() => terminateWorker, [])
  useEffect(() => {
    if (focus) return
    let active = true
    void readBatchTraining().then(stored => {
      if (!active) return
      savedBatch.current = stored
      setCheckpoint(stored ?? null)
      if (stored) { setOpen(true); setShowExperience(true) }
    }).catch(() => {
      if (active) setCheckpointError('无法读取整批训练存档。已有经验仍可使用。')
    })
    return () => { active = false }
  }, [focus])
  useEffect(() => {
    if (!open) return
    let active = true
    const readLocal = (event: StorageEvent) => {
      if (event.key === aiTrainingStorageKey || event.key === null) {
        setStorage(createAiExperience(readAiTraining()).snapshot())
      }
      if (event.key === trainingIssuesStorageKey || event.key === null) {
        setTrainingIssues(unsavedIssues.current ?? readTrainingIssues())
      }
    }
    const read = async () => {
      try {
        const data = await requestOnlinePublisher<{ games: [string, number][] }>({ command: 'ai-experience-status' })
        if (active) {
          setOnline(data.games)
          setOnlineReadError(false)
        }
      } catch {
        if (active) setOnlineReadError(true)
      }
    }
    void read()
    window.addEventListener('storage', readLocal)
    const timer = window.setInterval(() => void read(), 5000)
    return () => {
      active = false
      window.removeEventListener('storage', readLocal)
      window.clearInterval(timer)
    }
  }, [open])

  function send(message: TacticWorkerRequest) {
    if (!worker.current) {
      const current = new Worker(new URL('../engine/deckTactics.worker.ts', import.meta.url), { type: 'module' })
      worker.current = current
      function recordIssue(data: Extract<TacticWorkerResponse, { kind: 'unfinished' }> | NonNullable<Extract<TacticWorkerResponse, { kind: 'batch-checkpoint' }>['unfinished']>) {
        const recorded = recordTrainingIssue(data.signature, data.issue, unsavedIssues.current)
        unsavedIssues.current = recorded.saved ? undefined : recorded.issues
        setTrainingIssues(recorded.issues)
      }
      function recordMatch(data: { entry: TacticMatch; sample?: Extract<TacticWorkerResponse, { kind: 'match' }>['sample'] }) {
        setEntries(previous => [...(data.entry.mode === 'training' ? previous.slice(-11) : previous), data.entry])
        if (data.sample && data.entry.trainingTier) {
          const entry = { id: crypto.randomUUID(), at: Date.now(), source: 'training-' + data.entry.trainingTier, sample: data.sample }
          const save = () => requestOnlinePublisher({ command: 'record-training-card-statistics', entry }, { keepalive: true })
          void save().catch(save).catch(() => setStatisticsError(true))
        }
      }
      current.onmessage = async ({ data }: MessageEvent<TacticWorkerResponse>) => {
        if (worker.current !== current) return
        if (data.kind === 'batch-checkpoint') {
          try {
            await writeBatchTraining(data.checkpoint)
            if (worker.current !== current) return
            savedBatch.current = data.checkpoint
            setCheckpoint(data.checkpoint)
            setCompleted(data.checkpoint.completed)
            if (data.match) recordMatch(data.match)
            if (data.unfinished) recordIssue(data.unfinished)
            current.postMessage({ kind: 'batch-saved', revision: data.checkpoint.revision } satisfies TacticWorkerRequest)
          } catch (error) {
            if (worker.current !== current) return
            stopTraining()
            setCheckpointError(error instanceof Error ? error.message : '整批训练保存失败。可从上一次保存的进度继续。')
          }
          return
        }
        if (data.kind === 'done' && data.batchId && data.snapshot) {
          try {
            const stored = savedBatch.current
            if (stored?.request.batchId !== data.batchId) {
              throw Error('整批训练存档已变动，请刷新后继续。')
            }
            const snapshot = data.snapshot
            const committed = await clearBatchTraining(stored, () => replaceLocalDeckExperience(snapshot))
            if (worker.current !== current) return
            if (committed) setStorage(committed)
            savedBatch.current = undefined
            setCheckpoint(null)
            setStatus('idle')
            setRotationComplete(true)
          } catch (error) {
            if (worker.current !== current) return
            stopTraining()
            setCheckpointError(error instanceof Error ? error.message : '无法提交整批经验，请继续此批次重试。')
          }
          return
        }
        if (data.kind === 'paused') setStatus('paused')
        if (data.kind === 'priority') setPriorityNotice(data.name
          ? '「' + data.name + '」已排到下一场，完成后接回轮训。'
          : '这套牌已没有可优先的训练局。')
        if (data.kind === 'done') {
          setStatus('idle')
          setPriorityNotice('')
          setShowPriorityPicker(false)
          setRotationComplete(!!data.rotation && !data.incomplete?.length)
          if (data.incomplete?.length) setError('对弈超过上限，以下套牌尚未补齐：' + data.incomplete.join('、'))
        }
        if (data.kind === 'error') {
          setError(data.error)
          setStatus('idle')
          setPriorityNotice('')
          setShowPriorityPicker(false)
        }
        if (data.kind === 'rotation') setRotation(data)
        if (data.kind === 'forecast') setForecastProgress(data)
        if (data.kind === 'unfinished') recordIssue(data)
        if (data.kind === 'match') {
          recordMatch(data)
          setCompleted(count => count + 1)
        }
        if ('snapshot' in data && data.snapshot) {
          try {
            setStorage(replaceLocalDeckExperience(data.snapshot))
          }
          catch {
            terminateWorker()
            setStatus('idle')
            setRotationComplete(false)
            setError('无法保存学习经验，训练已停止。请检查浏览器存储设置。')
          }
        }
      }
      current.onerror = event => {
        if (worker.current !== current) return
        setError(event.message || '无法启动对弈计算。')
        setStatus('idle')
        terminateWorker()
      }
    }
    worker.current.postMessage(message)
  }

  function start(kind: 'audit' | 'rotate' | 'validate', target?: SavedDeck, replaceOld?: true | 'retrain' | 'batch', selection?: TierSelection,
    priority?: SavedDeck, resume?: BatchTrainingCheckpoint) {
    if (!resume && (kind === 'audit' ? !deck : target ? !eligible(target) : pool.length < 2)) return
    setCompleted(resume?.completed ?? 0)
    setRotation(undefined)
    setForecastProgress(undefined)
    setRotationComplete(false)
    setReplacing(!!replaceOld)
    setSingleTier(!!selection)
    setValidatingOnly(kind === 'validate')
    setBatch(kind === 'rotate' && !target)
    setShowPriorityPicker(false)
    setPriorityNotice('')
    setInterrupted(false)
    setEntries([])
    setError('')
    setCheckpointError('')
    setStatisticsError(false)
    if (kind !== 'audit') {
      setStatus('train')
      if (!target) setShowExperience(true)
      if (resume) send({ kind: 'resume-batch', checkpoint: resume })
      else send({ kind: 'rotate', decks: target ? [target] : pool, opponents: pool, limits, depths, replaceOld, selection,
        ...(kind === 'validate' && { validateOnly: true }),
        ...(replaceOld === 'batch' && { batchId: crypto.randomUUID() }),
        priority: priority && aiDeckSignature(priority),
        policy: readAiPolicy(), seed: Date.now() >>> 0, experience: readAiTraining() })
      return
    }
    if (!deck) return
    const opponents = pool.filter(rival => aiDeckSignature(rival) !== aiDeckSignature(deck))
    if (!opponents.length) { setError('至少需要另一套合法的示例套牌。'); return }
    setStatus(kind)
    send({ kind, deck, opponents, pairs, policy: readAiPolicy(), seed: 48679 })
  }

  async function replaceBatch() {
    if (busy || checkpoint === undefined) return
    const stored = await readBatchTraining().catch(() => null)
    if (stored === null) { setCheckpointError('无法读取整批训练存档，请刷新后重试。'); return }
    if (stored) {
      savedBatch.current = stored
      setCheckpoint(stored)
      start('rotate', undefined, 'batch', undefined, undefined, stored)
      return
    }
    if (pool.length < 2 || !goal || ready !== pool.length) return
    if (await confirm({
      title: '为全部示例套牌换新经验？',
      description: '本轮会沿用现在的经验作为训练起点。每套交替训练并验证，整批完成后才替换旧经验。',
      confirmLabel: '开始整批换新经验',
    })) start('rotate', undefined, 'batch')
  }

  async function discardBatch() {
    if (!checkpoint || busy || !await confirm({ title: '放弃整批换新经验？',
      description: '会删除这个批次已保存的训练和验证进度。此前正式保存的旧经验仍可使用。',
      confirmLabel: '放弃整批进度',
    })) return
    try {
      await clearBatchTraining(checkpoint)
      savedBatch.current = undefined
      setCheckpoint(null)
      setCheckpointError('')
    } catch { setCheckpointError('无法清除该批次，请刷新后重试。') }
  }

  useEffect(() => {
    if (!retrain || retrain === handledRetrain.current || !focus || retrain.id !== focus.id ||
        aiDeckSignature(retrain) !== aiDeckSignature(focus)) return
    handledRetrain.current = retrain
    onRetrainHandled?.()
    if (!eligible(retrain) || !goal || !pool.some(item => aiDeckSignature(item) !== aiDeckSignature(retrain))) {
      setError('立刻重训需要合法并可出战的牌表、至少一套不同的示例套牌，以及大于零的训练局数。')
      return
    }
    terminateWorker()
    start('rotate', retrain, experienceFor(retrain).saved ? 'retrain' : undefined)
  }, [retrain, focus])

  function prioritizeTraining() {
    const target = priorityDecks.find(item => item.id === priorityDeckId)
    if (!target || !canPrioritize) return
    setShowPriorityPicker(false)
    if (!busy) start('rotate', undefined, undefined, undefined, target)
    else {
      setPriorityNotice('本局结算后调整轮训顺序。')
      send({ kind: 'prioritize', signature: aiDeckSignature(target) })
    }
  }

  function toggleTraining() {
    if (status === 'paused') { setStatus('train'); send({ kind: 'resume' }) }
    else if (status === 'train') { setStatus('pausing'); send({ kind: 'pause' }) }
    else if (deck) start('rotate', deck)
  }
  function updateLimit(tier: TrainingTier, input: string) {
    const value = Number(input)
    if (!input.trim() || !validTrainingLimit(value)) {
      setLimitInputs(current => ({ ...current, [tier]: String(limits[tier]) }))
      return
    }
    const next = { ...limits, [tier]: value }
    setLimits(next)
    setLimitInputs(current => ({ ...current, [tier]: String(value) }))
    saveAiTrainingLimits(next)
    setRotationComplete(false)
  }
  function updateDepth(tier: TrainingTier, input: string) {
    setDepthInputs(current => ({ ...current, [tier]: input }))
    const value = Number(input)
    if (!input.trim() || !validTrainingDepth(tier, value)) return
    const next = { ...(depthSaveFailed ? depths : readAiTrainingDepths()), [tier]: value }
    setDepths(next)
    setDepthSaveFailed(!saveAiTrainingDepths(next))
  }
  async function clearExperience(item: SavedDeck) {
    const training = status === 'train' || status === 'pausing' || status === 'paused'
    if (!await confirm({
      title: '清除「' + displayDeckName(item) + '」的本地经验？',
      description: training
        ? '会结束本轮训练，并删除这份牌表的本地训练记录和模拟胜率。其他套牌已经保存的经验会保留。'
        : '会删除这份牌表的本地训练记录和模拟胜率。',
      confirmLabel: training ? '结束训练并清除' : '清除本地经验',
    })) return
    // End the worker before writing the deletion so an in-flight snapshot cannot restore it.
    if (training) stopTraining()
    try {
      setStorage(clearLocalDeckExperience(item))
      setRotationComplete(false)
      setError('')
    } catch {
      setError('无法清除本地经验，请检查浏览器存储设置。')
    }
  }
  function refreshButton(item: SavedDeck) {
    const saved = experienceFor(item).saved
    if (!saved?.games) return null
    const count = pool.filter(rival => {
      if (aiDeckSignature(rival) === aiDeckSignature(item)) return false
      const { remaining, old, saved: profile } = experienceFor(rival)
      return !!profile?.features.length && (!remaining || old >= Math.min(32, goal))
    }).length
    return <button type="button" className="lobby-button quiet" disabled={busy || confirming || !eligible(item) || !count || !goal}
      title={count ? '可用的已训练对手 ' + count + ' 套' : '需要至少一套本地训练达标的其他套牌'}
      onClick={async () => {
        if (await confirm({
          title: '为「' + displayDeckName(item) + '」换新经验？',
          description: '与 ' + count + ' 套已训练对手打满 ' + trainingTiers.map(tier => tierNames[tier] + ' ' + limits[tier] + ' 局').join('、') + '，完成验证后替换本地旧经验。',
          confirmLabel: '开始换新经验',
        })) start('rotate', item, true)
      }}>{t("换新经验")}</button>
  }
  function segmentedProgress(counts?: TrainingCounts, deckName?: string, displayLimits = limits, replacement?: TrainingCounts) {
    return <div className="ai-tier-progress" aria-label={(deckName ?? '所选套牌') + '的训练进度'}>
      {trainingTiers.map(tier => {
        const limit = displayLimits[tier]
        const saved = Math.min(counts?.[tier] ?? 0, limit)
        const fresh = Math.min(replacement?.[tier] ?? 0, limit)
        return <div key={tier} className={'ai-tier-segment ' + tier} style={{ flexGrow: limit || 1 }}>
          <div className="ai-tier-track">
            <progress aria-label={t(tierNames[tier])} aria-valuetext={replacement ? '已保存 ' + saved + ' 局，换新 ' + fresh + ' / ' + limit + ' 局' : undefined}
              value={saved} max={limit || 1} />
            {replacement && <span className="ai-tier-replacement" aria-hidden="true" style={{ width: (100 * fresh / (limit || 1)) + '%' }} />}
          </div>
          <span>{counts?.[tier] ?? 0} / {limit}{replacement && <small>{t("换新")} {replacement[tier]} / {limit}</small>}</span>
        </div>
      })}
    </div>
  }
  function tierSettings() {
    return <div className="ai-training-tiers">
      <div className="ai-tier-controls">{trainingTiers.map(tier =>
        <section key={tier} className="ai-tier-control" aria-label={t(tierNames[tier])}>
          <strong>{t(tierNames[tier])}</strong><span>{t('经验权重 ×{weight}', { weight: trainingWeights[tier] })}</span>
          <label>{t("每套上限")} <input aria-label={t('{tier}局数上限', { tier: t(tierNames[tier]) })} type="number" min={0} max={maxAiTrainingGoal} step={1}
            value={limitInputs[tier]} disabled={busy} onChange={event => {
              const value = event.currentTarget.value
              setLimitInputs(current => ({ ...current, [tier]: value }))
            }}
            onBlur={event => updateLimit(tier, event.currentTarget.value)}
            onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} /> {t('局')}</label>
          <label>{t("试算深度上限")} <input aria-label={t('{tier}深度上限', { tier: t(tierNames[tier]) })} type="number" min={tier === 'heavy' ? 0 : 1}
            max={maxTrainingDepth} step={1} value={depthInputs[tier]} disabled={busy}
            onChange={event => updateDepth(tier, event.currentTarget.value)}
            onBlur={() => setDepthInputs(current => ({ ...current, [tier]: String(depths[tier]) }))}
            onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} /> {t('步')}{tier === 'heavy' && ' ' + t('· 0 为自动')}</label>
        </section>
      )}</div>
      {depthSaveFailed && <p role="alert">{t("无法将试算深度保存到浏览器，当前页面仍可使用。")}</p>}
    </div>
  }
  function tierActions(item: SavedDeck) {
    const { counts, old } = experienceFor(item)
    const available = eligible(item) && pool.some(rival => aiDeckSignature(rival) !== aiDeckSignature(item))
    return <div className="ai-training-tiers">
      {segmentedProgress(counts, displayDeckName(item), limits, replacementProgressFor(item))}
      <div className="ai-tier-controls">{trainingTiers.map(tier => {
        const disabled = busy || !available || (counts?.[tier] ?? 0) >= limits[tier]
        return <div key={tier} className="ai-tier-control">
          <strong>{t(tierNames[tier])}</strong>
          <div className="lobby-actions">
            <button type="button" className="lobby-button" disabled={disabled}
              onClick={() => start('rotate', item, undefined, { tier, one: false })}>{t("补满此档")}</button>
            <button type="button" className="lobby-button quiet" disabled={disabled}
              onClick={() => start('rotate', item, undefined, { tier, one: true })}>{t("再练 1 局")}</button>
          </div>
        </div>
      })}</div>
      {old > 0 && <p>{t('旧训练经验 {count} 局，继续用于实战，单独记录。', { count: old })}</p>}
    </div>
  }
  const currentWork = forecastProgress ?? rotation
  const trainingProgress = busy && currentWork && <div role="status">
    {forecastProgress ? <p>{status === 'paused' ? t('已暂停') + ' · ' : ''}{t('正在验证「{deck}」 · {done} / {total} 局',
      { deck: forecastProgress.name, done: forecastProgress.attempts, total: forecastProgress.target })}</p>
      : rotation && <p>{status === 'paused' ? t("已暂停") : t('当前套牌')} · {rotation.name} · {t(tierNames[rotation.tier])} {rotation.tierGames} / {rotation.tierTarget} {t('局')}</p>}
    <progress aria-label={t(validatingOnly ? '全部套牌验证进度' : '本次训练和验证预计耗时进度')}
      value={currentWork.workDone} max={currentWork.workTotal || 1} />
    {validatingOnly && <p>{t("总验证进度")} {currentWork.workDone / validationGameWork} / {currentWork.workTotal / validationGameWork} {t('局')}</p>}
  </div>
  const completion = rotationComplete && <p role="status">{replacing ? t("本地经验已替换。") : singleTier ? t("所选档位训练已完成。") :
    validatingOnly ? t("全部示例套牌已重新验证。") : t("本次训练及验证已完成。")}</p>
  const trainingLabel = status === 'train' ? validatingOnly ? '暂停验证' : '暂停学习' : status === 'pausing' ? '本局结束后暂停…' :
    status === 'paused' ? validatingOnly ? '继续验证' : '继续学习' : '补满此套三档'
  const interruptionNotice = interrupted && <p role="status">{t("已强制中断，本局作废。已保存的经验保留。")}</p>
  const statisticsNotice = statisticsError && <p role="alert">{t("有训练局的卡牌统计未能保存。")}</p>
  const issueNotice = unsavedIssues.current && <p role="alert">{t("未完成局数暂存在当前页面，浏览器未能保存。")}</p>
  function unfinishedFor(item: SavedDeck) {
    const records = trainingIssues[aiDeckSignature(item)]
    if (!records?.training && !records?.evaluation) return <span>{t("0 局")}</span>
    return <>{(['training', 'evaluation'] as const).map(phase => {
      const record = records[phase]
      if (!record) return null
      const { counts, latest } = record
      const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
      const label = phase === 'training' ? '训练' : '验证'
      return <details key={phase}>
        <summary>{label} {total} 局 · {stopReasons.filter(reason => counts[reason])
          .map(reason => stopLabels[reason] + ' ' + counts[reason]).join('、')}</summary>
        <p>最近一局对「{latest.opponent}」· {latest.seat === 'p1' ? t("先手") : t("后手")} · {latest.trainingTier && tierNames[latest.trainingTier] + ' · '}
          {latest.actions}/{latest.actionLimit} 次行动 · 第 {latest.turn} 个牌手回合 · 种子 {latest.seed}
          {latest.detail && ' · ' + latest.detail}</p>
      </details>
    })}</>
  }
  function stopTraining() {
    terminateWorker()
    setStatus('idle')
    setRotation(undefined)
    setForecastProgress(undefined)
    setShowPriorityPicker(false)
    setPriorityNotice('')
  }
  const stop = busy && <button type="button" className="lobby-button quiet" onClick={() => {
    stopTraining()
    setInterrupted(status !== 'paused')
  }}>{status === 'paused' ? batch && checkpoint ? t("退出并保留整批进度") : t("结束本轮") : t("强制中断（本局作废）")}</button>
  if (focus) {
    const { local, server, remaining, saved, forecast } = experienceFor(focus)
    const enough = !remaining
    const opponent = pool.some(item => aiDeckSignature(item) !== aiDeckSignature(focus))
    return <section className="settings-panel" aria-label={t("套牌经验")}>
      <h3>{t("套牌经验")}</h3>
      <h4>{t("通用训练设置")}</h4>
      {tierSettings()}
      <h4>{t('{deck}的训练', { deck: displayDeckName(focus) })}</h4>
      {tierActions(focus)}
      <p>{t("训练胜率")} {winRate(saved?.trainingWins, saved?.trainingWinGames)} · {t("模拟预期胜率")} {winRate(forecast?.wins, forecast?.games)}
        {forecast && t('（{count} 局）', { count: forecast.games })}</p>
      <details><summary>{t("经验明细")}</summary>
        <p>{t("本地训练")} {local} {t('局')} · {t('联机实战')} {online ? server + ' ' + t('局') : '—'}</p>
        <div>{t("未完成局数与原因")} {unfinishedFor(focus)}</div>
        {saved && <button type="button" className="lobby-button quiet" disabled={confirming}
          onClick={() => void clearExperience(focus)}>{t("清除本地经验")}</button>}
      </details>
      {searchSummary}
      {trainingProgress}
      {completion}
      {interruptionNotice}
      <div className="lobby-actions">
        <button type="button" className="lobby-button accent" disabled={status === 'pausing' ||
          !busy && (enough && !!forecast && forecast.trainingGames === local && forecast.attempts >= forecastGamesForGoal(goal) ||
            !eligible(focus) || !opponent || !goal)}
          onClick={toggleTraining}>{!busy && enough ? t("验证此套牌") : t(trainingLabel)}</button>
        {refreshButton(focus)}
        {stop}
      </div>
      {!eligible(focus) && <p>{t("完成合法构筑后即可训练。")}</p>}
      {eligible(focus) && !opponent && <p>{t("至少需要另一套合法的示例套牌。")}</p>}
      {onlineReadError && <p>{t("暂时无法刷新联机经验。")}</p>}
      {error && <p role="alert">{error}</p>}
      {statisticsNotice}
      {issueNotice}
    </section>
  }

  return <section className="lobby-panel ai-tools">
    <details open={open} onToggle={event => {
      if (event.target === event.currentTarget) setOpen(event.currentTarget.open)
    }}><summary>{t("套牌战术分析")}</summary>
      <section className="ai-training-block" aria-label={t("通用训练设置")}>
        <h3>{t("通用训练设置")}</h3>
        {tierSettings()}
        <p>{t('重训练每次最多试算 {budget} 个动作并推演后续回合。中训练使用常规搜索的完整档，轻训练使用快速档。进度条按深度平方加权，重训练自动深度按 7 步估算，验证每局按 2 步估算。', { budget: turnSearchBudget })}</p>
      </section>
      <section className="ai-training-block" aria-label={t("全部示例套牌")}>
      <h3>{t("全部示例套牌")}</h3>
      <p>{t('示例套牌经验达标 {ready} / {total} · 本地经验 {size} KiB', { ready, total: pool.length, size: (bytes / 1024).toFixed(1) })}</p>
      {onlineReadError && <p>暂时无法刷新联机经验{online ? '，正在显示上次读到的记录。' : '，目前只显示本地训练。'}</p>}
      <div className="lobby-actions">
        <button type="button" className="lobby-button accent" disabled={busy || pool.length < 2 || !goal}
          onClick={() => start('rotate')}>{t("一键同步轮训")}</button>
        <button type="button" className="lobby-button quiet" disabled={busy || pool.length < 2}
          onClick={() => start('validate')}>{t("重新验证全部示例套牌")}</button>
        <button type="button" className="lobby-button quiet" disabled={busy || confirming || checkpoint === undefined || !checkpoint && (pool.length < 2 || !goal || ready !== pool.length)}
          title={!checkpoint && ready !== pool.length ? t('先补齐所有可训练的示例套牌') : undefined}
          onClick={() => void replaceBatch()}>{checkpoint ? t("继续整批换新经验") : t("整批换新经验")}</button>
        <button type="button" className="lobby-button quiet" aria-expanded={showPriorityPicker} disabled={!canPrioritize}
          onClick={() => { setShowPriorityPicker(value => !value); setPriorityDeckId('') }}>{t("优先训练")}</button>
      </div>
      {showPriorityPicker && canPrioritize && <div className="lobby-actions">
        <label>{t("优先训练的示例套牌")} <select value={priorityDeckId} onChange={event => setPriorityDeckId(event.target.value)}>
          <option value="">{t("选择套牌")}</option>
          {priorityDecks.map(item => <option key={item.id} value={item.id}>{displayDeckName(item)}</option>)}
        </select></label>
        <button type="button" className="lobby-button accent" disabled={!priorityDecks.some(item => item.id === priorityDeckId)}
          onClick={prioritizeTraining}>{busy ? t("设为优先") : t("从此套开始轮训")}</button>
      </div>}
      {priorityNotice && <p role="status">{priorityNotice}</p>}
      {checkpoint && <div>
        <p>{t("整批训练进度")} {batchGames} / {batchGoal * checkpoint.request.decks.length} {t('局')}</p>
        <p>{t("整批验证进度")} {batchValidation} / {validationPerDeck * checkpoint.request.decks.length} {t('局')}</p>
        <progress aria-label={t("整批训练和验证预计耗时进度")}
          value={batchWork - batchWorkRemaining + batchValidation * validationGameWork}
          max={batchWork + validationPerDeck * checkpoint.request.decks.length * validationGameWork || 1} />
        {!busy && <div className="lobby-actions">
          <span>{t("已保存，可沿用本批次的牌表和训练设置继续。")}</span>
          <button type="button" className="lobby-button quiet" disabled={confirming} onClick={() => void discardBatch()}>{t("放弃整批进度")}</button>
        </div>}
      </div>}
      {checkpointError && <p role="alert">{checkpointError}</p>}
      </section>
      <section className="ai-training-block" aria-label={t("单套牌")}>
        <h3>{t("单套牌")}</h3>
        <label>{t("选择套牌")} <select value={deck?.id ?? ''} disabled={busy || !decks.length} onChange={event => {
          setSelected(event.target.value)
          setEntries([])
          setCompleted(0)
          setRotation(undefined)
        }}>{decks.map(item => <option key={item.id} value={item.id}>{displayDeckName(item)}</option>)}</select></label>
        {deck && tierActions(deck)}
        <div className="lobby-actions">
          <button type="button" className="lobby-button accent" disabled={busy || !deck || !goal}
            onClick={toggleTraining}>{deck && !experienceFor(deck).remaining ? t("验证此套牌") : t("补满此套三档")}</button>
          {deck && refreshButton(deck)}
        </div>
        {payoffs.length > 0 && <ul aria-label={t("试算发现的打法")}>{payoffs.map(plan => <li key={plan.card}>
          {battleCatalog.cards[plan.card].name} · 精确击杀后回收，永久提高卡牌伤害
          {plan.finishers.length > 0 && ' · 可用' + plan.finishers.map(id => battleCatalog.cards[id].name).join('、') + '将加成转为对牌手的伤害'}
        </li>)}</ul>}
        {plans.length > 0 && <div className="ai-single-comparison">
          <ul>{plans.map(plan => <li key={plan.unit + '-' + plan.card}>
            {battleCatalog.units[plan.unit].name} ＋ {battleCatalog.cards[plan.card].name}
            {' · '}{plan.kind === 'refresh' ? t("技能耗尽后替换") : t("回收游戏牌并维持额外回合")}
          </li>)}</ul>
          <div className="lobby-actions">
            <label>{t("对照组数")} <input type="number" min={1} max={12} value={pairs} disabled={busy}
              onChange={event => setPairs(Math.min(12, Math.max(1, Math.floor(Number(event.target.value) || 1))))} /></label>
            <button type="button" className="lobby-button" disabled={busy} onClick={() => start('audit')}>{t("从起手跑对照")}</button>
          </div>
        </div>}
      </section>
      {busy && <div className="lobby-actions ai-training-run">
        {status !== 'audit' && <button type="button" className="lobby-button accent" disabled={status === 'pausing'} onClick={toggleTraining}>{trainingLabel}</button>}
        {stop}
      </div>}
      {completion}
      {interruptionNotice}
      {trainingProgress}
      {searchSummary}
      {!validatingOnly && (busy || completed > 0) && <p role="status">{t("已完成")} {completed}{status === 'audit' ? ' / ' + pairs * 4 : ''} 场</p>}
      {entries.length > 0 && <div style={{ overflowX: 'auto' }}><table>
        <thead><tr><th>{t("方式")}</th><th>{t("胜／总局数")}</th><th>{t("找牌／找到")}</th><th>{t("留牌回合")}</th><th>{t("执行／执行且获胜")}</th><th>{t("未执行时的阶段")}</th></tr></thead>
        <tbody>{(['search', 'analysis', 'training'] as const).map(mode => {
          const games = entries.filter(entry => entry.mode === mode)
          if (!games.length) return null
          const traces = games.flatMap(entry => entry.traces)
          const sum = (field: 'seeks' | 'found' | 'holds' | 'executions') => traces.reduce((count, trace) => count + trace[field], 0)
          const successWins = games.filter(game => game.result === 'win' && game.traces.some(trace => trace.executions)).length
          const missing = Object.entries(traces.reduce<Record<string, number>>((counts, trace) => {
            if (trace.failure) counts[failures[trace.failure]] = (counts[failures[trace.failure]] ?? 0) + 1
            return counts
          }, {})).map(([reason, count]) => reason + ' × ' + count).join('、')
          return <tr key={mode}><th scope="row">{modes[mode]}{mode === 'training' ? t("（最近 12 场）") : ''}</th>
            <td>{games.filter(game => game.result === 'win').length}／{games.length}</td>
            <td>{sum('seeks')}／{sum('found')}</td><td>{sum('holds')}</td>
              <td>{sum('executions')}／{successWins}</td><td>{missing || '—'}</td></tr>
        })}</tbody>
      </table></div>}
      {error && <p role="alert">{error}</p>}
      {statisticsNotice}
      {issueNotice}
      <details open={showExperience} onToggle={event => {
        if (event.target === event.currentTarget) setShowExperience(event.currentTarget.open)
      }}>
        <summary>{t("各示例套牌的经验")}</summary>
        <p>{t("联机记录每 5 秒刷新，联机与旧训练的局数单独统计。分段从左到右为重、中、轻。")}</p>
        <p>{t('未完成局数从此功能启用后开始累计。满 {rounds} 轮或 {turns} 个牌手回合结算平局。模拟达到 240 次操作仍无结果的对局不计入经验进度。',
          { rounds: matchRoundLimit, turns: simulationTurnLimit })}</p>
        {(batchReplacement || busy && replacing) && <p>{t("深色和上方数字显示已保存的经验。淡色和「换新」显示本轮新进度。")}</p>}
        <label className="ai-training-totals">
          <input type="checkbox" checked={showTotals} onChange={event => setShowTotals(event.target.checked)} />
          <span>{t("显示实际局数")}</span>
        </label>
        {examples.length ? <div style={{ overflowX: 'auto' }}><table>
          <thead><tr>
            <SortableTableHeader column="name" sort={experienceSort} onSort={setExperienceSort} first="ascending">{t("示例套牌")}</SortableTableHeader>
            {showTotals && <>
              <SortableTableHeader column="local" sort={experienceSort} onSort={setExperienceSort}>{t("本地训练")}</SortableTableHeader>
              <SortableTableHeader column="server" sort={experienceSort} onSort={setExperienceSort}>{t("联机实战")}</SortableTableHeader>
            </>}
            <SortableTableHeader column="progress" sort={experienceSort} onSort={setExperienceSort}>{t("已保存进度")}</SortableTableHeader>
            <SortableTableHeader column="status" sort={experienceSort} onSort={setExperienceSort}>{t("状态")}</SortableTableHeader>
            <SortableTableHeader column="winRate" sort={experienceSort} onSort={setExperienceSort}>{t("训练胜率")}</SortableTableHeader>
            <SortableTableHeader column="forecast" sort={experienceSort} onSort={setExperienceSort}>{t("模拟预期胜率")}</SortableTableHeader>
            <SortableTableHeader column="unfinished" sort={experienceSort} onSort={setExperienceSort}>{t("未完成局数与原因")}</SortableTableHeader>
          </tr></thead>
          <tbody>{experienceRows.map(({ item, name, local, server, saved, forecast, counts, replacement, status }) => {
            return <tr key={item.id}><th scope="row">{name}</th>
              {showTotals && <><td>{local} {saved && <button type="button" className="lobby-button quiet"
                disabled={confirming} onClick={() => void clearExperience(item)}>{t("清除")}</button>}</td><td>{online ? server : '—'}</td></>}
              <td>{segmentedProgress(counts, name, displayedLimits, replacement)}</td><td>{t(experienceStates[status])}</td>
              <td>{winRate(saved?.trainingWins, saved?.trainingWinGames)}</td>
              <td>{winRate(forecast?.wins, forecast?.games)}{forecast && t('（{count} 局）', { count: forecast.games })}
                {forecast && (forecast.trainingGames !== local || forecast.attempts < forecastGamesForGoal(goal)) && t('· 待更新')}</td>
              <td>{unfinishedFor(item)}</td></tr>
          })}</tbody>
        </table></div> : <p>{t("暂无示例套牌。")}</p>}
      </details>
    </details>
  </section>
}

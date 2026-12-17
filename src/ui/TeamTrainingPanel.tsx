import { useEffect, useMemo, useRef, useState } from 'react'
import { battleCatalog } from '../data/collection'
import type { SavedDeck } from '../data/localDecks'
import { aiDeckSignature, createAiExperience, defaultTrainingLimits, forecastGamesForGoal, maxAiTrainingGoal, nextTrainingDeck,
  trainingRemaining, trainingTiers, trainingWeights, validTrainingLimit, type AiExperienceSnapshot, type TrainingCounts, type TrainingTier } from '../engine/aiExperience'
import { deckErrors } from '../engine/deck'
import { teamSeats } from '../engine/teamBattle'
import type { TeamTrainingMessage, TeamTrainingRequest, TeamTrainingResult } from '../engine/teamTraining.worker'
import { displayDeckName } from './displayNames'
import { useGameConfirm } from './GameConfirm'
import { t } from './language'
import { readTeamTraining, saveTeamTraining, type TeamTrainingSave } from './teamTrainingStorage'

const tierNames = { heavy: '重训练', medium: '中训练', light: '轻训练' }
const defaultDepths: TrainingCounts = { heavy: 4, medium: 3, light: 1 }
const settingsKey = 'tsod.team-training-settings'
const validDepth = (depth: number) => Number.isInteger(depth) && depth >= 1 && depth <= 4

type TrainingBatch = { deck: SavedDeck; games: number; tier?: TrainingTier; seatOffset?: number; seed: number }
type ActiveRun = { worker: Worker; paused: boolean; stopped: boolean; wake?: () => void; cancelMatch?: () => void }

function readTrainingSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey) ?? '{}')
    if (trainingTiers.every(tier => validTrainingLimit(saved?.limits?.[tier]) && validDepth(saved?.depths?.[tier]))) {
      return { limits: saved.limits as TrainingCounts, depths: saved.depths as TrainingCounts }
    }
  } catch { /* Use defaults if storage is unavailable or the saved settings cannot be read. */ }
  return { limits: defaultTrainingLimits, depths: defaultDepths }
}

function simulate(run: ActiveRun, request: TeamTrainingRequest) {
  const { worker } = run
  return new Promise<TeamTrainingResult | undefined>((resolve, reject) => {
    run.cancelMatch = () => resolve(undefined)
    worker.onmessage = ({ data }: MessageEvent<TeamTrainingMessage>) => {
      if (data.type === 'game') resolve(data.result)
      else reject(new Error(data.message))
    }
    worker.onerror = event => reject(new Error(event.message))
    worker.postMessage(request)
  }).finally(() => { run.cancelMatch = undefined })
}

export function TeamTrainingPanel({ personal, examples, banned }: {
  personal: readonly SavedDeck[]; examples: readonly SavedDeck[]; banned: readonly string[]
}) {
  const decks = useMemo(() => {
    const signatures = new Set<string>()
    const prohibited = new Set(banned)
    return [...examples, ...personal].filter(deck => {
      if (deck.invalidCode || [...deck.units, ...deck.cards].some(id => prohibited.has(id)) || deckErrors(battleCatalog, deck).length) return false
      const signature = aiDeckSignature(deck)
      if (signatures.has(signature)) return false
      signatures.add(signature)
      return true
    })
  }, [personal, examples, banned])
  const examplePool = decks.filter(deck => examples.includes(deck))
  const [selected, setSelected] = useState('')
  const deck = decks.find(item => item.id === selected) ?? decks[0]
  const [settings, setSettings] = useState(readTrainingSettings)
  const { limits, depths } = settings
  const [saved, setSaved] = useState<TeamTrainingSave>()
  const [loaded, setLoaded] = useState(false)
  const [progress, setProgress] = useState('')
  const [failure, setFailure] = useState('')
  const [status, setStatus] = useState<'running' | 'pausing' | 'paused' | 'stopping' | 'saving'>()
  const run = useRef<ActiveRun>(undefined)
  const { confirm, confirming } = useGameConfirm()
  const profiles = useMemo(() => new Map(saved?.experience.profiles), [saved])

  useEffect(() => {
    let active = true
    void readTeamTraining().then(value => {
      if (!active) return
      setSaved(value)
      setLoaded(true)
    }).catch(error => { if (active) setFailure(String(error)) })
    return () => {
      active = false
      const current = run.current
      run.current = undefined
      current?.worker.terminate()
      current?.cancelMatch?.()
      current?.wake?.()
    }
  }, [])

  const goal = trainingTiers.reduce((sum, tier) => sum + limits[tier], 0)
  const settingsValid = trainingTiers.every(tier => validTrainingLimit(limits[tier]) && validDepth(depths[tier]))
  useEffect(() => {
    if (!settingsValid) return
    try { localStorage.setItem(settingsKey, JSON.stringify(settings)) }
    catch { /* The active settings can still be used for this session. */ }
  }, [settings, settingsValid])
  const canRun = loaded && !status && !confirming && decks.length >= 2 && settingsValid
  const countsFor = (item: SavedDeck) => profiles.get(aiDeckSignature(item))?.trainingByTier
  const remaining = (item: SavedDeck, tier: TrainingTier) => Math.max(0, limits[tier] - (countsFor(item)?.[tier] ?? 0))

  async function start(targets: readonly SavedDeck[], options: {
    tier?: TrainingTier; one?: boolean; validate?: boolean; replace?: boolean; priority?: SavedDeck
  } = {}) {
    if (!canRun || !targets.length) return
    let current: ActiveRun | undefined
    try {
      current = { worker: new Worker(new URL('../engine/teamTraining.worker.ts', import.meta.url), { type: 'module' }),
        paused: false, stopped: false }
      run.current = current
      setStatus('running')
      setProgress('')
      setFailure('')
      let prior = await readTeamTraining()
      if (run.current !== current || current.stopped) return
      setSaved(prior)
      const model = createAiExperience(prior?.experience)
      if (options.replace) for (const target of targets) model.forget(target)
      const rotation = options.validate ? [] : targets.map((deck, order) => {
        const counts = model.trainingByTier(deck)
        const target = { ...counts }
        for (const tier of options.tier ? [options.tier] : trainingTiers) {
          target[tier] = Math.min(limits[tier], options.one ? counts[tier] + 1 : Infinity)
        }
        return { deck, order, counts, limits: target, lastPlayed: 0 }
      })
      const priority = rotation.find(entry => entry.deck === options.priority)
      const validationGames = options.validate || options.replace ? forecastGamesForGoal(goal) : 0
      const seed = Date.now() >>> 0
      function* batches(): Generator<TrainingBatch> {
        let lastPlayed = 0
        let next = nextTrainingDeck(rotation, priority)
        while (next) {
          const { entry, tier: tierIndex } = next
          const tier = trainingTiers[tierIndex]
          const seatOffset = entry.counts[tier]
          yield { deck: entry.deck, games: 1, tier, seatOffset,
            seed: (seed + 381 * entry.order + 4096 * tierIndex + Math.floor(seatOffset / teamSeats.length)) >>> 0 }
          entry.counts[tier]++
          entry.lastPlayed = ++lastPlayed
          next = nextTrainingDeck(rotation, priority)
        }
        if (validationGames) for (const [index, deck] of targets.entries()) {
          yield { deck, games: validationGames, seed: (seed + 16384 + 381 * index) >>> 0 }
        }
      }
      let experience: AiExperienceSnapshot = model.snapshot()
      let done = 0
      let trainingGames = prior?.games ?? 0
      const total = rotation.reduce((sum, entry) => sum + trainingRemaining(entry.limits, entry.counts), 0) +
        targets.length * validationGames
      for (const batch of batches()) {
        let wins = 0
        for (let index = 0; index < batch.games; index++) {
          if (current.paused && !current.stopped) {
            setStatus('paused')
            await new Promise<void>(resolve => { current!.wake = resolve })
          }
          if (run.current !== current || current.stopped) return
          setProgress(t('正在处理「{deck}」 · {stage} · {done}/{total} 局',
            { deck: displayDeckName(batch.deck), stage: t(batch.tier ? tierNames[batch.tier] : '验证'), done, total }))
          const result = await simulate(current, {
            deck: batch.deck, pool: decks, seat: teamSeats[((batch.seatOffset ?? 0) + index) % teamSeats.length],
            seed: (batch.seed + Math.floor(index / teamSeats.length)) >>> 0,
            experience, tier: batch.tier, depth: batch.tier ? depths[batch.tier] : undefined,
          })
          if (!result || run.current !== current || current.stopped) return
          done++
          if (result.experience) {
            experience = result.experience
            trainingGames++
            if (!options.replace) {
              prior = await saveTeamTraining({ games: trainingGames, experience }, prior)
              if (run.current !== current) return
              setSaved(prior)
            }
          }
          wins += Number(result.won)
          setProgress(t('本批 {done}/{games} 局 · 上局 {turns} 回合 · {seconds} 秒',
            { done, games: total, turns: result.turns, seconds: (result.elapsedMs / 1000).toFixed(1) }))
        }
        if (current.stopped) return
        if (!batch.tier) {
          const validated = createAiExperience(experience)
          validated.recordForecast(batch.deck, { attempts: batch.games, games: batch.games, wins,
            trainingGames: validated.trainingGames(batch.deck) })
          experience = validated.snapshot()
          if (!options.replace) {
            prior = await saveTeamTraining({ games: trainingGames, experience }, prior)
            if (run.current !== current) return
            setSaved(prior)
          }
        }
      }
      if (options.replace && !current.stopped) {
        setStatus('saving')
        const updated = await saveTeamTraining({ games: trainingGames, experience }, prior)
        if (run.current === current) setSaved(updated)
      }
    } catch (error) {
      if (!current || run.current === current) setFailure(error instanceof Error ? error.message : String(error))
    } finally {
      if (current && run.current === current) {
        current.worker.terminate()
        run.current = undefined
        setStatus(undefined)
      }
    }
  }

  function togglePause() {
    const current = run.current
    if (!current) return
    current.paused = !current.paused
    setStatus(current.paused ? 'pausing' : 'running')
    if (!current.paused) current.wake?.()
  }

  function stop() {
    const current = run.current
    if (!current) return
    current.stopped = true
    setStatus('stopping')
    current.worker.terminate()
    current.cancelMatch?.()
    current.wake?.()
  }

  async function replace(targets: readonly SavedDeck[]) {
    if (await confirm({ title: '换新 2v2 本地经验？', description: '训练和验证全部完成后才会替换所选套牌的旧经验。',
      confirmLabel: '换新经验' })) await start(targets, { replace: true })
  }

  async function clear(item: SavedDeck) {
    if (!await confirm({ title: '清除 2v2 本地经验？', description: displayDeckName(item), confirmLabel: '清除本地经验' })) return
    setStatus('saving')
    setFailure('')
    try {
      const current = await readTeamTraining()
      if (!current) return
      const experience = createAiExperience(current.experience)
      if (experience.forget(item)) {
        setSaved(await saveTeamTraining({ games: current.games, experience: experience.snapshot() }, current))
      }
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error))
    } finally { setStatus(undefined) }
  }

  function progressFor(item: SavedDeck) {
    const counts = countsFor(item)
    return <div className="ai-tier-progress">{trainingTiers.map(tier =>
      <div key={tier} className={'ai-tier-segment ' + tier} style={{ flexGrow: limits[tier] || 1 }}>
        <progress aria-label={t(tierNames[tier])} max={limits[tier] || 1} value={counts?.[tier] ?? 0} />
        <span>{counts?.[tier] ?? 0} / {limits[tier]}</span>
      </div>)}</div>
  }

  return <section className="lobby-panel ai-tools">
    <details>
      <summary>{t('2v2 AI 训练经验')}</summary>
      <section className="ai-training-block">
        <h3>{t('通用训练设置')}</h3>
        <p>{t('仅使用经典 2v2 对局训练。每局为指定套牌积累经验，四个座位轮换。')}</p>
        <div className="ai-tier-controls">{trainingTiers.map(tier =>
          <section key={tier} className="ai-tier-control" aria-label={t(tierNames[tier])}>
            <strong>{t(tierNames[tier])}</strong>
            <span>{t('经验权重 ×{weight}', { weight: trainingWeights[tier] })}</span>
            <label>{t('每套上限')} <input type="number" min={0} max={maxAiTrainingGoal} value={limits[tier]} disabled={!!status}
              onChange={event => setSettings({ ...settings, limits: { ...limits, [tier]: event.currentTarget.valueAsNumber || 0 } })} /></label>
            <label>{t('试算深度上限')} <input type="number" min={1} max={4} value={depths[tier]} disabled={!!status}
              onChange={event => setSettings({ ...settings, depths: { ...depths, [tier]: event.currentTarget.valueAsNumber || 0 } })} /></label>
          </section>)}</div>
      </section>
      <section className="ai-training-block">
        <h3>{t('全部示例套牌')}</h3>
        <div className="lobby-actions">
          <button type="button" className="lobby-button accent" disabled={!canRun || !examplePool.some(item => trainingTiers.some(tier => remaining(item, tier)))}
            onClick={() => void start(examplePool)}>{t('一键同步轮训')}</button>
          {deck && examplePool.includes(deck) && <button type="button" className="lobby-button quiet"
            disabled={!canRun || !examplePool.some(item => trainingTiers.some(tier => remaining(item, tier)))}
            onClick={() => void start(examplePool, { priority: deck })}>{t('从此套开始轮训')}</button>}
          <button type="button" className="lobby-button quiet" disabled={!canRun || !examplePool.length}
            onClick={() => void start(examplePool, { validate: true })}>{t('重新验证全部示例套牌')}</button>
          <button type="button" className="lobby-button quiet" disabled={!canRun || !examplePool.length || !goal}
            onClick={() => void replace(examplePool)}>{t('整批换新经验')}</button>
        </div>
      </section>
      <section className="ai-training-block">
        <h3>{t('单套牌')}</h3>
        <label>{t('选择套牌')} <select value={deck?.id ?? ''} disabled={!!status || !decks.length}
          onChange={event => setSelected(event.currentTarget.value)}>
          {decks.map(item => <option key={item.id} value={item.id}>{displayDeckName(item)}</option>)}
        </select></label>
        {deck && <>
          {progressFor(deck)}
          <div className="ai-tier-controls">{trainingTiers.map(tier =>
            <div key={tier} className="ai-tier-control">
              <strong>{t(tierNames[tier])}</strong>
              <div className="lobby-actions">
                <button type="button" className="lobby-button" disabled={!canRun || !remaining(deck, tier)}
                  onClick={() => void start([deck], { tier })}>{t('补满此档')}</button>
                <button type="button" className="lobby-button quiet" disabled={!canRun || !remaining(deck, tier)}
                  onClick={() => void start([deck], { tier, one: true })}>{t('再练 1 局')}</button>
              </div>
            </div>)}</div>
          <div className="lobby-actions">
            <button type="button" className="lobby-button accent" disabled={!canRun || !trainingTiers.some(tier => remaining(deck, tier))}
              onClick={() => void start([deck])}>{t('补满此套三档')}</button>
            <button type="button" className="lobby-button quiet" disabled={!canRun}
              onClick={() => void start([deck], { validate: true })}>{t('验证此套牌')}</button>
            <button type="button" className="lobby-button quiet" disabled={!canRun || !goal || !profiles.has(aiDeckSignature(deck))}
              onClick={() => void replace([deck])}>{t('换新经验')}</button>
          </div>
        </>}
        {loaded && decks.length < 2 && <p>{t('至少需要另一套合法的示例套牌。')}</p>}
      </section>
      {status && status !== 'saving' && <div className="lobby-actions ai-training-run">
        <button type="button" className="lobby-button" disabled={status === 'pausing' || status === 'stopping'} onClick={togglePause}>
          {t(status === 'paused' ? '继续学习' : status === 'pausing' ? '本局结束后暂停…' : '暂停学习')}
        </button>
        <button type="button" className="lobby-button quiet" disabled={status === 'stopping'} onClick={stop}>{t('停止训练')}</button>
      </div>}
      {progress && <p role="status">{progress}</p>}
      {failure && <p role="alert">{t(failure)}</p>}
      <details>
        <summary>{t('经验明细')}</summary>
        <p>{t('本模式已存 {count} 局', { count: saved?.games ?? 0 })}</p>
        <div style={{ overflowX: 'auto' }}><table>
          <thead><tr>{['套牌', '本地训练', '已保存进度', '训练胜率', '模拟预期胜率', '操作'].map(label =>
            <th key={label} scope="col">{t(label)}</th>)}</tr></thead>
          <tbody>{decks.map(item => {
            const profile = profiles.get(aiDeckSignature(item))
            const forecast = profile?.forecast
            const picked = profile?.trainingWinGames ?? 0
            return <tr key={item.id}><th scope="row">{displayDeckName(item)}</th>
              <td>{profile?.trainingGames ?? 0}</td><td>{progressFor(item)}</td>
              <td>{picked ? Math.round((profile?.trainingWins ?? 0) * 100 / picked) + '%' : '—'}</td>
              <td>{forecast?.games ? Math.round(forecast.wins * 100 / forecast.games) + '% ' + t('（{count} 局）', { count: forecast.games }) : '—'}
                {forecast && forecast.trainingGames !== (profile?.trainingGames ?? 0) && t('· 待更新')}</td>
              <td><button type="button" className="lobby-button quiet" disabled={!!status || confirming || !profile}
                onClick={() => void clear(item)}>{t('清除')}</button></td>
            </tr>
          })}</tbody>
        </table></div>
      </details>
    </details>
  </section>
}

import { t } from "./language"
import { useEffect, useRef, useState } from 'react'
import { collectionEntries } from '../data/collection'
import { readAiPolicy } from '../engine/aiPolicy'
import { wilson, type ExperimentMessage, type ExperimentRequest, type ExperimentResult, type MatchScore } from '../engine/experiments'
import type { DeckList } from '../engine/deck'

export type SimulationSample = DeckList & { name?: string; sampleSource?: '示例套牌' | '个人套牌' | '默认样本' | 'AI 环境池' }

const name = (id: string) => collectionEntries.get(id)?.name ?? id
const percentage = (n: number, total: number) => total ? (100 * n / total).toFixed(1) + '%' : '—'

export function Score({ score }: { score: MatchScore }) {
  const interval = wilson(score)
  return <p>{t("估计胜率")} <strong>{percentage(score.wins, score.games)}</strong> · 完成 {score.games} 局 · 胜 {score.wins} · 平 {score.draws} · 未完成 {score.capped}
    {interval && <small>　95% 区间（参考）{percentage(interval[0], 1)}–{percentage(interval[1], 1)}</small>}</p>
}

export default function ExperimentPanel({ pool, deck, autoStart, onRecommended, bannedCards }: {
  pool: SimulationSample[]; deck?: DeckList; autoStart: 'evaluate' | 'recommend';
  onRecommended: (deck: DeckList) => void; bannedCards?: readonly string[]
}) {
  const [games, setGames] = useState(deck ? 32 : 128)
  const [progress, setProgress] = useState<{ progress: number; total: number } | null>(null)
  const [result, setResult] = useState<ExperimentResult | null>(null)
  const [message, setMessage] = useState('')
  const worker = useRef<Worker | null>(null)
  const panel = useRef<HTMLElement>(null)
  const applyRecommendation = useRef(onRecommended)
  useEffect(() => { applyRecommendation.current = onRecommended }, [onRecommended])
  useEffect(() => {
    panel.current?.scrollIntoView({ block: 'nearest' })
    start(autoStart)
    return () => worker.current?.terminate()
  }, [autoStart])

  function stop() {
    worker.current?.terminate()
    worker.current = null
    setProgress(null)
  }
  function start(kind: 'evaluate' | 'recommend') {
    stop()
    setResult(null)
    setMessage('')
    if (kind === 'evaluate' && !deck) return
    const count = Number.isFinite(games) ? Math.max(16, Math.min(2000, Math.floor(games / 2) * 2)) : 32
    setGames(count)
    setProgress({ progress: 0, total: count })
    const base = { pool, games: count, policy: readAiPolicy(), seed: Math.floor(Math.random() * 0x100000000) }
    try {
      const job = new Worker(new URL('../engine/experiments.worker.ts', import.meta.url), { type: 'module' })
      worker.current = job
      job.onmessage = ({ data }: MessageEvent<ExperimentMessage>) => {
        if (worker.current !== job) return
        if ('progress' in data) { setProgress(data); return }
        stop()
        if ('error' in data) { setMessage(data.error); return }
        setResult(data.result)
        if (data.result.kind === 'recommend') applyRecommendation.current(data.result.deck)
      }
      job.onerror = () => { stop(); setMessage('无法启动后台模拟。') }
      const request = kind === 'evaluate' ? { ...base, kind, deck: deck!, bannedCards } : { ...base, kind, bannedCards }
      job.postMessage(request satisfies ExperimentRequest)
    } catch {
      stop()
      setMessage('无法启动后台模拟。')
    }
  }

  const title = deck ? '套牌模拟测试' : '推荐套牌'
  return <section ref={panel} className="lobby-panel experiment-panel" aria-label={title}>
    <h2>{title}</h2>
    <div className="experiment-controls">
      <label>模拟局数<input type="number" min={16} max={2000} step={2} value={games}
        onChange={event => setGames(Number(event.target.value))} /></label>
      {deck ? <button className="lobby-button accent" disabled={!!progress} onClick={() => start('evaluate')}>开始模拟</button>
        : <button className="lobby-button" disabled={!!progress} onClick={() => start('recommend')}>一键推荐套牌</button>}
      {progress && <button className="lobby-button quiet" onClick={stop}>停止模拟</button>}
    </div>
    <p className="page-note">使用本机 AI，双方交换先后手。未完成局单列，胜率取决于对手套牌和 AI 策略。</p>
    <details className="simulation-samples">
      <summary>基础样本 · {pool.length} 套</summary>
      <ul>{pool.map((sample, index) => <li key={index}>{sample.name ?? '套牌 ' + (index + 1)}<small>{sample.sampleSource}</small></li>)}</ul>
    </details>
    {progress && <p role="status"><progress max={progress.total} value={progress.progress} /> {progress.progress}/{progress.total} 局</p>}
    {message && <p role="status">{message}</p>}
    {result?.kind === 'evaluate' && <>
      <Score score={result.score} />
      <p>{t("先手")} {percentage(result.first.wins, result.first.games)} · 后手 {percentage(result.second.wins, result.second.games)}</p>
    </>}
    {result?.kind === 'recommend' && <>
      <p>{result.deck.units.map(name).join(' · ')}</p>
      <Score score={result.score} />
      <button className="lobby-button accent" onClick={() => onRecommended(result.deck)}>创建这套套牌</button>
    </>}
  </section>
}

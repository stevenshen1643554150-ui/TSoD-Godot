import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { evolutionBudget, type CoreFocus, type EvolutionResult } from '../engine/deckEvolution'
import type { EvolutionProgress, EvolutionReport, EvolutionWorkerCommand, EvolutionWorkerMessage } from '../engine/experiments'

type Progress = EvolutionProgress & { phase: 'running' | 'pausing' | 'paused' }

export function useEvolutionRun(active: boolean, onReport: (report: EvolutionReport) => boolean) {
  const [core, setCore] = useState<CoreFocus>({ kind: 'core', units: [], cards: [], changePercent: 0 })
  const [games, setGames] = useState(240)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [message, setMessage] = useState('')
  const [recent, setRecent] = useState<EvolutionResult>()
  const worker = useRef<Worker | null>(null)
  const report = useRef(onReport)
  useLayoutEffect(() => { report.current = onReport }, [onReport])

  useEffect(() => () => {
    worker.current?.terminate()
    worker.current = null
  }, [])

  function stop() {
    worker.current?.terminate()
    worker.current = null
    setProgress(null)
  }

  useLayoutEffect(() => {
    if (active || progress?.phase !== 'running' || !worker.current) return
    worker.current.postMessage({ kind: 'pause' } satisfies EvolutionWorkerCommand)
    setProgress({ ...progress, phase: 'pausing' })
  }, [active, progress])

  function resume() {
    if (!active || progress?.phase !== 'paused' || !worker.current) return
    worker.current.postMessage({ kind: 'resume' } satisfies EvolutionWorkerCommand)
    setProgress({ ...progress, phase: 'running' })
  }

  function start(request: Extract<EvolutionWorkerCommand, { kind: 'evolve' }>) {
    if (!active || worker.current) return
    const total = evolutionBudget(request.games, request.focus)
    setGames(total)
    setMessage('')
    setProgress({ progress: 0, total, stage: 'evolution', phase: 'running' })
    try {
      const job = new Worker(new URL('../engine/evolution.worker.ts', import.meta.url), { type: 'module' })
      worker.current = job
      job.onmessage = ({ data }: MessageEvent<EvolutionWorkerMessage>) => {
        if (worker.current !== job) return
        if ('progress' in data) {
          setProgress(current => current && {
            progress: data.progress, total: data.total, stage: data.stage, phase: data.paused ? 'paused' : current.phase,
          })
          return
        }
        if ('error' in data) { stop(); setMessage(data.error); return }
        if ('study' in data) {
          stop()
          setRecent(data.study)
        }
        if (!report.current(data)) setMessage('结果已用于当前会话。浏览器未能保存 AI 构筑档案。')
      }
      job.onerror = () => {
        if (worker.current !== job) return
        stop()
        setMessage('无法运行后台构筑实验。')
      }
      job.postMessage(request)
    } catch {
      stop()
      setMessage('无法启动后台构筑实验。')
    }
  }

  return { core, setCore, games, setGames, progress, message, setMessage, recent, setRecent, start, resume, stop }
}

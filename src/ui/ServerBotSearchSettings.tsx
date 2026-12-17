import { useEffect, useState, type FormEvent } from 'react'
import type { BotBenchmark, BotBenchmarkReport } from '../data/botBenchmark'
import { liveAiSearchBudget } from '../engine/aiTurnSearch'
import { requestOnlinePublisher } from './requestOnlinePublisher'

type Settings = { depth: number; maxDepth: number }
const milliseconds = (value?: number) => value === undefined ? '—' : value < 1000 ? value.toFixed(1) + ' 毫秒' : (value / 1000).toFixed(2) + ' 秒'
const reportKey = (depth: number, tables: number) => `dimension-summon.bot-benchmark-report.${depth}.${tables}`

function cachedReport(depth: number, tables: number): BotBenchmarkReport | null {
  try { return JSON.parse(localStorage.getItem(reportKey(depth, tables)) ?? 'null') as BotBenchmarkReport | null }
  catch { return null }
}

function rememberReport(report: BotBenchmarkReport) {
  try {
    const previous = cachedReport(report.depth, report.tables)
    if (!previous || report.finishedAt >= previous.finishedAt) {
      localStorage.setItem(reportKey(report.depth, report.tables), JSON.stringify(report))
    }
  }
  catch { /* The publishing service can still save the report. */ }
}

function completedReport(benchmark?: BotBenchmark): BotBenchmarkReport | undefined {
  if (benchmark?.state !== 'complete') return undefined
  const { result, finishedAt } = benchmark
  const depth = result.samples.at(-1)?.depth
  return depth === undefined || !Number.isFinite(finishedAt) ? undefined : { depth, tables: result.tables, finishedAt, result }
}

export function ServerBotSearchSettings() {
  const [settings, setSettings] = useState<Settings>()
  const [input, setInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [tablesInput, setTablesInput] = useState('4')
  const [benchmark, setBenchmark] = useState<BotBenchmark>()
  const [storedReports, setStoredReports] = useState<{ tables: number; reports: BotBenchmarkReport[] }>()
  const [reportError, setReportError] = useState('')
  const [benchmarkPending, setBenchmarkPending] = useState(false)
  const [benchmarkError, setBenchmarkError] = useState('')

  useEffect(() => {
    let active = true
    void requestOnlinePublisher<Settings>({ command: 'server-bot-search' }).then(saved => {
      if (!active) return
      setSettings(saved)
      setInput(String(saved.depth))
    }).catch(error => { if (active) setError(error instanceof Error ? error.message : '无法读取 Bot 设置。') })
    void requestOnlinePublisher<BotBenchmark>({ command: 'server-bot-benchmark' }).then(next => {
      if (!active) return
      setBenchmark(next)
      if (next.state === 'running') setTablesInput(String(next.tables))
    }).catch(error => { if (active) setBenchmarkError(error instanceof Error ? error.message : '无法读取压测状态。') })
    return () => { active = false }
  }, [])

  const depth = Number(input)
  const validDepth = settings && !!input.trim() && Number.isInteger(depth) && depth >= 0 && depth <= settings.maxDepth
  const canSave = validDepth && !saving && depth !== settings.depth
  const tables = Number(tablesInput)
  const validTables = Number.isInteger(tables) && tables >= 1 && tables <= 24
  const testing = benchmark?.state === 'running'
  const completion = benchmark?.state === 'complete' ? benchmark : undefined
  const savedProgress = benchmark?.state === 'running' ? benchmark.completed : benchmark?.state === 'complete-all' ? benchmark.finishedAt : undefined
  const maxDepth = settings?.maxDepth ?? 6
  const reports = storedReports?.tables === tables ? storedReports.reports : []
  const comparison = reports.reduce<BotBenchmarkReport | undefined>((latest, item) =>
    item.result.samples.some(sample => sample.depth === 0) && (!latest || item.finishedAt > latest.finishedAt) ? item : latest, undefined)

  useEffect(() => {
    const completed = completedReport(completion)
    if (completed) rememberReport(completed)
    setReportError('')
    if (!validTables) return
    const depths = Array.from({ length: maxDepth + 1 }, (_, step) => step)
    const cached = depths.flatMap(step => cachedReport(step, tables) ?? [])
    function mergeReports(items: BotBenchmarkReport[]) {
      setStoredReports(previous => {
        const latest = new Map<number, BotBenchmarkReport>()
        for (const item of [...(previous?.tables === tables ? previous.reports : []), ...items]) {
          if (item.tables === tables && item.finishedAt >= (latest.get(item.depth)?.finishedAt ?? 0)) latest.set(item.depth, item)
        }
        return { tables, reports: [...latest.values()] }
      })
    }
    mergeReports(completed?.tables === tables ? [...cached, completed] : cached)
    let active = true
    void Promise.allSettled(depths.map(depth => requestOnlinePublisher<BotBenchmarkReport | null>({
      command: 'server-bot-benchmark-report', depth, tables,
    }))).then(results => {
      if (!active) return
      const saved = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : [])
      saved.forEach(rememberReport)
      mergeReports(saved)
      const failure = results.find(result => result.status === 'rejected' && result.reason?.message !== '未知发布操作。')
      if (failure?.status === 'rejected') setReportError(failure.reason instanceof Error ? failure.reason.message : '无法读取已保存的报告。')
    })
    return () => { active = false }
  }, [tables, validTables, maxDepth, completion, savedProgress])

  useEffect(() => {
    if (!testing || benchmarkPending) return
    let active = true
    let loading = false
    const timer = window.setInterval(async () => {
      if (loading) return
      loading = true
      try {
        const next = await requestOnlinePublisher<BotBenchmark>({ command: 'server-bot-benchmark' })
        if (active) { setBenchmark(next); setBenchmarkError('') }
      } catch (error) {
        if (active) setBenchmarkError(error instanceof Error ? error.message : '无法读取压测进度。')
      } finally { loading = false }
    }, 750)
    return () => { active = false; window.clearInterval(timer) }
  }, [testing, benchmarkPending])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!canSave) return
    setSaving(true)
    setError('')
    try {
      const saved = await requestOnlinePublisher<Settings>({ command: 'save-server-bot-search', depth })
      setSettings(saved)
      setInput(String(saved.depth))
      setStatus('已保存联机 Bot 的试算深度。')
    } catch (error) { setError(error instanceof Error ? error.message : '无法保存 Bot 设置。') }
    finally { setSaving(false) }
  }

  async function runBenchmark() {
    setBenchmarkPending(true)
    setBenchmarkError('')
    try {
      const request = testing ? { command: 'server-bot-benchmark-cancel' } : { command: 'server-bot-benchmark-start-all', tables }
      setBenchmark(await requestOnlinePublisher<BotBenchmark>(request))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Bot 压测操作失败。'
      setBenchmarkError(message === '未知发布操作。' ? '重新打开本地测试端后即可使用全档压测。' : message)
    }
    finally { setBenchmarkPending(false) }
  }

  return <section className="lobby-panel settings-panel" aria-label="联机 Bot 智商">
    <h2>联机 Bot 智商</h2>
    <form className="lobby-actions" onSubmit={save}>
      <label>轻度穷举深度（步） <input type="number" min={0} max={settings?.maxDepth} step={1} value={input}
        disabled={!settings || saving} onChange={event => { setInput(event.currentTarget.value); setStatus('') }} /></label>
      <button type="submit" className="lobby-button accent" disabled={!canSave}>保存 Bot 设置</button>
    </form>
    <p>作用于联机玩家对人机。0 使用常规搜索。额外搜索每次最多试算 {liveAiSearchBudget} 个分支，超出时间预算或服务器达到负载阈值时使用常规判断。</p>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert" className="profile-error">{error}</p>}
    <h3>Bot 智商压测</h3>
    <p>按当前桌数依次测试 0～{maxDepth} 步。离线压测尽量跑满指定步数，每个局面最多试算 8 秒或 18,000 个分支。每测完一档就保存结果。</p>
    <div className="lobby-actions">
      <label>同批决策桌数 <input type="number" min={1} max={24} step={1} value={tablesInput} disabled={testing || benchmarkPending}
        onChange={event => setTablesInput(event.currentTarget.value)} /></label>
      <button type="button" className="lobby-button" disabled={benchmarkPending || (!testing && (!benchmark || !validTables))}
        onClick={() => void runBenchmark()}>{testing ? '中断压测' : `一键压测 0～${maxDepth} 步`}</button>
    </div>
    {benchmark?.state === 'running' && <p role="status">
      正在测试 {benchmark.tables} 桌 · {benchmark.depth} 步
      {benchmark.total !== undefined && ` · 已完成 ${benchmark.completed}/${benchmark.total} 档`}
      {benchmark.stageProgress !== undefined && ` · 本档 ${Math.floor(benchmark.stageProgress * 100)}%`}
      {' '}<progress aria-label="Bot 压测总进度" value={benchmark.progress} max={1} /> {Math.floor(benchmark.progress * 100)}%
    </p>}
    {benchmark?.state === 'cancelled' && <p role="status">压测已中断，已完成的报告已保留。</p>}
    {benchmark?.state === 'complete-all' && <p role="status">{benchmark.tables} 桌压测已完成 · {benchmark.completed}/{benchmark.total} 档</p>}
    {validTables && <div style={{ overflowX: 'auto' }}>
      <p>已保存压测 · {tables} 桌</p>
      <p>跑满耗时只统计完整枚举到指定深度的局面。</p>
      <table><thead><tr><th>测试深度</th><th>单次决策 P95</th><th>整批耗时 P95</th><th>跑满耗时 P95</th><th>跑满局面</th><th>分支提前结束</th><th>达到试算上限</th><th>最深完整步数</th><th>压测时间</th></tr></thead>
        <tbody>{Array.from({ length: maxDepth + 1 }, (_, step) => {
          const ownReport = reports.find(item => item.depth === step)
          const report = ownReport ?? (step === 0 ? comparison : undefined)
          const sample = report?.result.samples.find(item => item.depth === step)
          return <tr key={step}>
            <th scope="row">{step} 步</th>
            {report && sample ? <>
              <td>{milliseconds(sample.decisionP95Ms)}</td>
              <td>{milliseconds(sample.batchP95Ms)} · {sample.batches} 批</td><td>{milliseconds(sample.fullSearchP95Ms)}</td>
              <td>{step ? `${sample.fullDepth} / ${sample.decisions}` : '—'}</td>
              <td>{step ? sample.exhausted : '—'}</td><td>{step ? sample.limited : '—'}</td><td>{step ? sample.maxDepth : '—'}</td>
              <td>{new Date(report.finishedAt).toLocaleString('zh-CN')}
                {!ownReport && <small> · {report.depth} 步的对照</small>}{report.result.timeLimited && <small> · 达到总时限</small>}</td>
            </> : <td colSpan={8}>未测试</td>}
          </tr>
        })}</tbody>
      </table>
      <p>整批耗时计入常规搜索、额外枚举和行动结算。分支可能因回合结束、可行动作耗尽或遇到未知结果而提前结束。</p>
    </div>}
    {reportError && <p role="alert" className="profile-error">{reportError}</p>}
    {(benchmarkError || benchmark?.state === 'failed') && <p role="alert" className="profile-error">{benchmarkError ||
      (benchmark?.state === 'failed' && benchmark.error)}</p>}
  </section>
}

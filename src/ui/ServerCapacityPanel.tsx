import { t } from "./language"
import { useEffect, useState } from 'react'
import { recommendCapacity, recommendServerLimits, type CapacityBenchmark, type NetworkProbe, type ServerLimits, type ServerLoad } from '../data/serverLoad'
import { requestOnlinePublisher } from './OnlinePublisher'

type Status = { load?: ServerLoad; limits: ServerLimits; applied?: ServerLimits; benchmark?: CapacityBenchmark;
  networkReady?: boolean; networkProbe?: NetworkProbe }
const mib = (bytes: number) => (bytes / 1024 ** 2).toFixed(0) + ' MiB'
const same = (a: ServerLimits, b?: ServerLimits) => a.maxMatches === b?.maxMatches && a.maxAiTables === b?.maxAiTables &&
  (a.cpuThreshold ?? null) === (b?.cpuThreshold ?? null) && (a.memoryThresholdMiB ?? null) === (b?.memoryThresholdMiB ?? null)

function BenchmarkProgress({ status }: { status: Extract<CapacityBenchmark, { state: 'running' }> }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 200)
    return () => window.clearInterval(timer)
  }, [])
  const seconds = (until: number) => Math.max(0, Math.ceil((until - now) / 1000))
  const remaining = seconds(status.estimatedEnd)
  return <div className="server-capacity-progress">
    <span role="status">{status.testingAi ? '正在测量广场 AI 决策耗时' : status.rooms ? '正在测试 ' + status.rooms + ' 桌并行' : '正在准备测试'}</span>
    <progress aria-label="标准压测进度" value={status.progress} max={1} />
    <span role="timer">{remaining ? '预计剩余 ' + remaining + ' 秒' : '正在完成压测，最多还剩 ' + seconds(status.deadline) + ' 秒'}</span>
  </div>
}

export function ServerCapacityPanel() {
  const [status, setStatus] = useState<Status>()
  const [draft, setDraft] = useState<ServerLimits>()
  const [pending, setPending] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [benchmarkPending, setBenchmarkPending] = useState(false)
  const [benchmarkError, setBenchmarkError] = useState('')
  const [networkAddress, setNetworkAddress] = useState('')
  const [networkPending, setNetworkPending] = useState(false)
  const [networkError, setNetworkError] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    let disposed = false
    let loading = false
    async function read() {
      if (loading) return
      loading = true
      try {
        const next = await requestOnlinePublisher<Status>({ command: 'server-load' })
        if (!disposed) setStatus(next)
      } catch (failure) {
        if (!disposed) setError(failure instanceof Error ? failure.message : '无法读取服务器负荷。')
      } finally { loading = false }
    }
    void read()
    const timer = window.setInterval(read, 1500)
    return () => { disposed = true; window.clearInterval(timer) }
  }, [])
  const limits = draft ?? status?.limits
  const load = status?.load
  const benchmark = status?.benchmark
  const testing = benchmark?.state === 'running'
  const result = benchmark?.state === 'complete' ? benchmark.result : undefined
  const configured = (status?.applied ?? status?.limits)?.maxMatches
  const upstreamMatches = result ? Math.min(configured ?? result.conservative, result.conservative) : 0
  const probe = status?.networkProbe
  const network = probe?.state === 'complete' ? probe.result : undefined
  const recommendation = result && network && recommendCapacity(result, network)
  const suggested = result && recommendServerLimits(result, network, status?.load)

  async function saveLimits(next: ServerLimits) {
    setPending(true); setError(''); setSaved(false)
    try {
      const saved = await requestOnlinePublisher<{ limits: ServerLimits }>({ command: 'server-limits', limits: next })
      setStatus(current => ({ ...current, limits: saved.limits }))
      setDraft(undefined)
      setSaved(true)
    } catch (failure) { setError(failure instanceof Error ? failure.message : '保存负荷限额失败。') }
    finally { setPending(false) }
  }

  async function openProbe() {
    setNetworkPending(true); setNetworkError(''); setCopied(false)
    try {
      const networkProbe = await requestOnlinePublisher<NetworkProbe>({ command: 'server-network-probe-start', address: networkAddress.trim() })
      setStatus(current => current && { ...current, networkProbe })
    } catch (failure) { setNetworkError(failure instanceof Error ? failure.message : '无法生成公网测试链接。') }
    finally { setNetworkPending(false) }
  }
  async function runBenchmark(command: 'start' | 'cancel') {
    setBenchmarkPending(true)
    setBenchmarkError('')
    try {
      const next = await requestOnlinePublisher<CapacityBenchmark>({ command: 'server-benchmark-' + command })
      setStatus(current => current && { ...current, benchmark: next })
    } catch (failure) {
      setBenchmarkError(failure instanceof Error ? failure.message : '容量压测操作失败。')
    } finally { setBenchmarkPending(false) }
  }
  return <section className="lobby-panel settings-panel" aria-label="联机服务器负荷">
    <h2>联机服务器负荷</h2>
    {load ? <dl className="server-load-metrics">
      <div><dt>游戏进程 CPU</dt><dd>{load.cpu.toFixed(1)}% <small>按整机 {load.cores} 个逻辑核心计</small></dd></div>
      <div><dt>游戏进程内存</dt><dd>{mib(load.rssBytes)} <small>其中 JS 堆已用 {mib(load.heapBytes)}</small></dd></div>
      <div><dt>机器可用内存</dt><dd>{mib(load.freeBytes)} / {mib(load.totalBytes)}</dd></div>
      <div><dt>运行中的对局</dt><dd>{load.active} <small>广场 AI 桌 {load.aiTables} · 无人暂停 {load.pausedAiTables}</small></dd></div>
      <div><dt>匹配等候人数</dt><dd>{load.queued}</dd></div>
      <div><dt>在线账号</dt><dd>{load.onlinePlayers}</dd></div>
      <div><dt>{t('玩家请求往返估计（P95）')}</dt><dd>{load.networkRttP95Ms === undefined ? '—' : load.networkRttP95Ms.toFixed(0) + ' ms'}</dd></div>
      <div><dt>{t('实战结算（P95）')}</dt><dd>{load.settlementP95Ms === undefined ? '—' : load.settlementP95Ms.toFixed(1) + ' ms'}</dd></div>
      <div><dt>{t('实战 AI 决策（P95）')}</dt><dd>{load.aiDecisionP95Ms === undefined ? '—' : load.aiDecisionP95Ms.toFixed(1) + ' ms'}</dd></div>
      <div><dt>{t('客户端动画积压（P95）')}</dt><dd>{load.playbackBacklogP95 === undefined ? '—' : t('{count} 帧', { count: load.playbackBacklogP95 })}</dd></div>
      <div><dt>{t('服务器事件循环延迟（P95）')}</dt><dd>{load.eventLoopP95Ms === undefined ? '—' : load.eventLoopP95Ms.toFixed(1) + ' ms'}</dd></div>
      {load.backgroundAiThrottled && <div><dt>{t('广场 AI 调度')}</dt><dd>{t('无人观战且无下注的桌暂时降速')}</dd></div>}
    </dl> : <p className="page-note">等待联机服务上报负荷。</p>}
    {limits && <form className="online-actions" aria-label="联机服负荷限额" onSubmit={event => {
      event.preventDefault()
      void saveLimits(limits)
    }}>
      <label>对局总数上限<input type="number" min={1} max={10000} placeholder="不限" value={limits.maxMatches ?? ''} disabled={pending}
        onChange={event => { setDraft({ ...limits, maxMatches: event.target.value === '' ? null : event.target.valueAsNumber }); setSaved(false) }} /></label>
      <label>广场 AI 对局上限<input type="number" min={0} max={24} placeholder="不限" value={limits.maxAiTables ?? ''} disabled={pending}
        onChange={event => { setDraft({ ...limits, maxAiTables: event.target.value === '' ? null : event.target.valueAsNumber }); setSaved(false) }} /></label>
      <label>联机服进程 CPU 阈值（%）<input type="number" min={1} max={100} placeholder="不限" value={limits.cpuThreshold ?? ''} disabled={pending}
        onChange={event => { setDraft({ ...limits, cpuThreshold: event.target.value === '' ? null : event.target.valueAsNumber }); setSaved(false) }} /></label>
      <label>内存阈值（MiB）<input type="number" min={1} max={1048576} placeholder="不限" value={limits.memoryThresholdMiB ?? ''} disabled={pending}
        onChange={event => { setDraft({ ...limits, memoryThresholdMiB: event.target.value === '' ? null : event.target.valueAsNumber }); setSaved(false) }} /></label>
      <button type="submit" className="lobby-button" disabled={pending}>{t("保存限额")}</button>
    </form>}
    {result && suggested ? <div className="server-capacity-benchmark" aria-label="推荐限额">
      <h3>推荐限额</h3>
      <dl className="server-load-metrics">
        <div><dt>对局总数上限</dt><dd>{suggested.limits.maxMatches} 场</dd></div>
        <div><dt>广场 AI 对局上限</dt><dd>{suggested.limits.maxAiTables} 场</dd></div>
        <div><dt>联机服进程 CPU 阈值</dt><dd>{suggested.limits.cpuThreshold}%
          <small>相当于单个逻辑核心的 {suggested.limits.cpuThreshold * result.hardware.cores}%</small></dd></div>
        <div><dt>内存阈值</dt><dd>{suggested.limits.memoryThresholdMiB} MiB
          <small>压测进程峰值 {mib(result.rssPeakBytes)}，按目标对局数再预留余量</small></dd></div>
      </dl>
      <button type="button" className="lobby-button accent" disabled={pending}
        onClick={() => void saveLimits(suggested.limits)}>一键采用推荐限额</button>
      <p className="page-note">对局总数受{suggested.bottlenecks.join('、')}限制。
        {suggested.includesNetwork ? '已计入公网实测带宽。' : '当前按设备实测估算，公网容量待测。'}
        CPU 按整机逻辑核心换算，内存阈值按游戏进程占用估算。</p>
    </div> : <p className="page-note">{result?.aiDecisions
      ? '当前的压测结果不足以推荐可用的开局限额。'
      : '完成设备标准压测后，这里会显示四项推荐值。'}</p>}
    <p className="page-note">留空表示不限。AI 上限填 0 时暂停开新的人机桌。达到对局限额、CPU 或内存阈值时暂缓新开局，已开始的对局继续。</p>
    {saved && status && <p role="status">{same(status.limits, status.applied) ? '限额已生效。' : '限额已保存，等待联机服读取。'}</p>}
    {error && <p role="alert" className="profile-error">{error}</p>}
    <section className="server-capacity-benchmark" aria-label="设备极限测试">
      <h3>设备极限测试</h3>
      <p className="page-note">标准压测依次测试 4、12、24、48 桌和广场 AI 决策耗时，完成后自动生成报告。最长运行 90 秒。有正式对局时，压测会与联机服争用本机资源。</p>
      <div className="online-actions">
        <button type="button" className="lobby-button" disabled={benchmarkPending || !status}
          onClick={() => void runBenchmark(testing ? 'cancel' : 'start')}>{testing ? '停止压测' : '开始标准压测'}</button>
        {benchmark?.state === 'cancelled' && <span role="status">压测已停止。</span>}
      </div>
      {benchmark?.state === 'running' && <BenchmarkProgress status={benchmark} />}
      {benchmarkError && <p role="alert" className="profile-error">{benchmarkError}</p>}
      {benchmark?.state === 'failed' && <p role="alert" className="profile-error">{benchmark.error}</p>}
      {result && <>
        <dl className="server-load-metrics">
          <div><dt>理论上限</dt><dd>{result.theoretical} 场同时对局</dd></div>
          <div><dt>设备保守估计</dt><dd>{result.conservative} 场同时对局</dd></div>
          <div><dt>手动设置的对局上限</dt><dd>{configured == null ? '不限' : configured + ' 场'}</dd></div>
          <div><dt>实测规模</dt><dd>{result.rooms} 桌并行<small>{result.actions} 次结算 · {result.polls} 次轮询</small></dd></div>
          <div><dt>结算耗时</dt><dd>{result.actionP95Ms.toFixed(1)} ms<small>95% 的样本在此时间内完成</small></dd></div>
          {result.aiDecisions > 0 && <div><dt>广场 AI 决策耗时（P95）</dt><dd>{result.aiDecisionP95Ms.toFixed(1)} ms
            <small>{result.aiDecisions} 次决策</small></dd></div>}
          <div><dt>预计上行带宽</dt><dd>{(result.uploadBytesPerSecond * upstreamMatches * 8 / 1e6).toFixed(1)} Mbps
            <small>按 {upstreamMatches} 场同时对局估算，素材和传输开销另计</small></dd></div>
        </dl>
        <p className="page-note">双人对局按每桌每 3 秒一次操作、每秒 5 次轮询估算。理论上限按单个结算线程的平均负荷计算。保守估计按较慢的结算耗时和 55% 的线程预算计算，并预留 40% 内存。</p>
      </>}
    </section>
    <section className="server-capacity-benchmark" aria-label="公网网络压测">
      <h3>公网网络压测</h3>
      <p className="page-note">用手机流量或其他外网打开测试链接，测量实际线路的上行带宽和请求延迟。每条链接限测一次，5 分钟内有效。</p>
      <form className="online-actions" onSubmit={event => { event.preventDefault(); void openProbe() }}>
        <label>联机服公网地址<input type="url" required placeholder="https://你的联机服地址" value={networkAddress}
          onChange={event => setNetworkAddress(event.target.value)} /></label>
        <button type="submit" className="lobby-button" disabled={!status?.networkReady || networkPending || probe?.state === 'running'}>生成公网测试链接</button>
      </form>
      {status && !status.networkReady && <p className="page-note">等待支持公网压测的联机服启动。</p>}
      {networkError && <p role="alert" className="profile-error">{networkError}</p>}
      {probe?.state === 'expired' && <p role="status">测试链接已过期。</p>}
      {(probe?.state === 'waiting' || probe?.state === 'running') && <>
        <div className="online-actions">
          <input aria-label="公网测试链接" readOnly value={probe.url} onFocus={event => event.target.select()} />
          <button type="button" className="lobby-button" onClick={async () => {
            try { await navigator.clipboard.writeText(probe.url); setCopied(true) }
            catch { setNetworkError('请选中输入框中的链接并复制。') }
          }}>{copied ? '已复制' : '复制链接'}</button>
        </div>
        <p role="status">{probe.state === 'running' ? '外网设备正在测试，完成后自动出报告。' : '等待外网设备开始测试。'}</p>
      </>}
      {network && <dl className="server-load-metrics">
        <div><dt>实测上行带宽</dt><dd>{network.upstreamMbps.toFixed(1)} Mbps</dd></div>
        <div><dt>公网请求延迟（P95）</dt><dd>{network.p95Ms === null ? '无数据' : network.p95Ms.toFixed(0) + ' ms'}</dd></div>
        <div><dt>探测请求成功率</dt><dd>{network.success} / {network.attempts}</dd></div>
      </dl>}
      {network && !result && <p className="page-note">完成一轮设备标准压测后，就能比较瓶颈并生成推荐限额。</p>}
      {network && result && !recommendation && <p role="status">公网样本不足，无法比较线路瓶颈。</p>}
      {result && recommendation && <>
        <dl className="server-load-metrics">
          <div><dt>主要瓶颈</dt><dd>{recommendation.bottlenecks.join('、')}</dd></div>
          <div><dt>三项双人对战保守容量</dt><dd>公网 {recommendation.networkCapacity} · 结算 {result.cpuCapacity} · 内存 {result.memoryCapacity} 场</dd></div>
        </dl>
        <p className="page-note">按这条实测公网线路估算，上行预留 35%。玩家载入素材和浏览大厅会额外占用带宽。</p>
      </>}
    </section>
  </section>
}

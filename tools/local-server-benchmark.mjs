import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { rmSync } from 'node:fs'
import path from 'node:path'
import { botSearchMaxDepth, projectRoot, readReleaseState, releaseDirectory, writeReleaseState } from './online-release-state.mjs'

export const benchmarkModuleFile = id => path.join(projectRoot, 'node_modules', '.tsod-benchmark-' + id + '.mjs')
const botBenchmarkReportKey = ({ depth, tables }) => `bot-benchmark-${depth}-${tables}`
export const readBotBenchmarkReport = options => readReleaseState(botBenchmarkReportKey(options)) ?? null

export function createLocalServerBenchmark() {
  let child
  let timer
  let activeKind
  const statuses = { standard: { state: 'idle' }, bot: { state: 'idle' } }
  let lastFullRunMs

  const stop = next => {
    clearTimeout(timer)
    const running = child
    child = undefined
    statuses[activeKind] = next
    activeKind = undefined
    running?.kill()
    return next
  }

  function start(options) {
    const kind = options ? 'bot' : 'standard'
    const suite = !!options && options.depth === undefined
    const total = botSearchMaxDepth + 1
    let completed = 0
    const suiteProgress = (depth, stageProgress) => ({ state: 'running', depth, tables: options.tables, completed, total,
      stageProgress, progress: Math.max(completed, depth + stageProgress) / total })
    if (child) return activeKind === kind ? statuses[kind] : undefined
    const active = readReleaseState('active')
    const id = randomUUID()
    const env = { ...process.env, TSOD_BENCHMARK_RUN_ID: id }
    if (active) env.TSOD_BUILD_RELEASE_CONFIG = path.join(releaseDirectory(active.id), 'content.json')
    const online = readReleaseState('running')
    if (online?.load?.rssBytes > 0 && Date.now() - online.time < 7500) env.TSOD_BENCHMARK_BASELINE_RSS = String(online.load.rssBytes)
    const args = options ? [suite ? 'bot-all' : 'bot', suite ? '0' : String(options.depth), String(options.tables)] : []
    const running = fork(path.join(projectRoot, 'tools/run-server-benchmark.mjs'), args, {
      execArgv: ['--expose-gc'], cwd: projectRoot, windowsHide: true, env, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    })
    child = running
    activeKind = kind
    const started = Date.now()
    const timeoutSeconds = options ? 120 : 90
    const deadline = started + timeoutSeconds * 1000
    statuses[kind] = suite ? suiteProgress(0, 0) : options ? { state: 'running', ...options, progress: 0 } :
      { state: 'running', rooms: 0, estimatedEnd: Math.min(deadline, started + (lastFullRunMs ?? 30_000)), deadline, progress: 0 }
    function armTimeout() {
      clearTimeout(timer)
      timer = setTimeout(() => stop({ state: 'failed', error: '当前压测超过 ' + timeoutSeconds + ' 秒，已停止。' }), timeoutSeconds * 1000)
      timer.unref()
    }
    let detail = ''
    running.stderr.on('data', chunk => { detail = (detail + chunk).slice(-600) })
    running.on('message', next => {
      if (child !== running) return
      if (suite && next.state === 'depth-complete') {
        const key = { depth: next.depth, tables: options.tables }
        try { writeReleaseState(botBenchmarkReportKey(key), { ...key, finishedAt: next.finishedAt, result: next.result }) }
        catch (error) { stop({ state: 'failed', error: '无法保存 ' + next.depth + ' 步报告：' + error.message }); return }
        completed++
        statuses[kind] = suiteProgress(next.depth, 1)
        armTimeout()
        return
      }
      if (next.state === 'running' && options) {
        statuses[kind] = suite ? suiteProgress(next.depth, next.progress) : { state: 'running', ...options, progress: next.progress }
      } else if (next.state === 'running') {
        const progress = next.workDone / next.workTotal
        const remaining = progress > 0 ? next.elapsedMs * (1 - progress) / progress : undefined
        statuses[kind] = { state: 'running', rooms: next.rooms, testingAi: next.testingAi, progress, deadline,
          estimatedEnd: remaining === undefined ? statuses[kind].estimatedEnd : Math.min(deadline, Date.now() + remaining) }
      } else {
        clearTimeout(timer)
        if (options && next.state === 'complete') {
          try {
            writeReleaseState(botBenchmarkReportKey(options), { ...options, finishedAt: next.finishedAt, result: next.result })
          } catch (error) {
            statuses[kind] = { state: 'failed', error: '压测已完成，但无法保存报告：' + error.message }
            return
          }
        }
        statuses[kind] = suite && next.state === 'complete-all' ? { ...next, tables: options.tables, completed, total } : next
        if (kind === 'standard' && next.state === 'complete' && next.result.rooms === 48) lastFullRunMs = next.finishedAt - started
      }
    })
    running.once('error', failure => {
      if (child === running) stop({ state: 'failed', error: failure.message })
    })
    running.once('close', () => {
      try { rmSync(benchmarkModuleFile(id), { force: true }) }
      catch (error) { console.error('Clean benchmark module:', error.message) }
      if (child !== running) return
      clearTimeout(timer)
      child = undefined
      activeKind = undefined
      if (statuses[kind].state === 'running') statuses[kind] = { state: 'failed', error: detail || '压测进程提前退出。' }
    })
    armTimeout()
    return statuses[kind]
  }

  const cancel = (kind = 'standard') => activeKind === kind && statuses[kind].state === 'running' ? stop({ state: 'cancelled' }) : statuses[kind]
  return { start, cancel, status: (kind = 'standard') => statuses[kind], close: () => { if (child) stop({ state: 'cancelled' }) } }
}

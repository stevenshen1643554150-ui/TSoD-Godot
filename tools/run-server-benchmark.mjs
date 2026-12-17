import { build } from 'vite'
import { randomUUID } from 'node:crypto'
import { rm, writeFile } from 'node:fs/promises'
import { availableParallelism, freemem } from 'node:os'
import { pathToFileURL } from 'node:url'
import { getHeapStatistics } from 'node:v8'
import { botSearchMaxDepth, validBotSearchDepth } from './online-release-state.mjs'
import { benchmarkModuleFile } from './local-server-benchmark.mjs'

const report = message => {
  if (process.send) process.send(message)
  else console.log(JSON.stringify(message))
}

const requestedId = process.env.TSOD_BENCHMARK_RUN_ID
const file = benchmarkModuleFile(/^[\da-f-]{36}$/.test(requestedId ?? '') ? requestedId : randomUUID())
let created = false
try {
  const botBenchmark = process.argv[2] === 'bot'
  const botSuite = process.argv[2] === 'bot-all'
  const depth = Number(process.argv[3])
  const tables = Number(process.argv[4])
  if ((botBenchmark || botSuite) && (!Number.isInteger(tables) || tables < 1 || tables > 24 || botBenchmark && !validBotSearchDepth(depth))) {
    throw new Error('请输入有效的 Bot 深度和 1 至 24 桌。')
  }
  if (typeof globalThis.gc !== 'function') throw new Error('压测启动时需要启用堆内存测量。')
  if (freemem() < 512 * 1024 ** 2) throw new Error('机器可用内存不足 512 MiB，无法开始压测。')
  // The benchmark only needs the server graph. A dev server also scans archived client releases.
  const bundle = await build({ mode: 'online', logLevel: 'error',
    build: { ssr: 'src/online/serverBenchmark.ts', write: false, copyPublicDir: false } })
  const entry = bundle.output.find(chunk => chunk.type === 'chunk' && chunk.isEntry)
  if (!entry) throw new Error('无法构建压测模块。')
  await writeFile(file, entry.code, { flag: 'wx' })
  created = true
  const { runBotBenchmark, runBotBenchmarkSuite, runServerBenchmark } = await import(pathToFileURL(file).href)
  await rm(file, { force: true })
  created = false
  let rssPeakBytes = process.memoryUsage.rss()
  const sampleRss = () => { rssPeakBytes = Math.max(rssPeakBytes, process.memoryUsage.rss()) }
  if (botSuite) {
    runBotBenchmarkSuite(tables, botSearchMaxDepth, (depth, progress) => report({ state: 'running', depth, progress }),
      (depth, result) => report({ state: 'depth-complete', depth, result, finishedAt: Date.now() }))
    report({ state: 'complete-all', finishedAt: Date.now() })
  } else {
    const result = botBenchmark
      ? runBotBenchmark(depth, tables, progress => report({ state: 'running', progress }))
      : runServerBenchmark(progress => {
        sampleRss()
        report({ state: 'running', ...progress })
      }, {
        freeMemory: freemem,
        hardware: { cores: availableParallelism(), freeBytes: freemem(),
          rssBytes: Number(process.env.TSOD_BENCHMARK_BASELINE_RSS) || process.memoryUsage().rss },
        heapLimit: getHeapStatistics().heap_size_limit,
        collectHeap: () => {
          sampleRss()
          globalThis.gc()
          return process.memoryUsage().heapUsed
        },
        byteLength: Buffer.byteLength,
      })
    sampleRss()
    report({ state: 'complete', result: { ...result, rssPeakBytes }, finishedAt: Date.now() })
  }
} catch (failure) {
  report({ state: 'failed', error: failure instanceof Error ? failure.message : String(failure) })
  process.exitCode = 1
} finally {
  if (created) await rm(file, { force: true }).catch(error => console.error(error.message))
  if (process.connected) process.disconnect()
}

import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readReleaseState, writeReleaseState } from './online-release-state.mjs'

const blockBytes = 2 * 1024 ** 2
const maxDownloads = 8
const pingSamples = 12
const sessionName = 'network-probe'
const resultsName = 'network-probe-result'
const page = readFileSync(new URL('./network-probe.html', import.meta.url))
const secret = () => randomBytes(24).toString('hex')
const sameToken = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b))

export function networkProbeStatus(instance) {
  const session = readReleaseState(sessionName)
  if (!session) return { state: 'idle' }
  const report = readReleaseState(resultsName)
  if (report?.id === session.id && report.result) return { state: 'complete', result: report.result }
  if (session.instance !== instance || session.expiresAt <= Date.now()) return { state: 'expired' }
  return { state: report?.id === session.id ? 'running' : 'waiting', url: session.url, expiresAt: session.expiresAt }
}

export function openNetworkProbe(instance, address) {
  const url = new URL(address)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('请输入联机服的网页地址。')
  const id = secret()
  const token = secret()
  const session = { id, instance, token, url: url.origin + '/__network-test#' + token, expiresAt: Date.now() + 5 * 60_000 }
  writeReleaseState(sessionName, session)
  return networkProbeStatus(instance)
}

export function createNetworkProbe(instance) {
  let active
  let block
  function reply(res, status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  }
  return async function serveNetworkProbe(req, res, pathname) {
    if (pathname === '/__network-test' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'none'; connect-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'" })
      res.end(page)
      return
    }
    if (req.method !== 'POST' || req.headers['sec-fetch-site'] === 'cross-site') return reply(res, 405, { error: '无法执行该请求。' })
    const session = readReleaseState(sessionName)
    const token = req.headers.authorization?.slice(7)
    if (!session || session.instance !== instance || session.expiresAt <= Date.now() ||
        !/^[a-f0-9]{48}$/.test(token ?? '') || !sameToken(token, session.token)) {
      return reply(res, 403, { error: '测试链接已失效。' })
    }
    const command = pathname.split('/').at(-1)
    if (command === 'start') {
      if (active?.id === session.id) return reply(res, 409, { error: '此链接已使用。' })
      if (active?.inFlight) return reply(res, 409, { error: '上一轮仍有数据在传输。' })
      active = { id: session.id, run: secret(), downloads: 0, inFlight: 0, pings: 0, done: false }
      writeReleaseState(resultsName, { id: session.id })
      return reply(res, 200, { run: active.run })
    }
    const probe = active
    if (!probe || probe.id !== session.id || probe.done || req.headers['x-probe-run'] !== probe.run) {
      return reply(res, 403, { error: '当前测试已结束。' })
    }
    if (command === 'ping' && probe.pings < pingSamples) {
      probe.pings++
      return reply(res, 200, { ok: true })
    }
    if (command === 'download' && probe.downloads < maxDownloads && probe.inFlight < 4) {
      probe.downloads++
      probe.inFlight++
      block ??= randomBytes(blockBytes)
      res.once('close', () => { probe.inFlight-- })
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': blockBytes,
        'Cache-Control': 'no-store, no-transform' })
      res.end(block)
      return
    }
    if (command === 'finish') {
      let raw = ''
      for await (const part of req) {
        raw += part
        if (raw.length > 2048) return reply(res, 413, { error: '报告过大。' })
      }
      let data
      try { data = JSON.parse(raw) } catch { return reply(res, 400, { error: '报告格式无效。' }) }
      if (probe.done || probe !== active || readReleaseState(sessionName)?.id !== probe.id) {
        return reply(res, 409, { error: '当前测试已结束。' })
      }
      const { latencies, batches } = data ?? {}
      if (!Array.isArray(latencies) || latencies.length > Math.min(pingSamples, probe.pings) ||
          latencies.some(ms => !Number.isFinite(ms) || ms < 0 || ms > 10_000) ||
          !Array.isArray(batches) || batches.length !== 2 ||
          batches.some(batch => !Number.isInteger(batch?.bytes) || batch.bytes < 0 || batch.bytes > blockBytes * 4 ||
            !Number.isFinite(batch.ms) || batch.ms < 1 || batch.ms > 25_000) ||
          batches.reduce((total, batch) => total + batch.bytes, 0) > probe.downloads * blockBytes) {
        return reply(res, 400, { error: '报告数据无效。' })
      }
      const ordered = [...latencies].sort((a, b) => a - b)
      const result = { upstreamMbps: Math.min(...batches.map(batch => batch.bytes * 8 / batch.ms / 1000)),
        p95Ms: ordered.at(Math.ceil(ordered.length * .95) - 1) ?? null, success: ordered.length, attempts: pingSamples,
        measuredAt: Date.now() }
      writeReleaseState(resultsName, { id: session.id, result })
      probe.done = true
      return reply(res, 200, result)
    }
    return reply(res, 429, { error: '本轮测试请求额度已用完。' })
  }
}

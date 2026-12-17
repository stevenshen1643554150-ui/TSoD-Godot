import { readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import path from 'node:path'

const scopes = { units: ['board', 'hover', 'library', 'detail', 'choice', 'showcase'], skins: ['avatar', 'deck'], cards: ['card'] }
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

export function cleanArtCrops(scope, input, allowReset) {
  const entries = Object.entries(input ?? {}).filter(([id, surfaces]) => id.length <= 120 &&
    !['__proto__', 'constructor', 'prototype'].includes(id) && surfaces && typeof surfaces === 'object')
  return Object.fromEntries(entries.map(([id, surfaces]) => [id,
    Object.fromEntries(scopes[scope].flatMap(surface => {
      const crop = surfaces[surface]
      if (crop === null && allowReset) return [[surface, null]]
      if (!crop || !Number.isFinite(crop.x) || crop.x < 0 || crop.x > 100 ||
          !Number.isFinite(crop.y) || crop.y < 0 || crop.y > 100 ||
          !Number.isFinite(crop.zoom) || crop.zoom < 1 || crop.zoom > 4) return []
      const { x, y, zoom, fit } = crop
      if (scope === 'units') return fit === 'cover' || fit === 'contain' ? [[surface, { x, y, zoom, fit }]] : []
      return [[surface, { x, y, zoom }]]
    }))]).filter(([, surfaces]) => Object.keys(surfaces).length > 0))
}

export function localArtCrops({ dataRoot } = {}) {
  function install(server) {
    const file = path.join(dataRoot ?? server.config.root, 'art-crops.local.json')
    let queue = Promise.resolve()
    server.middlewares.use((req, res, next) => {
      const pathname = (req.url ?? '').split('?')[0]
      const host = req.headers.host ?? ''
      const reply = (status, data) => {
        res.statusCode = status
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        res.end(JSON.stringify(data))
      }
      let decoded
      try { decoded = decodeURIComponent(pathname) }
      catch { return reply(400, { error: '请求路径无效。' }) }
      if (/\/art-crops\.local\.json(?:\.[a-f0-9-]+\.tmp)?$/i.test(decoded)) return reply(403, { error: '请通过本机取景界面读取。' })
      if (pathname !== '/__local-art-crops') return next()
      if (!loopback.has(req.socket.remoteAddress) || !/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host) ||
          req.headers.origin !== 'http://' + host || req.method !== 'POST' ||
          !/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) return reply(403, { error: '只允许本机游戏修改取景。' })
      async function handle() {
        let raw = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          raw += chunk
          if (raw.length > 1024 * 1024) throw new Error('取景请求过大。')
        }
        const { scope, seed, edits } = JSON.parse(raw)
        if (!Object.hasOwn(scopes, scope)) return reply(400, { error: '未知的取景类型。' })
        let stored
        try { stored = JSON.parse(await readFile(file, 'utf8')) }
        catch (error) {
          if (error.code !== 'ENOENT') throw error
          stored = {}
        }
        const previous = cleanArtCrops(scope, stored[scope], true)
        const fallback = cleanArtCrops(scope, seed, false)
        const changes = cleanArtCrops(scope, edits, true)
        const crops = Object.fromEntries([...new Set([...Object.keys(previous), ...Object.keys(fallback), ...Object.keys(changes)])]
          .map(id => [id, {
            ...(Object.hasOwn(fallback, id) && fallback[id]),
            ...(Object.hasOwn(previous, id) && previous[id]),
            ...(Object.hasOwn(changes, id) && changes[id]),
          }]))
        if (JSON.stringify(crops) !== JSON.stringify(previous)) {
          const temp = file + '.' + randomUUID() + '.tmp'
          try {
            await writeFile(temp, JSON.stringify({ ...stored, [scope]: crops }, null, 2) + '\n', { flag: 'wx' })
            await rename(temp, file)
          } finally {
            await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error })
          }
        }
        return reply(200, crops)
      }
      queue = queue.then(handle).catch(error => {
        if (!res.destroyed && !res.writableEnded) reply(500, { error: error.message })
      })
    })
  }
  return { name: 'local-art-crops', configureServer: install, configurePreviewServer: install }
}

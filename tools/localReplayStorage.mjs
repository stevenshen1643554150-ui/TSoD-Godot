import { constants } from 'node:fs'
import { access, lstat, mkdir, open, readFile, readdir, realpath, rename, stat, statfs, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const route = '/__local-replays'
const idPattern = /^[0-9a-f-]{36}$/i
const filenamePattern = /^([0-9a-f-]{36})\.tsod-replay\.json$/i
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const ownHost = /^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/

export function localReplayStorage({ dataRoot } = {}) {
  function install(server) {
    const root = dataRoot ?? server.config.root
    const defaultDirectory = path.join(root, 'replays')
    const configFile = path.join(root, '.replay-settings.json')
    let queue = Promise.resolve()
    const reply = (res, data, status = 200) => {
      res.statusCode = status
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.end(JSON.stringify(data))
    }
    const localError = {
      ENOSPC: '磁盘空间不足，未能保存录像。',
      EDQUOT: '已达到磁盘配额，未能保存录像。',
      EACCES: '当前用户无权访问此目录。',
      EPERM: '当前用户无权修改此目录。',
      ENOENT: '录像或录像目录已不存在。',
    }
    const settings = async () => {
      try {
        const stored = JSON.parse(await readFile(configFile, 'utf8'))
        return { ...stored, limit: stored.limit === null ? -1 : stored.limit }
      }
      catch (error) {
        if (error.code !== 'ENOENT') throw error
        return { directory: defaultDirectory, limit: 30 }
      }
    }
    const writeAtomic = async (file, data) => {
      const temp = path.join(path.dirname(file), '.tsod-' + randomUUID() + '.tmp')
      try {
        await writeFile(temp, data, { flag: 'wx' })
        await rename(temp, file)
      } finally {
        await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error })
      }
    }
    const disk = async directory => {
      const { bavail, bsize } = await statfs(directory)
      return bavail * bsize
    }
    const list = async (directory, withTitle = false) => {
      const entries = await readdir(directory, { withFileTypes: true })
      const files = await Promise.all(entries.filter(entry => entry.isFile() && filenamePattern.test(entry.name))
        .map(async ({ name }) => {
          const file = path.join(directory, name)
          const info = await stat(file)
          let title
          if (withTitle) {
            const handle = await open(file, 'r')
            try {
              const buffer = Buffer.alloc(4096)
              const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
              const match = buffer.toString('utf8', 0, bytesRead).match(/"title"\s*:\s*("(?:[^"\\]|\\.)*")/)
              if (match) title = JSON.parse(match[1]).slice(0, 200)
            } finally { await handle.close() }
          }
          return { id: name.match(filenamePattern)[1], name, title, bytes: info.size, savedAt: info.mtimeMs }
        }))
      return files.sort((a, b) => b.savedAt - a.savedAt || a.id.localeCompare(b.id))
    }
    const trim = async ({ directory, limit }) => {
      if (limit <= 0) return
      for (const file of (await list(directory)).slice(limit)) await unlink(path.join(directory, file.name))
    }
    const fileFor = (directory, id) => path.join(directory, id + '.tsod-replay.json')
    const receive = async req => {
      const parts = []
      for await (const chunk of req) parts.push(chunk)
      const raw = Buffer.concat(parts)
      return { raw, data: JSON.parse(raw.toString('utf8')) }
    }
    server.middlewares.use((req, res, next) => {
      const [url] = (req.url ?? '').split('?')
      if (url !== route && !url.startsWith(route + '/')) {
        let pathname
        try { pathname = decodeURIComponent(url) }
        catch { return reply(res, { error: '请求路径无效。' }, 400) }
        if (/(?:\.tsod-replay\.json|\.replay-settings\.json|\.tsod-[^/]+\.tmp)$/i.test(pathname)) {
          return reply(res, { error: '请通过本机回放界面访问录像。' }, 403)
        }
        return next()
      }
      const host = req.headers.host ?? ''
      if (!loopback.has(req.socket.remoteAddress) || !ownHost.test(host) ||
          (req.headers.origin && req.headers.origin !== 'http://' + host) ||
          req.headers['sec-fetch-site'] === 'cross-site' || (req.method === 'POST' &&
            (!req.headers.origin || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')))) {
        return reply(res, { error: '录像管理仅对本机游戏页面开放。' }, 403)
      }
      const handle = async () => {
        const config = await settings()
        const endpoint = url.slice(route.length)
        if (req.method === 'GET' && endpoint === '/status') return reply(res, { enabled: config.limit !== 0 })
        if (req.method === 'POST' && endpoint === '/settings') {
          const { data } = await receive(req)
          const location = data.directory ?? config.directory
          const limit = data.limit === undefined ? config.limit : data.limit
          if (typeof location !== 'string' || (location && !path.isAbsolute(location)) ||
              !Number.isSafeInteger(limit) || limit < -1) {
            throw new Error('请输入本机绝对目录路径和有效的录像数量上限。')
          }
          const desired = location.trim() || defaultDirectory
          await mkdir(desired, { recursive: true })
          const directory = await realpath(desired)
          await access(directory, constants.W_OK)
          await writeAtomic(configFile, JSON.stringify({ directory, limit }))
          if (directory === config.directory && limit !== config.limit) await trim({ directory, limit })
          return reply(res, { ok: true })
        }
        if (config.limit === 0 && ((req.method === 'POST' && (endpoint === '' || endpoint === '/remove')) ||
            (req.method === 'GET' && idPattern.test(endpoint.slice(1))))) {
          return reply(res, { error: '回放功能已关闭。' }, 409)
        }
        if (config.directory === defaultDirectory) await mkdir(config.directory, { recursive: true })
        if (req.method === 'GET' && endpoint === '') {
          const [files, freeBytes] = await Promise.all([list(config.directory, true), disk(config.directory)])
          return reply(res, { ...config, defaultDirectory, files, freeBytes })
        }
        if (req.method === 'POST' && endpoint === '/remove') {
          const { data } = await receive(req)
          if (typeof data?.id !== 'string' || !idPattern.test(data.id)) {
            return reply(res, { error: '录像编号无效。' }, 400)
          }
          if (data.directory !== config.directory) {
            return reply(res, { error: '录像目录已更改，请刷新列表后重试。' }, 400)
          }
          const file = fileFor(config.directory, data.id)
          try {
            if ((await lstat(file)).isFile()) {
              await unlink(file)
              return reply(res, { ok: true })
            }
          } catch (error) {
            if (error.code !== 'ENOENT') throw error
          }
          return reply(res, { error: '录像已不在当前目录。' }, 404)
        }
        if (req.method === 'POST' && endpoint === '') {
          const { raw, data } = await receive(req)
          if (data?.version !== 1 || !idPattern.test(data.id ?? '') || !Array.isArray(data.frames) ||
              !data.frames.length || !Array.isArray(data.history) || !Array.isArray(data.trace)) {
            throw new Error('录像格式无效。')
          }
          if (raw.length > await disk(config.directory)) throw new Error('磁盘剩余空间不足，未能保存录像。')
          await writeAtomic(fileFor(config.directory, data.id), raw)
          await trim(config)
          return reply(res, { bytes: raw.length })
        }
        const id = endpoint.slice(1)
        if (req.method === 'GET' && idPattern.test(id)) {
          const file = fileFor(config.directory, id)
          const entries = await list(config.directory)
          if (!entries.some(entry => entry.id === id)) return reply(res, { error: '录像已不在当前目录。' }, 404)
          const raw = await readFile(file)
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.setHeader('Cache-Control', 'no-store')
          res.setHeader('X-Content-Type-Options', 'nosniff')
          return res.end(raw)
        }
        reply(res, { error: '无效的录像请求。' }, 404)
      }
      queue = queue.then(handle).catch(error => {
        if (!res.writableEnded && !res.destroyed) reply(res, { error: localError[error.code] ?? error.message }, 400)
      })
    })
  }
  return { name: 'local-replay-storage', configureServer: install, configurePreviewServer: install }
}

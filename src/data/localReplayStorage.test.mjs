import { expect, it } from 'vitest'
import { mkdtemp, readFile, readdir, realpath, rm, utimes, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer } from 'node:http'
import { localReplayStorage } from '../../tools/localReplayStorage.mjs'

it('本机录像服务使用实际磁盘，限制条数，隔离其他目录文件和跨来源请求', async () => {
  const temporary = await realpath(tmpdir())
  const root = await mkdtemp(path.join(temporary, 'tsod-replay-test-'))
  const server = createServer()
  localReplayStorage({ dataRoot: root }).configureServer({
    config: { root },
    middlewares: { use: handler => server.on('request', (req, res) => handler(req, res, () => res.end())) },
  })
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const origin = 'http://127.0.0.1:' + server.address().port
    const url = origin + '/__local-replays'
    const post = (suffix, data, from = origin) => fetch(url + suffix, {
      method: 'POST', headers: { Origin: from, 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    })
    const initial = await fetch(url).then(response => response.json())
    expect(initial).toMatchObject({ limit: 30, files: [] })
    expect(initial.freeBytes).toBeGreaterThan(0)
    const directory = path.join(root, 'custom')
    expect((await post('/settings', { directory, limit: 1 }, 'http://example.test')).status).toBe(403)
    expect((await post('/settings', { directory, limit: 1 })).ok).toBe(true)
    await writeFile(path.join(directory, 'keep.txt'), 'keep')
    const replay = () => ({ version: 1, id: randomUUID(), title: '测试对局', frames: [{}], history: [], trace: [] })
    const old = replay()
    expect((await post('', old)).ok).toBe(true)
    const oldFile = path.join(directory, old.id + '.tsod-replay.json')
    await utimes(oldFile, new Date(1000), new Date(1000))
    const current = replay()
    const saved = await post('', current).then(response => response.json())
    expect(saved.bytes).toBe(Buffer.byteLength(JSON.stringify(current)))
    const library = await fetch(url).then(response => response.json())
    expect(library).toMatchObject({ limit: 1, files: [{ id: current.id, title: current.title, bytes: saved.bytes }] })
    expect(await readdir(directory)).toEqual([current.id + '.tsod-replay.json', 'keep.txt'].sort())
    expect(await readFile(path.join(directory, 'keep.txt'), 'utf8')).toBe('keep')
    expect(await fetch(url + '/' + current.id).then(response => response.json())).toEqual(current)
    await writeFile(path.join(root, '.replay-settings.json'), JSON.stringify({ directory, limit: null }))
    expect(await fetch(url).then(response => response.json()).then(data => data.limit)).toBe(-1)
    expect((await post('/settings', { limit: -1 })).ok).toBe(true)
    const other = replay()
    expect((await post('', other)).ok).toBe(true)
    expect(await fetch(url).then(response => response.json()).then(data => data.files.length)).toBe(2)
    expect((await post('/settings', { limit: -2 })).status).toBe(400)
    expect((await post('/settings', { limit: 1.5 })).status).toBe(400)
    expect((await post('/settings', { limit: 0 })).ok).toBe(true)
    expect(JSON.parse(await readFile(path.join(root, '.replay-settings.json'), 'utf8')).limit).toBe(0)
    expect(await fetch(url + '/status').then(response => response.json())).toEqual({ enabled: false })
    expect((await post('', replay())).status).toBe(409)
    expect((await post('/remove', { id: current.id, directory })).status).toBe(409)
    expect((await fetch(url + '/' + current.id)).status).toBe(409)
    expect(await fetch(url).then(response => response.json()).then(data => data.files.length)).toBe(2)
    expect((await post('/settings', { limit: 2 })).ok).toBe(true)
    expect(await fetch(url + '/status').then(response => response.json())).toEqual({ enabled: true })
    expect(await fetch(url + '/' + current.id).then(response => response.json())).toEqual(current)
    expect((await post('/remove', { id: current.id, directory }, 'http://example.test')).status).toBe(403)
    expect((await post('/remove', { id: '../keep.txt', directory })).status).toBe(400)
    expect((await post('/remove', { id: current.id, directory: root })).status).toBe(400)
    expect((await post('/remove', { id: current.id, directory })).ok).toBe(true)
    expect((await post('/remove', { id: current.id, directory })).status).toBe(404)
    expect(await readdir(directory)).toEqual([other.id + '.tsod-replay.json', 'keep.txt'].sort())
    expect(await fetch(url + '/' + other.id).then(response => response.json())).toEqual(other)
  } finally {
    await new Promise(resolve => server.close(resolve))
    const resolved = await realpath(root)
    if (path.dirname(resolved) === temporary && path.basename(resolved).startsWith('tsod-replay-test-')) {
      await rm(resolved, { recursive: true, force: true })
    }
  }
})

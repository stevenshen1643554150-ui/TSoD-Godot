import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { nativeUpdateManifestLimit, nativeUpdatePair, nativeUpdateVersion } from './native-client-delta.mjs'

export async function serveNativeUpdate(request, response, url, directory, version) {
  const manifest = url.pathname === '/api/native-client-update'
  const payload = /^\/native-client-updates\/(\d{14})-(\d{14})\/payload\.bin$/.exec(url.pathname)
  if (!manifest && !payload) return false
  const from = manifest ? url.searchParams.get('from') : payload[1]
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return true
  }
  if (!nativeUpdateVersion(from) || !nativeUpdateVersion(version) || from >= version || payload && payload[2] !== version) {
    response.writeHead(manifest && from === version ? 204 : 404).end()
    return true
  }
  const root = await realpath(directory).catch(() => undefined)
  const name = manifest ? 'manifest.json' : 'payload.bin'
  const target = root && path.join(root, nativeUpdatePair(from, version), name)
  const file = target && await realpath(target).catch(() => undefined)
  const info = file && file === target && await stat(file).catch(() => undefined)
  if (!info?.isFile() || manifest && info.size > nativeUpdateManifestLimit) {
    response.writeHead(404).end()
    return true
  }
  response.writeHead(200, {
    'Content-Type': manifest ? 'application/json; charset=utf-8' : 'application/octet-stream',
    'Content-Length': info.size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  })
  if (request.method === 'HEAD') response.end()
  else await pipeline(createReadStream(file), response).catch(error => {
    if (!response.destroyed) response.destroy(error)
  })
  return true
}

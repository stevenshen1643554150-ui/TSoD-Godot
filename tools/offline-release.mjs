import { statSync } from 'node:fs'
import { join } from 'node:path'
import { nativePublisherJobStore } from './native-publisher-jobs.mjs'
import { clearForcedRelease } from './online-hot-patch.mjs'
import { clearReleaseState, readJson, readQueuedRelease, readReleaseState, releaseDirectory,
  validRelease, writeReleaseState } from './online-release-state.mjs'

// The launcher holds this across child startup and restarts, including gaps
// between heartbeats. A crashed launcher leaves a reclaimable PID lock.
export const serviceSlot = nativePublisherJobStore('online-service')

export function serverPresent(heartbeat = readReleaseState('running')) {
  if (serviceSlot.read()?.phase === 'building') return true
  if (!Number.isSafeInteger(heartbeat?.pid) || heartbeat.pid <= 0)
    return !!heartbeat && Date.now() - heartbeat.time < 7500
  try { process.kill(heartbeat.pid, 0); return true }
  catch (error) { return error.code !== 'ESRCH' }
}

export function activateOffline(id) {
  if (serverPresent()) return false
  let release
  try { release = serviceSlot.begin({ phase: 'building', kind: 'activate' }) }
  catch (error) {
    if (serverPresent()) return false
    throw error
  }
  try {
    const pending = readQueuedRelease()
    if (!validRelease(id) || pending?.id !== id || pending.holding) throw Error('待发布版本已变化，请刷新后重试。')
    const dir = releaseDirectory(id)
    const content = readJson(join(dir, 'content.json'))
    if (content?.id !== id || !/^\d{14}$/.test(content.version) ||
        !['client/index.html', 'server/rooms.js'].every(file => {
          const stat = statSync(join(dir, file), { throwIfNoEntry: false })
          return stat?.isFile() && stat.size > 0
        })) throw Error('待发布版本文件不完整，请重新构建。')
    const active = readReleaseState('active')
    // Keep the last successfully started version across multiple offline updates.
    const previous = active?.awaitingStartup ? active.previous : active?.id
    if (active?.id !== id) writeReleaseState('active', {
      id, previous, activation: 'offline', activatedAt: Date.now(), awaitingStartup: true,
    })
    clearReleaseState('pending')
    clearForcedRelease(id)
    clearReleaseState('last-error')
    return true
  } finally { release({ phase: 'ready' }) }
}

// A package has already been committed when this runs. If activation fails,
// leave the release available for a retry instead of undoing installed files.
export function activateIfStopped(id) {
  try { return activateOffline(id) }
  catch (error) {
    writeReleaseState('last-error', { message: error.message })
    return false
  }
}

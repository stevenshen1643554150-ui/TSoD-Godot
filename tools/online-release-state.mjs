import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const projectRoot = fileURLToPath(new URL('../', import.meta.url))
export const releasesRoot = path.resolve(process.env.TSOD_RELEASES_DIR ?? path.join(projectRoot, 'online-releases'))
export const validRelease = id => typeof id === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(id)

export function readJson(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
}

export function releaseDirectory(id) {
  if (!validRelease(id)) throw new Error('Invalid online release ID.')
  return path.join(releasesRoot, id)
}

export const readReleaseState = name => readJson(path.join(releasesRoot, name + '.json'))
export const onlineAiExperienceState = 'ai-experience'
export const botSearchMaxDepth = 6
export const validBotSearchDepth = depth => Number.isInteger(depth) && depth >= 0 && depth <= botSearchMaxDepth
export function readBotSearchDepth() {
  const depth = readReleaseState('server-bot-search')?.depth
  return validBotSearchDepth(depth) ? depth : 0
}

export function writeReleaseState(name, value, directory = releasesRoot) {
  mkdirSync(directory, { recursive: true })
  const file = path.join(directory, name + '.json')
  const temp = file + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(temp, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
    renameSync(temp, file)
  } finally { rmSync(temp, { force: true }) }
}

export function clearReleaseState(name) {
  rmSync(path.join(releasesRoot, name + '.json'), { force: true })
}

export function readQueuedRelease() {
  const state = readReleaseState('pending')
  if (!state?.replacement) return state
  const { id, pid } = state.replacement
  let holding = Number.isSafeInteger(pid) && pid > 0
  if (holding) {
    try { process.kill(pid, 0) }
    catch (error) { holding = error.code === 'EPERM' }
  }
  return { id, holding }
}

export function holdQueuedRelease(id, active, building) {
  // Older live servers ignore a pending ID equal to their running ID.
  writeReleaseState('pending', { id: active, replacement: { id, building, pid: process.pid } })
}

export function finishQueuedRelease(building, fallback, succeeded) {
  if (fallback && readReleaseState('pending')?.replacement?.building !== building) return
  if (succeeded || fallback) writeReleaseState('pending', { id: succeeded ? building : fallback })
}

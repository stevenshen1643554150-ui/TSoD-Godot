import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { readJson, readReleaseState, releaseDirectory, writeReleaseState } from './online-release-state.mjs'
import { retainProtectedChallenges } from './challenge-draft-protection.mjs'

export function challengeDrafts() {
  const stored = readReleaseState('challenge-drafts')
  const active = readReleaseState('active')
  const content = !stored && active && readJson(join(releaseDirectory(active.id), 'content.json'))
  const drafts = stored ?? { revision: '', levels: content?.challenges ?? [], pages: content?.challengePages }
  if (drafts.pages !== undefined) return drafts
  // Older drafts inherited the previous stage as their prerequisite.
  return { ...drafts, levels: drafts.levels.map((level, index) => index > 0 && !Object.hasOwn(level, 'prerequisiteId')
    ? { ...level, prerequisiteId: drafts.levels[index - 1].id } : level) }
}

export function saveChallengeDrafts(request) {
  if (!Array.isArray(request.levels) || request.levels.length > 150 ||
      request.levels.some(level => typeof level?.id !== 'string' || typeof level.title !== 'string' || typeof level.description !== 'string') ||
      !Array.isArray(request.pages) || request.pages.length > 100) {
    throw Object.assign(new Error('挑战关卡或地图页列表无效。'), { status: 400 })
  }
  const current = challengeDrafts()
  if (request.revision !== current.revision) {
    throw Object.assign(new Error('其他窗口已修改挑战关卡，请刷新后重试。'), { status: 409 })
  }
  const levels = retainProtectedChallenges(current.levels, request.levels, request.pages)
  const drafts = { revision: randomUUID(), levels, pages: request.pages }
  writeReleaseState('challenge-drafts', drafts)
  return drafts
}

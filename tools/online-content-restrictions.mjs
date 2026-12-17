import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { readJson, readQueuedRelease, readReleaseState, releaseDirectory, validRelease, writeReleaseState } from './online-release-state.mjs'

const fileName = 'destination-restrictions.json'
const legacySkinLimitState = 'legacy-destination-skin-limit'
const emptyRestrictions = { cards: [], skins: [] }
export const validSkinSexinessLimit = limit => Number.isInteger(limit) && limit >= 1 && limit <= 10

export function restrictionsForSkinScores({ cards, skins, skinSexinessLimit }, scores) {
  const automatic = skinSexinessLimit === null ? [] :
    Object.keys(scores).filter(id => scores[id] > skinSexinessLimit)
  return { cards, skins: [...new Set([...skins, ...automatic])] }
}

function legacySkinPolicy({ cards, skins }, limit = readReleaseState(legacySkinLimitState)?.limit) {
  // Old releases stored a single combined list. Retain every existing ban during migration.
  if (validSkinSexinessLimit(limit)) return { cards, skins, skinSexinessLimit: limit }
}

export function rememberLegacySkinLimit(limit) {
  if (!validSkinSexinessLimit(limit) || readReleaseState(legacySkinLimitState)) return
  const needsMigration = [readReleaseState('active')?.id, readQueuedRelease()?.id].filter(validRelease).some(id => {
    const directory = releaseDirectory(id)
    const content = readJson(path.join(directory, 'content.json'))
    return content?.keepDestinationRestrictions && content.skinSexinessScores && !readJson(path.join(directory, fileName))?.policy
  })
  if (!needsMigration) return
  writeReleaseState(legacySkinLimitState, { limit })
}

function effectiveLists(saved, content) {
  const { cards, skins } = saved
  const policy = saved.policy ?? (content?.keepDestinationRestrictions && content.skinSexinessScores ? legacySkinPolicy(saved) : undefined)
  return policy && content?.skinSexinessScores ? restrictionsForSkinScores(policy, content.skinSexinessScores) : { cards, skins }
}

function publishedPolicyRestrictions(content) {
  if (content?.restrictionPolicy && content.skinSexinessScores && !content.keepDestinationRestrictions) {
    return restrictionsForSkinScores(content.restrictionPolicy, content.skinSexinessScores)
  }
}

export function writeDestinationRestrictions(directory, restrictions) {
  writeFileSync(path.join(directory, fileName), JSON.stringify(restrictions ?? emptyRestrictions), { flag: 'wx' })
}

export function effectiveReleaseRestrictions(id, content) {
  if (!id) return emptyRestrictions
  const directory = releaseDirectory(id)
  const saved = readJson(path.join(directory, fileName))
  const published = content ?? readJson(path.join(directory, 'content.json'))
  return saved ? effectiveLists(saved, published) : publishedPolicyRestrictions(published) ?? published?.restrictions ?? emptyRestrictions
}

function inheritedDestinationRestrictions(content, activeId, legacyLimit) {
  let saved
  let published
  let policy
  if (activeId) {
    const activeDirectory = releaseDirectory(activeId)
    saved = readJson(path.join(activeDirectory, fileName))
    published = readJson(path.join(activeDirectory, 'content.json'))
    policy = saved ? saved.policy : published?.restrictionPolicy
  }
  const restrictions = saved ? effectiveLists(saved, published) : publishedPolicyRestrictions(published) ?? published?.restrictions ?? emptyRestrictions
  policy ??= legacySkinPolicy(saved ?? restrictions, validSkinSexinessLimit(legacyLimit) ? legacyLimit : undefined)
  if (!policy) return restrictions
  return { ...(content.skinSexinessScores ? restrictionsForSkinScores(policy, content.skinSexinessScores) : restrictions), policy }
}

export function prepareDestinationRestrictions(directory, content, activeId, legacyLimit) {
  if (content.keepDestinationRestrictions) {
    writeDestinationRestrictions(directory, inheritedDestinationRestrictions(content, activeId, legacyLimit))
    return
  }
  const restrictions = effectiveReleaseRestrictions(activeId)
  const included = content.restrictions ?? emptyRestrictions
  if (['cards', 'skins'].some(kind =>
    JSON.stringify([...new Set(included[kind])].sort()) !== JSON.stringify([...new Set(restrictions[kind])].sort()))) {
    throw new Error('此更新包会改动 VPS 的禁用名单，请重新制作更新包。')
  }
}

export function initializeDestinationRestrictions(id, content) {
  const directory = releaseDirectory(id)
  const saved = readJson(path.join(directory, fileName))
  if (saved) return effectiveLists(saved, content)
  if (!content?.keepDestinationRestrictions) return publishedPolicyRestrictions(content)

  // The launcher marks the new release active only after this process is ready.
  const active = readReleaseState('active')
  const restrictions = inheritedDestinationRestrictions(content, active?.id === id ? active.previous : active?.id)
  try { writeDestinationRestrictions(directory, restrictions) }
  catch (error) {
    if (error.code !== 'EEXIST') throw error
    return effectiveReleaseRestrictions(id, content)
  }
  return effectiveLists(restrictions, content)
}

export function injectDestinationRestrictions(html, restrictions) {
  const value = JSON.stringify(restrictions).replaceAll('<', '\\u003c')
  return html.replace(/<head\b[^>]*>/i, tag =>
    tag + '<script>globalThis.__tsodDestinationRestrictions=' + value + '</script>')
}

import { randomUUID } from 'node:crypto'
import { readBilingualReason } from './online-moderation.mjs'
import { readReleaseState, validRelease, writeReleaseState } from './online-release-state.mjs'

const stateName = 'online-announcements'
const lifetime = 24 * 60 * 60 * 1000
const limit = 8
const readActive = now => (readReleaseState(stateName) ?? []).filter(notice => now - notice.at < lifetime)

export function publishAnnouncement(reason, now = Date.now()) {
  const notice = { id: randomUUID(), at: now, reason: readBilingualReason(reason) }
  writeReleaseState(stateName, [...readActive(now), notice].slice(-limit))
  return notice
}

export function playerAnnouncements(account, now = Date.now()) {
  return readActive(now).filter(notice => !account.dismissedAnnouncements?.includes(notice.id))
}

export function dismissAnnouncement(account, id) {
  if (!validRelease(id) || account.dismissedAnnouncements?.includes(id)) return account
  return { ...account, dismissedAnnouncements: [...(account.dismissedAnnouncements ?? []).slice(-31), id] }
}

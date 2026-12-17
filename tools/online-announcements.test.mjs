import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it, vi } from 'vitest'

it('publishes the supplied languages, expires old announcements, and dismisses notices per account', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tsod-announcements-'))
  vi.stubEnv('TSOD_RELEASES_DIR', dir)
  try {
    const { publishAnnouncement, playerAnnouncements, dismissAnnouncement } = await import('./online-announcements.mjs')
    expect(() => publishAnnouncement({ en: '' }, 100)).toThrow()
    const notice = publishAnnouncement({ zh: '你好', en: 'Hello' }, 100)
    const other = publishAnnouncement({ en: 'English only' }, 110)
    expect(playerAnnouncements({}, 111)).toEqual([notice, other])
    expect(playerAnnouncements(dismissAnnouncement({}, notice.id), 111)).toEqual([other])
    expect(playerAnnouncements({}, 100 + 24 * 60 * 60 * 1000)).toEqual([other])
  } finally {
    vi.unstubAllEnvs()
    vi.resetModules()
    rmSync(dir, { recursive: true, force: true })
  }
})

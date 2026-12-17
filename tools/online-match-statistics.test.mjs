import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it, vi } from 'vitest'

it('persists aggregates and discards buffered matches when the local test server clears statistics', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tsod-match-statistics-'))
  vi.stubEnv('TSOD_RELEASES_DIR', dir)
  try {
    const { createOnlineMatchStatistics, readOnlineMatchStatistics, resetOnlineMatchStatistics } =
      await import('./online-match-statistics.mjs')
    const server = createOnlineMatchStatistics()
    const sample = { mode: 'casual', type: 'pve', round: 9, healthGap: 23, winnerHealth: 12, humanWon: true }
    server.record(sample, 10)
    server.record(sample, 20)
    server.flush()
    expect(readOnlineMatchStatistics()).toEqual({ version: 1, since: 10, updatedAt: 20, modes: {
      casual: { pve: { played: { matches: 2, humanWins: 2, rounds: { 9: 2 }, healthGaps: { 23: 2 }, winnerHealth: { 12: 2 } } } },
    } })
    const restarted = createOnlineMatchStatistics()
    const combat = { wakeups: 0, effectiveHealing: 5, effectiveDamage: 17, kills: 1, deckOutDeaths: 0 }
    restarted.record({ ...sample, combat, limitDraw: 'rounds' }, 30)
    restarted.flush()
    expect(readOnlineMatchStatistics().modes.casual.pve.played).toMatchObject({
      matches: 3, combat: { wakeups: { 0: 1 }, effectiveHealing: { 5: 1 }, effectiveDamage: { 17: 1 }, kills: { 1: 1 }, deckOutDeaths: { 0: 1 } },
      limitDraws: { rounds: 1, turns: 0 },
    })
    const arena = { ...sample, mode: 'arena' }
    restarted.record(arena, 35)
    restarted.flush()
    restarted.record(sample, 36)
    restarted.record(arena, 37)
    expect(() => resetOnlineMatchStatistics('__proto__')).toThrow()
    resetOnlineMatchStatistics('arena')
    expect(readOnlineMatchStatistics().modes.arena).toBeUndefined()
    restarted.record(arena, 38)
    restarted.flush()
    expect(readOnlineMatchStatistics().modes.arena.pve.played.matches).toBe(1)
    expect(readOnlineMatchStatistics().modes.casual.pve.played.matches).toBe(4)
    expect(readOnlineMatchStatistics()).not.toHaveProperty('modeResets')

    restarted.record(sample, 40)
    resetOnlineMatchStatistics()
    restarted.flush()
    expect(existsSync(path.join(dir, 'online-match-statistics.json'))).toBe(false)
    expect(readOnlineMatchStatistics()).toEqual({ version: 1, modes: {} })
    restarted.record({ mode: 'arena', type: 'pvp', round: 4, healthGap: 0, surrendered: true }, 50)
    restarted.flush()
    expect(readOnlineMatchStatistics()).toEqual({ version: 1, since: 50, updatedAt: 50, modes: {
      arena: { pvp: { 4: { matches: 1, humanWins: 0, rounds: { 4: 1 }, healthGaps: { 0: 1 }, winnerHealth: {} } } },
    } })
  } finally {
    vi.unstubAllEnvs()
    vi.resetModules()
    rmSync(dir, { recursive: true, force: true })
  }
})

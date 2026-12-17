import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it, vi } from 'vitest'

it('persists both sources, deduplicates retries, and resets one card across all sources', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tsod-card-statistics-'))
  vi.stubEnv('TSOD_RELEASES_DIR', dir)
  vi.useFakeTimers()
  vi.setSystemTime(20)
  try {
    const { writeCardStatistics, readCardStatistics, resetCardStatistics, resetCardStatisticsMode } = await import('./card-statistics-store.mjs')
    const sample = { seats: [
      { won: true, included: ['drone', 'image', 'drone'], played: [['drone', 5], ['generated', 6], ['drone', 3]] },
      { won: false, included: ['drone'], played: [['drone', 4]] },
    ] }
    const local = { source: 'training-light', sample, at: 10, id: 'local' }
    const online = { source: 'ranked-human', sample, at: 10, id: 'online' }
    writeCardStatistics('training', [local, local])
    writeCardStatistics('online', [online])
    const before = readCardStatistics()
    expect(before['training-light']).toMatchObject({ seats: 2, cards: {
      drone: { seats: 2, included: 2, includedWins: 1, played: 2, playedWins: 1, firstRoundSum: 7 },
      generated: { included: 0, played: 1, playedWins: 1, firstRoundSum: 6 },
    } })
    expect(before['ranked-human']).toEqual(before['training-light'])

    resetCardStatistics('drone')
    expect(readCardStatistics()['ranked-human'].cards.drone).toMatchObject({ seats: 0, included: 0, played: 0 })
    writeCardStatistics('online', [{ ...online, id: 'late-before-reset' }, { ...online, id: 'after-reset', at: 21 }])
    const after = readCardStatistics()
    expect(after['training-light'].cards.drone).toMatchObject({ seats: 0, played: 0 })
    expect(after['ranked-human']).toMatchObject({ seats: 6, cards: {
      drone: { seats: 2, included: 2, played: 2, firstRoundSum: 7 },
      image: { seats: 6, included: 3 },
    } })
    const modes = ['arena-human', 'arena-ai', 'activity-human', 'activity-ai', 'plaza-activity-ai', 'plaza-arena-bots']
    writeCardStatistics('online', modes.map(source => ({ ...online, source, at: 21, id: source })))
    vi.setSystemTime(30)
    expect(() => resetCardStatisticsMode('__proto__')).toThrow()
    resetCardStatisticsMode('arena')
    const cleared = readCardStatistics()
    expect(cleared['arena-human']).toBeUndefined()
    expect(cleared['arena-ai']).toBeUndefined()
    for (const source of modes.slice(2)) expect(cleared[source]?.seats).toBe(2)
    expect(cleared['ranked-human']?.seats).toBe(6)
    writeCardStatistics('online', [
      { ...online, source: 'arena-ai', at: 29, id: 'pending-at-reset' },
      { ...online, source: 'arena-ai', at: 31, id: 'after-mode-reset' },
    ])
    expect(readCardStatistics()['arena-ai']).toMatchObject({ seats: 2, cards: { drone: { seats: 2, played: 2 } } })
    resetCardStatisticsMode('training')
    expect(readCardStatistics()['training-light']).toBeUndefined()
    expect(readCardStatistics()['arena-ai']?.seats).toBe(2)
  } finally {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.resetModules()
    rmSync(dir, { recursive: true, force: true })
  }
})

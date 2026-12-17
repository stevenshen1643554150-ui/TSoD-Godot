import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

it('inherits the destination bans through consecutive updates without changing the manifest-tracked files', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tsod-update-restrictions-'))
  vi.stubEnv('TSOD_RELEASES_DIR', dir)
  try {
    const { effectiveReleaseRestrictions, initializeDestinationRestrictions, injectDestinationRestrictions,
      prepareDestinationRestrictions } = await import('./online-content-restrictions.mjs')
    const { releaseDirectory, writeReleaseState, readJson } = await import('./online-release-state.mjs')
    function release(content) {
      const id = randomUUID()
      const folder = releaseDirectory(id)
      mkdirSync(folder, { recursive: true })
      writeFileSync(path.join(folder, 'content.json'), JSON.stringify(content))
      return id
    }

    const vpsBans = { cards: ['follower-a', 'game-b'], skins: ['VpsSkin'] }
    const old = release({ restrictions: vpsBans })
    const portable = { restrictions: { cards: [], skins: [] }, keepDestinationRestrictions: true }
    writeReleaseState('active', { id: old })
    const next = release(portable)
    expect(initializeDestinationRestrictions(next, portable)).toEqual(vpsBans)
    expect(readJson(path.join(releaseDirectory(next), 'content.json'))).toEqual(portable)

    writeReleaseState('active', { id: next, previous: old })
    const later = release(portable)
    prepareDestinationRestrictions(releaseDirectory(later), portable, next)
    expect(effectiveReleaseRestrictions(later)).toEqual(vpsBans)
    expect(initializeDestinationRestrictions(later, portable)).toEqual(vpsBans)

    const legacy = release({ restrictions: { cards: [], skins: ['AuthorSkin'] } })
    expect(() => prepareDestinationRestrictions(releaseDirectory(legacy), { restrictions: { cards: [], skins: ['AuthorSkin'] } }, later))
      .toThrow('会改动 VPS 的禁用名单')
    expect(() => prepareDestinationRestrictions(releaseDirectory(legacy), { restrictions: { ...vpsBans, cards: [...vpsBans.cards].reverse() } }, later))
      .not.toThrow()
    expect(existsSync(path.join(releaseDirectory(legacy), 'destination-restrictions.json'))).toBe(false)

    const unsafe = { ...vpsBans, skins: ['</script><script>unexpected()</script>'] }
    const html = injectDestinationRestrictions('<html><head><title>TSOD</title></head></html>', unsafe)
    expect(html.match(/<script>/g)).toHaveLength(1)
    const context = {}
    runInNewContext(html.match(/<script>(.*?)<\/script>/)[1], context)
    expect(context.__tsodDestinationRestrictions).toEqual(unsafe)
  } finally {
    vi.unstubAllEnvs()
    vi.resetModules()
    rmSync(dir, { recursive: true, force: true })
  }
})

it('rechecks new and rerated artwork against the destination limit while keeping manual bans', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tsod-update-skin-scores-'))
  vi.stubEnv('TSOD_RELEASES_DIR', dir)
  try {
    const { effectiveReleaseRestrictions, initializeDestinationRestrictions, prepareDestinationRestrictions,
      restrictionsForSkinScores, writeDestinationRestrictions } = await import('./online-content-restrictions.mjs')
    const { releaseDirectory, writeReleaseState } = await import('./online-release-state.mjs')
    function release(content) {
      const id = randomUUID()
      mkdirSync(releaseDirectory(id), { recursive: true })
      writeFileSync(path.join(releaseDirectory(id), 'content.json'), JSON.stringify(content))
      return id
    }

    const policy = { cards: ['banned-card'], skins: ['manual'], skinSexinessLimit: 5 }
    const oldScores = { manual: 2, rerated: 7 }
    const oldBans = restrictionsForSkinScores(policy, oldScores)
    const initial = release({ restrictions: oldBans, restrictionPolicy: policy, skinSexinessScores: oldScores })
    expect(initializeDestinationRestrictions(initial, {
      restrictions: { cards: [], skins: [] }, restrictionPolicy: policy, skinSexinessScores: oldScores,
    })).toEqual(oldBans)
    const portable = { keepDestinationRestrictions: true, restrictions: { cards: [], skins: [] },
      skinSexinessScores: { manual: 2, rerated: 4, newHigh: 8, newAtLimit: 5 } }
    const installed = release(portable)
    prepareDestinationRestrictions(releaseDirectory(installed), portable, initial, 2)
    const expected = { cards: ['banned-card'], skins: ['manual', 'newHigh'] }
    expect(initializeDestinationRestrictions(installed, portable)).toEqual(expected)

    const next = { ...portable, skinSexinessScores: { manual: 1, rerated: 6, newHigh: 3 } }
    const autoStarted = release(next)
    writeReleaseState('active', { id: autoStarted, previous: installed })
    expect(initializeDestinationRestrictions(autoStarted, next)).toEqual({ cards: ['banned-card'], skins: ['manual', 'rerated'] })

    const oldPackage = { keepDestinationRestrictions: true, restrictions: { cards: [], skins: [] } }
    const withoutScores = release(oldPackage)
    prepareDestinationRestrictions(releaseDirectory(withoutScores), oldPackage, installed)
    expect(effectiveReleaseRestrictions(withoutScores)).toEqual(expected)
    const afterOldPackage = release(next)
    prepareDestinationRestrictions(releaseDirectory(afterOldPackage), next, withoutScores)
    expect(effectiveReleaseRestrictions(afterOldPackage)).toEqual({ cards: ['banned-card'], skins: ['manual', 'rerated'] })

    const legacy = release({ restrictions: oldBans })
    const migrated = release(portable)
    prepareDestinationRestrictions(releaseDirectory(migrated), portable, legacy, 5)
    expect(effectiveReleaseRestrictions(migrated)).toEqual({ cards: ['banned-card'], skins: ['manual', 'rerated', 'newHigh'] })

    const unlimited = release({ restrictions: { cards: policy.cards, skins: policy.skins },
      restrictionPolicy: { ...policy, skinSexinessLimit: null }, skinSexinessScores: oldScores })
    const installedWithoutLimit = release(portable)
    prepareDestinationRestrictions(releaseDirectory(installedWithoutLimit), portable, unlimited, 5)
    expect(effectiveReleaseRestrictions(installedWithoutLimit)).toEqual({ cards: ['banned-card'], skins: ['manual'] })

    const stale = release(portable)
    writeDestinationRestrictions(releaseDirectory(stale), { ...oldBans, policy })
    expect(initializeDestinationRestrictions(stale, portable)).toEqual(expected)
  } finally {
    vi.unstubAllEnvs()
    vi.resetModules()
    rmSync(dir, { recursive: true, force: true })
  }
})

it('recovers the first update installed by an older VPS installer using the saved local limit', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tsod-legacy-skin-policy-'))
  vi.stubEnv('TSOD_RELEASES_DIR', dir)
  try {
    const { effectiveReleaseRestrictions, initializeDestinationRestrictions, prepareDestinationRestrictions,
      rememberLegacySkinLimit, writeDestinationRestrictions } = await import('./online-content-restrictions.mjs')
    const { releaseDirectory, writeReleaseState, readReleaseState, readJson } = await import('./online-release-state.mjs')
    function release(content) {
      const id = randomUUID()
      mkdirSync(releaseDirectory(id), { recursive: true })
      writeFileSync(path.join(releaseDirectory(id), 'content.json'), JSON.stringify(content))
      return id
    }

    const vpsBans = { cards: ['banned-card'], skins: ['legacy-ban'] }
    const original = release({ restrictions: vpsBans })
    writeReleaseState('active', { id: original })
    rememberLegacySkinLimit(2)
    expect(readReleaseState('legacy-destination-skin-limit')).toBeUndefined()

    const portable = { keepDestinationRestrictions: true, restrictions: { cards: [], skins: [] },
      skinSexinessScores: { newHigh: 8, newAtLimit: 5 } }
    const installed = release(portable)
    // The VPS used the previous installer, which copied only flat lists.
    writeDestinationRestrictions(releaseDirectory(installed), vpsBans)
    writeReleaseState('pending', { id: installed })
    const loadedBeforeLocalTestReload = initializeDestinationRestrictions(installed, portable)
    expect(loadedBeforeLocalTestReload).toEqual(vpsBans)
    writeReleaseState('active', { id: installed, previous: original })

    rememberLegacySkinLimit(5)
    rememberLegacySkinLimit(2)
    const expected = { cards: ['banned-card'], skins: ['legacy-ban', 'newHigh'] }
    expect(effectiveReleaseRestrictions(installed)).toEqual(expected)
    expect(initializeDestinationRestrictions(installed, portable)).toEqual(expected)
    expect(readJson(path.join(releaseDirectory(installed), 'content.json'))).toEqual(portable)

    const next = { ...portable, skinSexinessScores: { newHigh: 3, secondHigh: 7 } }
    const nextRelease = release(next)
    prepareDestinationRestrictions(releaseDirectory(nextRelease), next, installed)
    expect(initializeDestinationRestrictions(nextRelease, next)).toEqual({ cards: ['banned-card'], skins: ['legacy-ban', 'secondHigh'] })
  } finally {
    vi.unstubAllEnvs()
    vi.resetModules()
    rmSync(dir, { recursive: true, force: true })
  }
})

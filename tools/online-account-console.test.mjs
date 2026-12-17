import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { administerOnlineAccount, newOnlineAccount } from '../src/online/accountData'
import { createAccountStore, hashAccountPassword } from './online-accounts.mjs'

test('grants an achievement to an offline account and reports the persisted result', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'tsod-account-console-'))
  const releases = join(directory, 'releases')
  vi.stubEnv('TSOD_RELEASES_DIR', releases)
  try {
    const { writeReleaseState } = await import('./online-release-state.mjs')
    const { processAccountCommands, sendAccountCommand } = await import('./online-account-console.mjs')
    const accounts = createAccountStore(directory, newOnlineAccount)
    const username = 'offline_player'
    const credentials = await hashAccountPassword('test-password')
    writeFileSync(join(directory, username + '.txt'), JSON.stringify({
      username, ...credentials, data: newOnlineAccount(),
    }))
    writeReleaseState('running', { time: Date.now(), accountConsole: true })

    const grant = () => {
      const result = sendAccountCommand(username, 'grant achievement slots-777')
      processAccountCommands(accounts, administerOnlineAccount)
      return result
    }

    await expect(grant()).resolves.toContain('超级幸运星')
    const saved = createAccountStore(directory, newOnlineAccount).readData(username)
    expect(administerOnlineAccount(saved, 'grant achievement slots-777').result).toContain('奖励待领取')
    await expect(grant()).resolves.toContain('奖励待领取')
  } finally {
    vi.unstubAllEnvs()
    rmSync(directory, { recursive: true, force: true })
  }
})

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { createAccountStore, hashAccountPassword } from './online-accounts.mjs'
import { createAccountRetirement } from './online-account-retirement.mjs'

test('retirement requires two confirmations and protects accounts that gained activity', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'tsod-retirement-'))
  try {
    const cutoff = Date.parse('2026-12-01T00:00:00+08:00')
    let time = cutoff - 1000
    const accounts = createAccountStore(directory, () => ({}), () => time)
    const password = 'test-password'
    const credentials = await hashAccountPassword(password)
    writeFileSync(join(directory, 'old_record.txt'), JSON.stringify({ username: 'old_record', ...credentials, data: {} }))
    const login = async (username, command = 'register', secure = true) => {
      let cookie
      await accounts.authenticate({ headers: { origin: secure ? 'https://test.invalid' : 'http://test.invalid' } },
        { setHeader: (_, value) => { cookie = value } }, command, { username, password, remember: true })
      return cookie
    }
    expect(await login('delete_me')).toMatch(/Secure; Max-Age=43200/)
    expect(await login('returning', 'register', false)).not.toContain('Max-Age')
    await login('in_match')
    expect(accounts.accountSummary('returning')?.lastLoginAt).toBe(time)
    time = cutoff
    await login('cutoff_day')

    const removed = []
    const manage = createAccountRetirement(accounts, {
      canRetire: name => name !== 'in_match', removePresence: name => removed.push(name), now: () => time,
    })
    expect(manage('', { action: 'registered-accounts', query: 'old' }).players)
      .toEqual([{ username: 'old_record', lastLoginAt: null }])
    expect(() => manage('', { action: 'retirement-preview', beforeDate: '2026-02-31' })).toThrow()
    const preview = manage('', { action: 'retirement-preview', beforeDate: '2026-12-01' })
    const token = preview.token
    expect(preview).toMatchObject({ count: 2, names: ['delete_me', 'returning'], blocked: 1, unknown: 1 })
    expect(() => manage('', { action: 'retirement-execute', token })).toThrow('请先确认')
    manage('', { action: 'retirement-confirm', token })
    await login('returning', 'login')
    expect(manage('', { action: 'retirement-execute', token })).toEqual({ removed: 1, skipped: 1, failed: 0 })
    expect(removed).toEqual(['delete_me'])
    expect(accounts.registeredUsernames()).toEqual(['cutoff_day', 'in_match', 'old_record', 'returning'])
    expect(() => manage('', { action: 'retirement-execute', token })).toThrow('注销确认已失效')

    const single = manage('old_record', { action: 'retirement-preview' })
    manage('', { action: 'retirement-confirm', token: single.token })
    expect(manage('', { action: 'retirement-execute', token: single.token }).removed).toBe(1)
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

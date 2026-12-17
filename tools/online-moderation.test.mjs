import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { createAccountStore } from './online-accounts.mjs'
import { AccountModerationError } from './online-moderation.mjs'

it('revokes all of the targeted sessions, preserves bilingual reasons, and expires or lifts bans', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tsod-player-moderation-'))
  let time = 10_000
  const accounts = () => createAccountStore(dir, () => ({}), () => time)
  let store = accounts()
  async function signIn(username, command = 'login', password = 'TestPass123') {
    const headers = {}
    await store.authenticate({ headers: {} }, { setHeader: (name, value) => { headers[name] = value } }, command, { username, password })
    return { headers: { cookie: headers['Set-Cookie'].split(';')[0] } }
  }
  try {
    const first = await signIn('alice', 'register')
    const second = await signIn('alice')
    const other = await signIn('other', 'register')
    expect(() => store.moderate('alice', { action: 'kick', reason: { zh: ' ' } })).toThrow()
    expect(store.accountFor(first).account?.username).toBe('alice')
    store.moderate('alice', { action: 'kick', reason: { zh: '请重新连接' } })
    expect(store.accountFor(first)).toMatchObject({ account: undefined, moderationNotice: { kind: 'kick', reason: { zh: '请重新连接' } } })
    expect(store.accountFor(second).account).toBeUndefined()
    expect(store.accountFor(other).account?.username).toBe('other')
    store = accounts()
    expect(store.accountFor(second).moderationNotice?.kind).toBe('kick')
    const reconnected = await signIn('alice')
    store.moderate('alice', { action: 'ban', seconds: 60, reason: { zh: '暂时封禁', en: 'Temporary ban' } })
    store = accounts()
    const notice = { kind: 'ban', reason: { zh: '暂时封禁', en: 'Temporary ban' }, until: 70_000 }
    expect(store.accountFor(reconnected)).toMatchObject({ account: undefined, moderationNotice: notice })
    expect(store.activeBans()).toEqual([['alice', notice]])
    await expect(signIn('alice')).rejects.toMatchObject({ notice })
    await expect(signIn('alice', 'login', 'WrongPass123')).rejects.not.toBeInstanceOf(AccountModerationError)
    time += 60_000
    expect(store.activeBans()).toEqual([])
    expect(store.accountFor(reconnected).account).toBeUndefined()
    const atExpiry = await signIn('alice')
    store.moderate('alice', { action: 'ban', seconds: null, reason: { en: 'Permanent ban' } })
    await expect(signIn('alice')).rejects.toBeInstanceOf(AccountModerationError)
    store.moderate('alice', { action: 'unban' })
    expect(store.accountFor(atExpiry).account).toBeUndefined()
    expect(store.accountFor(await signIn('alice')).account?.username).toBe('alice')
    store.revokeAllSessions()
    expect(accounts().accountFor(other).account).toBeUndefined()
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

it('keeps new friend acceptance notifications for the requester until they dismiss them', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tsod-friend-notices-'))
  const accounts = () => createAccountStore(dir, () => ({}), () => 10_000)
  let store = accounts()
  try {
    for (const username of ['alice', 'beta']) {
      await store.authenticate({ headers: {} }, { setHeader() {} }, 'register', { username, password: 'TestPass123' })
    }
    store.friends('alice', 'friend-request', 'beta')
    expect(store.friendInbox('beta')).toMatchObject([{ username: 'alice' }])
    store.friends('beta', 'friend-accept', 'alice')
    store = accounts()
    expect(store.friendInbox('beta')).toEqual([])
    expect(store.friendInbox('alice')).toEqual([{ username: 'beta', at: 10_000, kind: 'accepted' }])
    store.dismissFriendAcceptance('beta', 'alice', 10_000)
    expect(store.friendInbox('alice')).toHaveLength(1)
    store.dismissFriendAcceptance('alice', 'beta', 10_000)
    expect(accounts().friendInbox('alice')).toEqual([])
    expect(store.areFriends('alice', 'beta')).toBe(true)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

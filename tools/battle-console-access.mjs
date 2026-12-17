import { randomBytes, randomUUID, scrypt, scryptSync, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { readReleaseState, writeReleaseState } from './online-release-state.mjs'

const file = 'battle-console-password'
const derive = promisify(scrypt)
export const readConsolePassword = () => readReleaseState(file)

export function setConsolePassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128 || !password.trim()) {
    throw new Error('请输入 8 至 128 个字符的控制台密码。')
  }
  const salt = randomBytes(16).toString('hex')
  writeReleaseState(file, { version: randomUUID(), salt, hash: scryptSync(password, salt, 32).toString('hex') })
}

export function consoleAccess(data, password = readConsolePassword()) {
  const saved = data.battleConsole
  const revoked = saved?.revoked === true
  const granted = !!password && !revoked && saved?.version === password.version
  return { configured: !!password, revoked, granted, enabled: granted && saved.enabled === true }
}

export function createConsolePasswordVerifier() {
  const attempts = new Map()
  let windowStart = 0
  let total = 0
  return async (username, password, config, now = Date.now()) => {
    if (!config || typeof password !== 'string' || password.length < 8 || password.length > 128) return false
    if (now - windowStart >= 60_000) { attempts.clear(); windowStart = now; total = 0 }
    const count = attempts.get(username) ?? 0
    if (count >= 5 || total >= 24) return false
    attempts.set(username, count + 1)
    total++
    return timingSafeEqual(await derive(password, config.salt, 32), Buffer.from(config.hash, 'hex'))
  }
}

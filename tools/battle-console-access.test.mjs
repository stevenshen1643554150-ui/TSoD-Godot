import { scryptSync } from 'node:crypto'
import { expect, it } from 'vitest'
import { consoleAccess, createConsolePasswordVerifier } from './battle-console-access.mjs'

const salt = 'console-test-salt'
const password = 'test password only'
const config = { salt, version: 'v1', hash: scryptSync(password, salt, 32).toString('hex') }

it('联机控制台授权支持关闭、撤销和密码更换', () => {
  expect(consoleAccess({}, config)).toEqual({ configured: true, enabled: false, granted: false, revoked: false })
  const data = { battleConsole: { version: 'v1', enabled: true } }
  expect(consoleAccess(data, config).enabled).toBe(true)
  expect(consoleAccess({ battleConsole: { version: 'v1' } }, config)).toMatchObject({ granted: true, enabled: false })
  expect(consoleAccess({ battleConsole: { ...data.battleConsole, revoked: true } }, config)).toMatchObject({ granted: false, enabled: false, revoked: true })
  expect(consoleAccess(data, { ...config, version: 'v2' }).enabled).toBe(false)
})

it('联机控制台密码只匹配哈希，并限制重复尝试', async () => {
  const verify = createConsolePasswordVerifier()
  expect(await verify('one', password, config, 60000)).toBe(true)
  for (let i = 0; i < 5; i++) expect(await verify('two', 'wrong-password', config, 60000)).toBe(false)
  expect(await verify('two', password, config, 60001)).toBe(false)
  expect(await verify('two', password, config, 120001)).toBe(true)
})

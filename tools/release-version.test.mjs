import { expect, it } from 'vitest'
import { releaseVersion } from './release-version.mjs'
import { validOnlinePort } from './online-port.mjs'

it('formats Beijing release versions at second precision across date boundaries', () => {
  expect(releaseVersion(new Date('2026-11-30T21:25:31Z'))).toBe('20261201052531')
  expect(releaseVersion(new Date('2026-12-31T16:00:00Z'))).toBe('20270101000000')
})

it('restricts saved private server ports to valid TCP port numbers', () => {
  expect([1, 5180, 65535].every(validOnlinePort)).toBe(true)
  expect([0, '5180', -1, 1.5, 65536].some(validOnlinePort)).toBe(false)
})

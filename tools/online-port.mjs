import { readReleaseState } from './online-release-state.mjs'

export const defaultOnlinePort = 5180
export const validOnlinePort = value => Number.isInteger(value) && value >= 1 && value <= 65535

export function readOnlinePortSettings() {
  const saved = readReleaseState('server-port')?.port
  const configuredPort = validOnlinePort(saved) ? saved : defaultOnlinePort
  const override = process.env.PORT ? Number(process.env.PORT) : undefined
  if (override !== undefined && !validOnlinePort(override) && override !== 0) throw new Error('PORT 必须是有效的 TCP 端口。')
  return { configuredPort, port: override ?? configuredPort, overridden: override !== undefined }
}

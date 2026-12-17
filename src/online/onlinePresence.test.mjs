import { expect, it } from 'vitest'
import { createOnlinePresence } from '../../tools/online-presence.mjs'

const firstHost = 'test-first.trycloudflare.com'
const secondHost = 'test-second.trycloudflare.com'
const request = (host = firstHost, ray = '230b030023ae2822-FRA', address = '127.0.0.1') => ({
  headers: { host, 'cf-ray': ray }, socket: { remoteAddress: address },
})

it('公网人数按隧道和账号统计，同一账号多标签只计一次', () => {
  const presence = createOnlinePresence()
  presence.seen(request(), 'player_one')
  presence.seen(request(), 'player_one')
  presence.seen(request(), 'player_two')
  presence.seen(request(secondHost), 'player_one')
  expect(presence.counts()).toEqual({ [firstHost]: 2, [secondHost]: 1 })
  presence.leave(request(), 'player_one')
  expect(presence.counts()).toEqual({ [firstHost]: 1, [secondHost]: 1 })
})

it('忽略本地直接连接、没有隧道标记的请求和局域网直连', () => {
  const presence = createOnlinePresence()
  presence.seen(request('127.0.0.1:5180'), 'local')
  presence.seen(request(firstHost, ''), 'without_tunnel')
  presence.seen(request(firstHost, '230b030023ae2822-FRA', '192.168.1.10'), 'lan')
  expect(presence.counts()).toEqual({})
})

it('活跃请求延长在线时间，关闭页面后过期移除', () => {
  let time = 0
  const presence = createOnlinePresence(() => time)
  presence.seen(request(), 'closed')
  presence.seen(request(), 'open')
  time = 89_000
  presence.seen(request(), 'open')
  expect(presence.counts()).toEqual({ [firstHost]: 2 })
  time = 90_000
  expect(presence.counts()).toEqual({ [firstHost]: 1 })
  time = 179_000
  expect(presence.counts()).toEqual({})
})

it('好友在线状态跟随游戏心跳，退出立即离线，断开心跳后过期', () => {
  let time = 0
  const presence = createOnlinePresence(() => time)
  const local = request('127.0.0.1:5180')
  expect(presence.isOnline('friend')).toBe(false)
  presence.seen(local, 'friend')
  expect(presence.isOnline('friend')).toBe(true)
  time = 11_999
  expect(presence.isOnline('friend')).toBe(true)
  time = 12_000
  expect(presence.isOnline('friend')).toBe(false)
  expect(presence.onlineCount()).toBe(0)
  presence.seen(local, 'friend')
  expect(presence.isOnline('friend')).toBe(true)
  presence.leave(local, 'friend')
  expect(presence.isOnline('friend')).toBe(false)
})

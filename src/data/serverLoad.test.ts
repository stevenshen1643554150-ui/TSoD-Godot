import { expect, test } from 'vitest'
import { estimateCapacity, recommendCapacity, recommendServerLimits, type CapacitySample, type NetworkSample } from './serverLoad'

const sample: CapacitySample = {
  rooms: 48, actions: 1152, polls: 2304, actionMs: 3, actionP95Ms: 6,
  pollMs: .1, tickMsPerRoom: .125, roomBytes: 4 * 1024 ** 2, memoryBudgetBytes: 8 * 1024 ** 3,
  uploadBytesPerSecond: 42000,
}

test('capacity budgets a single thread for actions, polling and ticking', () => {
  expect(estimateCapacity(sample)).toMatchObject({ theoretical: 500, conservative: 183 })
})

test('available memory can become the smaller limit and a depleted budget yields zero', () => {
  expect(estimateCapacity({ ...sample, memoryBudgetBytes: 40 * sample.roomBytes }))
    .toMatchObject({ theoretical: 40, conservative: 24 })
  expect(estimateCapacity({ ...sample, memoryBudgetBytes: 0 })).toMatchObject({ theoretical: 0, conservative: 0 })
})

test('recommendation identifies the measured bottleneck among network, settlement and memory', () => {
  const network: NetworkSample = { upstreamMbps: 10, p95Ms: 80, success: 12, attempts: 12, measuredAt: 0 }
  const device = estimateCapacity(sample)
  expect(recommendCapacity(device, network)).toEqual({ networkCapacity: 19, matches: 19, bottlenecks: ['公网带宽'] })
  expect(recommendCapacity(device, { ...network, upstreamMbps: 1000 })?.bottlenecks).toEqual(['结算线程'])
  const memoryLimited = estimateCapacity({ ...sample, memoryBudgetBytes: 20 * sample.roomBytes })
  expect(recommendCapacity(memoryLimited, network)).toMatchObject({ matches: 12, bottlenecks: ['可用内存'] })
  expect(recommendCapacity(device, { ...network, success: 0 })).toBeUndefined()
})

test('four recommended limits reserve CPU for measured AI and account for the tested network', () => {
  const mib = 1024 ** 2
  const device = { ...estimateCapacity(sample), aiDecisionP95Ms: 120, aiDecisions: 48, rssPeakBytes: 320 * mib,
    hardware: { cores: 16, rssBytes: 96 * mib, freeBytes: 4096 * mib } }
  expect(recommendServerLimits(device)).toEqual({ includesNetwork: false, bottlenecks: ['结算线程'],
    limits: { maxMatches: 156, maxAiTables: 2, cpuThreshold: 5, memoryThresholdMiB: 1856 } })
  const network = { upstreamMbps: 10, p95Ms: 80, success: 12, attempts: 12, measuredAt: 0 }
  expect(recommendServerLimits(device, network)).toEqual({ includesNetwork: true, bottlenecks: ['公网带宽'],
    limits: { maxMatches: 19, maxAiTables: 2, cpuThreshold: 5, memoryThresholdMiB: 832 } })
  expect(recommendServerLimits({ ...device, aiDecisionP95Ms: 600 })?.limits.maxAiTables).toBe(0)
  expect(recommendServerLimits(device, { ...network, upstreamMbps: .1 })).toBeUndefined()
})

test('a lightly loaded 32 GiB server has headroom above its live RSS and the measured peak', () => {
  const mib = 1024 ** 2
  const device = { ...estimateCapacity({ ...sample, roomBytes: .5 * mib }), aiDecisionP95Ms: 55, aiDecisions: 48,
    rssPeakBytes: 410 * mib, hardware: { cores: 32, rssBytes: 201 * mib, freeBytes: 16 * 1024 * mib } }
  const network = { upstreamMbps: 20, p95Ms: 80, success: 12, attempts: 12, measuredAt: 0 }
  const live = { rssBytes: 375 * mib, freeBytes: device.hardware.freeBytes }
  expect(recommendServerLimits(device, network, live)?.limits).toMatchObject({ maxMatches: 38, memoryThresholdMiB: 960 })
  expect(recommendServerLimits(device, network, { ...live, rssBytes: 640 * mib })?.limits.memoryThresholdMiB).toBe(1216)
  expect(recommendServerLimits(device, network, { ...live, freeBytes: 500 * mib })).toBeUndefined()
})

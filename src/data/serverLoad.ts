export type ServerLimits = { maxMatches: number | null; maxAiTables: number | null; cpuThreshold?: number | null; memoryThresholdMiB?: number | null }
export type MatchLoad = { active: number; aiTables: number; pausedAiTables: number; queued: number;
  settlementP95Ms?: number; aiDecisionP95Ms?: number; backgroundAiThrottled?: boolean; networkRttP95Ms?: number; playbackBacklogP95?: number }
export type ServerLoad = MatchLoad & { cpu: number; cores: number; rssBytes: number; heapBytes: number; freeBytes: number; totalBytes: number; onlinePlayers: number }
  & { eventLoopP95Ms?: number }

export function recentPercentile(samples: readonly { value: number; at: number }[], now: number) {
  const sorted = samples.filter(sample => now - sample.at < 60_000).map(sample => sample.value).sort((a, b) => a - b)
  return sorted[Math.ceil(sorted.length * .95) - 1]
}
export const unlimitedServer: ServerLimits = { maxMatches: null, maxAiTables: null }

export const benchmarkPvpActionsPerSecond = 1 / 3
export const benchmarkPvpPollsPerSecond = 5

export type CapacitySample = {
  rooms: number; actions: number; polls: number; actionMs: number; actionP95Ms: number
  pollMs: number; tickMsPerRoom: number; roomBytes: number; memoryBudgetBytes: number; uploadBytesPerSecond: number
}
export type CapacityResult = CapacitySample & { theoretical: number; conservative: number; cpuCapacity: number; memoryCapacity: number }
export type ServerHardware = Pick<ServerLoad, 'cores' | 'rssBytes' | 'freeBytes'>
export type DeviceCapacityResult = CapacityResult & { aiDecisionP95Ms: number; aiDecisions: number; hardware: ServerHardware; rssPeakBytes: number }
export type NetworkSample = { upstreamMbps: number; p95Ms: number | null; success: number; attempts: number; measuredAt: number }
export type NetworkProbe =
  | { state: 'idle' | 'expired' }
  | { state: 'waiting' | 'running'; url: string; expiresAt: number }
  | { state: 'complete'; result: NetworkSample }
export type CapacityProgress = { rooms: number; testingAi?: boolean; workDone: number; workTotal: number; elapsedMs: number }
export type CapacityBenchmark =
  | { state: 'idle' | 'cancelled' }
  | { state: 'running'; rooms: number; testingAi?: boolean; estimatedEnd: number; deadline: number; progress: number }
  | { state: 'failed'; error: string }
  | { state: 'complete'; result: DeviceCapacityResult; finishedAt: number }

export function estimateCapacity(sample: CapacitySample): CapacityResult {
  const backgroundMs = sample.pollMs * benchmarkPvpPollsPerSecond + sample.tickMsPerRoom * 4
  const averageMs = backgroundMs + sample.actionMs * benchmarkPvpActionsPerSecond
  const busyMs = backgroundMs + Math.max(sample.actionMs, sample.actionP95Ms) * benchmarkPvpActionsPerSecond
  const memoryCeiling = sample.memoryBudgetBytes / sample.roomBytes
  const cpuCapacity = Math.floor(550 / busyMs)
  const memoryCapacity = Math.floor(memoryCeiling * .6)
  return { ...sample, theoretical: Math.floor(Math.min(1000 / averageMs, memoryCeiling)),
    conservative: Math.min(cpuCapacity, memoryCapacity), cpuCapacity, memoryCapacity }
}

export function recommendCapacity(device: CapacityResult, network: NetworkSample) {
  if (network.success === 0 || network.upstreamMbps <= 0 || device.uploadBytesPerSecond <= 0) return
  const networkCapacity = Math.floor(network.upstreamMbps * 1e6 * .65 / (device.uploadBytesPerSecond * 8))
  const capacities = [
    ['公网带宽', networkCapacity], ['结算线程', device.cpuCapacity], ['可用内存', device.memoryCapacity],
  ] as const
  const matches = Math.min(...capacities.map(([, capacity]) => capacity))
  return { networkCapacity, matches, bottlenecks: capacities.filter(([, capacity]) => capacity === matches).map(([name]) => name) }
}

export function recommendServerLimits(device: DeviceCapacityResult, network?: NetworkSample, live?: Pick<ServerHardware, 'rssBytes' | 'freeBytes'>) {
  const hardware = device.hardware
  if (!hardware || !(device.aiDecisions > 0) || !Number.isFinite(device.aiDecisionP95Ms) ||
      !(device.rssPeakBytes > 0)) return
  const connection = network && recommendCapacity(device, network)
  const perAiTable = Math.max(1, device.aiDecisionP95Ms) * benchmarkPvpActionsPerSecond
  const aiTables = Math.min(24, Math.floor(110 / perAiTable), connection?.matches ?? device.conservative)
  const mixedCpuCapacity = Math.floor(device.cpuCapacity * (1 - aiTables * perAiTable / 550))
  const capacities = [
    ['结算线程', mixedCpuCapacity], ['可用内存', device.memoryCapacity],
    ['公网带宽', connection?.networkCapacity ?? Infinity], ['配置允许的最大值', 10000],
  ] as const
  const maxMatches = Math.min(...capacities.map(([, capacity]) => capacity))
  if (maxMatches < 1) return
  const mib = 1024 ** 2
  const rssBaseline = Math.max(hardware.rssBytes, live?.rssBytes ?? 0)
  const rssPerRoom = device.roomBytes * 2
  const projectedRss = Math.max(rssBaseline + maxMatches * rssPerRoom,
    device.rssPeakBytes + Math.max(0, maxMatches - device.rooms) * rssPerRoom)
  const headroom = Math.max(512 * mib, projectedRss * .25)
  const memoryThresholdMiB = Math.ceil((projectedRss + headroom) / (64 * mib)) * 64
  const available = Math.min(hardware.freeBytes, live?.freeBytes ?? Infinity)
  if (memoryThresholdMiB > 1048576 || memoryThresholdMiB * mib > rssBaseline + available * .6) return
  return {
    limits: {
      maxMatches,
      maxAiTables: Math.min(aiTables, maxMatches),
      cpuThreshold: Math.max(1, Math.ceil(70 / hardware.cores)),
      memoryThresholdMiB,
    },
    includesNetwork: !!connection,
    bottlenecks: capacities.filter(([, capacity]) => capacity === maxMatches).map(([name]) => name),
  }
}

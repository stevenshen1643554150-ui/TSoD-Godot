export type BotBenchmarkSample = {
  depth: number
  decisions: number
  decisionP95Ms: number
  batches: number
  batchP95Ms?: number
  batchMaxMs?: number
  fullDepth: number
  exhausted: number
  limited: number
  maxDepth: number
  fullSearchP95Ms?: number
}

export type BotBenchmarkResult = { tables: number; samples: BotBenchmarkSample[]; timeLimited: boolean }
export type BotBenchmarkReport = { depth: number; tables: number; finishedAt: number; result: BotBenchmarkResult }

export type BotBenchmark =
  | { state: 'idle' | 'cancelled' }
  | { state: 'running'; progress: number; depth: number; tables: number; completed?: number; total?: number; stageProgress?: number }
  | { state: 'failed'; error: string }
  | { state: 'complete'; result: BotBenchmarkResult; finishedAt: number }
  | { state: 'complete-all'; tables: number; completed: number; total: number; finishedAt: number }

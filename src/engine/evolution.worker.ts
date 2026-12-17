import type { EvolutionWorkerCommand } from './experiments'
import { createEvolutionWorker } from './evolutionWorker'

const receive = createEvolutionWorker(message => self.postMessage(message))
self.addEventListener('message', ({ data }: MessageEvent<EvolutionWorkerCommand>) => receive(data))

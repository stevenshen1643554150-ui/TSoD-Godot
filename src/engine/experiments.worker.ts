import { battleCatalog } from '../data/collection'
import { runExperiment, type ExperimentMessage, type ExperimentRequest } from './experiments'

self.addEventListener('message', (event: MessageEvent<ExperimentRequest>) => {
  const send = (message: ExperimentMessage) => self.postMessage(message)
  try {
    const result = runExperiment(battleCatalog, event.data, (progress, total) => {
      if (progress === total || progress % 4 === 0) send({ progress, total })
    })
    send({ result })
  } catch (error) {
    send({ error: error instanceof Error ? error.message : '模拟失败。' })
  }
})

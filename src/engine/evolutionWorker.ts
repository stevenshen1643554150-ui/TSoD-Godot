import { battleCatalog } from '../data/collection'
import { evolutionBudget, type EvolutionResult } from './deckEvolution'
import { createEnvironmentReview, createEvolutionExperiment, type EvolutionProgress, type EvolutionWorkerCommand,
  type EvolutionWorkerMessage, minimumEvolutionTrainingBudget } from './experiments'

export function createEvolutionWorker(send: (message: EvolutionWorkerMessage) => void) {
  type RunCommand = Extract<EvolutionWorkerCommand, { kind: 'evolve' }>
  let steps: Generator<EvolutionProgress, EvolutionResult, void> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let clock: EvolutionProgress


  function* run(data: RunCommand, review: ReturnType<typeof createEnvironmentReview> | undefined,
    total: number): Generator<EvolutionProgress, EvolutionResult, void> {
    const evolution = createEvolutionExperiment(battleCatalog, data)
    if (review?.total) {
      const reviews = yield* review.steps
      send({ reviews })
      yield { progress: 0, total, stage: 'evolution' }
    }
    for (let step = evolution.next(); ; step = evolution.next()) {
      if (step.done) return step.value
      const { phase, ...counts } = step.value
      yield { ...counts, stage: phase === 'training' || phase === 'verification' ? phase : 'evolution' }
    }
  }

  function scheduleMatch() {
    if (!steps || timer !== undefined) return
    timer = setTimeout(() => {
      timer = undefined
      if (!steps) return
      try {
        const step = steps.next()
        if (step.done) {
          steps = undefined
          send({ study: step.value })
          return
        }
        const changed = clock.stage !== step.value.stage
        clock = step.value
        if (changed || clock.progress === clock.total || clock.progress % 4 === 0) send(clock)
        // Let the worker receive pause commands between simulated matches.
        scheduleMatch()
      } catch (error) {
        steps = undefined
        send({ error: error instanceof Error ? error.message : '模拟失败。' })
      }
    }, 0)
  }

  return (data: EvolutionWorkerCommand) => {
    switch (data.kind) {
      case 'evolve':
        if (steps) return
        try {
          const review = data.reviewDecks?.length ? createEnvironmentReview(battleCatalog, data, data.reviewDecks) : undefined
          const total = evolutionBudget(data.opponentsExperience ? Math.max(minimumEvolutionTrainingBudget, data.games) : data.games, data.focus)
          steps = run(data, review, total)
          clock = review?.total ? { progress: 0, total: review.total, stage: 'review' } : { progress: 0, total, stage: 'evolution' }
          if (clock.stage === 'review') send(clock)
          scheduleMatch()
        } catch (error) {
          send({ error: error instanceof Error ? error.message : '模拟失败。' })
        }
        break
      case 'pause':
        if (!steps) return
        clearTimeout(timer)
        timer = undefined
        send({ ...clock, paused: true })
        break
      case 'resume':
        scheduleMatch()
        break
    }
  }
}

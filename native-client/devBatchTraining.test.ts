import { expect, it, vi } from 'vitest'
import { publishedExampleDecks } from '../src/data/exampleDecks'
import { createAiExperience } from '../src/engine/aiExperience'
import { createNativeBatchTraining } from './devBatchTraining'

it('resumes 2v2 training from its last completed game with the same seed and deck', () => {
  type Setup = Parameters<typeof createNativeBatchTraining>
  type State = Parameters<Setup[1]>[0]
  type Worker = ReturnType<Setup[2]>
  type Input = Parameters<Worker['postMessage']>[0]
  let state: State | undefined
  let receive: Parameters<Setup[2]>[0]
  let previous: Input | undefined
  const spawn: Setup[2] = callback => {
    receive = callback
    return { postMessage: input => { previous = input }, terminate: vi.fn() }
  }
  const make = () => createNativeBatchTraining(() => state, saved => { state = saved }, spawn)
  const first = make()
  const target = publishedExampleDecks[0]
  expect(first.handle({ operation: 'start', format: 'team', deck: target.id, limits: { heavy: 0, medium: 0, light: 2 } }))
    .toMatchObject({ phase: 'running', total: 2 })
  expect(first.handle({ operation: 'pause' }).phase).toBe('paused')
  const model = createAiExperience(previous?.experience)
  model.start(target, 'light').finish(1)
  receive!({ experience: model.snapshot(), result: 'win' })
  expect(state?.checkpoint).toMatchObject({ format: 'team', index: 1, finished: 1, total: 2 })
  const seed = previous?.seed
  first.stop()

  const resumed = make()
  expect(resumed.handle({ operation: 'restore' })).toMatchObject({ format: 'team', phase: 'running', finished: 1, total: 2 })
  expect(previous).toMatchObject({ seed, index: 1, deck: { id: target.id }, tier: 'light' })
  const final = createAiExperience(previous?.experience)
  final.start(target, 'light').finish(1)
  receive!({ experience: final.snapshot(), result: 'win' })
  expect(resumed.handle({ operation: 'status' })).toMatchObject({ phase: 'complete', finished: 2, canRestore: false })
  expect(state?.checkpoint).toBeUndefined()
})

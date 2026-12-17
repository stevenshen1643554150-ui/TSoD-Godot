import { expect, it } from 'vitest'
import { battleCatalog as catalog, sampleDeck } from '../src/data/collection'
import { parseReplayFile } from '../src/data/matchReplay'
import { act, createMatch, event, resolve } from '../src/engine/game'
import { retainFinishMoments } from '../src/ui/presentation/finishPhoto'
import { createPresentationRecorder } from '../src/ui/presentation/records'
import { diceOddsDetails, localSettlement } from './localMatchPresentation'
import { createTrainingSession } from './training'

const start = () => createMatch(catalog, { p1: sampleDeck, p2: sampleDeck }, 42)
const names = { p1: '你', p2: '训练对手' }

it.each([6, 8, 12, 20] as const)('只展示不均匀的 %s 面骰并保留 0%%', size => {
  const { p1, p2 } = start().players
  p1.diceSize = size
  p1.diceWeights = Array(size).fill(0)
  expect(diceOddsDetails(p1)).toBeUndefined()
  p1.diceWeights[size - 1] = 1
  const odds = diceOddsDetails(p1)!
  expect(odds.size).toBe(size)
  expect(odds.faces).toHaveLength(size)
  expect(odds.faces[0]).toEqual({ face: 1, percent: '0%' })
  expect(odds.faces.at(-1)).toEqual({ face: size, percent: '100%' })
  expect(diceOddsDetails(p2)).toBeUndefined()
  p2.diceWeights = [1, 1, 1, 1, 1, 2]
  expect(diceOddsDetails(p2)?.faces[0].percent).toBe('14.29%')
})

it('斩杀结果保留实际伤害、来源及命中时的战场快照', () => {
  const state = start()
  state.players.p2.health = 2
  state.players.p1.hand = [{ id: 'sweep', definitionId: 'classic-03' }]
  const recorder = createPresentationRecorder(state, catalog, {})
  const played = act(state, catalog, { type: 'PLAY_CARD', cardId: 'sweep' }, undefined, recorder.observe)
  if (!played.ok) throw Error(played.error)
  const result = localSettlement(played.state, catalog, names, retainFinishMoments([], recorder.steps), game => game.players.p2.health)
  expect(result).toMatchObject({
    kind: 'win', title: '获胜', winner: 'p1',
    details: ['训练对手受到你的「战场扫荡」造成的 3 点卡牌伤害而落败。'],
    photo: { caption: '斩杀瞬间', targetId: 'p2', lifeLost: 3, board: -1 },
  })
})

it('平局分开说明双方落败原因，耗竭回合仍可生成终局留影', () => {
  const state = start()
  state.players.p1.deck = []
  state.players.p2.health = 0
  resolve(state, catalog, [event('DRAW', 'p1'), event('PLAYER_DEATH', 'p2', 'p2', ['p2'])])
  expect(localSettlement(state, catalog, names, [], game => game.turn)).toMatchObject({
    kind: 'draw', title: '平局', winner: null,
    details: ['你因抽牌时牌堆耗尽而落败。', '训练对手死亡。'],
    photo: { caption: '终局留影' },
  })
})

it('原生投降记录可以在网页格式中读取，重开后丢弃上一局记录', () => {
  const native = createTrainingSession(12)
  const start = native.snapshot()
  expect(() => native.exportReplay()).toThrow()
  const keep = start.actions.find(move => move.type === 'KEEP_OPENING')!
  native.action(start.revision, keep.index)
  native.step()
  const ready = native.snapshot()
  native.surrender(ready.revision)
  const ended = native.snapshot(true)
  expect(ended.settlement).toMatchObject({ kind: 'loss', details: ['你举起白旗，投降。'], photo: { caption: '投降时刻' } })
  expect(ended.presentation.some(step => step.cues.some(cue => cue.kind === 'surrender'))).toBe(true)
  const replay = native.exportReplay()
  expect(parseReplayFile(JSON.stringify(replay), catalog).frames.at(-1)?.board.winner).toBe('p2')
  expect(native.exportReplay().id).toBe(replay.id)
  native.restart()
  expect(native.snapshot().settlement).toBeUndefined()
  expect(() => native.exportReplay()).toThrow()
})

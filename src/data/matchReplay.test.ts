import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from './collection'
import { buildReplay, parseReplayFile, replayAnimation, replayState } from './matchReplay'
import { advancePlazaTable, startPlazaTable } from './plaza'
import { createMatch, createOpeningMatch, createTeamMatch } from '../engine/game'
import { dieChoiceOptions } from '../engine/capitalEffects'
import { readEconomy, type Economy } from './economy'

const identity = {
  id: '01234567-89ab-4def-8123-0123456789ab', title: '玩家对阵 AI', savedAt: 1,
  names: { p1: '猫', p2: '凯文（AI）' }, skins: { p1: 'Steven', p2: 'Daniel' },
}
const decks = { p1: sampleDeck, p2: sampleDeck }

it('replays both the current die editor and old direct face selections', () => {
  const initial = createMatch(battleCatalog, decks, 23)
  const gordon = initial.players.p1.units[0]
  Object.assign(gordon, { status: 'ALIVE', definitionId: 'capital-10.1' })
  initial.players.p1.image = { card: { id: 'market', definitionId: 'capital-5' }, durability: 17 }
  initial.players.p1.diceSize = 20
  initial.players.p1.diceWeights = [1, ...Array(19).fill(0)]
  const current = buildReplay({ initial, actions: [
    { type: 'ACTIVE_IMAGE', cardId: 'market' },
    { type: 'CHOOSE_OPTION', optionId: dieChoiceOptions.maximum },
    { type: 'CHOOSE_OPTION', optionId: dieChoiceOptions.confirm },
  ] }, battleCatalog, identity)
  const legacy = buildReplay({ initial, actions: [
    { type: 'ACTIVE_IMAGE', cardId: 'market' },
    { type: 'CHOOSE_OPTION', optionId: 'view:next' },
    { type: 'CHOOSE_OPTION', optionId: '20' },
  ] }, battleCatalog, identity)
  expect(replayState(current, 2).pendingChoice?.titleValues?.points).toBe(20)
  expect(replayState(legacy, 3).players).toEqual(replayState(current, 3).players)
  expect(replayState(legacy, 3).history.find(record => record.type === 'ROLL_DICE')?.settledValue).toBe(20)
})

it('重放起手、接手和投降，保留引擎的事件栈轨迹和每步牌桌', () => {
  const initial = createOpeningMatch(battleCatalog, decks, 23)
  const replay = buildReplay({ initial, pauseForHandoff: true, actions: [
    { type: 'REDRAW_OPENING' }, { type: 'KEEP_OPENING' }, { type: 'KEEP_OPENING' },
    { type: 'BEGIN_TURN' }, { type: 'END_TURN' }, { type: 'BEGIN_TURN' },
    { type: 'SURRENDER', playerId: 'p1' },
  ] }, battleCatalog, identity)
  expect(replay.frames).toHaveLength(8)
  expect(replayState(replay, 3).pendingTurnStart?.playerId).toBe('p1')
  expect(replayState(replay, 4).history.some(event => event.type === 'MATCH_RESULT')).toBe(false)
  expect(replayState(replay, 7)).toMatchObject({ phase: 'ended', winner: 'p2' })
  expect(replay.trace.some(trace => trace.kind === 'paused')).toBe(true)
  expect(replay.history.find(event => event.type === 'PLAYER_DEATH')?.payload.surrender).toBe(true)
  expect(replayAnimation(replay, 6, battleCatalog).flatMap(step => step.cues).some(cue => cue.kind === 'draw')).toBe(true)
  expect(replayAnimation(replay, 7, battleCatalog).flatMap(step => step.cues).some(cue => cue.kind === 'surrender')).toBe(true)
  const [drawing] = replayAnimation(replay, 6, battleCatalog).filter(step => step.cues.some(cue => cue.kind === 'draw'))
  expect(drawing.frame.active).toBe('p2')
  expect(replayState(JSON.parse(JSON.stringify(replay)), 7)).toEqual(JSON.parse(JSON.stringify(replayState(replay, 7))))
  const legacy = { ...replay, frames: replay.frames.map(({ animation: _animation, ...checkpoint }) => checkpoint) }
  expect(replayAnimation(legacy, 7, battleCatalog).flatMap(step => step.cues).some(cue => cue.kind === 'surrender')).toBe(true)
})

it('广场每步保留实际执行指令，回放可恢复被观战日志裁掉的历史', () => {
  const lineup = { p1: { ...sampleDeck, name: '甲' }, p2: { ...sampleDeck, name: '乙' } }
  const current = startPlazaTable('round', 1000, 817, battleCatalog, lineup)
  let economy: Economy = { ...readEconomy(undefined, { getItem: () => null }), plaza: { tables: { 1: current }, notices: [] } }
  for (let index = 0; index < 320; index++) {
    const table = economy.plaza!.tables[1]!
    if (table.result) break
    economy = advancePlazaTable(economy, 1, table.nextActionAt, battleCatalog)
  }
  const table = economy.plaza!.tables[1]!
  const recording = table.recording!
  const replay = buildReplay({ initial: createOpeningMatch(battleCatalog, lineup, recording.seed), actions: recording.actions, plaza: true },
    battleCatalog, identity)
  expect(replay.history.length).toBeGreaterThan(table.game.history.length)
  expect(replay.frames.at(-1)?.board.players).toEqual(table.game.players)
  expect(replay.frames.at(-1)?.board.randomState).toBe(table.game.randomState)
  expect(replay.frames.at(-1)?.board).toMatchObject({ phase: 'ended', winner: table.game.winner })
  expect(replay.frames.flatMap(frame => frame.animation ?? []).flatMap(step => step.cues).some(cue => cue.kind === 'attack')).toBe(true)
})

it('录像试播使用草稿重算指定随从的入场，不复用原录像动画，也不误选其他随从', async () => {
  const { recordedScenario } = await import('../ui/presentation/effectScenario')
  const { effectRows } = await import('../ui/presentation/visualEffects')
  const initial = createMatch(battleCatalog, decks, 23)
  const [first, second] = initial.players.p1.units
  const replay = buildReplay({ initial, actions: [{type:'ENTER', unitId:first.id, lane:first.lane}] }, battleCatalog, identity)
  const before = JSON.stringify(replay)
  const entry = (id: string) => effectRows(battleCatalog).find(row => row.definitionId === id && row.group === 'entry')!
  const assignments = { [entry(first.definitionId).key]:'mist', [entry(second.definitionId).key]:'mist' } as const
  const run = (id:string) => recordedScenario(replay, battleCatalog, entry(id), assignments, new AbortController().signal)
  expect((await run(first.definitionId))?.steps.flatMap(step => step.cues).some(cue => cue.replacementAnimation === 'mist')).toBe(true)
  expect(await run(second.definitionId)).toBeUndefined()
  expect(JSON.stringify(replay)).toBe(before)
})

it('2v2 完整录像按换位后跨场目标重算邪云卷，拒绝限制视角录像', async () => {
  const { recordedScenario } = await import('../ui/presentation/effectScenario')
  const { effectRows } = await import('../ui/presentation/visualEffects')
  const initial = createTeamMatch(battleCatalog, { ...decks, p3: sampleDeck,
    p4: { ...sampleDeck, units: ['potato-xieyunjuan', ...sampleDeck.units.slice(1)] } }, 42, false, undefined, false, true)
  initial.active = 'p3'
  const attacker = initial.players.p3.units[0]
  const [cloud, target] = initial.players.p4.units
  initial.players.p3.energy = initial.players.p3.energyCap = 6
  attacker.status = target.status = cloud.status = 'ALIVE'
  // Target still belongs to p4 but occupies p2's middle lane after a swap.
  const left = initial.players.p2.slots
  const right = initial.players.p4.slots
  right[target.lane] = left[target.lane]
  left[target.lane] = target.id
  cloud.currentHealth = 1
  const replay = buildReplay({ initial, actions: [{type:'ATTACK', unitId:attacker.id}] }, battleCatalog, {
    ...identity, names:{...identity.names, p3:'星旅人', p4:'落日余晖'}, skins:{...identity.skins, p3:'Steven', p4:'Daniel'},
  })
  const row = effectRows(battleCatalog).find(row => row.tag === 'potato:cloudBuff')!
  const text = JSON.stringify(replay)
  const file = parseReplayFile(text, battleCatalog)
  const run = (input: typeof file) => recordedScenario(input, battleCatalog, row, { [row.key]: 'steal' }, new AbortController().signal)
  const scene = await run(file)
  expect(scene?.recording?.names.p4).toBe('落日余晖')
  expect(scene?.base.teamBattle).toBe(true)
  expect(scene?.base.players.p2.slots[target.lane]).toBe(target.id)
  expect(scene?.steps.flatMap(s=>s.cues).filter(c=>c.visuals?.includes('steal'))).toMatchObject([
    { source:cloud.id, targets:[target.id], value:4 },
  ])
  expect(await run({ ...file, audience:'public' })).toBeUndefined()
  expect(await run({ ...file, audience:'p3' })).toBeUndefined()
  expect(JSON.stringify(file)).toBe(text)
})

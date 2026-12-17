import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { diceChances, type DiceSize } from '../engine/dice'
import { act, createMatch, createOpeningMatch, createTeamMatch, event, resolve } from '../engine/game'
import { battleOutcomeRows, createLogTokenizer, damageLogImpacts, damageLogKind, describeLogEvent, groupDamageLog, hasCardLogObject, indexLogEvents, isBattleLogRow, isLogInspection, logImpacts, logCardOf, logObjectCardOf, logPilePlacement, logTurnOwners, logTurnTint, logUnitOf, openingHandLogIds, logEvents, logGroups, logKindList } from './battleLog'
import type { GameEvent } from '../engine/events'
import { aiPlayerName } from './playerSkins'
import { projectOnlineGame } from '../online/projection'
import { battleFrame } from './presentation/records'
import { accountView, changeAccount, newOnlineAccount } from '../online/accountData'

const match = () => createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 32)

it.each([false, true])('groups a Firewalker cast and omits prevented hits (team: %s)', team => {
  const deck = { ...sampleDeck, units: ['potato-huoyanxingzhe', ...sampleDeck.units.slice(1)] }
  const state = team
    ? createTeamMatch(battleCatalog, { p1: deck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 42)
    : createMatch(battleCatalog, { p1: deck, p2: sampleDeck }, 42)
  state.active = 'p1'
  for (const player of Object.values(state.players)) {
    for (const unit of player.units) Object.assign(unit, { status: 'ALIVE', currentHealth: 10, block: false })
  }
  const [firewalker, protectedUnit] = state.players.p1.units
  protectedUnit.block = true
  resolve(state, battleCatalog, [event('TURN_END', 'p1')])
  for (const history of [state.history, projectOnlineGame(state).history]) {
    const index = indexLogEvents(history)
    const rows = [...groupDamageLog(index).values()].filter(row => row.event.sourceId === firewalker.id)
    expect(rows).toHaveLength(1)
    expect(rows[0].targets.size).toBe(6)
    expect(rows[0].targets.has(protectedUnit.id)).toBe(false)
    expect(rows[0].event.logSource?.definitionId).toBe('potato-huoyanxingzhe')
    const targets = new Set([firewalker.id, ...rows[0].targets.keys()])
    expect(damageLogImpacts(rows[0], targets)).toEqual([...rows[0].targets.keys()].map(target => ({
      source: firewalker.id, target, tone: 'skill', labels: ['−1 ♥'],
    })))
    const combined = [...battleOutcomeRows(index, new Set(['RECEIVE_DAMAGE'])).rows.values()]
      .filter(row => row.event.sourceId === firewalker.id)
    expect(combined).toHaveLength(1)
    expect(combined[0]).toMatchObject({ kind: 'DEAL_DAMAGE', event: { type: 'SKILL_EFFECT' } })
    expect(combined[0].targets.size).toBe(6)
  }
})

it('uses one damage row when either or both damage filters are enabled', () => {
  expect(damageLogKind(new Set())).toBe('DEAL_DAMAGE')
  expect(damageLogKind(new Set(['DEAL_DAMAGE']))).toBe('RECEIVE_DAMAGE')
  expect(damageLogKind(new Set(['RECEIVE_DAMAGE']))).toBe('DEAL_DAMAGE')
  expect(damageLogKind(new Set(['DEAL_DAMAGE', 'RECEIVE_DAMAGE']))).toBeUndefined()
})

it('keeps retaliation with its attack and preserves both damage directions', () => {
  const state = match()
  const attacker = state.players.p1.units[0]
  const defender = state.players.p2.units[0]
  for (const unit of [attacker, defender]) Object.assign(unit, { status: 'ALIVE', currentHealth: 12 })
  resolve(state, battleCatalog, [event('ATTACK', 'p1', attacker.id, [defender.id])])
  for (const history of [state.history, projectOnlineGame(state).history]) {
    const rows = [...groupDamageLog(indexLogEvents(history)).values()]
    expect(rows).toHaveLength(1)
    expect(rows[0].action?.sourceId).toBe(attacker.id)
    expect([...rows[0].targets.keys()]).toEqual([defender.id, attacker.id])
    expect(damageLogImpacts(rows[0], new Set([attacker.id, defender.id])).map(({ source, target }) => [source, target]))
      .toEqual([[attacker.id, defender.id], [defender.id, attacker.id]])
  }
})

it.each([false, true])('adds a multi-target heal only when its skill is complete (team: %s)', team => {
  const state = team
    ? createTeamMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }, 42)
    : match()
  state.players.p1.health = 36
  for (const unit of state.players.p1.units) Object.assign(unit, { status: 'ALIVE', currentHealth: 2 })
  const source = state.players.p1.units[0]
  resolve(state, battleCatalog, [event('SKILL_EFFECT', 'p1', source.id, [], {
    effects: [{ handler: 'healAllies', amount: 2 }],
  })])
  const activation = state.history.findLast(item => item.type === 'SKILL_EFFECT' && item.sourceId === source.id)!
  for (const history of [state.history, battleFrame(state).history, projectOnlineGame(state).history]) {
    const outcome = battleOutcomeRows(indexLogEvents(history), new Set())
    const row = outcome.rows.get(activation.id)
    expect(row?.effects?.size).toBe(4)
    expect(row?.effects?.get('p1')).toMatchObject({ badge: '+2' })
    expect(history.filter(item => item.type === 'HEAL').every(item => outcome.suppressed.has(item.id))).toBe(true)
    expect(outcome.placements.get(activation.id)).toBeGreaterThan(activation.id)
    const partial = history.map(item => item.id === activation.id ? { ...item, status: 'paused' as const } : item)
    const pending = battleOutcomeRows(indexLogEvents(partial), new Set())
    expect(pending.rows.has(activation.id)).toBe(false)
    expect(pending.suppressed.has(activation.id)).toBe(true)
  }
})

it('colors reactions by the turn owner and retains the owner in online and legacy history', () => {
  const game = match()
  resolve(game, battleCatalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 1, damageSource: 'SKILL_DAMAGE' })])
  const first = game.history.findLast(item => item.type === 'RECEIVE_DAMAGE')!
  expect(first).toMatchObject({ playerId: 'p2', turnOwner: 'p1' })
  expect(logTurnTint(game, 'p1', first.turnOwner!)).toBe('blue')
  expect(logTurnTint(game, 'p2', first.turnOwner!)).toBe('red')

  const next = act(game, battleCatalog, { type: 'END_TURN' }).state
  resolve(next, battleCatalog, [event('RECEIVE_DAMAGE', 'p1', 'p1', ['p2'], { amount: 1, damageSource: 'SKILL_DAMAGE' })])
  const second = next.history.findLast(item => item.type === 'RECEIVE_DAMAGE')!
  const projected = projectOnlineGame(next, 'p1')
  expect(projected.history.find(item => item.id === first.id)?.turnOwner).toBe('p1')
  expect(projected.history.find(item => item.id === second.id)?.turnOwner).toBe('p2')

  const legacy = next.history.map(({ turnOwner, ...item }) => item)
  const owners = logTurnOwners(legacy, next.active)
  expect(owners.get(first.id)).toBe('p1')
  expect(owners.get(second.id)).toBe('p2')
})

it('uses the same seat shades when changing team battle perspectives', () => {
  const team = { teamBattle: true } as const
  const seats = ['p1', 'p2', 'p3', 'p4'] as const
  expect(seats.map(owner => logTurnTint(team, 'p3', owner))).toEqual(['blue-light', 'red-light', 'blue-deep', 'red-deep'])
  expect(seats.map(owner => logTurnTint(team, 'p4', owner))).toEqual(['red-light', 'blue-light', 'red-deep', 'blue-deep'])
})

it('matches the default log settings and persists per-account overrides including showing all events', () => {
  const account = newOnlineAccount()
  const defaults = accountView('log-preview', account).hiddenLogTypes
  const visible = logKindList.filter(kind => !defaults.includes(kind))
  const counts = Object.keys(logGroups).map(group => visible.filter(kind => logEvents[kind][1] === group).length)
  expect(counts).toEqual([1, 2, 3, 7, 6, 8, 1, 0, 1])
  const custom = changeAccount(account, { command: 'log-settings', hidden: ['DRAW', 'DRAW', 'unsupported'] }).data
  expect(accountView('log-preview', custom).hiddenLogTypes).toEqual(['DRAW'])
  const showAll = changeAccount(custom, { command: 'log-settings', hidden: [] }).data
  expect(accountView('log-preview', showAll).hiddenLogTypes).toEqual([])
  expect(accountView('different-player', account).hiddenLogTypes).toEqual(defaults)
})

it('shows the shared battlefield rewind label for older log records', () => {
  const rewind: GameEvent = { type: 'BATTLEFIELD_REWIND', playerId: 'p1', sourceId: 'rewind', targets: [], payload: {},
    id: 1, parentId: null, sequence: 1, context: {}, stage: 'resolve', status: 'resolved', position: 0,
    handledTriggers: [], message: '魔法水晶球恢复了战场' }
  expect(describeLogEvent(rewind, 'p1')).toEqual({ kind: 'BATTLEFIELD_REWIND', text: '回溯战场' })
})

it('1v1、换起手和 2v2 的起始发牌不进入日志，开局后的正常抽牌仍在', () => {
  const decks = { p1: sampleDeck, p2: sampleDeck, p3: sampleDeck, p4: sampleDeck }
  const opening = createOpeningMatch(battleCatalog, decks, 32)
  const redraw = act(opening, battleCatalog, { type: 'REDRAW_OPENING' })
  expect(redraw.ok).toBe(true)
  if (!redraw.ok) throw Error(redraw.error)
  for (const state of [match(), redraw.state, createTeamMatch(battleCatalog, decks, 32)]) {
    const firstTurn = state.history.findIndex(item => item.type === 'TURN_START')
    const setup = state.history.slice(0, firstTurn < 0 ? undefined : firstTurn)
    const transfers = setup.filter(item => item.type === 'HAND_INSERT' || item.type === 'DRAW')
    expect(transfers.length).toBeGreaterThan(0)
    expect(transfers.every(item => !isBattleLogRow(item, openingHandLogIds(state.history)))).toBe(true)
    const legacy = state.history.map(item => ({ ...item, payload: {} }))
    const legacyOpening = openingHandLogIds(legacy)
    expect(transfers.every(item => legacyOpening.has(item.id))).toBe(true)
    const remote = projectOnlineGame(state, 'p1')
    expect(remote.history.filter(item => transfers.some(transfer => transfer.id === item.id))
      .every(item => !isBattleLogRow(item))).toBe(true)
    if (firstTurn >= 0) {
      resolve(state, battleCatalog, [event('DRAW', state.active)])
      expect(isBattleLogRow(state.history.findLast(item => item.type === 'DRAW')!, openingHandLogIds(state.history))).toBe(true)
    }
  }
})

it('通常抽牌、入手和公开弃牌以卡牌为对象，并按观众权限返回卡绘', () => {
  const state = match()
  state.players.p1.deck.unshift({ id: 'secret-top', definitionId: 'classic-13' })
  resolve(state, battleCatalog, [
    event('DRAW', 'p1'),
    event('HAND_INSERT', 'p1', 'p1', [], { card: { id: 'secret-gift', definitionId: 'classic-12' } }),
    event('DISCARD_INSERT', 'p1', 'p1', [], { card: { id: 'public-discard', definitionId: 'classic-01' } }),
  ])
  for (const viewer of ['p1', 'p2'] as const) {
    const projected = projectOnlineGame(state, viewer)
    const draw = projected.history.findLast(item => item.type === 'DRAW')!
    const insert = projected.history.findLast(item => item.type === 'HAND_INSERT')!
    const discard = projected.history.findLast(item => item.type === 'DISCARD_INSERT')!
    expect([draw, insert, discard].every(item => hasCardLogObject(item, item.type))).toBe(true)
    expect(logObjectCardOf(draw, viewer, battleCatalog)?.id).toBe(viewer === 'p1' ? 'classic-13' : undefined)
    expect(logObjectCardOf(insert, viewer, battleCatalog)?.id).toBe(viewer === 'p1' ? 'classic-12' : undefined)
    expect(logObjectCardOf(discard, viewer, battleCatalog)?.id).toBe('classic-01')
    if (viewer === 'p2') expect(JSON.stringify([draw, insert])).not.toMatch(/classic-1[23]|secret-/)
  }
})

it('查看未触发释放的普通牌时，对手只收到查看标记', () => {
  const state = match()
  const player = state.players.p1
  player.deck = Array.from({ length: 5 }, (_, index) => ({ id: 'secret-inspection-' + index, definitionId: 'classic-01' }))
  const telescope = { id: 'telescope-log', definitionId: 'classic-11' }
  player.hand.push(telescope)
  resolve(state, battleCatalog, [event('CARD_EFFECT', 'p1', telescope.id, [],
    { card: telescope, effects: battleCatalog.cards[telescope.definitionId].effects })])
  expect(state.pendingChoice?.options[0]).toMatchObject({ id: 'secret-inspection-0' })
  expect(state.history.some(isLogInspection)).toBe(true)
  const records = projectOnlineGame(state, 'p2').history.filter(isLogInspection)
  expect(records).toHaveLength(1)
  expect(records[0].logCard).toBeUndefined()
  expect(JSON.stringify(records)).not.toContain('secret-inspection-')
})

it('日志保留牌堆顶底的公开方向，但不向对手公开置入的隐藏牌信息', () => {
  const state = match()
  resolve(state, battleCatalog, [
    event('DECK_INSERT', 'p1', 'p1', [], { placement: 'top', card: { id: 'hidden-top', definitionId: 'classic-13' } }),
    event('DECK_INSERT', 'p1', 'p1', [], { placement: 'bottom', card: { id: 'hidden-bottom', definitionId: 'classic-13' } }),
    event('DECK_INSERT', 'p1', 'p1', [], { placement: 'random', card: { id: 'hidden-random', definitionId: 'classic-13' } }),
    event('DISCARD_INSERT', 'p1', 'p1', [], { card: { id: 'public-discard', definitionId: 'classic-01' } }),
  ])
  const projected = projectOnlineGame(state, 'p2')
  const entries = projected.history.filter(record => record.type === 'DECK_INSERT' || record.type === 'DISCARD_INSERT')
  expect(entries.map(logPilePlacement)).toEqual(['top', 'bottom', undefined, 'top'])
  expect(JSON.stringify(entries)).not.toContain('hidden-')
  expect(JSON.stringify(entries)).not.toContain('classic-13')
})

it('联机保留攻击当时的随从卡绘和攻击方向，随从变身不覆盖旧日志', () => {
  const state = match()
  const source = state.players.p1.units[0]
  const target = state.players.p2.units[0]
  source.status = target.status = 'ALIVE'
  const result = act(state, battleCatalog, { type: 'ATTACK', unitId: source.id, targetId: target.id })
  if (!result.ok) throw Error(result.error)
  result.state.players.p1.units[0].definitionId = result.state.players.p1.units[1].definitionId
  const projected = projectOnlineGame(result.state, 'p2')
  const attack = projected.history.findLast(item => item.type === 'ATTACK')!
  expect(logUnitOf(attack, projected, 'p2')).toBe(source.definitionId)
  expect(logImpacts(indexLogEvents(projected.history), attack.id, 'p2', new Set([source.id, target.id])))
    .toContainEqual(expect.objectContaining({ source: source.id, target: target.id, tone: 'attack' }))
})

it('指向卡牌的牌名和目标在联机日志保留，悬停显示实际属性增益', () => {
  const state = match()
  const target = state.players.p2.units[0]
  target.status = 'ALIVE'
  state.players.p1.hand = [{ id: 'booster', definitionId: 'classic-05' }]
  state.players.p1.energy = 7
  const played = act(state, battleCatalog, { type: 'PLAY_CARD', cardId: 'booster', targetId: target.id }, undefined,
    Object.assign(() => {}, { combatLog: true }))
  if (!played.ok) throw Error(played.error)
  const projected = projectOnlineGame(played.state, 'p2')
  const card = projected.history.findLast(item => item.type === 'PLAY_CARD')!
  expect(logCardOf(card, 'p2', battleCatalog)?.definitionId).toBe('classic-05')
  const line = describeLogEvent(card, 'p2', undefined, battleCatalog)!
  expect(line.text).toBe('使用「军用强心剂」 · 目标 玩家二的' + battleCatalog.units[target.definitionId].name)
  const impacts = logImpacts(indexLogEvents(projected.history), card.id, 'p2', new Set(['p1', 'p2', target.id]))
  expect(impacts).toEqual([{ source: 'p1', target: target.id, tone: 'other', labels: ['+2 攻击', '+3 生命', '+3 生命上限'] }])
})

it('隐藏的密文牌名只出现在持有者的联机日志，公开后才可供双方查看', () => {
  const state = match()
  state.players.p1.hand = [{ id: 'plan', definitionId: 'classic-13' }]
  state.players.p1.energy = 7
  const played = act(state, battleCatalog, { type: 'PLAY_CARD', cardId: 'plan' })
  if (!played.ok) throw Error(played.error)
  const getPlay = (viewer: 'p1' | 'p2') => projectOnlineGame(played.state, viewer).history.findLast(item => item.type === 'PLAY_CARD')!
  expect(logCardOf(getPlay('p1'), 'p1', battleCatalog)?.definitionId).toBe('classic-13')
  expect(logCardOf(getPlay('p2'), 'p2', battleCatalog)).toBeUndefined()
  expect(JSON.stringify(getPlay('p2'))).not.toContain('classic-13')
})

it.each([['ATTACK_DAMAGE', 'attack'], ['SKILL_DAMAGE', 'skill'], ['CARD_DAMAGE', 'card'], [undefined, 'other']] as const)
('伤害类型 %s 保留在投影中，并按实际结算值标记战场', (damageSource, tone) => {
  const state = match()
  const [source] = state.players.p1.units
  source.status = 'ALIVE'
  resolve(state, battleCatalog, [event('DEAL_DAMAGE', 'p1', source.id, ['p2'], { amount: 5, damageSource })])
  const game = projectOnlineGame(state, 'p2')
  const entry = game.history.findLast(item => item.type === 'DEAL_DAMAGE')!
  expect(logImpacts(indexLogEvents(game.history), entry.id, 'p2', new Set(['p1', 'p2', source.id])))
    .toEqual([{ source: source.id, target: 'p2', tone, labels: ['−5 ♥'] }])
})

it('日志图示记录实际施加和移除状态，保留原始状态变化的目标', () => {
  const state = match()
  const [target] = state.players.p2.units
  target.status = 'ALIVE'
  const observer = Object.assign(() => {}, { combatLog: true })
  resolve(state, battleCatalog, [event('ADD_STUN', 'p1', 'p1', [target.id], { add: 2 })], undefined, null, observer)
  resolve(state, battleCatalog, [event('REMOVE_STUN', 'p2', target.id, [target.id], { amount: 1 })], undefined, null, observer)
  const history = projectOnlineGame(state, 'p1').history
  const index = indexLogEvents(history)
  const visible = new Set(['p1', 'p2', target.id])
  expect(logImpacts(index, history.findLast(item => item.type === 'ADD_STUN')!.id, 'p1', visible)[0].labels).toEqual(['+2 眩晕'])
  expect(logImpacts(index, history.findLast(item => item.type === 'REMOVE_STUN')!.id, 'p1', visible)[0].labels).toEqual(['−1 眩晕'])
})

it.each([4, 6, 8, 12, 20] as const)('骰子只显示当前 %i 面骰可掷出的点数及实际概率', (size: DiceSize) => {
  const player = match().players.p1
  player.diceSize = size
  player.diceWeights = Array(20).fill(7)
  player.diceWeights[0] = 0
  player.diceWeights[size - 1] = 14
  const chances = diceChances(player)
  expect(chances).toHaveLength(size - 1)
  expect(chances[0].face).toBe(2)
  expect(chances.at(-1)).toEqual({ face: size, probability: 2 / size })
  expect(chances.reduce((sum, entry) => sum + entry.probability, 0)).toBeCloseTo(1)
})

it('守护星以实际所属牌手的名义写入日志，即使掷到上限也留有记录', () => {
  const state = match()
  const { p1, p2 } = state.players
  p2.diceSize = 8
  p2.image = { card: { id: 'guardian', definitionId: 'constellations-14' }, durability: 3 }
  p2.diceWeights = [0, 0, 0, 0, 0, 1, 0, 0]
  resolve(state, battleCatalog, [event('ROLL_DICE', 'p2')])
  expect(p2.hasRolledDice).toBe(true)
  expect(p1.hasRolledDice).toBeUndefined()
  const guardian = projectOnlineGame(state, 'p1').history.findLast(entry => describeLogEvent(entry, 'p1')?.kind === 'IMAGE_ACTIVATE')!
  expect(logCardOf(guardian, 'p1', battleCatalog)?.definitionId).toBe('constellations-14')
  expect(diceChances(p2)).toEqual([6, 7, 8].map(face => ({ face, probability: 1 / 3 })))
  expect(state.history.map(entry => describeLogEvent(entry, 'p1')).filter(line => line?.kind === 'IMAGE_ACTIVATE'))
    .toEqual([{ kind: 'IMAGE_ACTIVATE', text: '玩家二的守护星发动，点数 7、8 的投掷权重各增加 1' }])

  p2.diceWeights = [0, 0, 0, 0, 0, 0, 0, 1]
  resolve(state, battleCatalog, [event('ROLL_DICE', 'p2')])
  expect(state.history.findLast(entry => Array.isArray(entry.result?.guardianRaisedFaces))?.message)
    .toBe('玩家二的守护星发动，本次掷出最高点数，概率不变')
})

it('无专用描述的事件也记录，隐藏密文及仅牌手自己看到的选择不会暴露', () => {
  const state = match()
  resolve(state, battleCatalog, [event('DEAL_DAMAGE', 'p1', 'p1', ['p2'], { amount: 2, damageSource: 'SKILL_DAMAGE' })])
  const damage = state.history.findLast(entry => entry.type === 'DEAL_DAMAGE')!
  expect(describeLogEvent(damage, 'p1')?.text).toContain('造成伤害')
  const declined = { ...damage, type: 'CIPHER_TRIGGER', playerId: 'p2', status: 'skipped', message: undefined } satisfies GameEvent
  expect(describeLogEvent(declined, 'p1')).toBeUndefined()
  expect(describeLogEvent(declined, 'p2')?.text).toContain('密文触发')
  expect(describeLogEvent({ ...declined, type: 'PLAY_CARD', message: '公开了预谋', result: { cardType: 'cipher' } }, 'p1')?.text)
    .toBe('玩家二的密文使用未生效')
})

it('AI 战报用皮肤显示名替换席位，仍保留真人席位和私密信息规则', () => {
  const state = match()
  resolve(state, battleCatalog, [event('RECEIVE_DAMAGE', 'p1', 'p1', ['p2'], { amount: 2, damageSource: 'CARD_DAMAGE' })])
  const damage = state.history.findLast(entry => entry.type === 'RECEIVE_DAMAGE')!
  const names = { p1: '玩家一', p2: aiPlayerName('Valerie') }
  expect(names.p2).toBe('瓦莱丽（AI）')
  expect(describeLogEvent(damage, 'p1', names)?.text).toBe('瓦莱丽（AI）受到 2 点伤害')
  expect(damage.message).toBe('玩家二受到 2 点伤害')
})

it('技能战报记录发动牌手、目标、效果和实际数值，隐藏对方未入场的身份', () => {
  const state = match()
  const bull = state.players.p1.units[0]
  const ally = state.players.p1.units[2]
  const opposing = state.players.p2.units[1]
  bull.definitionId = 'constellations-jinniuzuo'
  bull.status = 'ALIVE'
  ally.status = 'DORMANT'
  ally.sleep = 3
  opposing.status = 'DORMANT'
  opposing.sleep = 1
  resolve(state, battleCatalog, [event('SWAP', 'p1', bull.id, [], { action: { type: 'SWAP', lane: 'left' } })])
  const skill = state.history.find(entry => entry.type === 'SKILL_EFFECT' && entry.sourceId === bull.id)!
  const line = describeLogEvent(skill, 'p1', { p1: '凯文', p2: '对手' }, battleCatalog)!
  expect(line.text).toContain('凯文的金牛座发动随从技能 · 目标')
  expect(line.text).toContain('减少休眠、增加休眠')
  expect(state.history.find(entry => entry.type === 'REMOVE_SLEEP' && entry.sourceId === ally.id)?.message).toContain('休眠剩余 2 层')
  skill.skillLog!.targets[1] = { ...skill.skillLog!.targets[1], concealed: true }
  expect(describeLogEvent(skill, 'p1', undefined, battleCatalog)?.text).toContain('中路未公开随从')
})

it.each([
  [aiPlayerName('Kelvin'), '玩家二'],
  ['骑行剑术馆（AI）', '凯（AI）'],
  ['骑行剑术（AI）', '凯骑行剑术（AI）'],
])('牌手名 %s 与 %s 保持完整，真正的卡牌和随从仍可预览', (p1, p2) => {
  const tokenize = createLogTokenizer(['凯', '骑行剑术'])
  const parts = tokenize('玩家一使用骑行剑术，使玩家二的凯获得增益。', { p1, p2 }).filter(part => part.text)
  expect(parts).toEqual([
    { text: p1 }, { text: '使用' }, { text: '骑行剑术', reference: '骑行剑术' },
    { text: '，使' }, { text: p2 }, { text: '的' }, { text: '凯', reference: '凯' }, { text: '获得增益。' },
  ])
})

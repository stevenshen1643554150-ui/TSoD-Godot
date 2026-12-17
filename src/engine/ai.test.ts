import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { baselinePolicy, chooseAiAction, chooseTrainingAction, compactSimulationHistory, decisionOwner, explainAiActions, rankAiActions } from './ai'
import { rolloutTurnLine, searchTurn } from './aiTurnSearch'
import { createAiExperience } from './aiExperience'
import { discoverRepeatablePayoffs, payoffActionValue, payoffPositionValue } from './aiPayoffs'
import { defaultExampleDecks } from '../data/exampleDecks'
import { merlinKnownCards } from './aiKnowledge'
import { debtCardId, debtLiability } from './aiDebt'
import { noteDeckInsertion } from './deckKnowledge'
import { act, createMatch, createOpeningMatch, event, legalActions, resolve } from './game'

const catalog = battleCatalog
const decks = { p1: sampleDeck, p2: sampleDeck }
const match = () => createMatch(catalog, decks, 81)

function charliePosition(handSize: number, debts: number) {
  const state = createMatch(catalog, { p1: sampleDeck, p2: { ...sampleDeck, units: ['capital-chali', ...sampleDeck.units.slice(1)] } }, 81)
  const charlie = state.players.p2.units[0]
  charlie.status = 'ALIVE'
  Object.assign(state.players.p1, { energy: 0, energyCap: 3 })
  state.players.p1.hand = Array.from({ length: handSize }, (_, index) => ({ id: 'existing-' + index, definitionId: 'classic-02' }))
  for (let index = 0; index < debts; index++) {
    const debt = { id: 'public-debt-' + index, definitionId: debtCardId, derived: true }
    state.players.p1.deck.push(debt)
    noteDeckInsertion(state.players.p1, debt, ['p1', 'p2'], catalog)
  }
  return { state, action: { type: 'ACTIVE_SKILL', unitId: charlie.id } as const }
}

it('浅层实战和浅层训练都会拒绝用敌方查理继续囤债，且牌堆顺序不会改变估值', () => {
  const { state, action } = charliePosition(4, 4)
  expect(legalActions(state, catalog)).toContainEqual(action)
  const context = { trainingDepth: 1 }
  const before = rankAiActions(state, catalog, baselinePolicy, false, context)
  expect(before[0]).toEqual({ type: 'END_TURN' })
  expect(chooseTrainingAction(state, catalog, baselinePolicy, context)).toEqual({ type: 'END_TURN' })
  state.players.p1.deck.reverse()
  expect(rankAiActions(state, catalog, baselinePolicy, false, context)).toEqual(before)
})

it('缺牌无债或再加一张债务可解锁负债累累时，浅层AI仍会使用查理', () => {
  const context = { trainingDepth: 1 }
  const poor = charliePosition(0, 0)
  expect(chooseAiAction(poor.state, catalog, baselinePolicy, false, context)).toEqual(poor.action)

  const threshold = charliePosition(0, 3)
  const charlie = threshold.state.players.p2.units[0]
  Object.assign(charlie, { baseAttack: 2, currentHealth: 1 })
  threshold.state.players.p1.hand = [{ id: 'removal', definitionId: 'capital-17' }]
  expect(chooseTrainingAction(threshold.state, catalog, baselinePolicy, context)).toEqual(threshold.action)
  const result = act(threshold.state, catalog, threshold.action)
  expect(result.ok).toBe(true)
  threshold.state.players.p1.energy = result.state.players.p1.energy = 1
  const remove = { type: 'PLAY_CARD', cardId: 'removal', targetId: charlie.id }
  expect(legalActions(threshold.state, catalog)).not.toContainEqual(remove)
  expect(legalActions(result.state, catalog)).toContainEqual(remove)
})

it('快满的手牌和浓度高的牌堆会放大债务成本，透支只为能够清理的债务减轻风险', () => {
  const { state } = charliePosition(3, 3)
  const player = state.players.p1
  const baseline = debtLiability(state, catalog, player, 'p1')
  player.hand[0].definitionId = 'capital-4'
  expect(debtLiability(state, catalog, player, 'p1')).toBeLessThan(baseline)
  player.deck = player.deck.filter(card => card.definitionId === debtCardId)
  expect(debtLiability(state, catalog, player, 'p1')).toBeGreaterThan(baseline)
  const deckOnly = debtLiability(state, catalog, player, 'p1')
  player.hand.push({ id: 'clog', definitionId: debtCardId })
  const withClog = debtLiability(state, catalog, player, 'p1')
  player.hand.push({ id: 'useful', definitionId: 'classic-02' })
  const withExtraCard = debtLiability(state, catalog, player, 'p1')
  expect(withClog).toBeGreaterThan(deckOnly)
  expect(withExtraCard).toBeGreaterThan(withClog)
})

it('训练验证低即时收益的动作也会继续试算，找到先强化再攻击的斩杀', () => {
  const state = match()
  const [attacker, ...bench] = state.players.p1.units
  for (const unit of [...bench, ...state.players.p2.units]) Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  Object.assign(attacker, { status: 'ALIVE', currentHealth: 4, baseAttack: 3 })
  state.players.p1.energy = 2
  state.players.p1.hand = [{ id: 'buff', definitionId: 'avalon-15' }]
  state.players.p2.health = 6
  const buff = { type: 'PLAY_CARD', cardId: 'buff', targetId: attacker.id } as const
  const value = () => 0
  expect(searchTurn(state, catalog, 'p1', value, undefined, { budget: 1 })).toMatchObject({ limited: true, depth: 1, win: undefined })
  expect(searchTurn(state, catalog, 'p1', value, undefined, { maxDepth: 1 })).toMatchObject({ depth: 1, win: undefined })
  expect(searchTurn(state, catalog, 'p1', value, undefined, { deadline: 0 })).toMatchObject({ explored: 0, limited: true })
  expect(searchTurn(state, catalog, 'p1', value).win).toEqual(buff)
  expect(chooseTrainingAction(state, catalog, baselinePolicy, {})).toEqual(buff)
  const depths: number[] = []
  chooseTrainingAction(state, catalog, baselinePolicy, { trainingDepth: 1 }, search => depths.push(search.depth))
  expect(depths).toEqual([1])

  state.players.p1.hand = [{ id: 'sword', definitionId: 'knights-2' }]
  state.players.p2.health = 4
  expect(searchTurn(state, catalog, 'p1', value).win).toBeUndefined()
})

it('跨回合推演会计入对手反击以及对局输赢', () => {
  const state = match()
  for (const unit of [...state.players.p1.units, ...state.players.p2.units]) Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  const enemy = state.players.p2.units[0]
  Object.assign(enemy, { status: 'ALIVE', currentHealth: 4, baseAttack: 6 })
  state.players.p1.health = 4
  state.players.p1.energy = 1
  state.players.p1.hand = [{ id: 'drone', definitionId: 'classic-02' }]
  state.players.p2.hand = []
  const value = (position: typeof state) => position.phase === 'ended' ? position.winner === 'p2' ? -10000 : 10000 : 0
  const pass = rolloutTurnLine([{ type: 'END_TURN' }], state, catalog, 'p1', value)
  const removeThreat = rolloutTurnLine([{ type: 'PLAY_CARD', cardId: 'drone', targetId: enemy.id },
    { type: 'END_TURN' }], state, catalog, 'p1', value)
  expect(pass).toBeLessThan(0)
  expect(removeThreat).toBeGreaterThan(pass)
})

it('先用骑行剑术把随从强化到可以击杀，再攻击', () => {
  const state = match()
  const attacker = state.players.p1.units[0]
  const defender = state.players.p2.units[0]
  Object.assign(attacker, { status: 'ALIVE', currentHealth: 4, baseAttack: 3 })
  Object.assign(defender, { status: 'ALIVE', currentHealth: 4, baseAttack: 4 })
  for (const unit of state.players.p1.units.slice(1)) Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  state.players.p1.energy = 2
  state.players.p1.hand = [{ id: 'sword', definitionId: 'knights-2' }]
  const buff = { type: 'PLAY_CARD', cardId: 'sword', targetId: attacker.id } as const
  expect(chooseAiAction(state, catalog)).toEqual(buff)
  const result = act(state, catalog, buff)
  expect(chooseAiAction(result.state, catalog)).toMatchObject({ type: 'ATTACK', unitId: attacker.id })
})

it('快速搜索会先换到空路，让高攻随从直接打牌手', () => {
  const deck = { ...sampleDeck, units: ['potato-xieyunjuan', 'potato-tudouqinwang', 'potato-fengxingzhe'] }
  const state = createMatch(catalog, { p1: deck, p2: deck }, 81)
  for (const unit of [...state.players.p1.units, ...state.players.p2.units]) {
    Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  }
  const attacker = state.players.p1.units[2]
  const blocker = state.players.p2.units[2]
  Object.assign(attacker, { status: 'ALIVE', currentHealth: 16, baseAttack: 19 })
  Object.assign(blocker, { status: 'ALIVE', currentHealth: 7, baseAttack: 4 })
  state.players.p1.energy = 3
  state.players.p1.hand = []
  state.players.p2.health = 24
  const swap = { type: 'SWAP', lane: 'right' } as const
  const moved = act(state, catalog, swap)
  expect(moved.ok).toBe(true)
  expect(chooseAiAction(state, catalog, baselinePolicy, false, { trainingDepth: 2 })).toEqual(swap)
  const attack = chooseAiAction(moved.state, catalog, baselinePolicy, false)!
  expect(attack).toMatchObject({ type: 'ATTACK', unitId: attacker.id })
  expect(act(moved.state, catalog, attack).state.players.p2.health).toBe(5)
})

it('最终通牒会等到黑暗祭祀和足够斩杀伤害到齐', () => {
  const state = match()
  state.players.p1.energy = 7
  const ultimatum = { id: 'ultimatum', definitionId: 'wulin-18' }
  const play = { type: 'PLAY_CARD', cardId: ultimatum.id } as const
  state.players.p1.hand = [ultimatum]
  expect(legalActions(state, catalog)).toContainEqual(play)
  expect(rankAiActions(state, catalog)).not.toContainEqual(play)
  state.players.p2.health = 9
  state.players.p1.hand.push({ id: 'ritual', definitionId: 'potato-16' },
    { id: 'drone-a', definitionId: 'classic-02' }, { id: 'drone-b', definitionId: 'classic-02' })
  expect(rankAiActions(state, catalog)).toContainEqual(play)
  expect(chooseAiAction(state, catalog)).toMatchObject({ type: 'PLAY_CARD', targetId: 'p2' })
})

it('梅林优先封锁对手手中的致命伤害，并记住已看到的其他牌', () => {
  const deck = { ...sampleDeck, units: ['avalon-merlin', ...sampleDeck.units.slice(1)] }
  const state = createMatch(catalog, { p1: deck, p2: sampleDeck }, 81)
  const merlin = state.players.p1.units[0]
  merlin.status = 'ALIVE'
  state.players.p1.health = 5
  state.players.p2.hand = [{ id: 'draw', definitionId: 'classic-01' }, { id: 'drone', definitionId: 'classic-02' }]
  state.players.p2.deck = [{ id: 'heal', definitionId: 'knights-5' }, { id: 'secret', definitionId: 'classic-01' }]
  resolve(state, catalog, [event('SKILL_EFFECT', 'p1', merlin.id, [], { effects: [{ handler: 'avalon', avalon: 'merlin' }] })])
  const action = chooseAiAction(state, catalog)!
  expect(action).toEqual({ type: 'CHOOSE_OPTION', optionId: 'drone' })
  const resolved = act(state, catalog, action)
  expect(resolved.ok).toBe(true)
  expect([...merlinKnownCards(resolved.state, 'p1').keys()]).toEqual(['draw', 'drone', 'heal'])
  expect(merlinKnownCards(resolved.state, 'p2').size).toBe(0)
  resolve(resolved.state, catalog, [event('DECK_SHUFFLE', 'p2')])
  expect([...merlinKnownCards(resolved.state, 'p1').keys()]).toEqual(['draw', 'drone'])
})

it('套牌经验会加强表现较好的行动顺序，并与其他套牌隔离', () => {
  const experience = createAiExperience()
  const state = match()
  state.players.p1.hand = [{ id: 'sword', definitionId: 'knights-2' }]
  const buff = { type: 'PLAY_CARD', cardId: 'sword' } as const
  const attack = { type: 'ATTACK', unitId: state.players.p1.units[0].id } as const
  for (let game = 0; game < 12; game++) {
    const training = experience.start(sampleDeck)
    if (game % 2 === 0) training.played(state, 'p1', buff)
    training.played(state, 'p1', attack)
    training.finish(game % 2 === 0 ? 1 : 0)
  }
  const next = experience.start(sampleDeck)
  const before = next.search(state, 'p1').preference!(attack)
  next.played(state, 'p1', buff)
  expect(next.search(state, 'p1').preference!(attack)).toBeGreaterThan(before)
  const unrelated = experience.start({ ...sampleDeck, units: [...sampleDeck.units].reverse() })
  expect(unrelated.search(state, 'p1').preference!(attack)).toBe(0)
})

it('重训练从结算找到先修血再精确击杀的路线，经验按结果区分同一张牌的不同出法', () => {
  const own = defaultExampleDecks.find(deck => deck.id === 'example-precision-strike')!
  const plans = discoverRepeatablePayoffs(catalog, own)
  expect(plans).toContainEqual({ card: 'constellations-16', baseDamage: 1, scalesWithCardDamage: true, finishers: ['classic-02'] })
  expect(discoverRepeatablePayoffs(catalog, { ...own, cards: own.cards.map(id => id === 'constellations-16' ? 'knights-4' : id) })).toEqual([])
  const state = createMatch(catalog, { p1: own, p2: sampleDeck }, 81)
  const player = state.players.p1
  for (const unit of player.units) Object.assign(unit, { status: 'ALIVE', attacks: 1, currentHealth: 8 })
  for (const unit of state.players.p2.units) Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  const attacker = player.units[1]
  attacker.attacks = 0
  attacker.currentHealth = 9
  const defender = state.players.p2.units.find(unit => unit.lane === attacker.lane)!
  const alternate = state.players.p2.units.find(unit => unit.id !== defender.id)!
  Object.assign(defender, { status: 'ALIVE', currentHealth: 11, baseAttack: 1 })
  Object.assign(alternate, { status: 'ALIVE', currentHealth: 6, baseAttack: 8 })
  player.energy = 5
  state.players.p2.health = 40
  player.hand = [{ id: 'hit', definitionId: 'constellations-16' }]
  const attack = { type: 'ATTACK', unitId: attacker.id } as const
  const exactHit = { type: 'PLAY_CARD', cardId: 'hit', targetId: defender.id } as const
  const overkill = { type: 'PLAY_CARD', cardId: 'hit', targetId: alternate.id } as const
  const reward = (position: typeof state) => position.players.p1.cardDamageBonus ?? 0
  const depthOne = searchTurn(state, catalog, 'p1', reward, undefined, { maxDepth: 1 })
  expect(depthOne.lines[0].value).toBe(0)
  const searched = searchTurn(state, catalog, 'p1', reward)
  expect(searched.lines[0]).toMatchObject({ path: [attack, exactHit], value: 1 })
  const afterAttack = act(state, catalog, attack).state
  const exactIndex = legalActions(afterAttack, catalog).findIndex(action =>
    action.type === 'PLAY_CARD' && action.cardId === exactHit.cardId && action.targetId === exactHit.targetId)
  expect(exactIndex).toBeGreaterThanOrEqual(0)
  const capped = searchTurn(state, catalog, 'p1', reward, undefined, { rootActions: [attack], budget: exactIndex + 2 })
  expect(capped).toMatchObject({ limited: true, depth: 1, lines: [{ path: [attack, exactHit], value: 1 }] })
  const preciseHit = act(afterAttack, catalog, exactHit)
  const wastefulHit = act(afterAttack, catalog, overkill)
  expect(preciseHit.ok && wastefulHit.ok).toBe(true)
  expect(payoffPositionValue(afterAttack, catalog, 'p1', plans)).toBeGreaterThan(payoffPositionValue(state, catalog, 'p1', plans))
  expect(payoffActionValue(afterAttack, preciseHit.state, 'p1', exactHit, plans))
    .toBeGreaterThan(payoffActionValue(afterAttack, wastefulHit.state, 'p1', overkill, plans))
  const model = createAiExperience()
  for (let index = 0; index < 8; index++) {
    const training = model.start(own, 'heavy')
    const succeeded = index % 2 === 0
    training.played(afterAttack, 'p1', succeeded ? exactHit : overkill, succeeded ? preciseHit.state : wastefulHit.state)
    training.finish(Number(succeeded))
  }
  const snapshot = model.snapshot()
  expect(snapshot.profiles[0][1].features).toEqual(expect.arrayContaining([
    ['ctx:PLAY_CARD:constellations-16:first:enemy-unit:exact:damage-growth+replenish', expect.objectContaining({ games: 4, points: 4 })],
    ['ctx:PLAY_CARD:constellations-16:first:enemy-unit:kill', expect.objectContaining({ games: 4, points: 0 })],
  ]))
  const preference = createAiExperience(snapshot).start(own).search(afterAttack, 'p1').preference!
  expect(preference(exactHit)).toBe(preference(overkill))
  expect(preference(exactHit, preciseHit.state)).toBeGreaterThan(preference(overkill, wastefulHit.state))
  const compact = { ...afterAttack, history: compactSimulationHistory(afterAttack) }
  const simulated = act(compact, catalog, exactHit).state
  expect(preference(exactHit, simulated, compact)).toBe(preference(exactHit, preciseHit.state))

  const newDeck = { ...own, units: [...own.units].reverse() }
  const reloaded = createAiExperience(snapshot)
  expect(reloaded.trainingGames(newDeck)).toBe(0)
  const sharedPreference = reloaded.start(newDeck).search(afterAttack, 'p1').preference!
  expect(sharedPreference(exactHit)).toBe(0)
  expect(sharedPreference(exactHit, preciseHit.state)).toBeGreaterThan(sharedPreference(overkill, wastefulHit.state))
})

it('重、中、轻的经验按 3、2、1 加权，旧记录保持原权重，局数仍按真实样本累计', () => {
  const state = match()
  const action = { type: 'ATTACK', unitId: state.players.p1.units[0].id } as const
  const built = createAiExperience()
  for (const tier of [true, 'heavy', 'medium', 'light'] as const) {
    const game = built.start(sampleDeck, tier)
    game.played(state, 'p1', action)
    game.finish(tier === 'light' ? 0 : 1)
  }
  const snapshot = built.snapshot()
  expect(snapshot.profiles[0][1]).toMatchObject({ games: 4, points: 3, bonusGames: 3, bonusPoints: 3,
    trainingByTier: { heavy: 1, medium: 1, light: 1 }, trainingWinGames: 4, trainingWins: 3 })
  const restored = createAiExperience(snapshot)
  expect(restored.snapshot()).toEqual(snapshot)
  const preference = restored.start(sampleDeck).search(state, 'p1').preference!(action)
  const plain = createAiExperience({ ...snapshot, profiles: snapshot.profiles.map(([id, profile]) => [id, {
    ...profile, bonusGames: undefined, bonusPoints: undefined,
    features: profile.features.map(([label, result]) => [label, { games: result.games, points: result.points }]),
  }]) })
  expect(preference).toBeGreaterThan(plain.start(sampleDeck).search(state, 'p1').preference!(action))
})

it('未训练套牌可把别的牌学到的低血续命经验迁移到相同的实际结算', () => {
  const first = { ...sampleDeck, cards: [...sampleDeck.cards.slice(1), 'classic-10'] }
  const second = { ...sampleDeck, cards: [...sampleDeck.cards.slice(1), 'knights-5'] }
  const observe = (deck: typeof first, card: string, health: number) => {
    const state = createMatch(catalog, { p1: deck, p2: sampleDeck }, 81)
    state.players.p1.health = health
    state.players.p1.hand = [{ id: 'healing', definitionId: card }]
    state.players.p1.energy = 7
    const action = { type: 'PLAY_CARD', cardId: 'healing', targetId: 'p1' } as const
    const result = act(state, catalog, action)
    expect(result.ok).toBe(true)
    return { state, action, next: result.state }
  }
  const experience = createAiExperience()
  for (let index = 0; index < 8; index++) {
    const underPressure = index < 4
    const { state, action, next } = observe(first, 'classic-10', underPressure ? 9 : 25)
    const session = experience.start(first, 'heavy')
    session.played(state, 'p1', action, next)
    session.finish(Number(underPressure))
  }
  const restored = createAiExperience(experience.snapshot())
  expect(restored.trainingGames(second)).toBe(0)
  const fresh = restored.start(second)
  const safe = observe(second, 'knights-5', 25), urgent = observe(second, 'knights-5', 9)
  expect(fresh.search(urgent.state, 'p1').preference!(urgent.action, urgent.next))
    .toBeGreaterThan(fresh.search(safe.state, 'p1').preference!(safe.action, safe.next))
})

it('AI 会先让锻刀匠强化长杖，再用皮埃特罗的效果免费装备', () => {
  const own = { ...sampleDeck, units: ['wulin-pietro', 'wulin-smith', 'wulin-muguiying'] }
  const state = createMatch(catalog, { p1: own, p2: sampleDeck }, 81)
  const player = state.players.p1
  const [, smith, general] = player.units
  for (const unit of player.units) Object.assign(unit, { status: 'ALIVE', attacks: 2 })
  Object.assign(state.players.p2.units[2], { status: 'ALIVE', baseAttack: 6 })
  player.energy = 0
  player.hand = [{ id: 'staff', definitionId: 'wulin-14' }]
  const equip = { type: 'PLAY_CARD', cardId: 'staff', targetId: general.id } as const
  expect(legalActions(state, catalog)).toContainEqual(equip)
  for (const lookahead of [false, true]) {
    const upgrade = chooseAiAction(state, catalog, baselinePolicy, lookahead)!
    expect(upgrade).toEqual({ type: 'ACTIVE_SKILL', unitId: smith.id })
    const upgraded = act(state, catalog, upgrade)
    expect(upgraded.ok).toBe(true)
    const equipAction = chooseAiAction(upgraded.state, catalog, baselinePolicy, lookahead)
    expect(equipAction).toMatchObject({ type: 'PLAY_CARD', cardId: 'staff' })
    const equipped = act(upgraded.state, catalog, equipAction!)
    expect(equipped.ok).toBe(true)
    expect(equipped.state.players.p1.units.some(unit => unit.plugin?.card.definitionId === 'wulin-14.1')).toBe(true)
    expect(equipped.state.players.p1.energy).toBe(0)
  }
})

it('AI 会给有格挡目标的随从装备双节棍，并保留已有的同款满耐久插件', () => {
  const state = match()
  const player = state.players.p1
  const attacker = player.units[0]
  Object.assign(attacker, { status: 'ALIVE', attacks: 1 })
  for (const unit of player.units.slice(1)) Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  Object.assign(state.players.p2.units[0], { status: 'ALIVE', block: true })
  player.energy = 1
  player.hand = [{ id: 'chucks', definitionId: 'wulin-6' }]
  const equip = { type: 'PLAY_CARD', cardId: 'chucks', targetId: attacker.id } as const
  expect(chooseAiAction(state, catalog)).toEqual(equip)
  attacker.plugin = { card: { id: 'existing', definitionId: 'wulin-6' }, durability: 4, maxDurability: 4 }
  expect(chooseAiAction(state, catalog)).toEqual({ type: 'END_TURN' })
})

it.each(['p1', 'p2'] as const)('巫毒之咒允许 %s 装到己方，但 AI 在这场面不优先自咒', seat => {
  const state = match()
  state.active = seat
  const player = state.players[seat]
  const opponent = state.players[seat === 'p1' ? 'p2' : 'p1']
  for (const unit of [player.units[0], opponent.units[0]]) Object.assign(unit, { status: 'ALIVE', currentHealth: 5 })
  player.energy = 7
  player.hand = [{ id: 'curse', definitionId: 'potato-18' }]
  const ownTarget = { type: 'PLAY_CARD', cardId: 'curse', targetId: player.units[0].id } as const
  const enemyTarget = { ...ownTarget, targetId: opponent.units[0].id }

  expect(act(state, catalog, ownTarget).ok).toBe(true)
  expect(rankAiActions(state, catalog, baselinePolicy, true)).toContainEqual(enemyTarget)
  expect(chooseAiAction(state, catalog, baselinePolicy, false)).not.toEqual(ownTarget)
  expect(chooseTrainingAction(state, catalog, baselinePolicy, { trainingDepth: 3 })).not.toEqual(ownTarget)
})

it('灾星的 AI 按公开选项预演真实牌效，选择能清空对方牌堆的古籍考证', () => {
  const state = match()
  state.players.p1.hand = [{ id: 'disaster', definitionId: 'constellations-10' }]
  state.players.p1.energy = 7
  state.players.p2.hand = [
    { id: 'heal', definitionId: 'knights-5' },
    { id: 'ancient', definitionId: 'yuepunk-16' },
    { id: 'draw', definitionId: 'classic-01' },
  ]
  const opened = act(state, catalog, { type: 'PLAY_CARD', cardId: 'disaster' })
  expect(opened.ok).toBe(true)
  expect(chooseAiAction(opened.state, catalog)).toEqual({ type: 'CHOOSE_OPTION', optionId: 'ancient' })
})

it('AI 留到费用足够后，用贿赂、通敌、灾星完成同回合古籍考证', () => {
  let state = match()
  state.players.p1.hand = [
    { id: 'ancient', definitionId: 'yuepunk-16' },
    { id: 'bribe', definitionId: 'capital-9' },
    { id: 'mutual', definitionId: 'potato-15' },
    { id: 'disaster', definitionId: 'constellations-10' },
  ]
  state.players.p2.hand = [{ id: 'heal', definitionId: 'knights-5' }]
  for (const player of Object.values(state.players)) {
    for (const unit of player.units) Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  }
  state.players.p1.energy = 2
  expect(chooseAiAction(state, catalog)).toEqual({ type: 'END_TURN' })
  state.players.p1.energy = 7
  for (const cardId of ['bribe', 'mutual', 'disaster']) {
    const action = { type: 'PLAY_CARD', cardId } as const
    expect(chooseAiAction(state, catalog)).toEqual(action)
    const result = act(state, catalog, action)
    expect(result.ok).toBe(true)
    state = result.state
    state.history = compactSimulationHistory(state)
  }
  const choice = chooseAiAction(state, catalog)!
  expect(choice).toEqual({ type: 'CHOOSE_OPTION', optionId: 'ancient' })
  const result = act(state, catalog, choice)
  expect(result.state.players.p2.deck).toHaveLength(0)
})

it('AI 用看风水把牌堆顶的古籍考证交给对手，再用灾星摧毁敌方牌堆', () => {
  let state = match()
  state.players.p1.hand = [{ id: 'look', definitionId: 'yuepunk-3' }, { id: 'disaster', definitionId: 'constellations-10' }]
  state.players.p1.deck = [{ id: 'ancient', definitionId: 'yuepunk-16' }]
  state.players.p1.energy = 3
  state.players.p2.hand = [{ id: 'heal', definitionId: 'knights-5' }]
  for (const unit of state.players.p1.units) Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  const rivalTop = state.players.p2.deck[0].id
  for (const action of [
    { type: 'PLAY_CARD', cardId: 'look' },
    { type: 'CHOOSE_OPTION', optionId: rivalTop },
    { type: 'PLAY_CARD', cardId: 'disaster' },
    { type: 'CHOOSE_OPTION', optionId: 'ancient' },
  ] as const) {
    expect(chooseAiAction(state, catalog)).toEqual(action)
    const result = act(state, catalog, action)
    expect(result.ok).toBe(true)
    state = result.state
    state.history = compactSimulationHistory(state)
  }
  expect(state.players.p2.deck).toHaveLength(0)
  const pass = act(state, catalog, { type: 'END_TURN' })
  expect(pass.state.winner).toBe('p1')
})

it('AI 保住还有大量余牌的牌堆，余牌见底且有存档时再使用古籍考证', () => {
  const state = match()
  const player = state.players.p1
  player.hand = [{ id: 'ancient', definitionId: 'yuepunk-16' }]
  player.energy = 1
  for (const unit of player.units) Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  state.removedCards = [1, 2, 3].map(index => ({ owner: 'p1', card: { id: 'archived-' + index, definitionId: 'classic-02' } }))
  expect(chooseAiAction(state, catalog)).toEqual({ type: 'END_TURN' })
  player.deck = player.deck.slice(0, 1)
  expect(chooseAiAction(state, catalog)).toEqual({ type: 'PLAY_CARD', cardId: 'ancient' })
})

it('显灵需要可重新布置的弃牌密文，低于结束回合的动作不会被提示为次选', () => {
  const state = match()
  const player = state.players.p1
  player.energy = 1
  player.hand = [{ id: 'reveal', definitionId: 'yuepunk-10' }]
  for (const unit of player.units) Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  const reveal = { type: 'PLAY_CARD', cardId: 'reveal' }
  expect(rankAiActions(state, catalog)).toContainEqual(reveal)
  const recommendations = () => explainAiActions(state, catalog, 'p1').map(hint => hint.action)
  const pass = [{ type: 'END_TURN' }]
  expect(recommendations()).toEqual(pass)
  player.discard = [{ id: 'derivative', definitionId: 'yuepunk-9', derived: true }]
  expect(recommendations()).toEqual(pass)
  player.discard = [{ id: 'discarded', definitionId: 'yuepunk-9' }]
  player.ciphers = [{ id: 'occupied', definitionId: 'yuepunk-9' }]
  expect(recommendations()).toEqual(pass)
  player.ciphers = []
  expect(recommendations()[0]).toEqual(reveal)
})

it('满血时不把无收益的治疗推荐为次选', () => {
  const state = match()
  const player = state.players.p1
  player.energy = 1
  player.hand = [{ id: 'heal', definitionId: 'classic-10' }]
  for (const unit of player.units) Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  expect(rankAiActions(state, catalog)).toContainEqual({ type: 'PLAY_CARD', cardId: 'heal', targetId: 'p1' })
  expect(explainAiActions(state, catalog, 'p1').map(hint => hint.action)).toEqual([{ type: 'END_TURN' }])
})

it('会将天使的救济给满血米迦勒，计入回合结束时的第二次成长', () => {
  const own = { ...sampleDeck, units: ['gods-mijiale', 'gods-lafeier', 'potato-huoyanxingzhe'] }
  const state = createMatch(catalog, { p1: own, p2: sampleDeck }, 81)
  const player = state.players.p1
  const michael = player.units[0]
  Object.assign(michael, { status: 'ALIVE', attacks: 1 })
  for (const unit of player.units.slice(1)) Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  player.energy = 1
  player.hand = [{ id: 'relief', definitionId: 'gods-1' }]
  const action = { type: 'PLAY_CARD', cardId: 'relief', targetId: michael.id } as const
  expect(chooseAiAction(state, catalog, baselinePolicy, false)).toEqual(action)
  const played = act(state, catalog, action)
  expect(played.ok).toBe(true)
  expect(played.state.players.p1.units[0].permanentAttackModifier).toBe(1)
  expect(act(played.state, catalog, { type: 'END_TURN' }).state.players.p1.units[0].permanentAttackModifier).toBe(2)
})

it('有直击斩杀时选择攻击，有利交换也会出手', () => {
  const state = match()
  const attacker = state.players.p1.units[0]
  attacker.status = 'ALIVE'
  state.players.p1.hand = []
  state.players.p2.health = 6
  expect(chooseAiAction(state, catalog)).toEqual({ type: 'ATTACK', unitId: attacker.id })
  expect(explainAiActions(state, catalog, 'p1')[0]).toMatchObject({ action: { type: 'ATTACK', unitId: attacker.id }, reason: 'lethal' })
  state.players.p2.health = 40
  for (const unit of state.players.p1.units.slice(1)) Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  Object.assign(state.players.p2.units[2], { status: 'ALIVE', currentHealth: 2, baseAttack: 1 })
  state.players.p1.energy = 1
  expect(chooseAiAction(state, catalog)).toEqual({ type: 'ATTACK', unitId: attacker.id })
})

it('完整搜索优先连续三步斩杀，即使治疗的单步评分更高', () => {
  let state = match()
  const player = state.players.p1
  player.health = 5
  player.energy = 4
  player.hand = [{ id: 'heal', definitionId: 'classic-10' },
    { id: 'drone-a', definitionId: 'classic-02' }, { id: 'drone-b', definitionId: 'classic-02' }]
  Object.assign(player.units[0], { status: 'ALIVE', baseAttack: 4 })
  for (const unit of player.units.slice(1)) Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  state.players.p2.health = 14
  for (let step = 0; step < 3; step++) {
    const action = chooseAiAction(state, catalog, { ...baselinePolicy, health: 9 })!
    expect(action.type === 'ATTACK' || action.type === 'PLAY_CARD' && action.cardId.startsWith('drone')).toBe(true)
    const result = act(state, catalog, action)
    expect(result.ok).toBe(true)
    state = result.state
  }
  expect(state).toMatchObject({ phase: 'ended', winner: 'p1' })
})

it('面对公开的下回合斩杀时，先找活路，即使策略本身给治疗的权重很低', () => {
  const state = match()
  state.players.p1.health = 4
  state.players.p1.energy = 1
  state.players.p1.hand = [{ id: 'heal', definitionId: 'classic-10' }, { id: 'drone', definitionId: 'classic-02' }]
  for (const unit of state.players.p1.units) Object.assign(unit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  const threat = state.players.p2.units[0]
  Object.assign(threat, { status: 'ALIVE', currentHealth: 6, baseAttack: 6 })
  const passed = act(state, catalog, { type: 'END_TURN' })
  expect(act(passed.state, catalog, { type: 'ATTACK', unitId: threat.id }).state.winner).toBe('p2')
  expect(chooseAiAction(state, catalog, { ...baselinePolicy, health: .05 }))
    .toEqual({ type: 'PLAY_CARD', cardId: 'heal', targetId: 'p1' })
  expect(explainAiActions(state, catalog, 'p1', { ...baselinePolicy, health: .05 })[0]).toMatchObject({
    action: { type: 'PLAY_CARD', cardId: 'heal', targetId: 'p1' }, reason: 'survival', effect: { ownHealth: 8 },
  })
})

it('将印记放到快完成胜利条件的核心随从上', () => {
  const state = createMatch(catalog, { p1: { ...sampleDeck, units: ['gods-luxifa', 'classic-as', 'constellations-chunvzuo'] }, p2: sampleDeck }, 81)
  const [lucifer, otherUnit, virgo] = state.players.p1.units
  lucifer.status = 'ALIVE'
  Object.assign(otherUnit, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  virgo.status = 'ALIVE'
  virgo.marks!.count = 34
  for (const unit of [lucifer, virgo]) unit.attacks = 1
  state.players.p1.energy = 1
  state.players.p1.hand = [{ id: 'brand', definitionId: 'gods-15' }]
  expect(chooseAiAction(state, catalog)).toEqual({ type: 'PLAY_CARD', cardId: 'brand', targetId: virgo.id })
})

it('行动不足时结束回合，决策与真实随机种子和未公开牌身份无关', () => {
  const state = match()
  state.players.p1.energy = 0
  expect(chooseAiAction(state, catalog)).toEqual({ type: 'END_TURN' })
  state.players.p1.energy = 2
  const altered = structuredClone(state)
  altered.randomState = 4
  altered.players.p2.hand.forEach(card => { card.definitionId = 'classic-02' })
  altered.players.p2.ciphers.push({ id: 'hidden', definitionId: 'classic-13' })
  altered.players.p1.deck.forEach(card => { card.definitionId = 'classic-09' })
  expect(chooseAiAction(altered, catalog)).toEqual(chooseAiAction(state, catalog))
  expect(altered.players.p2.ciphers).toHaveLength(1)
})

it('教学分析使用同一排序，当前不可操作时保持安静，也不暴露随机种子或隐藏牌的身份', () => {
  const state = match()
  state.players.p1.energy = 2
  state.players.p2.ciphers = [{ id: 'hidden-cipher', definitionId: 'classic-13' }]
  const concealed = structuredClone(state)
  concealed.randomState = 82
  concealed.players.p1.deck.forEach(card => { card.definitionId = 'classic-01' })
  concealed.players.p2.hand.forEach(card => { card.definitionId = 'classic-02' })
  concealed.players.p2.ciphers[0].definitionId = 'yuepunk-8'
  const advice = explainAiActions(state, catalog, 'p1')
  expect(advice).toEqual(explainAiActions(concealed, catalog, 'p1'))
  expect(advice.map(item => item.action)).toEqual(rankAiActions(state, catalog).slice(0, 2))
  expect(explainAiActions(state, catalog, 'p2')).toEqual([])
})

it('AI 以真正拥有选择的席位判断密文，能在濒死时发动预谋', () => {
  const state = match()
  state.active = 'p2'
  state.players.p1.health = 4
  state.players.p1.ciphers = [{ id: 'last-chance', definitionId: 'classic-13' }]
  resolve(state, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 4, damageSource: 'CARD_DAMAGE' })])
  expect(decisionOwner(state)).toBe('p1')
  const action = chooseAiAction(state, catalog)!
  expect(action).toEqual({ type: 'CHOOSE_OPTION', optionId: 'last-chance' })
  expect(explainAiActions(state, catalog, 'p1')[0]).toMatchObject({ action, effect: { ownHealth: 4 } })
  const next = act(state, catalog, action)
  expect(next.ok).toBe(true)
  expect(next.state.players.p1.health).toBe(4)
})

it('AI 可以选择展示牌并从被暂停的事件继续结算', () => {
  const state = match()
  state.players.p1.hand.push({ id: 'scope', definitionId: 'yuepunk-3' })
  state.players.p1.deck = [{ id: 'own-top', definitionId: 'classic-01' }]
  state.players.p2.deck = [{ id: 'enemy-top', definitionId: 'classic-02' }]
  const viewing = act(state, catalog, { type: 'PLAY_CARD', cardId: 'scope' })
  const action = chooseAiAction(viewing.state, catalog)!
  expect(action).toMatchObject({ type: 'CHOOSE_OPTION' })
  const next = act(viewing.state, catalog, action)
  expect(next.ok).toBe(true)
  expect(next.state.pendingChoice).toBeUndefined()
  expect(next.state.history.filter(record => record.type === 'DRAW').slice(-2).map(record => record.playerId)).toEqual(['p2', 'p1'])
})

it('两名 AI 可以从起手一路完成正式对局', () => {
  const mixed = { units: ['yuepunk-xinran', 'classic-js', 'yuepunk-hongwu'],
    cards: [...Array.from({ length: 10 }, (_, n) => 'yuepunk-' + (n + 1)), ...sampleDeck.cards.slice(0, 10)] }
  let state = createOpeningMatch(catalog, { p1: decks.p1, p2: mixed }, 1905)
  const seats = new Set<string>()
  for (let step = 0; step < 250 && state.phase !== 'ended'; step++) {
    seats.add(decisionOwner(state))
    const action = chooseAiAction(state, catalog)!
    expect(action).toBeDefined()
    const next = act(state, catalog, action)
    if (!next.ok) throw new Error(next.error)
    state = next.state
  }
  expect(seats.size).toBe(2)
  expect(state.phase).toBe('ended')
  expect(state.history.some(record => record.type === 'ATTACK')).toBe(true)
  expect(state.history.some(record => record.type === 'PLAY_CARD')).toBe(true)
}, 20_000)

function unseenSetup(source: string) {
  const definition = { ...catalog.cards[source], id: 'test-unseen-setup', name: '新牌' }
  const testCatalog = { ...catalog, cards: { ...catalog.cards, [definition.id]: definition } }
  const state = match()
  const [unit, ...bench] = state.players.p1.units
  for (const other of [...bench, ...state.players.p2.units]) Object.assign(other, { status: 'DORMANT', sleep: 3, currentHealth: 0 })
  Object.assign(unit, { status: 'ALIVE', currentHealth: 4, baseAttack: 3 })
  state.players.p1.energy = 2
  state.players.p1.hand = [{ id: 'setup', definitionId: definition.id }]
  const deck = { ...sampleDeck, cards: [definition.id, ...sampleDeck.cards.slice(1)] }
  const setup = { type: 'PLAY_CARD', cardId: 'setup', targetId: unit.id } as const
  const attack = { type: 'ATTACK', unitId: unit.id } as const
  return { state, testCatalog, deck, setup, attack }
}

it.each(['knights-2', 'avalon-15'])('陌生构筑，无经验时先强化再攻击，换牌序也不影响选择 %s', source => {
  const { state, testCatalog, deck, setup, attack } = unseenSetup(source)
  for (const deep of [false, true]) {
    expect(chooseAiAction(state, testCatalog, baselinePolicy, deep, { deck })).toEqual(setup)
    const result = act(state, testCatalog, setup)
    expect(chooseAiAction(result.state, testCatalog, baselinePolicy, deep, { deck })).toEqual(attack)
    state.players.p1.deck.reverse()
    state.players.p2.hand.reverse()
  }
  state.players.p2.health = 3
  expect(chooseAiAction(state, testCatalog, baselinePolicy, true, { deck })).toEqual(attack)
})

it('复盘保留确定的顺序收益，即使整场输掉，未执行的建议不入库', () => {
  const { state, testCatalog, deck, setup } = unseenSetup('avalon-15')
  const experience = createAiExperience()
  const game = experience.start(deck)
  const action = chooseAiAction(state, testCatalog, baselinePolicy, true, game.search(state, 'p1'))
  expect(action).toEqual(setup)
  expect(experience.snapshot().profiles).toHaveLength(0)
  game.played(state, 'p1', action, act(state, testCatalog, action).state)
  game.finish(0)
  const saved = createAiExperience(experience.snapshot()).snapshot()
  const review = saved.profiles[0][1].features.find(([name]) => name.startsWith('ctx:order:'))
  expect(review?.[1].points).toBeGreaterThan(.5)
  const other = experience.start(sampleDeck)
  chooseAiAction(state, testCatalog, baselinePolicy, true, other.search(state, 'p1'))
  other.finish(1)
  expect(experience.snapshot([sampleDeck]).profiles[0][1].features).toHaveLength(0)
})


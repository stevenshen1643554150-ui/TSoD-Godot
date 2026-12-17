import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { environmentReviewOf, evolutionOpponents, evolvedSamples, recordEnvironmentReviews, recordEvolution, removeEnvironmentDeck } from '../data/evolutionArchive'
import { deckErrors, type DeckList } from './deck'
import { healingGrowthSupport } from './deckSynergy'
import { coreChangeLimit, deckFingerprint, evolveDeck, evolutionBudget, minimumCoreChangePercent, missingCoreCards, type CoreFocus, type EvolutionFocus } from './deckEvolution'
import type { SimResult } from './simulateMatch'

const target = 'constellations-1'
const focus = { kind: 'card', id: target } as const
function measure(a: DeckList, b: DeckList): SimResult {
  const p1 = new Set(a.cards), p2 = new Set(b.cards)
  return { finished: true, winner: p1.has(target) ? 'p1' : p2.has(target) ? 'p2' : null,
    used: { p1, p2 }, drawn: { p1, p2 } }
}

it('保留种子、合法的核心构筑和换牌对照，并用独立种子交换先后手验证', () => {
  const calls: { a: DeckList; b: DeckList; seed: number; track: boolean }[] = []
  const progress: number[] = []
  const result = evolveDeck(battleCatalog, [sampleDeck], focus, 32, 48, (a, b, seed, track) => {
    expect(deckErrors(battleCatalog, a)).toEqual([])
    expect(deckErrors(battleCatalog, b)).toEqual([])
    calls.push({ a, b, seed, track })
    return measure(a, b)
  }, count => progress.push(count))
  expect(calls).toHaveLength(evolutionBudget(48))
  expect(progress.at(-1)).toBe(calls.length)
  expect(new Set(calls.slice(0, 18).map(call => call.seed)).size).toBe(3)
  const holdout = calls.slice(18)
  expect(holdout.every(call => !calls.slice(0, 18).some(early => call.seed === early.seed))).toBe(true)
  for (let i = 0; i < holdout.length; i += 4) {
    const [first, controlFirst, second, controlSecond] = holdout.slice(i, i + 4)
    expect(new Set([first.seed, controlFirst.seed, second.seed, controlSecond.seed]).size).toBe(1)
    expect(first).toMatchObject({ a: result.deck, b: sampleDeck, track: true })
    expect(second).toMatchObject({ a: sampleDeck, b: result.deck, track: true })
    expect(controlFirst.a).toEqual(result.control)
    expect(controlSecond.b).toEqual(result.control)
  }
  expect(result.deck.cards).toContain(target)
  expect(result.control.cards).not.toContain(target)
  expect(result.pointDifference).toBe(.5)
  expect(result.observed).toEqual({ included: 14, drawn: 14, used: 14, wins: 14, usedWins: 14 })
  expect(result.admitted).toBe(true)
  expect(result).toEqual(evolveDeck(battleCatalog, [sampleDeck], focus, 32, 48, measure, () => {}))

  const archive = recordEvolution({ studies: {}, environment: {} }, result)
  expect(evolvedSamples(archive, [sampleDeck], id => id)).toHaveLength(1)
  expect(evolvedSamples(archive, [result.deck], id => id)).toHaveLength(0)
  const unqualified = recordEvolution(archive, { ...result, admitted: false, verification: { games: 0, capped: 14, wins: 0, draws: 0 } })
  expect(evolvedSamples(unqualified, [sampleDeck], id => id)[0].cards).toEqual(result.deck.cards)
})

it('更多预算会增加构筑迭代轮数，并保留独立验证的预算', () => {
  const result = evolveDeck(battleCatalog, [sampleDeck], focus, 32, 480, measure, () => {})
  expect(result.generations).toBeGreaterThan(3)
  expect(result.attempted).toBe(evolutionBudget(480))
  expect(result.verification.games).toBeGreaterThan(50)
})

it('环境池移除同一构筑的所有登记记录，保留历次验证结果', () => {
  const winner = evolveDeck(battleCatalog, [sampleDeck], focus, 32, 48, measure, () => {})
  const anotherStudy: typeof winner = { ...winner, focus: { kind: 'core', units: [], cards: [target], changePercent: 0 },
    deck: { ...winner.deck, cards: [...winner.deck.cards].reverse() } }
  const archive = recordEvolution(recordEvolution({ studies: {}, environment: {} }, winner), anotherStudy)
  expect(evolvedSamples(archive, [sampleDeck], id => id)).toHaveLength(1)
  const next = removeEnvironmentDeck(archive, winner.deck)
  expect(next.environment).toEqual({})
  expect(next.studies).toEqual(archive.studies)
  expect(Object.keys(next.studies)).toHaveLength(2)
  expect(evolvedSamples(recordEvolution(next, winner), [sampleDeck], id => id)).toHaveLength(1)
})

it('示例对手被禁用后使用合法标准样本，环境对手也排除禁用牌', () => {
  const winner = evolveDeck(battleCatalog, [sampleDeck], focus, 32, 48, measure, () => {})
  const archive = recordEvolution({ studies: {}, environment: {} }, winner)
  const examples = [{ ...winner.deck, name: '示例一' }]
  expect(sampleDeck.cards).not.toContain(target)
  expect(evolutionOpponents(battleCatalog, examples, sampleDeck, archive, [], id => id))
    .toEqual({ base: examples, environment: [], reviewDecks: [] })
  expect(evolutionOpponents(battleCatalog, examples, sampleDeck, archive, [target], id => id))
    .toEqual({ base: [{ ...sampleDeck, name: '标准样本' }], environment: [], reviewDecks: [] })
})

it('复测不达标的套牌转入候补，新套牌入池，候补再次达标时可以回归', () => {
  const winner = evolveDeck(battleCatalog, [sampleDeck], focus, 32, 48, measure, () => {})
  const archive = recordEvolution({ studies: {}, environment: {} }, winner)
  const replacement = { ...winner, deck: { ...winner.deck, units: [...winner.deck.units].reverse() },
    verification: { games: 16, wins: 8, draws: 0, capped: 0 } }
  const score = { games: 16, wins: 7, draws: 0, capped: 0 }
  const demoted = recordEnvironmentReviews(archive, [{ deck: winner.deck, score }], 1)
  expect(evolvedSamples(demoted, [sampleDeck], id => id)).toEqual([])
  const next = recordEvolution(demoted, replacement)
  const poolFor = (current: typeof next) => evolutionOpponents(battleCatalog, [], sampleDeck, current, [], id => id)
  expect(poolFor(next).environment.map(deckFingerprint)).toEqual([deckFingerprint(replacement.deck)])
  expect(poolFor(next).reviewDecks.map(deckFingerprint)).toEqual([replacement.deck, winner.deck].map(deckFingerprint))
  const incomplete = recordEnvironmentReviews(next, [{ deck: winner.deck, score: { games: 8, wins: 8, draws: 0, capped: 8 } }], 2)
  expect(environmentReviewOf(incomplete, winner.deck)).toEqual({ attemptedAt: 2, score })
  expect(evolvedSamples(incomplete, [sampleDeck], id => id)).toHaveLength(1)
  const restored = recordEnvironmentReviews(incomplete, [{ deck: winner.deck, score: { ...score, wins: 8 } }], 3)
  expect(evolvedSamples(restored, [sampleDeck], id => id)).toHaveLength(2)
})

it('固定指定站位，对照只交换站位，未完成局不会加入环境池', () => {
  const [left, , right] = sampleDeck.units
  const formation: EvolutionFocus = { kind: 'lineup', lanes: [left, null, right] }
  const result = evolveDeck(battleCatalog, [sampleDeck], formation, 8, 72, (a, b) =>
    ({ ...measure(a, b), finished: false }), () => {})
  expect(result.deck.units).toEqual([left, expect.any(String), right])
  expect(result.control.units).toEqual([right, result.deck.units[1], left])
  expect(result.control.cards).toEqual(result.deck.cards)
  expect(result.attempted).toBe(72)
  expect(result.verification.games).toBe(0)
  expect(result.paired).toBe(0)
  expect(result.admitted).toBe(false)
  expect(deckFingerprint({ ...sampleDeck, cards: [...sampleDeck.cards].reverse() })).toBe(deckFingerprint(sampleDeck))
  expect(() => evolveDeck(battleCatalog, [sampleDeck], { kind: 'lineup', lanes: [left, null, left] }, 8, 48, measure, () => {}))
    .toThrow('不同')
})

it('核心替换同时计算随从和游戏牌份数，向下取整', () => {
  const core: CoreFocus = { kind: 'core', units: ['u1', 'u2'], cards: ['c1', 'c1', 'c2'], changePercent: 39 }
  expect(coreChangeLimit(core)).toBe(1)
  expect(missingCoreCards(core, { units: ['u2', 'u1', 'u3'], cards: ['c1', 'c2'] })).toEqual(['c1'])
  expect(missingCoreCards(core, { units: ['u2', 'u3', 'u4'], cards: ['c2'] })).toEqual(['u1', 'c1', 'c1'])
})

it('核心构筑允许换掉预算内的核心，胜率达标就停止，并输出实际同局使用的组合', () => {
  const core: CoreFocus = { kind: 'core', units: sampleDeck.units, cards: sampleDeck.cards, changePercent: 5 }
  const budget = 480
  let attempted = 0
  const result = evolveDeck(battleCatalog, [sampleDeck], core, 32, budget, (a, b, _, track) => {
    expect(deckErrors(battleCatalog, a)).toEqual([])
    expect(deckErrors(battleCatalog, b)).toEqual([])
    const aEdits = missingCoreCards(core, a).length, bEdits = missingCoreCards(core, b).length
    if (track) expect(Math.max(aEdits, bEdits)).toBeLessThanOrEqual(coreChangeLimit(core))
    const observed = { p1: new Set([...a.units, ...a.cards]), p2: new Set([...b.units, ...b.cards]) }
    return { finished: true, winner: aEdits > bEdits ? 'p1' : bEdits > aEdits ? 'p2' : null, used: observed, drawn: observed }
  }, progress => { attempted = progress })
  expect(missingCoreCards(core, result.deck)).toHaveLength(1)
  expect(result.verification.wins).toBe(result.verification.games)
  expect(result.admitted).toBe(true)
  expect(result.attempted).toBe(attempted)
  expect(attempted).toBeLessThan(budget)
  expect(result.combos?.[0]).toMatchObject({ games: result.verification.games, wins: result.verification.wins })
})

it('零调整保留每张核心，未达胜率则继续验证直到预算不足', () => {
  const core: CoreFocus = { kind: 'core', units: sampleDeck.units.slice(0, 1), cards: [target, target], changePercent: 0 }
  const result = evolveDeck(battleCatalog, [sampleDeck], core, 45, 400, (a, b) => ({ ...measure(a, b), winner: null }), () => {})
  expect(missingCoreCards(core, result.deck)).toEqual([])
  expect(result.admitted).toBe(false)
  expect(result.generations).toBeGreaterThan(5)
  expect(400 - result.attempted).toBeLessThan(60)
  expect(result.attempted).toBeLessThanOrEqual(400)
})

it('米迦勒核心会主动试两张天使的救济和场面伤害，迭代候选保留两种支援', () => {
  const units = ['gods-mijiale', 'gods-lafeier', 'potato-huoyanxingzhe']
  const core: CoreFocus = { kind: 'core', units, cards: [], changePercent: 0 }
  const relief = 'gods-1'
  expect(healingGrowthSupport(battleCatalog.cards[relief]).healing).toBeGreaterThan(
    healingGrowthSupport(battleCatalog.cards['classic-10']).healing)
  expect(healingGrowthSupport(battleCatalog.cards['yuepunk-8']).healing).toBe(0)
  const candidateCount = new Set<DeckList>()
  const result = evolveDeck(battleCatalog, [sampleDeck], core, 32, 120, (a, b) => {
    const candidate = a === sampleDeck ? b : a
    if (candidate.units.every(id => units.includes(id)) && candidate.cards.includes(relief)) candidateCount.add(candidate)
    const candidates = [a, b].map(deck => deck.cards.filter(id => id === relief).length)
    const seen = { p1: new Set(a.cards), p2: new Set(b.cards) }
    return { finished: true, winner: candidates[0] > candidates[1] ? 'p1' : candidates[1] > candidates[0] ? 'p2' : null,
      used: seen, drawn: seen }
  }, () => {})
  expect(candidateCount.size).toBeGreaterThan(1)
  expect(result.deck.cards.filter(id => id === relief)).toHaveLength(2)
  expect(result.deck.cards.filter(id => healingGrowthSupport(battleCatalog.cards[id]).healing > 0).length).toBeGreaterThanOrEqual(3)
  expect(result.deck.cards.filter(id => healingGrowthSupport(battleCatalog.cards[id]).field > 0).length).toBeGreaterThanOrEqual(2)
  expect(deckErrors(battleCatalog, result.deck)).toEqual([])
})

it('只选择一张游戏牌也能补齐合法套牌并开始验证', () => {
  const core: CoreFocus = { kind: 'core', units: [], cards: [target], changePercent: 0 }
  const result = evolveDeck(battleCatalog, [sampleDeck], core, 45, 48, measure, () => {})
  expect(deckErrors(battleCatalog, result.deck)).toEqual([])
  expect(result.deck.cards).toContain(target)
  expect(result.verification.games).toBeGreaterThan(0)
})

it('超过 20 张的核心游戏牌清单会搜索不同子集，实战候选仍然合法', () => {
  const cards = [...new Map(Object.values(battleCatalog.cards).filter(card => !card.derivedOnly)
    .map(card => [card.name, card.id])).values()].slice(0, 24)
  const selection: CoreFocus = { kind: 'core', units: sampleDeck.units.slice(0, 1), cards, changePercent: 0 }
  expect(minimumCoreChangePercent(selection)).toBe(16)
  expect(() => evolveDeck(battleCatalog, [sampleDeck], selection, 72, 48, measure, () => {})).toThrow('缩减到 20 张')
  const core = { ...selection, changePercent: minimumCoreChangePercent(selection) }
  const subsets = new Set<string>()
  const result = evolveDeck(battleCatalog, [sampleDeck], core, 72, 48, (a, b, _, track) => {
    expect(deckErrors(battleCatalog, a)).toEqual([])
    expect(deckErrors(battleCatalog, b)).toEqual([])
    for (const deck of [a, b]) {
      if (missingCoreCards(core, deck).length === 4) subsets.add([...deck.cards].sort().join('/'))
    }
    const candidate = a === sampleDeck ? b : a
    if (track) expect(missingCoreCards(core, candidate)).toHaveLength(4)
    return measure(a, b)
  }, () => {})
  expect(subsets.size).toBeGreaterThan(1)
  expect(missingCoreCards(core, result.deck)).toHaveLength(4)
})

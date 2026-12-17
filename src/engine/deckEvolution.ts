import { deckErrors, type DeckList } from './deck'
import type { AiExperienceSnapshot } from './aiExperience'
import { growsWhenHealed, healingGrowthSupport } from './deckSynergy'
import type { MatchScore } from './experiments'
import type { Catalog, Effect, Trigger } from './model'
import { nextRandomState } from './setup'
import type { SimResult } from './simulateMatch'

export type CoreFocus = { kind: 'core'; units: readonly string[]; cards: readonly string[]; changePercent: number }
export type EvolutionFocus = { kind: 'card' | 'unit'; id: string } |
  { kind: 'lineup'; lanes: readonly (string | null)[] } | CoreFocus
export type EvolutionResult = {
  focus: EvolutionFocus; deck: DeckList; control: DeckList; verification: MatchScore; comparison: MatchScore
  paired: number; pointDifference: number; attempted: number; generations: number; admitted: boolean; seed: number
  observed: { included: number; drawn: number; used: number; wins: number; usedWins: number }
  combos?: { cards: [string, string]; games: number; wins: number }[]
  training?: { games: number; controlGames: number }
  experience?: AiExperienceSnapshot
}

export function evolutionKey(focus: EvolutionFocus) {
  if (focus.kind === 'core') return 'core:' + JSON.stringify([[...focus.units].sort(), [...focus.cards].sort(), focus.changePercent])
  return focus.kind === 'lineup' ? 'lineup:' + focus.lanes.join('/') : focus.kind + ':' + focus.id
}

export function missingCoreCards(core: CoreFocus, deck: DeckList) {
  const missing = (required: readonly string[], have: readonly string[]) => {
    const counts = new Map<string, number>()
    for (const id of have) counts.set(id, (counts.get(id) ?? 0) + 1)
    return required.filter(id => {
      const left = counts.get(id) ?? 0
      counts.set(id, left - 1)
      return left <= 0
    })
  }
  return [...missing(core.units, deck.units), ...missing(core.cards, deck.cards)]
}

export const coreChangeLimit = (focus: CoreFocus) => Math.floor((focus.units.length + focus.cards.length) * focus.changePercent / 100)
const gameCardSlots = 20
export const excessCoreCards = (focus: CoreFocus) => Math.max(0, focus.cards.length - gameCardSlots)
export const minimumCoreChangePercent = (focus: CoreFocus) => excessCoreCards(focus)
  ? Math.ceil(100 * excessCoreCards(focus) / (focus.units.length + focus.cards.length)) : 0

export const deckFingerprint = (deck: DeckList) => JSON.stringify([deck.units, [...deck.cards].sort()])
const normalizedGames = (games: number) => Number.isFinite(games) ? Math.max(48, Math.min(2000, Math.floor(games))) : 96
function planEvolution(games: number) {
  const budget = normalizedGames(games)
  const pairs = Math.max(1, Math.min(6, Math.floor(budget / 36)))
  const gamesPerGeneration = pairs * 6
  const generations = Math.max(3, Math.floor(budget * .45 / gamesPerGeneration))
  const search = generations * gamesPerGeneration
  const total = search + Math.floor((budget - search) / 4) * 4
  return { pairs, generations, total }
}
export const evolutionBudget = (games: number, focus?: EvolutionFocus) => focus?.kind === 'core' ? normalizedGames(games) : planEvolution(games).total

const themes = [
  /伤害|攻击|反伤|damage|attack/i, /治疗|恢复.*生命|heal/i, /骰|dice|roll/i, /密文|cipher/i,
  /影像|耐久|image/i, /休眠|唤醒|阵亡|坚韧|sleep|wake|death|destroyUnit/i,
  /换位|swap/i, /弃牌|弃置|discard/i, /抽牌|抽.*张|牌堆|draw/i, /能量|负担|energy|burden/i,
  /幻影|衍生|phantom|derived/i, /入场|召唤|enter|summon/i, /印记|mark/i,
]

function tags(description: string, effects: readonly Effect[], triggers: readonly Trigger[]) {
  const text = description + ' ' + JSON.stringify(effects) + ' ' + JSON.stringify(triggers)
  return themes.flatMap((theme, index) => theme.test(text) ? [index] : [])
}

const blankScore = (): MatchScore => ({ games: 0, wins: 0, draws: 0, capped: 0 })
function addResult(score: MatchScore, game: SimResult, side: 'p1' | 'p2') {
  if (!game.finished) { score.capped++; return }
  score.games++
  if (game.winner === side) score.wins++
  if (!game.winner) score.draws++
}
const points = (score: MatchScore) => score.games ? (score.wins + .5 * score.draws) / score.games : -1
export type EvolutionMatchStage = 'search' | 'training' | 'verification'
type Match = (a: DeckList, b: DeckList, seed: number, track: boolean, stage: EvolutionMatchStage, candidate: 'p1' | 'p2') => SimResult
type Preparation = { games: number; reset: () => void; snapshot: (deck: DeckList) => AiExperienceSnapshot | undefined }

export function evolveDeck(catalog: Catalog, pool: readonly DeckList[], focus: EvolutionFocus, seed: number, games: number,
  play: Match, tick: (progress: number, total: number) => void, previous?: DeckList, bannedCards?: readonly string[]): EvolutionResult {
  return finishDeckEvolution(deckEvolutionSteps(catalog, pool, focus, seed, games, play, previous, bannedCards), tick)
}

type EvolutionSteps = Generator<{ progress: number; total: number; phase?: EvolutionMatchStage }, EvolutionResult, void>

export function finishDeckEvolution(steps: EvolutionSteps, tick: (progress: number, total: number) => void): EvolutionResult {
  for (let step = steps.next(); ; step = steps.next()) {
    if (step.done) return step.value
    tick(step.value.progress, step.value.total)
  }
}

export function* deckEvolutionSteps(catalog: Catalog, pool: readonly DeckList[], focus: EvolutionFocus, seed: number, games: number,
  play: Match, previous?: DeckList, bannedCards?: readonly string[], preparation?: Preparation): EvolutionSteps {
  const core = focus.kind === 'core' ? focus : undefined
  const { pairs, generations } = planEvolution(games)
  const total = evolutionBudget(games, focus)
  const banned = new Set(bannedCards)
  const cards = Object.values(catalog.cards).filter(card => !card.derivedOnly && !banned.has(card.id))
  const units = Object.values(catalog.units).filter(unit => !unit.derivedOnly && !banned.has(unit.id))
  const locked = focus.kind === 'lineup' ? focus.lanes : [null, null, null]
  const reserved = locked.filter((id): id is string => !!id)
  const focusUnit = focus.kind === 'unit' ? units.find(unit => unit.id === focus.id) : undefined
  const focusCard = focus.kind === 'card' ? cards.find(card => card.id === focus.id) : undefined
  const fixedNames = reserved.map(id => units.find(unit => unit.id === id)?.name)
  if ((focus.kind === 'unit' && !focusUnit) || (focus.kind === 'card' && !focusCard) ||
      (focus.kind === 'lineup' && (locked.length !== 3 || reserved.length < 2 || fixedNames.includes(undefined) ||
        new Set(fixedNames).size !== fixedNames.length))) throw Error('请选择已实装的牌，或在阵容中指定至少两名不同的随从。')
  if (core) {
    const names = core.units.map(id => units.find(unit => unit.id === id)?.name)
    const cardNames = core.cards.map(id => cards.find(card => card.id === id)?.name)
    if (!names.length && !cardNames.length || names.length > 3 || names.includes(undefined) ||
      new Set(names).size !== names.length || cardNames.includes(undefined) ||
      cardNames.some(name => cardNames.filter(other => other === name).length > 2) ||
      !Number.isFinite(core.changePercent) || core.changePercent < 0 || core.changePercent > 100) {
      throw Error('请选择合法核心。随从最多三名，同名游戏牌最多两张，调整比例为 0–100%。')
    }
    if (coreChangeLimit(core) < excessCoreCards(core)) throw Error('允许替换的核心牌不足以将候选套牌缩减到 20 张游戏牌。')
  }
  const acceptsCore = (deck: DeckList) => !core || missingCoreCards(core, deck).length <= coreChangeLimit(core)

  let random = seed >>> 0
  const next = () => (random = nextRandomState(random))
  const roll = () => next() / 0x100000000
  const pick = <T,>(items: readonly T[]) => items[Math.floor(roll() * items.length)]
  const unitTags = new Map(units.map(unit => [unit.id, tags(unit.description ?? '',
    [...(unit.skills.active?.effects ?? []), ...(unit.marks?.onLimit ?? [])], unit.skills.passive ?? [])]))
  const cardTags = new Map(cards.map(card => [card.id, tags(card.description,
    [...card.effects, ...(card.active?.effects ?? []), ...(card.onDraw ?? []), ...(card.onViewed ?? [])], card.triggers)]))
  const healingCore = !!core?.units.some(id => growsWhenHealed(catalog.units[id]))
  const support = new Map(healingCore ? cards.map(card => [card.id, healingGrowthSupport(card)] as const) : [])
  const grows = (lineup: readonly string[]) => healingCore && lineup.some(id => growsWhenHealed(catalog.units[id]))
  const supportCount = (ids: readonly string[], role: 'healing' | 'field') =>
    ids.filter(id => (support.get(id)?.[role] ?? 0) > 0).length
  const interest = [...(focusCard ? cardTags.get(focusCard.id)! : []),
    ...[...reserved, ...(focusUnit ? [focusUnit.id] : []), ...(core?.units ?? [])].flatMap(id => unitTags.get(id)!),
    ...(core?.cards ?? []).flatMap(id => cardTags.get(id)!)]
  const affinity = (traits: readonly number[], reference: readonly number[]) =>
    traits.reduce((total, trait) => total + Number(reference.includes(trait)), 0) / (1 + traits.length * .35)
  function weighted<T>(options: readonly T[], weight: (candidate: T) => number): T {
    if (!options.length) throw Error('已实装牌不足以生成合法构筑或替代对照。')
    const weights = options.map(weight)
    let value = roll() * weights.reduce((sum, item) => sum + item, 0)
    return options.find((_, index) => (value -= weights[index]) < 0) ?? options[options.length - 1]
  }
  const unitOptions = (ids: readonly (string | null)[], index = -1) => units.filter(unit =>
    ids.every((id, slot) => !id || slot === index || catalog.units[id].name !== unit.name))
  const cardOptions = (ids: readonly string[], excluded?: string) => {
    const counts = new Map<string, number>()
    for (const id of ids) {
      const name = catalog.cards[id].name
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    return cards.filter(card => card.name !== excluded && (counts.get(card.name) ?? 0) < 2)
  }
  const themesFor = (lineup: string[]) => [...interest, ...lineup.flatMap(id => unitTags.get(id)!)]
  function cardWeight(id: string, reference: readonly number[], growing: boolean) {
    const roles = growing ? support.get(id) : undefined
    return 1 + 4 * affinity(cardTags.get(id)!, reference) + (roles ? roles.healing * 3 + roles.field * 2 : 0)
  }
  function fresh(copyCount: number): DeckList {
    const lineup = [...locked]
    if (focusUnit) lineup[Math.floor(roll() * 3)] = focusUnit.id
    for (const id of core?.units ?? []) lineup[pick(lineup.flatMap((value, index) => value ? [] : [index]))] = id
    for (let index = 0; index < lineup.length; index++) {
      lineup[index] ??= weighted(unitOptions(lineup), unit => 1 + 4 * affinity(unitTags.get(unit.id)!, interest)).id
    }
    const result = focusCard ? Array<string>(copyCount).fill(focusCard.id) : [...(core?.cards ?? [])]
    if (result.length > gameCardSlots) {
      result.sort()
      while (result.length > gameCardSlots) result.splice(Math.floor(roll() * result.length), 1)
    }
    const units = lineup as string[]
    const reference = themesFor(units)
    const growing = grows(units)
    if (growing) {
      const targets = { healing: 0, field: 0 }
      for (const role of ['healing', 'healing', 'field', 'field', 'healing', 'healing', 'field'] as const) {
        if (result.length >= gameCardSlots) break
        if (supportCount(result, role) >= ++targets[role]) continue
        const options = cardOptions(result).filter(card => support.get(card.id)![role] > 0)
        options.sort((a, b) => support.get(b.id)![role] - support.get(a.id)![role])
        if (options[0]) result.push(options[0].id)
      }
    }
    while (result.length < gameCardSlots) {
      result.push(weighted(cardOptions(result), card => cardWeight(card.id, reference, growing)).id)
    }
    return { units, cards: result }
  }
  let minimumHealing = 0
  let minimumField = 0
  function supportsStrategy(deck: DeckList) {
    return !grows(deck.units) ||
      supportCount(deck.cards, 'healing') >= minimumHealing && supportCount(deck.cards, 'field') >= minimumField
  }
  function mutate(base: DeckList, edits: number): DeckList {
    const lineup = [...base.units]
    const positions = lineup.map((_, index) => index).filter(index => !locked[index])
    if (positions.length >= 2 && roll() < .5) {
      const a = pick(positions), b = pick(positions.filter(index => index !== a))
      ;[lineup[a], lineup[b]] = [lineup[b], lineup[a]]
    } else {
      const replaceable = positions.filter(index => lineup[index] !== focusUnit?.id)
      if (replaceable.length) {
        const index = pick(replaceable)
        const candidate = weighted(unitOptions(lineup, index), unit => 1 + 4 * affinity(unitTags.get(unit.id)!, interest)).id
        const next = lineup.map((id, slot) => slot === index ? candidate : id)
        const revised = { units: next, cards: base.cards }
        if (acceptsCore(revised) && supportsStrategy(revised)) lineup[index] = candidate
      }
    }
    const changed = [...base.cards]
    const reference = themesFor(lineup)
    const growing = grows(lineup)
    const slots = changed.map((_, index) => index)
    for (let count = 0; count < edits; count++) {
      const eligible = slots.filter(index => changed[index] !== focusCard?.id ||
        changed.filter(id => id === focusCard.id).length > 1)
      const index = pick(eligible)
      slots.splice(slots.indexOf(index), 1)
      const candidate = weighted(cardOptions(changed.filter((_, i) => i !== index)), card =>
        cardWeight(card.id, reference, growing)).id
      const next = changed.map((id, slot) => slot === index ? candidate : id)
      const revised = { units: lineup, cards: next }
      if (acceptsCore(revised) && supportsStrategy(revised)) changed[index] = candidate
    }
    return { units: lineup, cards: changed }
  }
  function controlOf(deck: DeckList): DeckList {
    const lineup = [...deck.units]
    const comparison = [...deck.cards]
    if (core) {
      const cardIndex = comparison.findIndex(id => core.cards.includes(id))
      const unitIndex = lineup.findIndex(id => core.units.includes(id))
      if (cardIndex >= 0 || unitIndex < 0) {
        const index = Math.max(0, cardIndex)
        const original = catalog.cards[comparison[index]]
        const alternate = cardOptions(comparison.filter((_, slot) => slot !== index), original.name)
          .sort((a, b) => Number(b.type === original.type) - Number(a.type === original.type) ||
            affinity(cardTags.get(b.id)!, interest) - affinity(cardTags.get(a.id)!, interest))[0]
        if (alternate) comparison[index] = alternate.id
      } else {
        const alternate = unitOptions(lineup).sort((a, b) => affinity(unitTags.get(b.id)!, interest) - affinity(unitTags.get(a.id)!, interest))[0]
        if (alternate) lineup[unitIndex] = alternate.id
      }
    } else if (focus.kind === 'lineup') {
      const a = locked.findIndex(Boolean), b = locked.findIndex((id, index) => !!id && index !== a)
      ;[lineup[a], lineup[b]] = [lineup[b], lineup[a]]
    } else if (focusUnit) {
      const index = lineup.indexOf(focusUnit.id)
      lineup[index] = [...unitOptions(lineup)].sort((a, b) =>
        affinity(unitTags.get(b.id)!, interest) - affinity(unitTags.get(a.id)!, interest) ||
        Math.abs(a.baseAttack - focusUnit.baseAttack) - Math.abs(b.baseAttack - focusUnit.baseAttack) ||
        Math.abs(a.baseMaxHealth - focusUnit.baseMaxHealth) - Math.abs(b.baseMaxHealth - focusUnit.baseMaxHealth))[0]?.id ?? lineup[index]
    } else if (focusCard) {
      for (const [index, id] of comparison.entries()) {
        if (catalog.cards[id].name !== focusCard.name) continue
        const options = cardOptions(comparison.filter((_, position) => position !== index), focusCard.name)
        const sorted = options.sort((a, b) => 3 * (Number(b.type === focusCard.type) - Number(a.type === focusCard.type)) +
          affinity(cardTags.get(b.id)!, interest) - affinity(cardTags.get(a.id)!, interest))
        if (!sorted.length) throw Error('没有合法的换牌对照。')
        comparison[index] = sorted[0].id
      }
    }
    return { units: lineup, cards: comparison }
  }

  let progress = 0
  function* run(a: DeckList, b: DeckList, seed: number, track: boolean, phase: EvolutionMatchStage, seat: 'p1' | 'p2') {
    const outcome = play(a, b, seed, track, phase, seat)
    yield { progress: ++progress, total, ...(preparation && { phase }) }
    return outcome
  }
  const opening = pick(pool)
  const guided = healingCore ? fresh(2) : undefined
  if (guided && core && gameCardSlots - core.cards.length >= 7) {
    minimumHealing = Math.min(3, supportCount(guided.cards, 'healing'))
    minimumField = Math.min(2, supportCount(guided.cards, 'field'))
  }
  const hasFocus = (deck: DeckList) => (!focusCard || deck.cards.includes(focusCard.id)) &&
    (!focusUnit || deck.units.includes(focusUnit.id)) && locked.every((id, index) => !id || deck.units[index] === id) &&
    acceptsCore(deck) && supportsStrategy(deck)
  const reusable = previous && ![...previous.units, ...previous.cards].some(id => banned.has(id)) &&
    !deckErrors(catalog, previous).length && hasFocus(previous) ? previous : undefined
  const representatives = pool.filter(hasFocus)
  let candidates = [reusable ?? (representatives.length ? pick(representatives) : fresh(1)), guided ?? fresh(2), fresh(1)]
  let best = candidates[0]
  let searched = 0
  const fitness = (score: MatchScore) => core && score.games ? score.wins / score.games : points(score)
  function* search() {
    const generation = searched++
    const schedule = Array.from({ length: pairs }, (_, index) => ({
      opponent: generation === 0 && index === 0 ? opening : pick(pool), seed: next(),
    }))
    const ranked: { deck: DeckList; score: MatchScore }[] = []
    for (const deck of candidates) {
      const score = blankScore()
      for (const fixture of schedule) {
        addResult(score, yield* run(deck, fixture.opponent, fixture.seed, false, 'search', 'p1'), 'p1')
        addResult(score, yield* run(fixture.opponent, deck, fixture.seed, false, 'search', 'p2'), 'p2')
      }
      ranked.push({ deck, score })
    }
    ranked.sort((a, b) => fitness(b.score) - fitness(a.score) || b.score.games - a.score.games || points(b.score) - points(a.score))
    best = ranked[0].deck
    if (core || searched < generations) {
      candidates = [best, mutate(best, 2 + generation % 5),
        core && excessCoreCards(core) ? fresh(1) : mutate(ranked[1].deck, 4 + generation % 5)]
    }
  }

  function* verify(validationCount: number): EvolutionSteps {
    const control = controlOf(best)
    const verification = blankScore(), comparison = blankScore()
    const training = { games: 0, controlGames: 0 }
    const rivals = pool.filter(deck => deckFingerprint(deck) !== deckFingerprint(best) && deckFingerprint(deck) !== deckFingerprint(control))
    const opponents = preparation ? rivals : pool
    if (preparation) {
      preparation.reset()
      if (!opponents.length) throw Error('需要至少一套与候选和对照阵容不同的已训练对手。')
      const start = next() % opponents.length
      for (let pair = 0; pair < preparation.games / 2; pair++) {
        const opponent = opponents[(start + pair) % opponents.length]
        const seed = next()
        const first = yield* run(best, opponent, seed, false, 'training', 'p1')
        const firstControl = yield* run(control, opponent, seed, false, 'training', 'p1')
        const second = yield* run(opponent, best, seed, false, 'training', 'p2')
        const secondControl = yield* run(opponent, control, seed, false, 'training', 'p2')
        training.games += Number(first.finished) + Number(second.finished)
        training.controlGames += Number(firstControl.finished) + Number(secondControl.finished)
      }
    }
    const observed = { included: 0, drawn: 0, used: 0, wins: 0, usedWins: 0 }
    const combos = new Map<string, NonNullable<EvolutionResult['combos']>[number]>()
    let paired = 0, difference = 0
    const keys = focus.kind === 'core' ? [...new Set([...focus.units, ...focus.cards])].filter(id => best.units.includes(id) || best.cards.includes(id))
      : focus.kind === 'lineup' ? reserved : [focus.id]
    const start = Math.floor(roll() * opponents.length)
    for (let index = 0; index < validationCount; index++) {
      const opponent = opponents[(start + index) % opponents.length]
      const seed = next()
      for (const side of ['p1', 'p2'] as const) {
        const compete = (deck: DeckList, track: boolean) => side === 'p1' ?
          run(deck, opponent, seed, track, 'verification', side) : run(opponent, deck, seed, track, 'verification', side)
        const tested = yield* compete(best, true)
        const alternate = yield* compete(control, false)
        addResult(verification, tested, side)
        addResult(comparison, alternate, side)
        if (tested.finished) {
          const used = keys.length > 0 && keys.every(id => tested.used[side].has(id))
          observed.included++
          if (focusCard && tested.drawn[side].has(focusCard.id)) observed.drawn++
          if (used) observed.used++
          if (tested.winner === side) { observed.wins++; if (used) observed.usedWins++ }
          if (core) {
            const played = [...new Set([...best.units, ...best.cards])].filter(id => tested.used[side].has(id)).sort()
            for (let a = 0; a < played.length; a++) for (let b = a + 1; b < played.length; b++) {
              const id = played[a] + '/' + played[b]
              const pair = combos.get(id) ?? { cards: [played[a], played[b]] as [string, string], games: 0, wins: 0 }
              pair.games++
              if (tested.winner === side) pair.wins++
              combos.set(id, pair)
            }
          }
        }
        if (tested.finished && alternate.finished) {
          paired++
          const value = (game: SimResult) => game.winner === side ? 1 : game.winner ? 0 : .5
          difference += value(tested) - value(alternate)
        }
      }
    }
    const verifiedRate = core ? verification.wins / verification.games : points(verification)
    const experience = preparation?.snapshot(best)
    const trained = !preparation || (training.games >= preparation.games && !!experience)
    const admitted = trained && verification.games >= Math.max(12, validationCount * 2 * .75) && verifiedRate >= .5
    return { focus, deck: best, control, verification, comparison, paired, pointDifference: paired ? difference / paired : 0,
      observed, attempted: progress, generations: searched, seed, admitted, ...(preparation && { training }),
      ...(admitted && experience && { experience }),
      ...(core && { combos: [...combos.values()].filter(pair => pair.games >= 3)
        .sort((a, b) => (b.wins + 3) / (b.games + 6) - (a.wins + 3) / (a.games + 6) || b.games - a.games).slice(0, 6) }) }
  }

  if (!core) {
    for (let index = 0; index < generations; index++) yield* search()
    return yield* verify(Math.floor((total - progress) / 4))
  }
  const verificationPairs = Math.max(6, Math.min(30, Math.floor(total / 24)))
  const roundCost = pairs * 6
  const preparationCost = 2 * (preparation?.games ?? 0)
  if (total < roundCost + preparationCost + 24) throw Error('对局预算不足以完成一次训练和独立验证。')
  let strongest: EvolutionResult | undefined
  while (total - progress >= roundCost + preparationCost + 24) {
    const available = total - progress - preparationCost
    const pairs = Math.min(verificationPairs, Math.floor((available - roundCost) / 4))
    const rounds = Math.min(3, Math.floor((available - pairs * 4) / roundCost))
    for (let index = 0; index < rounds; index++) yield* search()
    const checked = yield* verify(pairs)
    if (checked.admitted) return checked
    const strength = (result: EvolutionResult) => (result.verification.wins + 2) / (result.verification.games + 4)
    if (!strongest || checked.verification.games && (!strongest.verification.games || strength(checked) > strength(strongest))) strongest = checked
  }
  return { ...strongest!, attempted: progress, generations: searched }
}

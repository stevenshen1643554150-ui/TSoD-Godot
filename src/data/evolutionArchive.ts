import { deckErrors, type DeckList } from '../engine/deck'
import { deckFingerprint, evolutionKey, type EvolutionFocus, type EvolutionResult } from '../engine/deckEvolution'
import { minimumEnvironmentReviewGames, type EnvironmentReview, type MatchScore } from '../engine/experiments'
import type { Catalog } from '../engine/model'

export type EvolutionArchive = {
  studies: Record<string, EvolutionResult>
  environment: Record<string, EvolutionResult>
  reviews?: Record<string, { attemptedAt: number; score?: MatchScore }>
}
const key = 'dimension-summon.evolution.v1'
const empty = (): EvolutionArchive => ({ studies: {}, environment: {} })
const strength = (score: MatchScore) => score.games ? (score.wins + .5 * score.draws) / score.games : -1

export function environmentReviewOf(archive: EvolutionArchive, deck: DeckList) {
  return archive.reviews?.[deckFingerprint(deck)]
}

function belowEnvironmentStandard(archive: EvolutionArchive, deck: DeckList) {
  const score = environmentReviewOf(archive, deck)?.score
  return !!score && score.wins / score.games < .5
}

export function recordEnvironmentReviews(archive: EvolutionArchive, reviews: readonly EnvironmentReview[], attemptedAt: number): EvolutionArchive {
  const updated = { ...archive.reviews }
  for (const { deck, score } of reviews) {
    const fingerprint = deckFingerprint(deck)
    updated[fingerprint] = { ...updated[fingerprint], attemptedAt, ...(score.games >= minimumEnvironmentReviewGames && { score }) }
  }
  return { ...archive, reviews: updated }
}

export function loadEvolution(catalog: Catalog): EvolutionArchive {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<EvolutionArchive> | null
    const legal = (records?: Record<string, EvolutionResult>) => Object.fromEntries(Object.entries(records ?? {}).filter(([, result]) => {
      try { return !!result.verification && !!result.observed && !deckErrors(catalog, result.deck).length && !deckErrors(catalog, result.control).length }
      catch { return false }
    }))
    return { studies: legal(saved?.studies), environment: legal(saved?.environment), reviews: saved?.reviews }
  } catch { return empty() }
}

export function saveEvolution(archive: EvolutionArchive) {
  localStorage.setItem(key, JSON.stringify(archive))
}

export function recordEvolution(archive: EvolutionArchive, study: EvolutionResult): EvolutionArchive {
  const id = evolutionKey(study.focus)
  const previous = archive.environment[id]
  const earlier = archive.studies[id]
  let environment = archive.environment
  if (study.admitted && (!previous || (study.experience && !previous.experience) || belowEnvironmentStandard(archive, previous.deck) ||
      strength(study.verification) >= strength(environmentReviewOf(archive, previous.deck)?.score ?? previous.verification))) {
    environment = { ...environment, [id]: study }
    if (previous && belowEnvironmentStandard(archive, previous.deck)) {
      const fingerprint = deckFingerprint(previous.deck)
      if (!Object.values(environment).some(entry => deckFingerprint(entry.deck) === fingerprint)) {
        environment['reserve:' + fingerprint] = previous
      }
    }
  }
  const { experience: _experience, ...summary } = study
  return {
    ...archive,
    studies: earlier?.observed.included && !study.observed.included ? archive.studies : { ...archive.studies, [id]: summary },
    environment,
  }
}

export function removeEnvironmentDeck(archive: EvolutionArchive, deck: DeckList): EvolutionArchive {
  const fingerprint = deckFingerprint(deck)
  const reviews = { ...archive.reviews }
  delete reviews[fingerprint]
  return { ...archive, reviews,
    environment: Object.fromEntries(Object.entries(archive.environment).filter(([, study]) => deckFingerprint(study.deck) !== fingerprint)) }
}

export function evolutionTitle(focus: EvolutionFocus, name: (id: string) => string) {
  if (focus.kind === 'core') return [...new Set([...focus.units, ...focus.cards])].map(name).join(' · ')
  return focus.kind === 'lineup' ? focus.lanes.map(id => id ? name(id) : '任意').join(' · ') : name(focus.id)
}

export function evolvedSamples(archive: EvolutionArchive, base: readonly DeckList[], name: (id: string) => string,
  eligible: (deck: DeckList) => boolean = () => true) {
  const existing = new Set(base.map(deckFingerprint))
  return environmentStudies(archive, deck => eligible(deck) && !existing.has(deckFingerprint(deck)))
    .map(study => ({ ...study.deck, name: 'AI · ' + evolutionTitle(study.focus, name), sampleSource: 'AI 环境池' as const }))
}

export function rankedEnvironment(archive: EvolutionArchive): EvolutionResult[] {
  const score = (study: EvolutionResult) => environmentReviewOf(archive, study.deck)?.score ?? study.verification
  return Object.values(archive.environment).sort((a, b) => strength(score(b)) - strength(score(a)) ||
    score(b).games - score(a).games)
}

function environmentStudies(archive: EvolutionArchive, eligible: (deck: DeckList) => boolean): EvolutionResult[] {
  const hashes = new Set<string>(), formations = new Map<string, number>()
  return rankedEnvironment(archive).filter(study => {
    const hash = deckFingerprint(study.deck)
    const lineup = [...study.deck.units].sort().join('/')
    const copies = formations.get(lineup) ?? 0
    if (hashes.size >= 24 || hashes.has(hash) || copies >= 2 || !eligible(study.deck) || belowEnvironmentStandard(archive, study.deck)) return false
    hashes.add(hash)
    formations.set(lineup, copies + 1)
    return true
  })
}

export function evolutionOpponents(catalog: Catalog, examples: readonly (DeckList & { name: string; invalidCode?: true })[],
  fallback: DeckList, archive: EvolutionArchive, bannedCards: readonly string[], name: (id: string) => string,
  trained: (deck: DeckList) => boolean = () => true) {
  const banned = new Set(bannedCards)
  const eligible = (deck: DeckList) => trained(deck) && ![...deck.units, ...deck.cards].some(id => banned.has(id)) && !deckErrors(catalog, deck).length
  const base = examples.filter(deck => !deck.invalidCode && eligible(deck))
  if (!base.length && eligible(fallback)) base.push({ ...fallback, name: '标准样本' })
  const environment = evolvedSamples(archive, base, name, eligible)
  const examplesByDeck = new Set(base.map(deckFingerprint))
  const active = new Set(environment.map(deckFingerprint))
  const rivals = new Set([...examplesByDeck, ...active])
  const activeDue: DeckList[] = []
  const reserveDue: DeckList[] = []
  const seen = new Set<string>()
  const oldestFirst = rankedEnvironment(archive).sort((a, b) =>
    (environmentReviewOf(archive, a.deck)?.attemptedAt ?? 0) - (environmentReviewOf(archive, b.deck)?.attemptedAt ?? 0))
  for (const { deck } of oldestFirst) {
    const fingerprint = deckFingerprint(deck)
    if (seen.has(fingerprint) || examplesByDeck.has(fingerprint) || !eligible(deck) ||
        rivals.size <= Number(rivals.has(fingerprint))) continue
    seen.add(fingerprint)
    if (active.has(fingerprint)) activeDue.push(deck)
    else reserveDue.push(deck)
  }
  const reviewDecks = activeDue.length && reserveDue.length ? [activeDue[0], reserveDue[0]] : [...activeDue, ...reserveDue].slice(0, 2)
  return { base, environment, reviewDecks }
}

import type { DeckList } from './deck'
import type { PlayerId } from './events'
import { other, type Action, type GameState } from './model'
import type { LiveAiSearch } from './aiTurnSearch'
import { ownerOfUnit, sameSide } from './teamBattle'

export const trainingTiers = ['heavy', 'medium', 'light'] as const
export type TrainingTier = typeof trainingTiers[number]
export type TrainingCounts = Record<TrainingTier, number>
export const defaultTrainingLimits: TrainingCounts = { heavy: 8, medium: 12, light: 20 }
export const defaultTrainingDepths: TrainingCounts = { heavy: 0, medium: 4, light: 4 }
export const maxTrainingDepth = 12
export const validTrainingDepth = (tier: TrainingTier, value: number) => Number.isInteger(value) &&
  value >= (tier === 'heavy' ? 0 : 1) && value <= maxTrainingDepth
export function trainingDepthLimit(tier: TrainingTier, depths?: TrainingCounts) {
  const depth = depths?.[tier]
  return depth !== undefined && validTrainingDepth(tier, depth) ? depth : defaultTrainingDepths[tier]
}
export function estimatedTrainingWork(limits: TrainingCounts, counts?: TrainingCounts, depths?: TrainingCounts) {
  return trainingTiers.reduce((sum, tier) => sum +
    Math.max(0, limits[tier] - (counts?.[tier] ?? 0)) * (trainingDepthLimit(tier, depths) || 7) ** 2, 0)
}
export const trainingWeights: TrainingCounts = { heavy: 3, medium: 2, light: 1 }
export const maxAiTrainingGoal = 512
export const validTrainingLimit = (value: number) => Number.isInteger(value) && value >= 0 && value <= maxAiTrainingGoal
export const totalTraining = (counts: TrainingCounts) => trainingTiers.reduce((sum, tier) => sum + counts[tier], 0)
export const trainingRemaining = (limits: TrainingCounts, counts?: TrainingCounts) =>
  trainingTiers.reduce((sum, tier) => sum + Math.max(0, limits[tier] - (counts?.[tier] ?? 0)), 0)

export function nextTrainingDeck<Entry extends { limits: TrainingCounts; counts: TrainingCounts; lastPlayed: number; order: number }>(
  entries: readonly Entry[], priority?: Entry,
) {
  const ready = entries.flatMap(entry => {
    const tier = trainingTiers.findIndex(item => entry.counts[item] < entry.limits[item])
    return tier < 0 ? [] : [{ entry, tier }]
  })
  return ready.find(item => item.entry === priority) ?? ready.sort((a, b) => a.tier - b.tier ||
    a.entry.counts[trainingTiers[a.tier]] - b.entry.counts[trainingTiers[b.tier]] ||
    a.entry.lastPlayed - b.entry.lastPlayed || a.entry.order - b.entry.order)[0]
}

type Outcomes = { games: number; points: number; bonusGames?: number; bonusPoints?: number }
const weightedGames = (result?: Outcomes) => (result?.games ?? 0) + (result?.bonusGames ?? 0)
const weightedPoints = (result?: Outcomes) => (result?.points ?? 0) + (result?.bonusPoints ?? 0)
function addOutcome(result: Outcomes, points: number, bonus: number) {
  result.games++
  result.points += points
  if (bonus) {
    result.bonusGames = (result.bonusGames ?? 0) + bonus
    result.bonusPoints = (result.bonusPoints ?? 0) + points * bonus
  }
}
export type AiForecast = { attempts: number; games: number; wins: number; trainingGames: number }
type Profile = Outcomes & {
  trainingGames: number; liveGames?: number; trainingWinGames?: number; trainingWins?: number; forecast?: AiForecast
  trainingByTier?: TrainingCounts
  features: Map<string, Outcomes>
}
export type AiExperienceSnapshot = {
  version: 1
  profiles: [string, Omit<Profile, 'features' | 'trainingGames'> & { trainingGames?: number; features: [string, Outcomes][] }][]
}
export const validationGameWork = 4
export const forecastGamesForGoal = (goal: number) => goal >= 256 ? 64 : goal >= 128 ? 32 : 16
export const aiExperienceDeckLimit = 500
export type AiSearchContext = { deck?: DeckList; preference?: (action: Action, settled?: GameState, simulatedFrom?: GameState) => number; ignoreDiscoveredTactics?: boolean;
  liveSearch?: LiveAiSearch; trainingDepth?: number
  reviewOrder?: (setup: Action, attack: Action, gain: number) => void }
export const aiDeckSignature = (deck: DeckList) => JSON.stringify([deck.units, [...deck.cards].sort()])

function features(state: GameState, seat: PlayerId, action: Action, recent: readonly string[]) {
  const player = state.players[seat]
  const choice = action.type === 'CHOOSE_OPTION' ? state.pendingChoice?.options.find(option => option.id === action.optionId) : undefined
  const played = action.type === 'PLAY_CARD' || action.type === 'PASS_CARD' ? player.hand.find(card => card.id === action.cardId)?.definitionId
    : 'unitId' in action ? player.units.find(unit => unit.id === action.unitId)?.definitionId
      : action.type === 'ACTIVE_IMAGE' ? player.image?.card.definitionId
        : choice?.kind === 'card' ? choice.card.definitionId : undefined
  const key = played && action.type + ':' + played
  const target = action.type === 'PLAY_CARD' && action.targetId && player.units.find(unit => unit.id === action.targetId)
  return key ? { key, played, labels: [key, ...(target ? [key + '→' + target.definitionId] : []),
    ...recent.slice(-2).map(previous => previous + '>' + key)] } : undefined
}

function settlementLabels(before: GameState, after: GameState, seat: PlayerId,
  action: Action, entry: NonNullable<ReturnType<typeof features>>, previousAction?: Action['type']) {
  const player = before.players[seat]
  const next = after.players[seat]
  const enemy = before.players[other(seat)]
  const labels = new Set<string>()
  const gains = [
    (next.cardDamageBonus ?? 0) > (player.cardDamageBonus ?? 0) ? 'damage-growth' : '',
    (next.avalonPendingExtraTurns ?? 0) + (next.pendingExtraTurns ?? 0) + (next.extraTurns ?? 0) >
      (player.avalonPendingExtraTurns ?? 0) + (player.pendingExtraTurns ?? 0) + (player.extraTurns ?? 0) ? 'extra-turn' : '',
    player.health <= 12 && next.health - player.health >= 3 ? 'heal-under-pressure' : '',
    action.type === 'PLAY_CARD' && next.hand.some(card => card.definitionId === entry.played &&
      !player.hand.some(previous => previous.id === card.id)) ? 'replenish' : '',
  ].filter(Boolean)
  const prefix = 'ctx:' + entry.key
  const record = (outcome: string, transferable = true) => {
    labels.add(prefix + ':' + outcome)
    if (transferable) labels.add('shared:' + action.type + ':' + outcome)
  }
  for (const gain of gains) record(gain)
  // Reusable action outcomes. No card name, seat, hand identity or deck ID
  // enters these labels. Each profile contributes relative to its own win rate.
  if (!before.teamBattle && before.turn === after.turn && !before.pendingChoice && after.phase !== 'ended') {
    const them = after.players[other(seat)]
    const race = enemy.health <= 12 ? 'finish' : player.health <= 12 ? 'risk' :
      player.deck.length <= 3 ? 'short' : 'field'
    const live = (p: typeof player) => p.units.filter(unit => unit.status === 'ALIVE' && unit.currentHealth > 0).length
    const trade = live(next) - live(player) + live(enemy) - live(them)
    const result = enemy.health > them.health ? (trade < 0 ? 'sacrifice' : 'pressure')
      : trade > 0 ? 'board' : next.energy > player.energy ? 'accelerate'
        : next.hand.length > player.hand.length ? 'refill' : next.health > player.health ? 'sustain' : undefined
    if (result) {
      labels.add('shared:plan:' + race + ':' + action.type + ':' + result)
      if (previousAction && before.active === seat) {
        labels.add('shared:chain:' + previousAction + '>' + action.type + ':' + result)
      }
    }
  }
  const order = player.cardsUsedThisTurn ? 'later' : 'first'
  for (const event of after.history.slice(before.history.length)) {
    const hit = event.damageOutcome
    if (event.playerId !== seat || !hit || hit.reflected || hit.lifeLost <= 0 ||
        action.type === 'PLAY_CARD' && action.targetId && hit.targetId !== action.targetId) continue
    const hero = before.teamBattle ? Object.values(before.players).find(player => player.id === hit.targetId)
      : hit.targetId === enemy.id ? enemy : undefined
    const unitOwner = before.teamBattle ? ownerOfUnit(before, hit.targetId)
      : enemy.units.some(unit => unit.id === hit.targetId) ? enemy : undefined
    const target = hero && !sameSide(before, seat, hero.id) ? 'enemy-player'
      : unitOwner && !sameSide(before, seat, unitOwner.id) ? 'enemy-unit' : 'ally'
    const outcome = hit.kill?.exact ? 'exact' : hit.kill ? 'kill' : 'survives'
    const result = target + ':' + outcome
    record(result, false)
    if (action.type === 'PLAY_CARD') record(order + ':' + result + (gains.length ? ':' + gains.join('+') : ''), gains.length > 0)
  }
  return labels
}

const isContextLabel = (label: string) => label.startsWith('ctx:')
const isSharedLabel = (label: string) => label.startsWith('shared:')
type SharedOutcome = { sample: number; lift: number }

function sharedContribution(profile: Profile | undefined, label: string): SharedOutcome {
  const result = profile?.features.get(label)
  const games = weightedGames(result)
  if (!games || !profile?.games) return { sample: 0, lift: 0 }
  const sample = Math.min(40, games)
  return { sample, lift: sample * (weightedPoints(result) / games - weightedPoints(profile) / weightedGames(profile)) }
}

export function createAiExperience(initial?: unknown, prior?: unknown, restoreBatch = false) {
  const profiles = new Map<string, Profile>()
  const inherited = new Map<string, Profile>()
  let sharedCache: Map<string, SharedOutcome> | undefined
  function sharedOutcomes() {
    if (sharedCache) return sharedCache
    const shared = new Map<string, SharedOutcome>()
    for (const pool of [profiles, inherited]) for (const profile of pool.values()) {
      for (const label of profile.features.keys()) {
        if (!isSharedLabel(label)) continue
        const observed = sharedContribution(profile, label)
        const total = shared.get(label) ?? { sample: 0, lift: 0 }
        total.sample += observed.sample
        total.lift += observed.lift
        shared.set(label, total)
      }
    }
    return sharedCache = shared
  }
  const empty = (): Profile => ({ games: 0, points: 0, trainingGames: 0, features: new Map() })
  const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
  const outcomes = ({ games, points, bonusGames, bonusPoints }: Outcomes): Outcomes => ({ games, points,
    ...(count(bonusGames) && bonusGames <= games * 2 && typeof bonusPoints === 'number' && Number.isFinite(bonusPoints) &&
      bonusPoints >= 0 && bonusPoints <= bonusGames && { bonusGames, bonusPoints }),
  })
  function load(value: unknown, destination = profiles) {
    const snapshot = value as AiExperienceSnapshot | undefined
    if (snapshot?.version !== 1 || !Array.isArray(snapshot.profiles)) return
    sharedCache = undefined
    const valid = (row?: Outcomes) => !!row && count(row.games) &&
      Number.isFinite(row.points) && row.points >= 0 && row.points <= row.games
    for (const pair of snapshot.profiles.slice(-aiExperienceDeckLimit)) {
      if (!Array.isArray(pair)) continue
      const [id, row] = pair
      if (typeof id !== 'string' || id.length > 2000 || !valid(row) || !Array.isArray(row.features)) continue
      const features = new Map<string, Outcomes>()
      for (const feature of row.features.slice(0, restoreBatch ? 512 : 192)) {
        if (!Array.isArray(feature)) continue
        const [name, result] = feature
        if (typeof name === 'string' && name.length <= 160 && valid(result) && result.games <= row.games) {
          features.set(name, outcomes(result))
        }
      }
      const trainingGames = row.trainingGames ?? row.games
      const byTier = row.trainingByTier
      const forecast = row.forecast
      destination.set(id, { ...outcomes(row), features,
        ...(row.liveGames !== undefined && Number.isSafeInteger(row.liveGames) && row.liveGames >= 0 &&
          row.liveGames <= row.games && { liveGames: row.liveGames }),
        trainingGames: count(trainingGames) ? Math.min(trainingGames, row.games) : 0,
        ...(byTier && trainingTiers.every(tier => validTrainingLimit(byTier[tier])) &&
          totalTraining(byTier) <= Math.min(trainingGames, row.games) && { trainingByTier: { ...byTier } }),
        ...(count(row.trainingWinGames) && row.trainingWinGames <= trainingGames && count(row.trainingWins) &&
          row.trainingWins <= row.trainingWinGames && { trainingWinGames: row.trainingWinGames, trainingWins: row.trainingWins }),
        ...(forecast && count(forecast.attempts) && forecast.attempts <= forecastGamesForGoal(maxAiTrainingGoal) &&
          count(forecast.games) && forecast.games <= forecast.attempts && count(forecast.wins) && forecast.wins <= forecast.games &&
          count(forecast.trainingGames) && { forecast }) })
    }
    while (destination.size > aiExperienceDeckLimit) destination.delete(destination.keys().next().value!)
  }
  load(initial)
  load(prior, inherited)
  return {
    load: (value: unknown) => load(value),
    forget(deck: DeckList) {
      const deleted = profiles.delete(aiDeckSignature(deck))
      if (deleted) sharedCache = undefined
      return deleted
    },
    trainingGames: (deck: DeckList) => profiles.get(aiDeckSignature(deck))?.trainingGames ?? 0,
    hasTrainingSamples(deck: DeckList, minimum: number) {
      const profile = profiles.get(aiDeckSignature(deck))
      return !!profile?.features.size && profile.trainingGames >= minimum
    },
    trainingByTier: (deck: DeckList): TrainingCounts => ({ heavy: 0, medium: 0, light: 0,
      ...profiles.get(aiDeckSignature(deck))?.trainingByTier }),
    hasTrainedPolicy(deck: DeckList, limits: TrainingCounts) {
      const profile = profiles.get(aiDeckSignature(deck))
      return !!profile?.features.size && (trainingRemaining(limits, profile.trainingByTier) === 0 ||
        profile.trainingGames - totalTraining(profile.trainingByTier ?? { heavy: 0, medium: 0, light: 0 }) >= Math.min(32, totalTraining(limits)))
    },
    forecast: (deck: DeckList) => profiles.get(aiDeckSignature(deck))?.forecast,
    recordForecast(deck: DeckList, forecast: AiForecast) {
      const id = aiDeckSignature(deck)
      const profile = profiles.get(id) ?? empty()
      profile.forecast = forecast
      profiles.delete(id)
      profiles.set(id, profile)
      if (profiles.size > aiExperienceDeckLimit) {
        profiles.delete(profiles.keys().next().value!)
        sharedCache = undefined
      }
    },
    snapshot(allowed?: readonly DeckList[]): AiExperienceSnapshot {
      const signatures = allowed && new Set(allowed.map(aiDeckSignature))
      const entries: AiExperienceSnapshot['profiles'] = [...profiles].filter(([id]) => !signatures || signatures.has(id))
        .map(([id, { features, ...row }]) => [id, { ...row,
          features: (() => {
            const ranked = [...features].filter(([label]) => label.length <= 160).reverse()
              .sort((a, b) => weightedGames(b[1]) - weightedGames(a[1]))
            const priority = [...ranked.filter(([label]) => isSharedLabel(label)).slice(0, 36),
              ...ranked.filter(([label]) => isContextLabel(label)).slice(0, 64)]
            const reserved = new Set(priority)
            return [...priority, ...ranked.filter(entry => !reserved.has(entry))].slice(0, 192)
          })() }])
      const encoder = new TextEncoder()
      let budget = 1_299_900
      const stored = new Map<string, AiExperienceSnapshot['profiles'][number][1]>()
      for (const [id, row] of entries.reverse()) {
        const header = { ...row, features: [] }
        const bytes = encoder.encode(JSON.stringify([id, header])).length + 1
        if (bytes > budget) continue
        budget -= bytes
        stored.set(id, header)
      }
      for (const [index, [id, row]] of entries.entries()) {
        const header = stored.get(id)
        if (!header) continue
        let allowance = Math.floor(budget / (entries.length - index))
        for (const feature of row.features) {
          const bytes = encoder.encode(JSON.stringify(feature)).length + 1
          if (bytes > allowance) break
          header.features.push(feature)
          allowance -= bytes
          budget -= bytes
        }
      }
      return { version: 1, profiles: [...stored].reverse() }
    },
    batchSnapshot(): AiExperienceSnapshot {
      return { version: 1, profiles: [...profiles].map(([id, { features, ...row }]) => [id, { ...row, features: [...features] }]) }
    },
    start(deck: DeckList, training: boolean | TrainingTier = false) {
      const signature = aiDeckSignature(deck)
      const seen = new Set<string>()
      const contexts = new Set<string>()
      const recent: string[] = []
      let previous: { turn: number; type: Action['type'] } | undefined
      // Only commit a comparison if its action was actually played. Never attach a
      // hypothetical continuation to the match history or train from a hint request.
      const orders = new Map<string, [string, number]>()
      const reviews = new Map<string, number>()
      let completed = false
      return {
        search(state: GameState, seat: PlayerId): AiSearchContext {
          const profile = profiles.get(signature)
          const starting = inherited.get(signature)
          const shared = sharedOutcomes()
          orders.clear()
          return { deck, reviewOrder: (setup, attack, gain) => {
            const first = features(state, seat, setup, recent)
            const second = features(state, seat, attack, recent)
            if (!first || !second) return
            const key = 'ctx:order:' + first.key + '>' + second.key
            for (const [action, sign] of [[setup, 1], [attack, -1]] as const) {
              const id = JSON.stringify(action)
              if (gain > Math.abs(orders.get(id)?.[1] ?? 0)) orders.set(id, [key, sign * gain])
            }
          }, preference: (action, settled, simulatedFrom) => {
            if (!profile && !starting && (!settled || !shared.size)) return 0
            const base = (weightedPoints(profile) + weightedPoints(starting) + 4) /
              (weightedGames(profile) + weightedGames(starting) + 8)
            const entry = features(state, seat, action, recent)
            if (!entry) return 0
            const context = settled ? [...settlementLabels(simulatedFrom ?? state, settled, seat, action, entry, previous?.turn === state.turn ? previous.type : undefined)] : []
            const sharedBias = context.filter(isSharedLabel).reduce((sum, label) => {
              const prior = shared.get(label)
              if (!prior) return sum
              const local = sharedContribution(profile, label)
              const original = sharedContribution(starting, label)
              const general = label.startsWith('shared:plan:') || label.startsWith('shared:chain:')
              return sum + (general ? 4 : 1) * (prior.lift - local.lift - original.lift) /
                (20 + Math.max(0, prior.sample - local.sample - original.sample))
            }, 0)
            const specific = [...entry.labels, ...context.filter(label => !isSharedLabel(label))].reduce((sum, label) => {
              const entry = profile?.features.get(label)
              const previous = starting?.features.get(label)
              const games = weightedGames(entry) + weightedGames(previous)
              const points = weightedPoints(entry) + weightedPoints(previous)
              return sum + 5 * (points - base * games) / (games + 10)
            }, 0)
            const order = orders.get(JSON.stringify(action))
            const sample = order && profile?.features.get(order[0])
            const bias = order && sample ? Math.sign(order[1]) * (2 * sample.points - sample.games) / (sample.games + 4) : 0
            return Math.max(-2, Math.min(2, specific + bias + Math.max(-1, Math.min(1, sharedBias))))
          } }
        },
        played(state: GameState, seat: PlayerId, action: Action, settled?: GameState) {
          const review = orders.get(JSON.stringify(action))
          if (review && reviews.size < 32) reviews.set(review[0], Math.abs(review[1]))
          orders.clear()
          const entry = features(state, seat, action, recent)
          if (!entry) return
          for (const label of entry.labels) if (seen.size < 256) seen.add(label)
          if (settled) for (const label of settlementLabels(state, settled, seat, action, entry, previous?.turn === state.turn ? previous.type : undefined)) {
            if (contexts.size < 128) contexts.add(label)
          }
          previous = { turn: state.turn, type: action.type }
          recent.push(entry.key)
          if (recent.length > 2) recent.shift()
        },
        finish(points: number, liveGame?: 'count' | 'same-game') {
          if (completed) return
          completed = true
          sharedCache = undefined
          const profile = profiles.get(signature) ?? empty()
          profiles.delete(signature)
          profiles.set(signature, profile)
          if (profiles.size > aiExperienceDeckLimit) profiles.delete(profiles.keys().next().value!)
          if (liveGame) profile.liveGames = (profile.liveGames ?? profile.games) + Number(liveGame === 'count')
          if (training) {
            profile.trainingGames++
            profile.trainingWinGames = (profile.trainingWinGames ?? 0) + 1
            profile.trainingWins = (profile.trainingWins ?? 0) + Number(points === 1)
          }
          if (typeof training === 'string') {
            const byTier = profile.trainingByTier ??= { heavy: 0, medium: 0, light: 0 }
            byTier[training]++
          }
          const bonus = typeof training === 'string' ? trainingWeights[training] - 1 : 0
          addOutcome(profile, points, bonus)
          // A lost match can still contain a strictly better ordering. Keep
          // local evidence separate from the win/loss features, once per game.
          for (const [label, gain] of reviews) {
            const entry = profile.features.get(label) ?? { games: 0, points: 0 }
            addOutcome(entry, .5 + Math.min(.5, gain / 4), bonus)
            profile.features.set(label, entry)
          }
          for (const label of [...seen, ...contexts]) {
            const entry = profile.features.get(label) ?? { games: 0, points: 0 }
            profile.features.delete(label)
            addOutcome(entry, points, bonus)
            profile.features.set(label, entry)
            if (profile.features.size > 512) profile.features.delete(profile.features.keys().next().value!)
          }
        },
      }
    },
  }
}

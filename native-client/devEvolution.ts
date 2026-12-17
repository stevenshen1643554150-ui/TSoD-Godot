import { battleCatalog, sampleDeck } from '../src/data/collection'
import { publishedRestrictions } from '../src/data/contentRestrictions'
import { encodeNamedDeck } from '../src/data/deckCode'
import { evolutionOpponents, evolutionTitle, rankedEnvironment, recordEnvironmentReviews, recordEvolution,
  removeEnvironmentDeck, type EvolutionArchive } from '../src/data/evolutionArchive'
import { publishedExampleDecks } from '../src/data/exampleDecks'
import { maxDeckNameLength } from '../src/data/localDecks'
import { aiDeckSignature, createAiExperience } from '../src/engine/aiExperience'
import { baselinePolicy } from '../src/engine/ai'
import { deckFingerprint, evolutionKey, minimumCoreChangePercent, type CoreFocus, type EvolutionResult } from '../src/engine/deckEvolution'
import { evolutionTrainingGames, minimumEvolutionOpponents, minimumEvolutionTrainingBudget,
  type EvolutionProgress, type EvolutionWorkerCommand, type EvolutionWorkerMessage } from '../src/engine/experiments'
import { displayCardName } from '../src/ui/cardLanguage'

type WorkerPort = {
  postMessage: (command: EvolutionWorkerCommand) => void
  terminate: () => void
}
type Stored = { archive?: EvolutionArchive; experience?: unknown }
type Spawn = (receive: (message: EvolutionWorkerMessage) => void, failed: (error: Error) => void) => WorkerPort

export function createDevEvolution(load: () => Stored | undefined, save: (state: Stored) => void, spawn: Spawn) {
  const saved = load()
  let archive = saved?.archive ?? { studies: {}, environment: {} }
  const experience = createAiExperience(saved?.experience)
  let worker: WorkerPort | undefined
  let progress: (EvolutionProgress & { paused?: true }) | undefined
  let newest: EvolutionResult | undefined
  let error: string | undefined
  const name = (id: string) => displayCardName((battleCatalog.units[id] ?? battleCatalog.cards[id])?.name ?? id, id)
  const persist = () => save({ archive, experience: experience.snapshot() })
  const bannedCards = publishedRestrictions.cards
  const stop = () => {
    const active = worker
    worker = undefined
    progress = undefined
    active?.terminate()
  }
  function opponents() {
    const model = createAiExperience()
    for (const study of rankedEnvironment(archive).reverse()) model.load(study.experience)
    model.load({ version: 1, profiles: experience.snapshot().profiles.filter(([, row]) =>
      (row.trainingGames ?? 0) >= evolutionTrainingGames && row.features.length > 0) })
    const { base, environment, reviewDecks } = evolutionOpponents(battleCatalog, publishedExampleDecks, sampleDeck,
      archive, bannedCards, name, deck => model.hasTrainingSamples(deck, evolutionTrainingGames))
    const pool = [...new Map([...base, ...environment].map(deck => [aiDeckSignature(deck), deck])).values()]
    return { pool, reviewDecks, opponentsExperience: model.snapshot([...pool, ...reviewDecks]) }
  }
  function brief(study: EvolutionResult) {
    const title = evolutionTitle(study.focus, name)
    return { title, code: encodeNamedDeck({ ...study.deck, name: title.slice(0, maxDeckNameLength) }), observed: study.observed,
      verification: study.verification, admitted: study.admitted, id: deckFingerprint(study.deck) }
  }
  function receive(message: EvolutionWorkerMessage) {
    if ('error' in message) { error = message.error; stop(); return }
    if ('reviews' in message) {
      archive = recordEnvironmentReviews(archive, message.reviews, Date.now())
      persist()
    } else if ('study' in message) {
      newest = message.study
      archive = recordEvolution(archive, newest)
      stop()
      persist()
    } else progress = message
  }
  function handle(payload: Record<string, unknown>) {
    switch (payload.operation) {
      case 'stop': stop(); break
      case 'pause': worker?.postMessage({ kind: 'pause' }); break
      case 'resume': {
        if (progress) delete progress.paused
        worker?.postMessage({ kind: 'resume' })
        break
      }
      case 'import': {
        if (worker) throw Error('请先停止本轮迭代。')
        const incoming = createAiExperience(payload.snapshot)
        if (!incoming.snapshot().profiles.length) throw Error('文件中没有可读取的网页版 AI 训练经验。')
        experience.load(incoming.snapshot())
        persist()
        break
      }
      case 'remove': {
        if (worker) throw Error('请先停止本轮迭代。')
        const study = rankedEnvironment(archive).find(entry => deckFingerprint(entry.deck) === payload.id)
        if (study) { archive = removeEnvironmentDeck(archive, study.deck); persist() }
        break
      }
      case 'start': {
        if (worker) throw Error('已有构筑迭代正在运行。')
        const ids = (value: unknown, catalogue: Record<string, { name: string; derivedOnly?: boolean }>,
            maximum: number, copies: number): string[] => {
          if (!Array.isArray(value) || value.length > maximum || value.some(id =>
            typeof id !== 'string' || !Object.hasOwn(catalogue, id) || catalogue[id].derivedOnly)) throw Error('核心卡牌无效。')
          const names = value.map(id => catalogue[id].name)
          if (names.some(name => names.filter(other => other === name).length > copies)) throw Error('同名核心牌数量超过限制。')
          return value
        }
        const units = ids(payload.units, battleCatalog.units, 3, 1)
        const cards = ids(payload.cards, battleCatalog.cards, 40, 2)
        if (!units.length && !cards.length) throw Error('请选择核心卡牌。')
        if ([...units, ...cards].some(id => bannedCards.includes(id))) throw Error('核心中包含暂时禁止使用的牌。')
        const focus: CoreFocus = { kind: 'core', units, cards, changePercent: Number(payload.changePercent) }
        if (!Number.isInteger(focus.changePercent) || focus.changePercent < minimumCoreChangePercent(focus) ||
            focus.changePercent > 100) throw Error('允许替换比例不在有效范围内。')
        const games = Number(payload.games)
        if (!Number.isInteger(games) || games < minimumEvolutionTrainingBudget || games > 2000) throw Error('对局预算应为 60–2000。')
        const environment = opponents()
        if (environment.pool.length < minimumEvolutionOpponents)
          throw Error('至少需要两套各完成 12 局本地训练的环境对手。')
        error = undefined
        newest = undefined
        const active = spawn(message => {
          if (worker !== active) return
          try { receive(message) }
          catch (failure) { error = failure instanceof Error ? failure.message : String(failure); stop() }
        }, failure => {
          if (worker === active) { error = failure.message; stop() }
        })
        worker = active
        progress = { stage: 'evolution', progress: 0, total: games }
        active.postMessage({ kind: 'evolve', ...environment, focus, games, bannedCards, seed: 1 + Math.floor(Math.random() * 0x7ffffffe),
          policy: baselinePolicy, previous: (archive.environment[evolutionKey(focus)] ?? archive.studies[evolutionKey(focus)])?.deck })
        break
      }
    }
    const pool = opponents().pool.map(deck => 'name' in deck ? deck.name : '标准样本')
    return { progress, error, pool, newest: newest && brief(newest),
      studies: Object.values(archive.studies).map(brief), environment: rankedEnvironment(archive).map(brief),
      ...(payload.operation === 'catalogue' && {
        units: Object.values(battleCatalog.units).filter(entry => !entry.derivedOnly && !bannedCards.includes(entry.id)).map(({ id }) => ({ id, name: name(id) })),
        cards: Object.values(battleCatalog.cards).filter(entry => !entry.derivedOnly && !bannedCards.includes(entry.id)).map(({ id }) => ({ id, name: name(id) })),
      }) }
  }
  return { handle, stop }
}

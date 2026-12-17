import { t } from "./language"
import { useEffect, useMemo, useRef, useState } from 'react'
import { battleCatalog, collectionEntries, sampleDeck, type CollectionEntry } from '../data/collection'
import { environmentReviewOf, evolutionOpponents, evolutionTitle, rankedEnvironment, removeEnvironmentDeck, type EvolutionArchive } from '../data/evolutionArchive'
import type { SavedDeck } from '../data/localDecks'
import { readAiPolicy } from '../engine/aiPolicy'
import { aiDeckSignature, createAiExperience } from '../engine/aiExperience'
import { coreChangeLimit, deckFingerprint, evolutionKey, excessCoreCards, minimumCoreChangePercent, missingCoreCards, type CoreFocus, type EvolutionResult } from '../engine/deckEvolution'
import type { DeckList } from '../engine/deck'
import { environmentReviewGames, evolutionTrainingGames, minimumEnvironmentReviewGames, minimumEvolutionOpponents,
  minimumEvolutionTrainingBudget } from '../engine/experiments'
import { CardPreview, useCardPreview } from './CardPreview'
import { CollectionBrowser, previewEntry } from './DeckBuilder'
import { Score } from './ExperimentPanel'
import { useGameConfirm } from './GameConfirm'
import type { useEvolutionRun } from './useEvolutionRun'
import { aiTrainingChangedEvent, aiTrainingStorageKey, readAiTraining } from './localAiTraining'

const name = (id: string) => collectionEntries.get(id)?.name ?? id
const percent = (value: number, total: number) => total ? (100 * value / total).toFixed(1) + '%' : '—'
const stageNames = { evolution: '筛选构筑', training: '预训练候选和对照', verification: '独立验证', review: '环境池复测' }

export default function EvolutionLab({ archive, run, examples, onArchive, onBuild, bannedCards = [] }: {
  archive: EvolutionArchive; run: ReturnType<typeof useEvolutionRun>; examples: readonly SavedDeck[]
  onArchive: (archive: EvolutionArchive) => boolean
  onBuild: (deck: DeckList) => void
  bannedCards?: readonly string[]
}) {
  const { core, setCore, games, setGames, progress, message, setMessage, recent, setRecent } = run
  const { confirm } = useGameConfirm()
  const { current: preview, bind } = useCardPreview()
  const resultPanel = useRef<HTMLElement>(null)
  const [training, setTraining] = useState(readAiTraining)
  useEffect(() => {
    const refresh = () => setTraining(readAiTraining())
    const refreshFromOtherTab = (event: StorageEvent) => {
      if (event.key === aiTrainingStorageKey || event.key === null) refresh()
    }
    window.addEventListener(aiTrainingChangedEvent, refresh)
    window.addEventListener('storage', refreshFromOtherTab)
    return () => {
      window.removeEventListener(aiTrainingChangedEvent, refresh)
      window.removeEventListener('storage', refreshFromOtherTab)
    }
  }, [])

  const key = evolutionKey(core)
  const saved = recent ?? archive.studies[key]
  const view = saved?.focus.kind === 'core' ? saved : undefined
  const size = core.cards.length + core.units.length
  const hasBanned = [...core.units, ...core.cards].some(id => bannedCards.includes(id))
  const minimumChange = minimumCoreChangePercent(core)
  const missing = view ? missingCoreCards(core, view.deck) : []
  const { pool, environment, reviewDecks, opponentsExperience } = useMemo(() => {
    const primary = createAiExperience(training)
    const opponentModel = createAiExperience()
    for (const study of rankedEnvironment(archive).reverse()) opponentModel.load(study.experience)
    const trainedProfiles = primary.snapshot().profiles.filter(([, row]) =>
      (row.trainingGames ?? 0) >= evolutionTrainingGames && row.features.length > 0)
    opponentModel.load({ version: 1, profiles: trainedProfiles })
    const trained = (deck: DeckList) => opponentModel.hasTrainingSamples(deck, evolutionTrainingGames)
    const { base, environment, reviewDecks } = evolutionOpponents(battleCatalog, examples, sampleDeck, archive, bannedCards, name, trained)
    const pool = [...new Map([...base, ...environment].map(deck => [aiDeckSignature(deck), deck])).values()]
    return { pool, environment, reviewDecks, opponentsExperience: opponentModel.snapshot([...pool, ...reviewDecks]) }
  }, [examples, archive, bannedCards, training])
  const enoughOpponents = pool.length >= minimumEvolutionOpponents
  const activeEnvironment = new Set(environment.map(deckFingerprint))
  const archivedDecks = new Map<string, EvolutionResult>()
  for (const study of rankedEnvironment(archive)) {
    const fingerprint = deckFingerprint(study.deck)
    if (!archivedDecks.has(fingerprint)) archivedDecks.set(fingerprint, study)
  }

  function updateCore(next: CoreFocus) {
    setMessage('')
    setRecent(undefined)
    setCore({ ...next, changePercent: Math.max(next.changePercent, minimumCoreChangePercent(next)) })
  }

  function addReason(entry: CollectionEntry) {
    if (progress) return '正在验证，停止后可继续编辑。'
    if (bannedCards.includes(entry.id)) return '暂时禁止使用。'
    if (entry.kind === 'unit') {
      if (core.units.some(id => name(id) === entry.name)) return '已经选择同名随从。'
      return core.units.length >= 3 ? '最多选择三名核心随从。' : ''
    }
    return core.cards.filter(id => name(id) === entry.name).length >= 2 ? '同名游戏牌最多选择两张。' : ''
  }

  function add(entry: CollectionEntry) {
    if (addReason(entry)) return
    const zone = entry.kind === 'unit' ? 'units' : 'cards'
    updateCore({ ...core, [zone]: [...core[zone], entry.id] })
  }

  function remove(zone: 'units' | 'cards', id: string) {
    const index = core[zone].indexOf(id)
    updateCore({ ...core, [zone]: core[zone].filter((_, slot) => slot !== index) })
  }

  function cardName(id: string) {
    const entry = collectionEntries.get(id)
    return entry ? <strong className="composition-card-name" tabIndex={0} {...bind(id, previewEntry(entry))}>{entry.name}</strong> : id
  }

  async function removeFromEnvironment(study: EvolutionResult) {
    const accepted = await confirm({ title: '从 AI 环境池移除这套牌？',
      description: '原验证结果会保留。再次验证达标后，这套牌可以重新进入环境池。',
      confirmLabel: '移除套牌' })
    if (!accepted || progress) return
    const saved = onArchive(removeEnvironmentDeck(archive, study.deck))
    setMessage(saved ? '已从 AI 环境池移除套牌。' : '更改已用于当前会话。浏览器未能保存 AI 构筑档案。')
  }

  function start() {
    if (!size || hasBanned || !enoughOpponents || progress) return
    run.start({ kind: 'evolve', games: Math.max(minimumEvolutionTrainingBudget, games), focus: core, policy: readAiPolicy(), bannedCards,
      pool, reviewDecks, opponentsExperience,
      seed: Math.floor(Math.random() * 0x100000000), previous: archive.environment[key]?.deck ?? view?.deck })
  }

  function exportExperience() {
    const snapshot = createAiExperience(training).snapshot()
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'tsod-ai-training-experience.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <section className="experiment-panel" aria-label={t("指定构筑核心")}>
    <p>{t('选择至少一张核心随从或游戏牌。AI 先筛选构筑，再让候选和对照各预训练 {count} 局，最后用独立对局验收。', { count: evolutionTrainingGames })}</p>
    <div className="experiment-controls">
      <label>{t("对局预算")}<input type="number" value={games} min={minimumEvolutionTrainingBudget} max={2000} disabled={!!progress}
        onChange={event => setGames(Number(event.target.value))} /></label>
      <label>{t("允许替换核心（%）")}<input type="number" min={minimumChange} max={100} step={1} value={core.changePercent} disabled={!!progress}
        onChange={event => updateCore({ ...core, changePercent: Math.min(100, Number(event.target.value) || 0) })} /></label>
      {!progress && <button type="button" className="lobby-button accent" disabled={!size || hasBanned || !enoughOpponents} onClick={start}>
        {view ? t("继续验证核心") : t("开始构筑并验证")}
      </button>}
      {view && <button type="button" className="lobby-button quiet" onClick={() => resultPanel.current?.scrollIntoView()}>
        {t("查看验证结果")}
      </button>}
      <button type="button" className="lobby-button quiet" onClick={exportExperience}>{t("导出训练经验")}</button>
    </div>
    <p className="page-note">{t('本次最多调整 {count} 张核心。独立验证胜率达到 50% 即停止。', { count: coreChangeLimit(core) })}
      {!!excessCoreCards(core) && ' ' + t('候选套牌可携带 20 张游戏牌，已为超出的核心预留至少 {percent}% 的调整幅度。', { percent: minimumChange })}
      {!progress && !!reviewDecks.length && ' ' + t('另安排 {decks} 套旧牌复测，共 {games} 局。', { decks: reviewDecks.length, games: reviewDecks.length * environmentReviewGames })}
    </p>
    {hasBanned && <p role="status">{t("请移除暂时禁止使用的核心牌。")}</p>}
    <p>{t('可用的已训练对手 {decks} 套。每套至少需要 {games} 局本地训练经验。', { decks: pool.length, games: evolutionTrainingGames })}</p>
    {!enoughOpponents && <p role="status">{t('请先在套牌战术分析中为至少 {count} 套示例套牌补足训练。', { count: minimumEvolutionOpponents })}</p>}
    {progress && <div className="evolution-progress">
      <p role="status">
        {t(stageNames[progress.stage])}{' '}
        {progress.phase === 'pausing' ? t("正在暂停") : progress.phase === 'paused' ? t('已暂停') : t("进行中")}{' '}
        <progress aria-label={t('{stage}进度', { stage: t(stageNames[progress.stage]) })}
          value={progress.progress} max={progress.total} /> {progress.progress}/{progress.total} {t('局')}
      </p>
      {progress.phase === 'paused' && <button type="button" className="lobby-button accent" onClick={run.resume}>{t("继续验证")}</button>}
      <button type="button" className="lobby-button quiet" onClick={() => { run.stop(); setMessage('已停止迭代。') }}>{t("停止迭代")}</button>
    </div>}
    {message && <p role="status">{t(message)}</p>}
    <details className="evolution-environment">
      <summary>{t('AI 环境池 · {count} 套参战', { count: environment.length })}{archivedDecks.size > environment.length && ' · ' + t('{count} 套候补', { count: archivedDecks.size - environment.length })}</summary>
      <p>{t("迭代使用有训练经验的示例套牌和环境套牌。通过验证的候选会带着自己的经验加入环境池。")}</p>
      <p>{t('每次迭代额外轮流复测最多两套旧牌，每套 {games} 局。至少完成 {min} 局，胜率低于 50% 转入候补，之后仍可复测回归。', { games: environmentReviewGames, min: minimumEnvironmentReviewGames })}</p>
      {!archivedDecks.size && <p>{t("暂无验证达标的套牌。")}</p>}
      {[...archivedDecks].map(([fingerprint, study]) => {
        const review = environmentReviewOf(archive, study.deck)?.score
        const score = review ?? study.verification
        return <details key={fingerprint} className="evolution-environment-deck">
          <summary>{study.deck.units.map(name).join(' · ')} · {review ? t("复测") : t("原验证")} {percent(score.wins, score.games)} · {activeEnvironment.has(fingerprint) ? t("参战") : t("候补")}</summary>
          <p>{t("构筑目标")} {evolutionTitle(study.focus, name)}</p>
          <Score score={score} />
          <p>{study.deck.cards.map(name).join('、')}</p>
          <div className="deck-buttons">
            <button type="button" className="lobby-button" disabled={!!progress} onClick={() => onBuild(study.deck)}>{t("打开套牌构筑")}</button>
            <button type="button" className="lobby-button quiet" disabled={!!progress} onClick={() => { void removeFromEnvironment(study) }}>{t("从环境池移除")}</button>
          </div>
        </details>
      })}
    </details>
    <CollectionBrowser banned={bannedCards} playableOnly add={add} addReason={addReason} addLabel={t("加入核心")}>
      <section className="lobby-panel deck-composition" aria-label={t("构筑核心")} tabIndex={0}>
        <header className="panel-heading"><h2>{t("构筑核心")}</h2></header>
        <h3>{t("随从")} <span>{core.units.length}/3</span></h3>
        <ul className="composition-list">
          {core.units.map(id => <li key={id}>
            {cardName(id)}
            <div className="item-actions"><button type="button" data-click-sound="remove" disabled={!!progress}
              aria-label={t('移除') + name(id)} onClick={() => remove('units', id)}>×</button></div>
          </li>)}
        </ul>
        <h3>{t("游戏牌")} <span>{core.cards.length} {t('张')}</span></h3>
        <ul className="composition-list">
          {[...new Set(core.cards)].map(id => <li key={id}>
            {cardName(id)}
            <div className="item-actions">
              <span>×{core.cards.filter(card => card === id).length}</span>
              <button type="button" data-click-sound="remove" disabled={!!progress}
                aria-label={'移除一张' + name(id)} onClick={() => remove('cards', id)}>−</button>
            </div>
          </li>)}
        </ul>
      </section>
    </CollectionBrowser>
    {preview && <CardPreview preview={preview} catalog />}
    {view && <section ref={resultPanel} className="evolution-result" aria-label={t("迭代结果")}>
      <h3>{t("验证结果")}</h3>
      <p>{t('{generations} 轮筛选 · {games} 局尝试', { generations: view.generations, games: view.attempted })}</p>
      {view.training && <p>{t('预训练已结算 {candidate} 局 · 对照 {control} 局。下方胜率仅统计独立验证。', { candidate: view.training.games, control: view.training.controlGames })}</p>}
      <Score score={view.verification} />
      <p>{t("调整原核心")} {missing.length}/{size} {t('张')}{missing.length > 0 && ' · ' + missing.map(name).join('、')}</p>
      <details><summary>{t("查看获选套牌")}</summary><p>{view.deck.units.map(name).join(' · ')}</p><p>{view.deck.cards.map(name).join('、')}</p></details>
      {!!view.combos?.length && <details open><summary>{t("验证中表现较好的同局组合")}</summary><ul>
        {view.combos.map(pair => <li key={pair.cards.join('/')}>{pair.cards.map(name).join(' ＋ ')} · {t('同局使用 {games} 场 · 胜率 {rate}', { games: pair.games, rate: percent(pair.wins, pair.games) })}</li>)}
      </ul></details>}
      <p>{view.admitted ? t("独立验证达标。") : view.training && view.training.games < evolutionTrainingGames ?
        t("候选未完成足够的预训练局数，可继续构筑搜索。") : t("独立验证未达标，可继续构筑搜索。")}</p>
      <button type="button" className="lobby-button" disabled={!!progress} onClick={() => onBuild(view.deck)}>{t("打开套牌构筑")}</button>
    </section>}
  </section>
}

import { t } from "./language"
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { challengeDifficulties, challengeLabels, challengeLevels, challengePageId, challengePageKinds, challengeScene, clearPuzzleObjective, defaultChallengeScene, deleteChallengeMapPage, isProtectedChallenge, isPuzzle, isPuzzleKind, validateChallenges,
  type Challenge, type ChallengeDifficulty, type ChallengeMapPage, type ChallengeMapView, type MapPosition } from '../data/challenges'
import { emptyContentRestrictions } from '../data/contentRestrictions'
import { battleCatalog, collection, packNames, sampleDeck } from '../data/collection'
import { bundleChallengePrizes, challengePrizes, challengeRewardPacks, type ChallengePrize } from '../data/challengeRewards'
import { isPlayerTitle, playerTitles, type PlayerTitle } from '../data/playerTitles'
import { cosmeticCatalog, cosmeticPrize } from '../data/playerCosmetics'
import { displayChallengeReward } from './displayNames'
import type { SavedDeck } from '../data/localDecks'
import { decodeDeck } from '../data/deckCode'
import type { DeckList } from '../engine/deck'
import { handLimit, handLimitOf, type GameState } from '../engine/model'
import { executeChallengeSceneCommands, splitChallengeCardNames } from '../data/challengeSceneCommands'
import { useGameConfirm } from './GameConfirm'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import { ChallengeMap, ChallengeMapTabs, ChallengeRoutes } from './ChallengeMap'
import { ChallengePuzzleEditor, PuzzleNumber } from './ChallengePuzzleEditor'
import { DeckSelect } from './DeckSelect'
import { BattleIcon } from './BattleIcon'
import { PlayerSkinAvatar } from './PlayerSkin'
import { useDialogBackdrop } from './useDialogBackdrop'
import './challenge.css'

const challengeSheetMedia = '(max-width: 760px), (max-height: 500px) and (pointer: coarse)'
const difficultyLabels = { easy: '简单', medium: '中等', hard: '困难' } as const

export function ChallengeBrowser({ map, busy, error, deckPicker, start, returnLevel, tutorial = false }: {
  map: ChallengeMapView; busy?: boolean; error?: string; deckPicker?: ReactNode
  start: (id: string) => void
  returnLevel?: string
  tutorial?: boolean
}) {
  const [selected, select] = useState(returnLevel ?? '')
  const [sheetOpen, setSheetOpen] = useState(false)
  const sheet = useRef<HTMLDialogElement>(null)
  const dismissSheet = () => sheet.current?.close()
  const backdrop = useDialogBackdrop(dismissSheet)
  useEffect(() => {
    const dialog = sheet.current
    if (!sheetOpen || !dialog) return
    if (!dialog.open) dialog.showModal()
    const media = window.matchMedia(challengeSheetMedia)
    const onResize = () => { if (!media.matches) dialog.close() }
    media.addEventListener('change', onResize)
    return () => media.removeEventListener('change', onResize)
  }, [sheetOpen])
  const { registry } = usePlayerSkinRegistry()
  const [selectedPage, selectPage] = useState(() => map.levels.find(level => level.id === returnLevel)?.pageId ?? '')
  const page = map.pages.find(item => item.id === selectedPage)?.id ?? map.pages[0]?.id ?? ''
  const layout = tutorial ? 'tutorial-route' : map.pages.find(item => item.id === page)?.layout
  const visible = map.levels.filter(level => level.pageId === page)
  const newest = visible.findLast(item => !item.locked && !item.blocked)
  const level = visible.find(item => item.id === selected) ?? visible.find(item => item.id === newest?.id) ??
    visible.find(item => !item.locked) ?? visible[0]
  function selectStage(id: string) {
    select(id)
    if (!tutorial && window.matchMedia(challengeSheetMedia).matches) setSheetOpen(true)
  }
  const dock = level && <>
    <div className="challenge-dock-body">
      <header className="challenge-dock-portrait">
        <PlayerSkinAvatar skin={level.opponentSkin} />
        <div><p>{level.number} · {t(tutorial ? '新手教学' : challengeLabels[level.kind])}
          {level.difficulty && ' · ' + t(difficultyLabels[level.difficulty])}
          {level.cleared ? ' ' + t('· 已通关') : ''}</p>
          <h2>{t(level.title)}</h2></div>
      </header>
      <ChallengeDetails key={level.id} text={[level.description && t(level.description),
        level.kind === 'lethal' && t("在敌方下个回合可以主动操作前，消灭敌方牌手。"),
        level.kind === 'clear' && t(clearPuzzleObjective),
        level.kind === 'survive' && t('你以 {health} 点生命开局。敌方下个回合的回合开始事后处理结束后，你将受到 {damage} 点伤害。',
          { health: level.startingHealth ?? 1, damage: level.damage }),
      ].filter(Boolean).join('\n')} />
      {level.reward && <div className="challenge-dock-reward">
        <BattleIcon name="deck" />
        <div><strong>{t("首通奖励")}</strong><p>{displayChallengeReward(level.reward, registry)}</p></div>
      </div>}
      {level.locked && <p role="status">{t('通过前置关卡「{stage}」后解锁。', { stage: level.prerequisiteTitle && t(level.prerequisiteTitle) })}</p>}
      {level.blocked && <p role="status">{t("本关固定套牌含暂时禁止使用的牌。")}</p>}
      {error && <p role="alert">{t(error)}</p>}
    </div>
    <div className="challenge-dock-actions">
      {level.kind === 'duel' && !level.locked && deckPicker}
      <button type="button" className="lobby-button accent" disabled={busy || level.blocked || level.locked} onClick={() => start(level.id)}>{t(tutorial ? '开始' : '开始挑战')}</button>
    </div>
  </>
  return <section className="challenge-browser" data-tutorial-map={tutorial || undefined} aria-label={t(tutorial ? '新手教学' : '挑战关卡')}>
    <header className="challenge-browser-heading"><h1>{t(tutorial ? '新手教学' : '挑战')}</h1>
      {!tutorial && <ChallengeMapTabs pages={map.pages} page={page} select={id => { selectPage(id); select('') }} />}
    </header>
    {!level ? <><p>{t("暂无挑战关卡。")}</p>{error && <p role="alert">{t(error)}</p>}</> : <div className="challenge-browser-layout">
      {layout ? <ChallengeRoutes layout={layout} levels={visible} active={level.id} onSelect={selectStage} busy={busy} />
        : <ChallengeMap levels={visible} active={level.id} newest={newest?.id} onSelect={selectStage} busy={busy} />}
      {sheetOpen ? <dialog ref={sheet} className="lobby-panel challenge-dock challenge-dock-sheet"
        aria-label={t(level.title)} onClose={() => setSheetOpen(false)} {...backdrop}>
        <button type="button" className="lobby-button quiet challenge-dock-close" onClick={dismissSheet}>{t('关闭')}</button>
        {dock}
      </dialog> : <aside className="lobby-panel challenge-dock" aria-label={t(level.title)}>{dock}</aside>}
    </div>}
  </section>
}

function ChallengeDetails({ text }: { text: string }) {
  const [page, setPage] = useState(0)
  if (!text) return null
  const pages = Array.from(text).reduce<string[]>((result, character, index) => {
    const slot = Math.floor(index / 88)
    result[slot] = (result[slot] ?? '') + character
    return result
  }, [])
  const current = Math.min(page, pages.length - 1)
  return <div className="challenge-dock-description"><p className="challenge-description">{pages[current]}</p>
    {pages.length > 1 && <div className="challenge-pages">
      <button type="button" className="lobby-button quiet" disabled={!current} onClick={() => setPage(current - 1)}>{t('上一页')}</button>
      <span>{current + 1} / {pages.length}</span>
      <button type="button" className="lobby-button quiet" disabled={current + 1 === pages.length} onClick={() => setPage(current + 1)}>{t('下一页')}</button>
    </div>}
  </div>
}

const freshScene = () => defaultChallengeScene(battleCatalog, sampleDeck, 32)
const format = (value: unknown) => JSON.stringify(value, null, 2)
const deckText = (deck: DeckList) => ({ units: deck.units.join(' '), cards: deck.cards.join(' ') })
const parseDeck = (text: ReturnType<typeof deckText>) => ({ units: splitChallengeCardNames(text.units), cards: splitChallengeCardNames(text.cards) })

function DeckFields({ label, text, change, examples }: {
  label: string; text: ReturnType<typeof deckText>; change: (value: ReturnType<typeof deckText>) => void; examples: readonly SavedDeck[]
}) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  return <fieldset><legend>{label}</legend>
    <DeckSelect label="载入样本套牌" value="" placeholder="选择样本"
      groups={[{ decks: [{ id: 'sample', name: '基础样本' }, ...examples] }]} choose={id => {
      const deck = id === 'sample' ? sampleDeck : examples.find(item => item.id === id)
      if (deck) change(deckText(deck))
    }} />
    <label>随从（左、中、右）<input value={text.units} onChange={event => change({ ...text, units: event.target.value })} /></label>
    <label>{t("游戏牌")}<textarea rows={3} value={text.cards} onChange={event => change({ ...text, cards: event.target.value })} /></label>
    <details><summary>导入合法套牌码</summary><label>{t("套牌码")}<input value={code} onChange={event => setCode(event.target.value)} /></label>
      <button type="button" className="lobby-button" disabled={!code.trim()} onClick={() => {
        try { change(deckText(decodeDeck(code))); setError(''); setCode('') }
        catch (failure) { setError(failure instanceof Error ? failure.message : '套牌码无效。') }
      }}>导入套牌码</button>{error && <p role="alert">{error}</p>}</details>
  </fieldset>
}

type PrizeDraft = { type: ChallengePrize['type']; id: string; amount: string; claimLevel?: string }

function ChallengeForm({ level, levels, pages, mapPage, examples, save, test, remove }: {
  level?: Challenge; levels: readonly Challenge[]; pages: readonly ChallengeMapPage[]; mapPage: string; examples: readonly SavedDeck[];
  save: (level: Challenge) => Promise<void>; test: (level: Challenge) => void; remove?: () => Promise<void>
}) {
  const { registry } = usePlayerSkinRegistry()
  const [title, setTitle] = useState(level?.title ?? '')
  const [description, setDescription] = useState(level?.description ?? '')
  const [draftKind, setKind] = useState<Challenge['kind']>(level?.kind ?? 'duel')
  const [opponent, setOpponent] = useState(() => deckText(level && !isPuzzle(level) ? level.opponent : sampleDeck))
  const [player, setPlayer] = useState(() => deckText(level?.kind === 'fixed' ? level.player : sampleDeck))
  const [damage, setDamage] = useState(level?.kind === 'survive' ? level.damage : 8)
  const [difficulty, setDifficulty] = useState<ChallengeDifficulty | ''>(
    level && isPuzzle(level) ? level.difficulty ?? '' : '')
  const [scene, setScene] = useState(() => level && isPuzzle(level) ? level.scene : freshScene())
  const [sceneJson, setSceneJson] = useState<string>()
  const [command, setCommand] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [placementPage, setPlacementPage] = useState(level ? challengePageId(level) : undefined)
  const selectedPlacement = pages.some(page => page.id === placementPage) ? placementPage : mapPage
  const allowedKinds = challengePageKinds(pages.find(page => page.id === selectedPlacement)?.layout)
  const kind = allowedKinds.includes(draftKind) ? draftKind : allowedKinds[0]
  const [prerequisite, setPrerequisite] = useState(level?.prerequisiteId ?? '')
  const [opponentSkin, setOpponentSkin] = useState(level?.opponentSkin ?? 'Daniel')
  const [prizes, setPrizes] = useState<PrizeDraft[]>(() => challengePrizes(level?.reward).map(prize => ({
    type: prize.type, id: 'id' in prize ? prize.id : '', amount: 'amount' in prize ? String(prize.amount) : '',
    ...(prize.type === 'pack' && prize.claimLevel && { claimLevel: prize.claimLevel }),
  })))
  const puzzle = isPuzzleKind(kind)

  function attempt(work: () => void) {
    setMessage('')
    try { work() } catch (error) { setMessage(error instanceof Error ? error.message : '无法完成操作。') }
  }
  function checked() {
    const reward = bundleChallengePrizes(prizes.map(({ type, id, amount, claimLevel }): ChallengePrize => {
      if (type === 'coins') return { type, amount: Number(amount) }
      if (type === 'card') return { type, id, amount: Number(amount) }
      if (type === 'pack') return { type, id, ...(claimLevel && { claimLevel }) }
      if (type === 'title') {
        if (!isPlayerTitle(id)) throw new Error(t('请选择有效的称号。'))
        return { type, id }
      }
      if (type === 'trail' || type === 'frame') {
        const prize = cosmeticPrize(type, id)
        if (!prize) throw new Error(t('请选择有效的装饰。'))
        return prize
      }
      return { type, id }
    }))
    const common = { id: level?.id ?? crypto.randomUUID(), title, description, kind, opponentSkin,
      pageId: selectedPlacement, prerequisiteId: prerequisite || undefined, position: level?.position, reward }
    const value = puzzle ? { ...common, scene: sceneJson === undefined ? scene : JSON.parse(sceneJson),
      ...(kind === 'survive' && { damage }),
      ...(difficulty && { difficulty }) }
      : { ...common, opponent: parseDeck(opponent), ...(kind === 'fixed' && { player: parseDeck(player) }) }
    const checkedLevel = validateChallenges([...levels.filter(item => item.id !== value.id), value], battleCatalog, pages, registry).at(-1)!
    if (isPuzzle(checkedLevel)) {
      for (const seat of Object.values(checkedLevel.scene.players)) {
        if (handLimitOf(seat) > handLimit || seat.hand.length > handLimit) {
          throw new Error(t('谜题开局手牌及手牌上限最多为 7。'))
        }
      }
    }
    return checkedLevel
  }
  function updatePrize(index: number, patch: Partial<PrizeDraft>) {
    setPrizes(current => current.map((prize, position) => position === index ? { ...prize, ...patch } : prize))
  }
  function execute() {
    attempt(() => {
      const startingScene = sceneJson === undefined ? scene : challengeScene(JSON.parse(sceneJson), battleCatalog)
      setScene(executeChallengeSceneCommands(startingScene, command))
      setSceneJson(undefined)
      setMessage('已更新当前场景。')
    })
  }
  return <section className="lobby-panel challenge-panel" aria-label="关卡编辑">
    <h2>{remove ? '编辑关卡' : '新建关卡'}</h2>
    <label>关卡名称<input maxLength={60} value={title} onChange={event => setTitle(event.target.value)} /></label>
    <label>关卡类型<select value={kind} onChange={event => setKind(event.target.value as Challenge['kind'])}>
      {allowedKinds.map(id => <option value={id} key={id}>{challengeLabels[id]}</option>)}
    </select></label>
    {puzzle && <label>难度<select value={difficulty} onChange={event => setDifficulty(event.target.value as ChallengeDifficulty | '')}>
      <option value="">未分级</option>
      {challengeDifficulties.map(tier => <option value={tier} key={tier}>{difficultyLabels[tier]}</option>)}
    </select></label>}
    <label>关卡说明<textarea rows={3} maxLength={1500} value={description} onChange={event => setDescription(event.target.value)} /></label>
    <fieldset className="challenge-map-settings"><legend>地图与解锁</legend>
      <label>所在地图页<select aria-label="所在地图页" value={selectedPlacement} onChange={event => setPlacementPage(event.target.value)}>
        {pages.map(page => <option value={page.id} key={page.id}>{page.title}</option>)}
      </select></label>
      <label>前置关卡<select aria-label="前置关卡" value={prerequisite} onChange={event => setPrerequisite(event.target.value)}>
        <option value="">无 · 直接开放</option>
        {levels.filter(item => item.id !== level?.id).map(item => <option value={item.id} key={item.id}>{item.title}</option>)}
      </select></label>
      <label>敌方牌手皮肤<select value={opponentSkin} onChange={event => setOpponentSkin(event.target.value)}>
        {registry.map(skin => <option value={skin.id} key={skin.id}>{skin.name}</option>)}
        {!registry.some(skin => skin.id === opponentSkin) && <option value={opponentSkin}>{opponentSkin}</option>}
      </select></label>
    </fieldset>
    <fieldset><legend>{t('首通奖励')}</legend>
      {prizes.map(({ type, id, amount }, index) => <div key={index} className="challenge-reward-row challenge-map-settings">
        <label>{t('奖励类型')}<select value={type} onChange={event => {
          const next = event.target.value as PrizeDraft['type']
          updatePrize(index, { type: next, id: '', amount: next === 'card' ? '2' : '', claimLevel: undefined })
        }}><option value="coins">{t('金币')}</option><option value="unit">{t('随从牌')}</option>
          <option value="card">{t('游戏牌')}</option><option value="skin">{t('牌手皮肤')}</option>
          <option value="title">{t('称号')}</option>
          <option value="trail">{t('广场尾迹')}</option><option value="frame">{t('头像边框')}</option>
          <option value="pack">{t('完整卡包')}</option></select></label>
        {(type === 'unit' || type === 'card') && <label>{t('奖励卡牌')}<select value={id}
          onChange={event => updatePrize(index, { id: event.target.value })}><option value="">{t('选择卡牌')}</option>
          {collection.filter(entry => (entry.kind === 'unit') === (type === 'unit')).map(entry =>
            <option key={entry.id} value={entry.id}>{t(packNames[entry.pack])} · {entry.name}</option>)}
        </select></label>}
        {type === 'skin' && <label>{t('奖励皮肤')}<select value={id} onChange={event => updatePrize(index, { id: event.target.value })}>
          <option value="">{t('选择皮肤')}</option>{registry.map(skin => <option key={skin.id} value={skin.id}>{skin.name}</option>)}
        </select></label>}
        {type === 'pack' && <label>{t('完整卡包')}<select value={id} onChange={event => updatePrize(index, { id: event.target.value, claimLevel: undefined })}>
          <option value="">{t('选择卡包')}</option>{challengeRewardPacks.map(pack => <option key={pack} value={pack}>{t(packNames[pack])}</option>)}
        </select></label>}
        {type === 'title' && <label>{t('称号')}<select value={id} onChange={event => updatePrize(index, { id: event.target.value })}>
          <option value="">{t('选择称号')}</option>{(Object.keys(playerTitles) as PlayerTitle[]).map(title =>
            <option key={title} value={title}>{t(playerTitles[title])}</option>)}
        </select></label>}
        {(type === 'trail' || type === 'frame') && <label>{t(type === 'trail' ? '广场尾迹' : '头像边框')}
          <select value={id} onChange={event => updatePrize(index, { id: event.target.value })}>
            <option value="">{t('选择装饰')}</option>{Object.entries(cosmeticCatalog[type]).map(([key, name]) =>
              <option key={key} value={key}>{t(name)}</option>)}
          </select></label>}
        {(type === 'coins' || type === 'card') && <label>{t(type === 'coins' ? '金币数量' : '游戏牌份数')}
          <input type="number" min="1" step="1" value={amount} onChange={event => updatePrize(index, { amount: event.target.value })} /></label>}
        <button type="button" className="lobby-button quiet" onClick={() => setPrizes(current => current.filter((_, position) => position !== index))}>
          {t('移除奖励')}
        </button>
      </div>)}
      <button type="button" className="lobby-button" onClick={() => setPrizes(current => [...current, { type: 'coins', id: '', amount: '' }])}>
        {t('添加奖励')}
      </button>
    </fieldset>
    {puzzle ? <>
      {kind === 'survive' ? <fieldset><legend>生存目标</legend>
        <p>己方按场面中设定的当前生命开局。敌方下个回合开始的事后处理结束后施加固定伤害。</p>
        <PuzzleNumber label="敌方固定伤害" min={1} value={damage} change={setDamage} />
      </fieldset> : <p>在敌方下个回合可以主动操作前消灭敌方牌手。回合开始的事后处理也计入期限。</p>}
      {sceneJson === undefined
        ? <ChallengePuzzleEditor scene={scene} change={setScene} />
        : <p role="status">有未应用的 JSON 修改。应用或取消后可继续编辑场面。</p>}
      <details className="puzzle-console"><summary>场景控制台与 JSON</summary>
        <details><summary>命令说明</summary>
          <pre>{`turn 5\nround 3\nseed 32\nset p2 health 8\nset p1 energy 7\nburden p1 ATTACK 1\nunit p1 middle 艾克特 ALIVE\nunit p1 middle currentHealth 6\nunit p2 left status DORMANT\nunit p2 left sleep 2\nzone p1 hand 军用无人机 能源解锁\nzone p2 deck 能源解锁 军用无人机\nimage p1 医疗后援 3\nimage p2 none`}</pre>
          <p>p1 是玩家，p2 是对手。牌表按顺序替换整个区域，牌堆第一张为堆顶。可填卡名或 ID。完整属性可直接修改下方的 JSON。</p>
        </details>
        <textarea aria-label="场景命令" rows={4} value={command} onChange={event => setCommand(event.target.value)} />
        <button type="button" className="lobby-button" disabled={!command.trim()} onClick={execute}>执行命令</button>
        <details><summary>完整场景 JSON</summary><textarea aria-label="完整场景 JSON" rows={12} value={sceneJson ?? format(scene)}
          onChange={event => setSceneJson(event.target.value)} />
          {sceneJson !== undefined && <div className="challenge-levels">
            <button type="button" className="lobby-button" onClick={() => attempt(() => {
              setScene(challengeScene(JSON.parse(sceneJson), battleCatalog))
              setSceneJson(undefined)
              setMessage('场景已更新。')
            })}>应用 JSON</button>
            <button type="button" className="lobby-button quiet" onClick={() => setSceneJson(undefined)}>取消 JSON 修改</button>
          </div>}
        </details>
      </details>
    </> : <>
      <p>使用卡牌名称或 ID，以空格、逗号或换行分隔。固定套牌对战可重复填写同一张游戏牌。</p>
      <DeckFields label="AI 套牌" text={opponent} change={setOpponent} examples={examples} />
      {kind === 'fixed' && <DeckFields label="玩家固定套牌" text={player} change={setPlayer} examples={examples} />}
    </>}
    <div className="challenge-levels">
      <button type="button" className="lobby-button accent" disabled={saving} onClick={async () => {
        setSaving(true)
        setMessage('')
        try { await save(checked()); setMessage('关卡已保存。') }
        catch (failure) { setMessage(failure instanceof Error ? failure.message : '无法保存关卡。') }
        finally { setSaving(false) }
      }}>保存关卡</button>
      <button type="button" className="lobby-button" disabled={saving} onClick={() => attempt(() => test(checked()))}>试跑关卡</button>
      {remove && <button type="button" className="lobby-button quiet" disabled={saving} onClick={async () => {
        setSaving(true)
        setMessage('')
        try { await remove() }
        catch (failure) { setMessage(failure instanceof Error ? failure.message : '删除失败。') }
        finally { setSaving(false) }
      }}>删除关卡</button>}
    </div>
    {message && <p role="status">{message}</p>}
  </section>
}

export function ChallengeEditor({ levels, pages, examples, draft, persist, test }: {
  levels: readonly Challenge[]; pages: readonly ChallengeMapPage[]; examples: readonly SavedDeck[]; draft?: Challenge;
  persist: (levels: Challenge[], pages: readonly ChallengeMapPage[]) => Promise<void>; test: (level: Challenge) => void
}) {
  const { confirm } = useGameConfirm()
  const { registry } = usePlayerSkinRegistry()
  const [current, setCurrent] = useState(() => draft && (levels.some(level => level.id === draft.id) ? draft.id : ''))
  const [trial, setTrial] = useState(draft)
  const [mapError, setMapError] = useState('')
  const [mapPage, setMapPage] = useState(() => pages.find(page => draft && page.id === challengePageId(draft))?.id ?? pages[0]?.id ?? '')
  const [pageRename, setPageRename] = useState<{ id: string; title: string }>()
  const [savingMap, setSavingMap] = useState(false)
  const editingMap = challengeLevels(levels, emptyContentRestrictions, levels.map(level => level.id), registry, pages)
  const currentPage = pages.find(page => page.id === mapPage)
  const selected = levels.find(level => level.id === current)
  const protectedLevel = selected && isProtectedChallenge(selected.id) ? selected : undefined
  const renameTitle = pageRename?.id === mapPage ? pageRename.title : currentPage?.title ?? ''

  function edit(id: string) {
    setCurrent(id)
    setTrial(undefined)
    const level = levels.find(item => item.id === id)
    if (level) setMapPage(challengePageId(level))
  }

  async function move(id: string, position: MapPosition) {
    if (isProtectedChallenge(id)) return
    setSavingMap(true)
    setMapError('')
    try {
      await persist(levels.map(level => level.id === id ? { ...level, position } : level), pages)
      setTrial(trial => trial?.id === id ? { ...trial, position } : trial)
    } catch (failure) { setMapError(failure instanceof Error ? failure.message : '地图保存失败。') }
    finally { setSavingMap(false) }
  }

  async function addPage() {
    const titles = new Set(pages.map(page => page.title))
    let number = pages.length + 1
    while (titles.has('地图 ' + number)) number++
    const page = { id: crypto.randomUUID(), title: '地图 ' + number }
    setSavingMap(true)
    setMapError('')
    try {
      await persist([...levels], [...pages, page])
      setMapPage(page.id)
    } catch (failure) { setMapError(failure instanceof Error ? failure.message : '地图页保存失败。') }
    finally { setSavingMap(false) }
  }

  async function renamePage() {
    const title = renameTitle.trim()
    if (!currentPage || !title || title === currentPage.title) return
    setSavingMap(true)
    setMapError('')
    try {
      await persist([...levels], pages.map(page => page.id === currentPage.id ? { ...page, title } : page))
      setPageRename(undefined)
    } catch (failure) { setMapError(failure instanceof Error ? failure.message : '地图页改名失败。') }
    finally { setSavingMap(false) }
  }

  async function removePage() {
    if (!currentPage) return
    setMapError('')
    let remaining: ChallengeMapPage[]
    try { remaining = deleteChallengeMapPage(pages, levels, currentPage.id) }
    catch (failure) { setMapError(failure instanceof Error ? failure.message : '无法删除地图页。'); return }
    if (!await confirm({ title: '删除地图页「' + currentPage.title + '」？', confirmLabel: '确认删除地图页' })) return
    setSavingMap(true)
    try {
      await persist([...levels], remaining)
      const index = pages.findIndex(page => page.id === currentPage.id)
      setMapPage((remaining[index] ?? remaining.at(-1))?.id ?? '')
      setPageRename(undefined)
    } catch (failure) { setMapError(failure instanceof Error ? failure.message : '地图页删除失败。') }
    finally { setSavingMap(false) }
  }

  async function removeLevel() {
    if (savingMap || !current || isProtectedChallenge(current)) return
    const dependent = levels.find(level => level.prerequisiteId === current)
    if (dependent) throw new Error('请先修改「' + dependent.title + '」的前置关卡。')
    if (!await confirm({ title: '删除这道挑战关卡？', confirmLabel: '删除关卡' })) return
    await persist(levels.filter(level => level.id !== current), pages)
    setTrial(undefined)
    setCurrent(undefined)
  }

  return <>
    <section className="lobby-panel challenge-panel" aria-label="地图编辑">
      <h2>地图编辑</h2>
      <button type="button" className="lobby-button" disabled={savingMap} onClick={() => void addPage()}>新建地图页</button>
      {!!pages.length && <ChallengeMapTabs pages={pages} page={mapPage} select={id => { setMapPage(id); setMapError('') }} />}
      {currentPage && <form className="challenge-map-tools" onSubmit={event => { event.preventDefault(); void renamePage() }}>
        <label>当前地图页名称<input value={renameTitle} maxLength={60}
          onChange={event => setPageRename({ id: mapPage, title: event.target.value })} /></label>
        <button className="lobby-button" disabled={savingMap || !renameTitle.trim() || renameTitle.trim() === currentPage.title}>保存页名</button>
        <button type="button" className="lobby-button quiet" disabled={savingMap} onClick={() => void removePage()}>删除地图页</button>
      </form>}
      {mapError && <p role="alert">{mapError}</p>}
      {currentPage?.layout ? <ChallengeRoutes layout={currentPage.layout} levels={editingMap.filter(level => level.pageId === mapPage)}
        active={current ?? ''} onSelect={edit} busy={savingMap} /> : currentPage ? <>
        <ChallengeMap levels={editingMap.filter(level => level.pageId === mapPage)} active={current ?? ''} onSelect={edit} onMove={move}
          canMove={id => !isProtectedChallenge(id)} busy={savingMap} />
        <p>点击头像编辑关卡，拖动头像调整位置，松开后保存。</p>
      </> : <p>新建地图页后可以制作关卡。</p>}
    </section>
    {currentPage && <section className="lobby-panel challenge-panel">
      <button type="button" className="lobby-button accent" disabled={savingMap} onClick={() => edit('')}>新建关卡</button>
      <p>保存后本地即可游玩。使用「联机发布」的「更新联机服」同步整套关卡。</p>
    </section>}
    {currentPage && protectedLevel && <section className="lobby-panel challenge-panel">
      <h2>{protectedLevel.title}</h2>
      <p>作者关卡 · 已锁定</p>
      {protectedLevel.description && <p>{protectedLevel.description}</p>}
      <button type="button" className="lobby-button" onClick={() => test(protectedLevel)}>试跑关卡</button>
    </section>}
    {currentPage && current !== undefined && !protectedLevel && <ChallengeForm key={current} level={trial ?? selected} levels={levels} pages={pages} mapPage={mapPage}
      examples={examples} test={test} remove={current ? removeLevel : undefined}
      save={async level => {
        await persist(current ? levels.map(item => item.id === current ? level : item) : [...levels, level], pages)
        setTrial(undefined)
        setMapPage(challengePageId(level))
        if (!current) setCurrent(level.id)
      }} />}
  </>
}

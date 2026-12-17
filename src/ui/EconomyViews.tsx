import { DecorationPreview } from './DecorationPreview'
import { SummoningSeal } from './themes/SummoningSeal'
import { Astrolabe } from './themes/Astrolabe'
import { t } from "./language"
import { displayCardName, displayCardPoolOwnership, displayPack } from './cardLanguage'
import { displaySkinName } from './displayNames'
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { collectionEntries, gameCardArt, type CollectionEntry } from '../data/collection'
import { artworkForSurface, useArtworkPreview } from './artworkPreview'
import { idleImages } from './idleImages'
import { usePolicy } from './performancePolicy'
import { copiesOwned, lotteryOdds, lotteryPacks, lotteryPool, lotteryPrice, minimumLotteryPacks, newCardPool, newCardProgress, newCardTicketIntervalMs, purchaseLimit, purchasePrice,
  salePrice, skinGuarantee, type DrawPrize, type Economy } from '../data/economy'
import { contentUnlocked, skinUnlockId } from '../data/contentUnlocks'
import { defaultPlayerSkin, playerSkinArt, type PlayerSkinRegistry } from '../data/playerSkins'
import { cosmeticCatalog, cosmeticName, cosmeticPrize, cosmeticSets, unlockedCosmetic, type CosmeticKind, type CosmeticPrize } from '../data/playerCosmetics'
import { rankForPoints, rankName, rankOf, winRate, type RankedRating, type RankStats } from '../data/rank'
import { RatingStatus } from './RankedRating'
import { cardGlyph } from './CardPreview'
import { GameCardArtwork } from './GameCardArtwork'
import { LinkedCardDescription } from './CollectionDetails'
import { playLotteryRevealSound, playSkinRevealSound } from './clickSound'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'
import { unitArtUrl } from './unitArt'
import { TrailPreview } from './AvatarCosmetics'
import { PlayerSkinAvatar } from './PlayerSkin'
import './economy.css'

function RewardArt({ art, cardId, name, mark = '◈' }: { art?: string; cardId?: string; name: string; mark?: string }) {
  return <div className="reward-art">
    <span aria-hidden="true">{mark}</span>
    {cardId ? <GameCardArtwork cardId={cardId} className="reward-game-art" alt={t('{name}卡绘', { name })} />
      : art && <img key={art} src={art} alt={t('{name}完整原画', { name })} onError={event => { event.currentTarget.hidden = true }} />}
  </div>
}

const cosmeticKinds = ['trail', 'frame'] as const
const cosmeticLabel = { trail: '广场尾迹', frame: '头像边框' } as const

function CosmeticPreview({ prize, skin, lottery = false }: { prize: CosmeticPrize; skin?: string; lottery?: boolean }) {
  return prize.type === 'trail' ? <TrailPreview trail={prize.id} /> : <PlayerSkinAvatar skin={skin ?? defaultPlayerSkin} frame={prize.id} showMonogram={!lottery} />
}

const cardArt = (entry: CollectionEntry) => (entry.kind === 'unit' ? unitArtUrl(entry.id) : undefined) ?? entry.art

function lotteryArt(prize: DrawPrize, registry: PlayerSkinRegistry) {
  if (prize.type === 'skin') return playerSkinArt(prize.id, registry)
  if (prize.type === 'card') return gameCardArt(prize.id)
  const entry = prize.type === 'unit' && collectionEntries.get(prize.id)
  return entry ? cardArt(entry) : undefined
}

function LotteryArt({ art, name }: { art?: string; name: string }) {
  const image = useArtworkPreview(art, 'card')
  return <div className="reward-art">
    <span aria-hidden="true">◈</span>
    {image.src && <img key={image.src} {...image} alt={t('{name}卡绘', { name })} decoding="async" />}
  </div>
}

export function CardTradeDialog({ entry, economy, trade, close }: {
  entry: CollectionEntry; economy: Economy; trade: (id: string, action: 'buy' | 'sell') => Promise<void>; close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const [notice, setNotice] = useState('')
  const copies = copiesOwned(economy.owned, entry.id)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  const [pending, setPending] = useState(false)
  async function execute(action: 'buy' | 'sell') {
    setPending(true)
    try { await trade(entry.id, action); setNotice(action === 'buy' ? '购买成功。' : '出售成功。') }
    catch (error) { setNotice(error instanceof Error ? error.message : '交易失败。') }
    finally { setPending(false) }
  }

  return <dialog ref={dialog} className="lobby-panel card-trade-dialog" aria-labelledby={title}
    onCancel={event => { event.preventDefault(); close() }} onClick={event => { if (event.target === event.currentTarget) close() }}>
    <header className="panel-heading"><h2 id={title}>{displayCardName(entry.name, entry.id)}</h2>
      <button type="button" className="lobby-button quiet" onClick={close}>{t("关闭")}</button>
    </header>
    <div className="trade-details">
      <RewardArt art={cardArt(entry)} cardId={entry.kind === 'unit' ? undefined : entry.id} name={entry.name} mark={entry.kind === 'unit' ? '◇' : cardGlyph[entry.kind]} />
      <div><LinkedCardDescription text={entry.description} id={entry.id} /><p>{t('持有 {copies} 张 · 余额 {gold} 金币', { copies, gold: Math.round(economy.coins) })}</p>
        <div className="trade-buttons">
          <button className="lobby-button accent" type="button"
            disabled={pending || !entry.playable || copies >= purchaseLimit(entry) || economy.coins < purchasePrice(entry)}
            onClick={() => execute('buy')}>{t("购买 ·")} {purchasePrice(entry)} {t("金币")}</button>
          {copies > 0 && <button className="lobby-button quiet" type="button" disabled={pending} onClick={() => execute('sell')}>{t("出售 ·")} {salePrice(entry)} {t("金币")}</button>}
        </div>
        {!entry.playable ? <small>{t("暂未开放购买")}</small>
          : copies >= purchaseLimit(entry) ? <small>{t("已达购买上限")}</small>
          : economy.coins < purchasePrice(entry) ? <small>{t("金币不足")}</small> : null}
        {notice && <p role="status">{notice}</p>}
      </div>
    </div>
  </dialog>
}

const lotteryPacksKey = 'dimension-summon.lottery-packs.v1'
const lotteryArrivalInterval = 65

function readLotteryPacks() {
  try {
    const stored = JSON.parse(localStorage.getItem(lotteryPacksKey) ?? 'null')
    if (Array.isArray(stored)) {
      const saved = lotteryPacks.filter(pack => stored.includes(pack))
      if (saved.length >= minimumLotteryPacks) return saved
    }
  } catch { /* A fresh selection is available if browser storage cannot be read. */ }
  return lotteryPacks
}

export function BackpackScreen({ economy, openLottery, equip }: { economy: Economy; openLottery: () => void;
  equip?: (kind: CosmeticKind, id: string) => Promise<void> }) {
  const [preview,setPreview] = useState<CosmeticPrize>()
  const [category, setCategory] = useState<CosmeticKind | 'all'>('all')
  function browse(kind: CosmeticKind | 'all', button: HTMLButtonElement) {
    setCategory(kind)
    // Keep the category switcher in reach when the ticket panel fills a short viewport.
    const filters = button.closest<HTMLElement>('.backpack-filter')
    const first = filters?.parentElement?.querySelector('.backpack-cosmetic-preview')
    if (filters && first && first.getBoundingClientRect().bottom > window.innerHeight) {
      const header = filters.closest('.lobby')?.querySelector('.lobby-top')
      filters.style.setProperty('--backpack-header', (header?.getBoundingClientRect().height ?? 0) + 'px')
      filters.scrollIntoView({ block: 'start', inline: 'nearest' })
    }
  }
  const { tickets, progressMs } = newCardProgress(economy)
  const left = Math.ceil((newCardTicketIntervalMs - progressMs) / 1000)
  const entries = lotteryPool(lotteryPacks)
  const owned = entries.filter(entry => copiesOwned(economy.owned, entry.id) > 0).length
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function wear(kind: CosmeticKind, id: string) {
    if (!equip || busy) return
    setBusy(true)
    setError('')
    try { await equip(kind, id) }
    catch (failure) { setError(failure instanceof Error ? failure.message : '装饰保存失败。') }
    finally { setBusy(false) }
  }
  return <div className="backpack" aria-label={t('背包')}><section className="lobby-panel backpack-item">
    <span className="backpack-item-icon" aria-hidden="true"><SummoningSeal ticket /></span>
    <div className="ticket-description"><h2>{t('新卡券 · {count} 张', { count: tickets })}</h2>
      <p>{t('可指定一个卡包，抽取一张未拥有的卡牌。')}</p>
    </div>
    <div className="ticket-progress">
      <progress value={progressMs} max={newCardTicketIntervalMs} aria-label={t('下一张新卡券进度')} />
      <p>{t('再游玩 {minutes} 分 {seconds} 秒获得下一张。', { minutes: Math.floor(left / 60), seconds: left % 60 })}</p>
      <p>{t('卡牌收集率 · {owned}/{total}（{percent}%）', { owned, total: entries.length,
        percent: entries.length ? (100 * owned / entries.length).toFixed(1) : 0 })}</p>
    </div>
    <button type="button" className="lobby-button accent" onClick={openLottery}>{t('前往抽卡')}</button>
  </section>
  {equip && <>
    {preview && <DecorationPreview prize={preview} select={setPreview} close={() => setPreview(undefined)}
      skin={economy.profile?.avatarSkin} equipped={economy.cosmetics?.equipped} unlocked={!!unlockedCosmetic(economy.cosmetics,preview)}/>}
    {error && <p role="alert">{t(error)}</p>}
    <div className="backpack-filter" role="group" aria-label={t('背包')}>
      <button type="button" className="lobby-button" aria-pressed={category === 'all'}
        onClick={event => browse('all', event.currentTarget)}>{t('全部')}</button>
      {cosmeticKinds.map(kind => {
        const ids = Object.keys(cosmeticCatalog[kind])
        const count = ids.filter(id => unlockedCosmetic(economy.cosmetics, cosmeticPrize(kind, id)!)).length
        return <button key={kind} type="button" className="lobby-button" aria-pressed={category === kind}
          onClick={event => browse(kind, event.currentTarget)}>{t(cosmeticLabel[kind])} <small>{count}/{ids.length}</small></button>
      })}
    </div>
    {cosmeticKinds.filter(kind => category === 'all' || category === kind).map(kind =>
      <section key={kind} className="lobby-panel backpack-cosmetics" data-cosmetic-kind={kind}>
      <header><h2>{t(cosmeticLabel[kind])}</h2>
        {economy.cosmetics?.equipped?.[kind] && <button className="lobby-button quiet" type="button" disabled={busy}
          onClick={() => void wear(kind, '')}>{t('卸下')}</button>}</header>
      <ul>{Object.entries(cosmeticCatalog[kind]).map(([id, name]) => {
        const prize = cosmeticPrize(kind, id)!
        const unlocked = unlockedCosmetic(economy.cosmetics, prize)
        const equipped = economy.cosmetics?.equipped?.[kind] === id
        return <li key={id} data-equipped={equipped || undefined}>
          <button type="button" className="backpack-cosmetic-preview" title={t('预览')}
            aria-label={t('预览')+' · '+t(name)} onClick={() => setPreview(prize)}>
            <CosmeticPreview prize={prize} skin={economy.profile?.avatarSkin} />
          </button>
          <strong>{t(name)}{Object.hasOwn(cosmeticSets, id) && <small className="cosmetic-set-label">{t('套装')}</small>}</strong>
          {unlocked ? <button className="lobby-button quiet" type="button" disabled={busy || equipped} onClick={() => void wear(kind, id)}>
            {t(equipped ? '已装备' : '装备')}</button> : <small>{t('未解锁')}</small>}
        </li>
      })}</ul>
    </section>)}
  </>}</div>
}

type LotterySkinPreview = { index: number; skin: string; chest: Element; playChime: boolean }
const isLotteryCard = (prize: DrawPrize) => prize.type === 'card' || prize.type === 'unit'

function LotterySkinShowcase({ preview, dismiss }: { preview: LotterySkinPreview; dismiss: (index: number) => void }) {
  const { registry } = usePlayerSkinRegistry()
  const dialog = useRef<HTMLDialogElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const playedSound = useRef(false)
  const title = useId()
  const name = displaySkinName(preview.skin, registry)
  const close = () => dismiss(preview.index)

  useLayoutEffect(() => {
    const element = dialog.current!
    const content = panel.current!
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    preview.chest.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    const chest = preview.chest.getBoundingClientRect()
    element.showModal()
    const center = content.getBoundingClientRect()
    const x = chest.left + chest.width / 2 - (center.left + center.width / 2)
    const y = chest.top + chest.height * .44 - (center.top + center.height / 2)
    const launch = !reducedMotion && content.animate?.([
      { transform: `translate(${x}px, ${y}px) scale(.16)`, opacity: .35 },
      { transform: 'translateY(-8px) scale(1.025)', opacity: 1, offset: .78 },
      { transform: 'none', opacity: 1 },
    ], { duration: 540, easing: 'cubic-bezier(.16,.68,.3,1)' })
    if (preview.playChime && !playedSound.current) {
      playedSound.current = true
      playSkinRevealSound()
    }
    const timer = window.setTimeout(() => dismiss(preview.index), 3000)
    return () => {
      window.clearTimeout(timer)
      if (launch) launch.cancel()
      element.close()
    }
  }, [preview, dismiss])

  return <dialog ref={dialog} className="lottery-skin-showcase" aria-labelledby={title} data-click-sound="none"
    onClick={close} onCancel={event => { event.preventDefault(); close() }}>
    <div ref={panel} className="lottery-skin-showcase-panel">
      <p>{t('获得牌手皮肤')}</p>
      <RewardArt name={name} art={playerSkinArt(preview.skin, registry)} />
      <h2 id={title}>{name}</h2>
      <button type="button" className="lobby-button quiet" data-click-sound="none" autoFocus>{t('点击任意处继续')}</button>
    </div>
  </dialog>
}

export function LotteryScreen({ economy, draw, drawWithTicket, persistPacks = true, excludedSkins = [] }: {
  economy: Economy; draw: (packs: readonly string[], times: 1 | 10) => Promise<DrawPrize[]>; persistPacks?: boolean; excludedSkins?: readonly string[]
  drawWithTicket?: (pack: string) => Promise<DrawPrize[]>
}) {
  const { registry } = usePlayerSkinRegistry()
  const [packs, setPacks] = useState(() => persistPacks ? readLotteryPacks() : lotteryPacks)
  const [roll, setRoll] = useState<{ serial: number; prizes: DrawPrize[]; before: Economy; origin: { x: number; y: number } }>()
  const [revealed, setRevealed] = useState<ReadonlySet<number>>(() => new Set())
  const [finishedReveals, setFinishedReveals] = useState<ReadonlySet<number>>(() => new Set())
  const [landed, setLanded] = useState<ReadonlySet<number>>(() => new Set())
  const [skinPreviews, setSkinPreviews] = useState<LotterySkinPreview[]>([])
  const queuedSkins = useRef(new Set<number>())
  const mutedSkinChimes = useRef(new Set<number>())
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [selectedTicketPack, setSelectedTicketPack] = useState('')
  const firstReward = useRef<HTMLButtonElement>(null)
  const drawOrigin = useRef<HTMLButtonElement>(null)
  const results = useRef<HTMLUListElement>(null)
  const drawing = !!roll && revealed.size < roll.prizes.length
  const arriving = !!roll && landed.size < roll.prizes.length
  const openingBoxes = roll?.prizes.filter((prize, index) =>
    !isLotteryCard(prize) && revealed.has(index) && !finishedReveals.has(index)).length ?? 0
  const drawLocked = pending || drawing || openingBoxes > 0 || skinPreviews.length > 0
  const activePreview = skinPreviews[0]
  const { cards, quality, originals } = usePolicy()
  useEffect(() => {
    if (!roll || !cards) return
    // Warm only this draw while the rewards fly in. Use the same URLs as the reveal.
    const urls = new Set<string>()
    const skins: string[] = []
    for (const prize of roll.prizes) {
      const art = lotteryArt(prize, registry)
      const preview = artworkForSurface(art, 'card', quality)
      if (preview) urls.add(preview)
      if (originals && art && prize.type === 'skin') skins.push(art)
    }
    skins.forEach(url => urls.add(url))
    return idleImages([...urls], 0, () => {})
  }, [roll, registry, cards, quality, originals])
  const dismissSkinPreview = useCallback((index: number) => {
    setSkinPreviews(previous => previous[0]?.index === index ? previous.slice(1) : previous)
  }, [])
  const visibleEconomy = drawing ? roll.before : economy
  const pool = lotteryPool(packs)
  const tickets = newCardProgress(economy).tickets
  const missingByPack = lotteryPacks.map(pack => ({ pack, missing: newCardPool(economy.owned, pack).length }))
  const ticketPack = selectedTicketPack || missingByPack.find(item => item.missing)?.pack || ''
  const ticketPackAvailable = missingByPack.some(item => item.pack === ticketPack && item.missing > 0)
  const allSkinsOwned = registry.every(skin => excludedSkins.includes(skin.id) ||
    contentUnlocked(visibleEconomy.skins, skinUnlockId(skin.id), registry))
  const firstLanded = landed.has(0)
  useEffect(() => {
    if (firstLanded) firstReward.current?.focus({ preventScroll: true })
  }, [roll, firstLanded])

  useLayoutEffect(() => {
    const list = results.current
    if (!roll || !list) return
    const targets = Array.from(list.querySelectorAll<HTMLElement>('.lottery-reward-object'))
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) {
      setLanded(new Set(targets.map((_, index) => index)))
      return
    }

    const visibleArea = list.getBoundingClientRect()
    const duration = 420
    const settle = (index: number) => setLanded(previous => new Set([...previous, index]))
    const cancelFlights = targets.map((target, index) => {
      const rect = target.getBoundingClientRect()
      const centerX = rect.left + rect.width / 2
      const centerY = rect.top + rect.height / 2
      const delay = index * lotteryArrivalInterval
      if (centerY < visibleArea.top || centerY > visibleArea.bottom) {
        const timer = window.setTimeout(() => settle(index), delay + duration)
        return () => window.clearTimeout(timer)
      }

      const flight = document.createElement('div')
      flight.className = 'lottery-result lottery-flight'
      flight.setAttribute('aria-hidden', 'true')
      if (target.parentElement?.hasAttribute('data-card')) flight.dataset.card = ''
      Object.assign(flight.style, {
        left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px',
      })
      if (target.firstElementChild) flight.append(target.firstElementChild.cloneNode(true))
      document.body.append(flight)
      const x = roll.origin.x - centerX
      const y = roll.origin.y - centerY
      const animation = flight.animate([
        { opacity: 0, transform: `translate(${x}px, ${y}px) scale(.25) rotate(-8deg)` },
        { opacity: 1, transform: `translate(${x * .66}px, ${y * .66 - 24}px) scale(.56) rotate(-5deg)`, offset: .23 },
        { opacity: 1, transform: 'translateY(3px) scale(1.02) rotate(1deg)', offset: .81 },
        { opacity: 1, transform: 'none' },
      ], { delay, duration, easing: 'cubic-bezier(.15,.55,.3,1)', fill: 'both' })
      let removalTimer: number | undefined
      animation.onfinish = () => {
        settle(index)
        removalTimer = window.setTimeout(() => flight.remove(), 32)
      }
      return () => {
        window.clearTimeout(removalTimer)
        animation.onfinish = null
        animation.cancel()
        flight.remove()
      }
    })
    return () => cancelFlights.forEach(cancel => cancel())
  }, [roll])

  async function begin(button: HTMLButtonElement, request: () => Promise<DrawPrize[]>) {
    drawOrigin.current = button
    const bounds = button.getBoundingClientRect()
    const origin = { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 }
    setPending(true)
    try {
      const prizes = await request()
      setRevealed(new Set())
      setFinishedReveals(new Set())
      setLanded(new Set())
      queuedSkins.current.clear()
      mutedSkinChimes.current.clear()
      setSkinPreviews([])
      setRoll(previous => ({ serial: (previous?.serial ?? 0) + 1, prizes, before: economy, origin }))
      setError('')
    } catch (failure) { setError(failure instanceof Error ? failure.message : '抽奖失败。') }
    finally { setPending(false) }
  }

  function reveal(index: number, prize: DrawPrize) {
    if (!landed.has(index) || revealed.has(index)) return
    setRevealed(previous => new Set([...previous, index]))
    playLotteryRevealSound(isLotteryCard(prize) ? 'card' : 'box')
  }

  function revealAll() {
    if (!roll || !drawing || arriving) return
    const unopened = roll.prizes.map((prize, index) => ({ prize, index })).filter(({ index }) => !revealed.has(index))
    const skins = unopened.filter(({ prize }) => prize.type === 'skin')
    for (const { index } of skins.slice(1)) mutedSkinChimes.current.add(index)
    const sounds = new Set(unopened.map(({ prize }) => isLotteryCard(prize) ? 'card' : 'box'))
    setRevealed(new Set(roll.prizes.map((_, index) => index)))
    Array.from(sounds).forEach((sound, index) => playLotteryRevealSound(sound, index * .045))
  }

  function queueSkinPreview(index: number, skin: string, front: HTMLElement) {
    const chest = front.closest('.lottery-reward-object')
    if (!chest || queuedSkins.current.has(index)) return
    queuedSkins.current.add(index)
    setSkinPreviews(previous => [...previous, { index, skin, chest, playChime: !mutedSkinChimes.current.has(index) }])
  }

  return <section className="lottery-screen" aria-label={t("抽奖")}>
    <h1>{t("抽取奖励")}</h1>
    {activePreview && <LotterySkinShowcase key={activePreview.index} preview={activePreview} dismiss={dismissSkinPreview} />}
    <div className="lottery-layout" data-results={!!roll && !pending || undefined}>
      <div className="lottery-stage" data-drawing={pending}
        data-celebrate={roll?.prizes.some((prize, index) => prize.type === 'skin' && finishedReveals.has(index))}
        data-multi={roll?.prizes.length === 10}>
        {!pending && roll ?
          <div key={roll.serial} className="lottery-reveal-board">
            <p className="lottery-reveal-progress">
              <span className="lottery-reveal-progress-label">
                <span aria-hidden={!drawLocked}>{t('点击逐个揭开奖励')}</span>
                <span aria-hidden={drawLocked}>{t('抽奖结果')}</span>
              </span>
              <span> · {revealed.size - openingBoxes}/{roll.prizes.length}</span>
            </p>
            <ul ref={results} className="lottery-results" data-arriving={arriving || undefined} aria-label={t("抽奖结果")}>
              {roll.prizes.map((prize, index) => {
                const isCard = isLotteryCard(prize)
                const open = revealed.has(index)
                const finished = finishedReveals.has(index)
                const flipping = isCard && open && !finished
                const resultVisible = open && (isCard || finished)
                const cosmetic = prize.type === 'trail' || prize.type === 'frame' ? prize : undefined
                const entry = isCard ? collectionEntries.get(prize.id) : undefined
                const name = cosmetic ? t(cosmeticName(cosmetic)) : prize.type === 'skin' ? displaySkinName(prize.id, registry)
                  : displayCardName(entry?.name ?? prize.id, prize.id)
                const label = cosmetic ? cosmeticLabel[cosmetic.type] : prize.type === 'skin' ? '牌手皮肤' : prize.type === 'unit' ? '随从牌' : '游戏牌'
                return <li key={index} className="lottery-result" data-prize={open ? prize.type : undefined} data-card={isCard || undefined}
                  data-open={open || undefined} data-flipping={flipping || undefined} data-result-visible={resultVisible || undefined}>
                  <div className="lottery-reward-object" data-arrived={landed.has(index) || undefined}>
                    <div className="lottery-reward-body" onAnimationEnd={flipping ? event => {
                      if (event.target === event.currentTarget) setFinishedReveals(previous => new Set([...previous, index]))
                    } : undefined}>
                      <div className="lottery-reward-cover" aria-hidden="true">
                        {!isCard && <span className="lottery-box-lid" />}
                        <span className="lottery-reward-seal">✦</span>
                      </div>
                      {flipping && <span className="lottery-card-depth" aria-hidden="true" />}
                      {open && <div className="lottery-reward-front" aria-hidden={!resultVisible}
                        onAnimationStart={prize.type === 'skin' ? event => {
                          if (event.target === event.currentTarget) queueSkinPreview(index, prize.id, event.currentTarget)
                        } : undefined} onAnimationEnd={isCard ? undefined : event => {
                        if (event.target === event.currentTarget) setFinishedReveals(previous => new Set([...previous, index]))
                      }}>
                        {cosmetic ? <div className="reward-art lottery-cosmetic-art"><div className="lottery-cosmetic-preview">
                          <CosmeticPreview lottery prize={cosmetic} skin={economy.profile?.avatarSkin} />
                        </div></div> : <LotteryArt name={name} art={lotteryArt(prize, registry)} />}
                      </div>}
                    </div>
                    <button type="button" className="lottery-reward-button" ref={index === 0 ? firstReward : undefined}
                      disabled={!landed.has(index)}
                      tabIndex={open ? -1 : undefined} aria-disabled={open || undefined} data-click-sound="none"
                      aria-label={resultVisible ? name : t('揭开奖励 {number}', { number: index + 1 })} onClick={() => reveal(index, prize)} />
                  </div>
                  <div className="lottery-reward-description" aria-live="polite">
                    <div aria-hidden={!resultVisible}>
                      <small>{t(label)}</small><h3>{name}</h3>
                      {entry && <small className="lottery-owned">
                        <span>{t('当前持有 {count} 张', { count: copiesOwned(economy.owned, entry.id) })}</span>
                        <b aria-hidden="true">×{copiesOwned(economy.owned, entry.id)}</b>
                      </small>}
                      {cosmetic && Object.hasOwn(cosmeticSets, prize.id) && <small>{t('套装')}</small>}
                    </div>
                  </div>
                </li>
              })}
            </ul>
            {roll.prizes.length > 1 && <button type="button" className="lobby-button accent lottery-reveal-all"
              data-click-sound="none" disabled={!drawing || arriving} onClick={revealAll}>{t('全部翻开')}</button>}
            {!drawing && <button type="button" className="lobby-button lottery-return"
              disabled={drawLocked}
              onClick={() => {
                setRoll(undefined)
                requestAnimationFrame(() => {
                  const origin = drawOrigin.current
                  if (origin?.disabled) origin.closest('.lottery-dock')?.querySelector<HTMLInputElement>('.lottery-pack-options input')?.focus()
                  else origin?.focus()
                })
              }}>{t('返回抽奖')}</button>}
          </div>
        : <div className="lottery-ready" role="status">
        <Astrolabe />
          <div className="lottery-seal" aria-hidden="true"><SummoningSeal /></div>
          <p>{t(pending ? '正在抽奖' : '等待抽奖')}</p>
        </div>}
      </div>
      <aside className="lottery-dock" aria-label={t('抽奖卡包与设置')}>
        <div className="lottery-dock-body">
          {drawWithTicket && <fieldset className="lottery-ticket" disabled={drawLocked}>
            <legend>{t('新卡券 · {count} 张', { count: tickets })}</legend>
            <label>{t('选择卡包')}<select value={ticketPack} onChange={event => setSelectedTicketPack(event.target.value)}>
              {!ticketPack && <option value="">{t('所有卡包已集齐')}</option>}
              {missingByPack.map(({ pack, missing }) => <option key={pack} value={pack} disabled={!missing}>
                {displayPack(pack)} · {t('未拥有 {count} 种', { count: missing })}
              </option>)}
            </select></label>
            <button type="button" className="lobby-button accent" disabled={!ticketPackAvailable || !tickets}
              onClick={event => begin(event.currentTarget, () => drawWithTicket(ticketPack))}>{t('使用 1 张新卡券')}</button>
          </fieldset>}
          <fieldset className="lottery-packs" disabled={drawLocked}>
            <legend>{t('抽奖卡包 · 已选 {count} 个', { count: packs.length })}</legend>
            <div className="lottery-pack-options">{lotteryPacks.map(pack => {
              const included = packs.includes(pack)
              const guarded = included && packs.length === minimumLotteryPacks
              return <label key={pack}>
                <input type="checkbox" checked={included} data-click-sound={guarded ? 'blocked' : 'field'}
                  onClick={event => { if (guarded) event.preventDefault() }}
                  onChange={event => {
                    if (guarded) return
                    const next = event.target.checked ? [...packs, pack] : packs.filter(id => id !== pack)
                    setPacks(next)
                    try { if (persistPacks) localStorage.setItem(lotteryPacksKey, JSON.stringify(next)) }
                    catch { /* The current draw can still use the selection. */ }
                  }} />{displayPack(pack)}
              </label>
            })}</div>
          </fieldset>
          <div className="lottery-collection">
            <p className="lottery-progress" aria-label={t("奖池持有比例")}>{t("奖池总进度 ·")} {displayCardPoolOwnership(visibleEconomy.owned, pool)}</p>
            <p className="lottery-progress">{t('保底累计 {count} 抽', { count: visibleEconomy.skinMisses })}
              {visibleEconomy.skinMisses >= skinGuarantee && ' · ' + t('已攒 {count} 次保底', { count: Math.floor(visibleEconomy.skinMisses / skinGuarantee) })}
              {' · '}{allSkinsOwned ? t('当前暂无可抽皮肤') : t('第 {count} 抽保底', { count: skinGuarantee })}</p>
          </div>
          <details className="lottery-pack-progress">
            <summary>{t("各卡包持有进度")}</summary>
            <ul>{lotteryPacks.filter(pack => packs.includes(pack)).map(pack => <li key={pack}>
              <strong>{displayPack(pack)}</strong>
              <small>{displayCardPoolOwnership(visibleEconomy.owned, pool.filter(entry => entry.pack === pack))}</small>
            </li>)}</ul>
          </details>
          <details className="lottery-odds">
            <summary>{t('抽取概率')}</summary>
            <p>{t('基础概率：牌手皮肤 {skin}%，广场尾迹 {trail}%，头像边框 {frame}%，卡牌 {cards}%。',
              { skin: lotteryOdds.skin * 100, trail: (lotteryOdds.cosmetics * 50).toFixed(1), frame: (lotteryOdds.cosmetics * 50).toFixed(1),
                cards: Math.round((1 - lotteryOdds.skin - lotteryOdds.cosmetics) * 100) })}</p>
            <p>{t('卡牌中随从牌占 {units}%，游戏牌占 {actions}%。尾迹或头像框集齐后，装饰抽取会优先发另一种。皮肤或装饰奖池抽空后，改发卡牌。',
              { units: lotteryOdds.unitAmongCards * 100, actions: (1 - lotteryOdds.unitAmongCards) * 100 })}</p>
          </details>
          <details className="lottery-pack-progress lottery-cosmetic-pool">
            <summary>{t('抽奖装饰一览')}</summary>
            {cosmeticKinds.map(kind => <section key={kind}>
              <h3>{t(cosmeticLabel[kind])}</h3>
              <ul>{Object.entries(cosmeticCatalog[kind]).map(([id, name]) => {
                const prize = cosmeticPrize(kind, id)!
                const status = visibleEconomy.revokedRewards?.includes(kind + ':' + id) ? '暂停发放'
                  : unlockedCosmetic(visibleEconomy.cosmetics, prize) ? '已拥有' : '可抽取'
                return <li key={id}><span className="lottery-pool-cosmetic-preview"><CosmeticPreview lottery prize={prize} /></span>
                  <strong>{t(name)}</strong><small>{t(status)}</small></li>
              })}</ul>
            </section>)}
          </details>
        </div>
        <div className="lottery-dock-footer">
          {error && <p className="lottery-error" role="alert">{t(error)}</p>}
          <div className="lottery-actions">
            <button className="lobby-button" type="button" disabled={drawLocked || economy.coins < lotteryPrice}
              onClick={event => begin(event.currentTarget, () => draw(packs, 1))}><strong>{t("抽取一次")}</strong><span>{t('{amount} 金币', { amount: lotteryPrice })}</span></button>
            <button className="lobby-button accent" type="button" disabled={drawLocked || economy.coins < lotteryPrice * 10}
              onClick={event => begin(event.currentTarget, () => draw(packs, 10))}><strong>{t("十连抽")}</strong><span>{t('{amount} 金币', { amount: lotteryPrice * 10 })}</span></button>
          </div>
        </div>
      </aside>
    </div>
  </section>
}

export function RankScreen({ rank, mode, rating, filters }: { rank: RankStats; mode?: string; rating?: RankedRating; filters?: ReactNode }) {
  const heading = <h2>{rating ? <RatingStatus rating={rating} /> : t(mode ?? '本地战绩')}</h2>
  return <section className="lobby-panel rank-panel" aria-label={t(rating ? '牌手段位' : '牌手战绩')}>
    {filters ? <header className="rank-panel-heading">{heading}{filters}</header> : heading}
    <dl>
      {([['完成对局', rank.played], ['胜场', rank.wins], ['负场', rank.losses], ['平局', rank.draws],
        ['胜率', (winRate(rank) / 100).toFixed(2) + '%'],
        ...(rating && rankOf(rating) ? [['历史最高', t(rankName(rankForPoints(rating.highestPoints))) + ' · ' + rating.highestPoints + ' RP']] as const : []),
        ['连胜／连败', rank.streak]] as const).map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}
    </dl>
  </section>
}

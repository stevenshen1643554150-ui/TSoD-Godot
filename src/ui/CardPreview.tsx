import { OriginalArtwork } from './OriginalArtwork'
import { t } from "./language"
import { memo, useEffect, useImperativeHandle, useLayoutEffect, type RefObject, useRef, useState, type HTMLAttributes, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { laneName, type Card, type CardDefinition, type Catalog, type GameState, type Player, type Unit, type UnitDefinition } from '../engine/model'
import { CardMarks, cardMarksOf, type CardMark } from './CardMarks'
import { unitAttributesText, type UnitDetails } from './unitDetails'
import { KeywordDefinitions } from './KeywordReference'
import { LinkedCardDescription } from './CollectionDetails'
import { cardDescriptionPresentation, displayCardName } from './cardLanguage'
import { keywordsInText, phantomKeyword } from './keywords'
import { hasUnitArt, unitArtUrl } from './unitArt'
import { unitArtworkId } from './unitArtworkId'
import { GameCardArtwork } from './GameCardArtwork'
import { useArtworkPreview, type ArtworkSurface } from './artworkPreview'

export const cardType = { audio: '音轨', image: '影像', cipher: '密文', plugin: '插件' }
export const cardGlyph = { audio: '◈', image: '▧', cipher: '◆', plugin: '⚙' }

export type PreviewDetails = {
  name: string
  caption: string
  description: string
  appearanceCondition?: string
  tone: CardDefinition['type'] | UnitDefinition['appearance']
  glyph: string
  art?: string
  cardId?: string
  initialDurability?: CardDefinition['durability']
  unitId?: string
  definitionId?: string
  marks?: readonly CardMark[]
  unitStatus?: Unit['status']
  unitDetails?: UnitDetails
  battleUnitId?: Unit['id']
}
type PreviewProps = HTMLAttributes<HTMLElement> & { 'data-preview-trigger': '' }
export type PreviewBinding = (key: string, details: PreviewDetails) => PreviewProps
type Inspection<T> = { key: string; anchor: HTMLElement; details: T; touch: boolean; close: () => void;
  interaction?: { enter: () => void; leave: () => void; pin: (pinned: boolean) => void } }
type PreviewState = Inspection<PreviewDetails>
const previewId = 'battle-card-preview'
const holdTime = 480
const holdDistance = 12

export function previewOfCard(card: CardDefinition, caption = cardType[card.type], instance?: Card): PreviewDetails {
  return { name: card.name, caption, description: card.description, tone: card.type, glyph: cardGlyph[card.type],
    cardId: card.id,
    initialDurability: card.type === 'image' || card.type === 'plugin'
      ? card.durability === null ? null : instance?.pluginDurability ?? card.durability : undefined,
    marks: instance && cardMarksOf(instance) }
}

export function unitStateLabel(unit: Unit) {
  return unit.status === 'DORMANT' ? t('休眠') + ' ' + unit.sleep : unit.status === 'NOT_DEPLOYED' ? t('待入场') : t('存活')
}

export function unitPreviewDetails(unit: Unit, enemy: boolean, catalog: Catalog, details: UnitDetails, player: Player, state: GameState): PreviewDetails {
  const definition = catalog.units[unit.definitionId]
  return {
    name: definition.name,
    caption: t(enemy ? '对手' : '己方') + ' · ' + t(laneName[unit.lane] + '路') + ' · ' + unitStateLabel(unit),
    description: unitAttributesText(state, player, unit, catalog) + '\n' + (definition.description ?? '随从说明待录入。'),
    tone: definition.appearance, glyph: '◇', unitId: unitArtworkId(unit, { state, catalog }), definitionId: unit.definitionId,
    unitStatus: unit.status, unitDetails: details, battleUnitId: unit.id,
  }
}

function LooseIllustration({ art, surface }: { art: string; surface: ArtworkSurface }) {
  const image = useArtworkPreview(art, surface)
  if (surface === 'original' && image.src) return <OriginalArtwork key={image.src} src={image.src} />
  return image.src ? <img key={image.src} {...image} alt="" draggable={false} decoding="async" /> : null
}

export const GameCardPicture = memo(function GameCardPicture({ cardId, art, glyph, artSurface = 'card' }: {
  cardId?: string; art?: string; glyph: string; artSurface?: ArtworkSurface
}) {
  return <span className="game-card-picture" aria-hidden="true">
    <span className="game-card-glyph">{glyph}</span>
    {cardId ? <GameCardArtwork quick={artSurface === 'original'} cardId={cardId} art={art} artSurface={artSurface} />
      : art && <LooseIllustration art={art} surface={artSurface} />}
  </span>
})

export function DisplayCardArt({ cardId, unitId, art, glyph, className }: {
  cardId?: string; unitId?: string; art?: string; glyph: string; className?: string
}) {
  return <span className={'display-card-art card-art' + (className ? ' ' + className : '')} aria-hidden="true">
    <GameCardPicture cardId={cardId} art={(unitId && unitArtUrl(unitId)) || art} glyph={glyph} artSurface="original" />
  </span>
}

type InspectionOptions<T> = {
  touchOnly?: boolean
  keepFocusOnLeave?: boolean
  openOnClick?: boolean
  interactive?: (details: T) => boolean
}

export function useInspection<T>(id: string, {
  touchOnly = false, keepFocusOnLeave = false, openOnClick = false, interactive,
}: InspectionOptions<T> = {}) {
  const [current, setCurrent] = useState<Inspection<T> | null>(null)
  const cancelPress = useRef<(() => void) | null>(null)
  const hideTimer = useRef<number | undefined>(undefined)
  const pinned = useRef(false)

  useEffect(() => () => { cancelPress.current?.(); window.clearTimeout(hideTimer.current) }, [])

  useEffect(() => {
    if (!current) return
    const close = current.close
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !pinned.current) close() }
    const outside = (event: MouseEvent) => {
      if (!current.interaction || !pinned.current && !(event.target instanceof Node && document.getElementById(id)?.contains(event.target))) close()
    }
    if (!current.touch) document.addEventListener('click', outside, true)
    document.addEventListener('keydown', escape)
    window.addEventListener('blur', close)
    return () => {
      document.removeEventListener('click', outside, true)
      document.removeEventListener('keydown', escape)
      window.removeEventListener('blur', close)
    }
  }, [current, id])

  function startPress(event: ReactPointerEvent<HTMLElement>, show: (anchor: HTMLElement, touch: boolean) => void) {
    if (event.pointerType !== 'touch' || !event.isPrimary ||
        !(event.target instanceof Element) || event.target.closest('[data-preview-trigger]') !== event.currentTarget) return
    cancelPress.current?.()
    const anchor = event.currentTarget
    const { pointerId, clientX, clientY } = event
    const controller = new AbortController()
    const options = { capture: true, signal: controller.signal }
    let consumeClick = false
    let releaseTimer: number | undefined
    const holdTimer = window.setTimeout(() => {
      if (anchor.isConnected) {
        consumeClick = true
        show(anchor, true)
      }
    }, holdTime)
    const cleanup = () => {
      window.clearTimeout(holdTimer)
      window.clearTimeout(releaseTimer)
      controller.abort()
      if (cancelPress.current === cleanup) cancelPress.current = null
    }
    cancelPress.current = cleanup
    const cancelHold = () => {
      consumeClick = true
      window.clearTimeout(holdTimer)
    }
    window.addEventListener('pointermove', move => {
      if (move.pointerId === pointerId && Math.hypot(move.clientX - clientX, move.clientY - clientY) > holdDistance) cancelHold()
    }, options)
    window.addEventListener('scroll', cancelHold, options)
    window.addEventListener('pointerdown', cleanup, options)
    window.addEventListener('blur', event => { if (event.target === window) cleanup() }, options)
    const end = (pointer: PointerEvent) => {
      if (pointer.pointerId !== pointerId) return
      window.clearTimeout(holdTimer)
      if (consumeClick) releaseTimer = window.setTimeout(cleanup, 800)
      else cleanup()
    }
    window.addEventListener('pointerup', end, options)
    window.addEventListener('pointercancel', end, options)
    window.addEventListener('contextmenu', menu => {
      if (menu.target instanceof Node && anchor.contains(menu.target)) menu.preventDefault()
    }, options)
    window.addEventListener('click', click => {
      if (!consumeClick) return
      click.preventDefault()
      click.stopImmediatePropagation()
      cleanup()
    }, options)
  }

  function bind(key: string, details: T): PreviewProps {
    const enter = () => window.clearTimeout(hideTimer.current)
    const close = () => { enter(); pinned.current = false; setCurrent(null) }
    const hide = (anchor: HTMLElement, hoverOnly = false) => setCurrent(previous =>
      !previous?.touch && previous?.anchor === anchor && (!hoverOnly || !previous.interaction) ? null : previous)
    const leave = (anchor: HTMLElement) => {
      enter()
      if (!pinned.current) hideTimer.current = window.setTimeout(() => hide(anchor), 230)
    }
    const show = (anchor: HTMLElement, touch = false, hover = false) => {
      if (pinned.current) return
      enter()
      setCurrent(previous => previous?.touch && !touch ? previous : { key, anchor, details, touch, close,
        interaction: !hover && interactive?.(details)
          ? { enter, leave: () => leave(anchor), pin: value => { enter(); pinned.current = value } }
          : undefined,
      })
    }
    return {
      'data-preview-trigger': '',
      'aria-describedby': current?.key === key && !current.touch ? id : undefined,
      onClick: openOnClick ? event => show(event.currentTarget, true) : undefined,
      onPointerDown: event => startPress(event, show),
      onPointerEnter: event => { if (!touchOnly && event.pointerType !== 'touch') show(event.currentTarget, false, true) },
      onPointerLeave: event => {
        if (!keepFocusOnLeave || !event.currentTarget.matches(':focus-visible')) {
          hide(event.currentTarget, true)
        }
      },
      onFocus: event => {
        if (!touchOnly && event.target === event.currentTarget && event.currentTarget.matches(':focus-visible')) show(event.currentTarget)
      },
      onBlur: event => { if (interactive?.(details)) leave(event.currentTarget); else hide(event.currentTarget) },
    }
  }
  // Focus can open a preview in the same event batch as a menu selection.
  // Clear the queued preview too, without dismissing long-press inspection.
  function dismissHover() {
    if (pinned.current) return
    window.clearTimeout(hideTimer.current)
    setCurrent(previous => previous?.touch ? previous : null)
  }
  return { bind, current, dismissHover }
}

export const useCardPreview = (options?: Parameters<typeof useInspection<PreviewDetails>>[1]) =>
  useInspection<PreviewDetails>(previewId, { ...options, interactive: () => true })

// Hovering a unit or card must not re-render the board. Resolve units against
// the current animation frame so ownership and visibility can change in place.
// A unit needs only its id until the preview actually opens. Avoid formatting
// attributes for every slot on every combat frame.
type BattlePreview = PreviewDetails | Unit['id']
export type BattlePreviewBinding = (key: string, details: BattlePreview) => PreviewProps
const useBattleInspection = () => useInspection<BattlePreview>(previewId, { interactive: () => true })
type HoverHandle = Pick<ReturnType<typeof useBattleInspection>, 'bind' | 'dismissHover'>
type ReadUnit = (key: string) => PreviewDetails | undefined

function livePreview(current: Inspection<BattlePreview>, readUnit: ReadUnit): PreviewState | null {
  if (!current.anchor.isConnected) return null
  const source = current.details
  if (typeof source !== 'string' && !source.battleUnitId) return { ...current, details: source }
  const details = readUnit(typeof source === 'string' ? source : source.battleUnitId!)
  return details ? { ...current, details } : null
}

function BattleHoverLayer({ handle, readUnit }: { handle: RefObject<HoverHandle | null>; readUnit: ReadUnit }) {
  const { current, bind, dismissHover } = useBattleInspection()
  const preview = current && livePreview(current, readUnit)
  useImperativeHandle(handle, () => ({ bind, dismissHover }))
  useLayoutEffect(() => {
    if (current && !preview) current.close()
  })
  useLayoutEffect(() => {
    if (!current) return
    const { anchor } = current
    anchor.setAttribute('aria-describedby', previewId)
    return () => {
      if (anchor.getAttribute('aria-describedby') === previewId) anchor.removeAttribute('aria-describedby')
    }
  }, [current])
  return preview && <CardPreview preview={preview} />
}

export function useBattleCardPreview() {
  const main = useBattleInspection()
  const handle = useRef<HoverHandle | null>(null)
  const bind: BattlePreviewBinding = (key, details) => {
    const props = main.bind(key, details)
    return {
      ...props,
      onPointerEnter(event) {
        if (event.pointerType === 'mouse' && !main.current && handle.current) {
          handle.current.bind(key, details).onPointerEnter?.(event)
        } else props.onPointerEnter?.(event)
      },
      onPointerLeave(event) {
        handle.current?.bind(key, details).onPointerLeave?.(event)
        if (main.current) props.onPointerLeave?.(event)
      },
    }
  }
  return {
    current: main.current, bind,
    renderPreview(readUnit: ReadUnit) {
      if (!main.current) return <BattleHoverLayer handle={handle} readUnit={readUnit} />
      const preview = livePreview(main.current, readUnit)
      return preview && <CardPreview preview={preview} />
    },
    dismissHover() {
      handle.current?.dismissHover()
      main.dismissHover()
    },
  }
}

export function usePreviewPosition(anchor: HTMLElement | null, layoutKey: unknown) {
  const frame = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = frame.current
    if (!element || !anchor) return
    const source = anchor
    const margin = 10
    const viewport = window.visualViewport
    const place = () => {
      const bounds = source.getBoundingClientRect()
      const { clientWidth, clientHeight } = document.documentElement
      const viewLeft = viewport?.offsetLeft ?? 0
      const viewTop = viewport?.offsetTop ?? 0
      const viewWidth = viewport?.width ?? clientWidth
      const viewHeight = viewport?.height ?? clientHeight
      const viewRight = viewLeft + viewWidth
      const viewBottom = viewTop + viewHeight
      if (!source.isConnected || bounds.bottom < viewTop || bounds.top > viewBottom ||
          bounds.right < viewLeft || bounds.left > viewRight) {
        element.style.visibility = 'hidden'
        return
      }
      element.style.setProperty('--preview-visible-width', Math.max(0, viewWidth - margin * 2) + 'px')
      element.style.setProperty('--preview-visible-height', Math.max(0, viewHeight - margin * 2) + 'px')
      const { width, height } = element.getBoundingClientRect()
      const insetX = Math.min(margin, Math.max(0, (viewRight - viewLeft - width) / 2))
      const insetY = Math.min(margin, Math.max(0, (viewBottom - viewTop - height) / 2))
      const leftSpace = bounds.left - viewLeft - margin
      const rightSpace = viewRight - bounds.right - margin
      let left = bounds.left + (bounds.width - width) / 2
      let top = bounds.top + (bounds.height - height) / 2
      if (Math.max(leftSpace, rightSpace) >= width) {
        left = rightSpace >= leftSpace ? bounds.right + margin : bounds.left - width - margin
      } else {
        const above = bounds.top - viewTop - margin
        const below = viewBottom - bounds.bottom - margin
        top = below >= above ? bounds.bottom + margin : bounds.top - height - margin
      }
      element.style.left = Math.max(viewLeft + insetX, Math.min(left, viewRight - width - insetX)) + 'px'
      element.style.top = Math.max(viewTop + insetY, Math.min(top, viewBottom - height - insetY)) + 'px'
      element.style.visibility = 'visible'
    }
    place()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(place)
    observer?.observe(element)
    observer?.observe(source)
    viewport?.addEventListener('resize', place)
    viewport?.addEventListener('scroll', place)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      observer?.disconnect()
      viewport?.removeEventListener('resize', place)
      viewport?.removeEventListener('scroll', place)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [anchor, layoutKey])
  return frame
}

export function InspectionPopup<T>({ inspection, id, className, name, children, tone, unitStatus }: {
  inspection: Inspection<T>; id: string; className: string; name: string; children: ReactNode
  tone?: string; unitStatus?: Unit['status']
}) {
  const { anchor, details, touch, close, interaction } = inspection
  const frame = usePreviewPosition(touch ? null : anchor, details)
  const closeButton = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => { if (touch) closeButton.current?.focus({ preventScroll: true }) }, [touch])
  const popup = <div ref={frame} id={id} role={touch ? 'dialog' : interaction ? 'group' : 'tooltip'} aria-label={touch || interaction ? name : undefined}
    aria-modal={touch || undefined} className={'card-preview ' + className + (touch ? ' touch-preview' : interaction ? ' linked-preview' : '')}
    onPointerEnter={interaction?.enter} onPointerLeave={interaction?.leave} onFocus={interaction?.enter} onBlur={interaction?.leave}
    data-card-tone={tone} data-unit-status={unitStatus}>
    {touch && <button ref={closeButton} type="button" className="touch-preview-close lobby-button quiet" onClick={close}>{t("关闭")}</button>}
    {children}
  </div>
  return createPortal(touch ? <div className="touch-preview-scrim" data-action-ui onClick={event => {
    event.stopPropagation()
    if (event.target === event.currentTarget) close()
  }}>{popup}</div> : popup, document.body)
}

export function CardPreview({ preview, catalog = false, actions }: { preview: PreviewState; catalog?: boolean; actions?: ReactNode }) {
  const { details } = preview
  const id = details.definitionId ?? details.cardId ?? details.unitId
  const unitDetails = details.unitDetails
  const activeKeywords = [...(unitDetails?.keywords ?? []), ...(details.marks?.includes('phantom') ? [phantomKeyword] : [])]
  const keywords = [...activeKeywords, ...keywordsInText(cardDescriptionPresentation(details.description, id, 'zh').text)
    .filter(keyword => !activeKeywords.some(active => active.name === keyword.name))]
  const illustrated = !!details.unitId && hasUnitArt(details.unitId)
  const name = displayCardName(details.name, id)
  return <InspectionPopup inspection={preview} id={previewId} name={name}
    className={'card-surface' + (unitDetails || illustrated ? ' unit-preview' : '') +
      (catalog ? ' collection-preview' : '')}
    tone={details.tone} unitStatus={details.unitStatus}>
    <div className="preview-label"><small>{t(details.caption)} <CardMarks marks={details.marks} /></small><strong>{name}</strong></div>
    {actions}
    <DisplayCardArt className={details.appearanceCondition ? 'preview-art catalog-only-art' : 'preview-art'}
      cardId={details.cardId} unitId={details.unitId} art={details.art} glyph={details.glyph} />
    <LinkedCardDescription text={details.description} id={id} includeKeywords={false} onLinkDialog={open => {
      preview.interaction?.pin(open)
      if (!open && !preview.touch) preview.close()
    }} />
    {details.appearanceCondition && <p><em>{t(details.appearanceCondition)}</em></p>}
    {details.initialDurability !== undefined && <p>{t("初始耐久")} {details.initialDurability ?? '∞'}</p>}
    {unitDetails?.marks && <p>{t("印记")} {unitDetails.marks.count}/{unitDetails.marks.limit ?? '∞'}</p>}
    {!!unitDetails?.skillLimits.length && <p aria-label={t('技能使用次数')}>{t('技能次数 ·')} {unitDetails.skillLimits.join(' · ')}</p>}
    <KeywordDefinitions keywords={keywords} />
    {!!unitDetails?.influences.length && <p className="unit-influences">{t('受影响 · ')}{unitDetails.influences.map(name => displayCardName(t(name))).join(t('、'))}</p>}
  </InspectionPopup>
}

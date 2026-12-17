import type { GameEvent, LogCard, PlayerId } from '../engine/events'
import type { PlayerSkinId } from '../data/playerSkins'
import type { Catalog, GameState } from '../engine/model'
import { skillSubject } from '../engine/skillOutcome'
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { BattleIcon, ConcealedUnitIcon, type BattleIconName } from './BattleIcon'
import { BattleLogMaterial, type BattleLogMaterialName } from './BattleLogMaterial'
import { cardGlyph, GameCardPicture } from './CardPreview'
import { hasCardLogObject, isHiddenLogSubject, isLogInspection, logEvents, logObjectCardOf, type DamageLogRow, type LogKind, type LogTurnTint, type logPilePlacement } from './battleLog'
import { PlayerSkinAvatar } from './PlayerSkin'
import type { PlayerSkins } from './playerSkins'
import { UnitArt } from './unitArt'

const groupIcon = {
  turns: 'trophy', dice: 'dice', battle: 'health', field: 'crossedSwords', cards: 'deck',
  support: 'cipherSeal', skills: 'spark', costs: 'spark', effects: 'spark',
} as const satisfies Record<(typeof logEvents)[LogKind][1], BattleIconName>

const transferIcons: Partial<Record<LogKind, BattleIconName>> = {
  DRAW: 'deck', HAND_INSERT: 'hand', DECK_INSERT: 'deck', DISCARD_INSERT: 'discard', DISCARD: 'discard',
  PLACE_IMAGE: 'projector', PLACE_CIPHER: 'cipherSeal',
}

const burningEvents = new Set<LogKind>(['CARD_DESTROY', 'CIPHER_DESTROY', 'IMAGE_DESTROY', 'PLUGIN_DESTROY'])
const piles = new Set<LogKind>(['DECK_SHUFFLE', 'DECK_REORDER'])
type LogSymbol = BattleIconName | BattleLogMaterialName
const materialNames: ReadonlySet<LogSymbol> = new Set(['deck', 'discard', 'exile', 'mark', 'plugin', 'silence', 'stun'])

function symbol(name: LogSymbol) {
  return materialNames.has(name) ? <BattleLogMaterial name={name as BattleLogMaterialName} /> : <BattleIcon name={name as BattleIconName} />
}

function face(content: ReactNode, className = '') {
  return <span className={'log-face ' + className}>{content}</span>
}

function LogRowPreview({ anchor, turnTint, children }: {
  anchor: RefObject<HTMLSpanElement | null>; turnTint: LogTurnTint; children: ReactNode
}) {
  const preview = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const source = anchor.current
    const panel = preview.current
    const list = source?.closest('ol')
    if (!source || !panel || !list) return
    panel.style.setProperty('--battle-log-face-height', getComputedStyle(source).getPropertyValue('--battle-log-face-height'))
    const update = () => {
      const bounds = source.getBoundingClientRect()
      const visible = list.getBoundingClientRect()
      if (bounds.bottom <= visible.top || bounds.top >= visible.bottom) {
        panel.style.visibility = 'hidden'
        return
      }
      const left = Math.max(4, bounds.left - 4)
      const scale = Math.min(1, Math.max(1, window.innerWidth - left - 4) / panel.offsetWidth)
      const height = panel.offsetHeight * scale
      panel.style.left = `${left}px`
      panel.style.top = `${Math.max(4, Math.min(window.innerHeight - height - 4, bounds.top + (bounds.height - height) / 2))}px`
      panel.style.scale = String(scale)
      panel.style.visibility = 'visible'
    }
    const observer = new ResizeObserver(update)
    observer.observe(source)
    observer.observe(panel)
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    update()
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  }, [anchor])
  return createPortal(<div ref={preview} className="log-row-preview" aria-hidden="true">
    <span className="log-sequence" data-log-turn={turnTint}>{children}</span>
  </div>, document.body)
}

export function BattleLogFace({ event, kind, card, unitId, state, viewer, reveal, catalog, placement, skins, actorSkin, turnTint, preview, damage, collapsed }: {
  event: GameEvent; state: GameState; viewer?: PlayerId; reveal?: boolean; skins: PlayerSkins; actorSkin?: PlayerSkinId
  kind: LogKind; card?: LogCard; unitId?: string; catalog: Catalog; placement?: ReturnType<typeof logPilePlacement>
  turnTint: LogTurnTint; preview?: boolean; damage?: DamageLogRow; collapsed: boolean
}) {
  const anchor = useRef<HTMLSpanElement>(null)
  const definition = card ? catalog.cards[card.definitionId] : logObjectCardOf(event, viewer, catalog, reveal)
  const transfer = transferIcons[kind]
  const isRoll = kind === 'ROLL_DICE' || kind === 'SYSTEM_ROLL_DICE'
  const skin = isRoll && typeof event.context.logRollerSkin === 'string' ? event.context.logRollerSkin : actorSkin ?? skins[event.playerId]
  const avatar = skin ? <PlayerSkinAvatar skin={skin} className="log-portrait" artSurface="icon" /> : symbol('playerObject')
  const unitPortrait = (id?: string) => <UnitArt unitId={id} surface="detail" artSurface="icon" fallback={symbol('unitObject')} />
  const object = (id: string, record = event, recordedSubject = record.logSubjects?.find(subject => subject.id === id)) => {
    const subject = (record.logSource?.id === id ? record.logSource : undefined) ??
      recordedSubject ?? skillSubject(state, id)
    if (!subject) return undefined
    if (subject.id === subject.owner) {
      const skin = subject.owner === event.playerId ? actorSkin ?? skins[subject.owner] : skins[subject.owner]
      return skin ? <PlayerSkinAvatar skin={skin} className="log-portrait" artSurface="icon" /> : symbol('playerObject')
    }
    return isHiddenLogSubject(subject, viewer, reveal) ? <ConcealedUnitIcon /> : unitPortrait(subject.definitionId)
  }
  const value = kind === 'RECEIVE_DAMAGE' || kind === 'LOSE_HEALTH' ? -(event.damageOutcome?.lifeLost ?? event.settledValue ?? 0)
    : kind === 'HEAL' ? event.settledValue : undefined
  const rolled = event.result?.points ?? event.settledValue
  const sourceUnit = unitId
  const sourceRecord = damage?.action?.type === 'ATTACK' || damage?.action?.type === 'SKILL_EFFECT' ? damage.action : event
  const targetFirst = !damage && value !== undefined ? event.targets[0] : undefined
  const first = targetFirst && object(targetFirst) ||
    (kind === 'SYSTEM_ROLL_DICE' ? symbol('systemObject') :
      piles.has(kind) ? symbol('deck') :
      definition ? <GameCardPicture cardId={definition.id} glyph={cardGlyph[definition.type]} artSurface="icon" /> :
      hasCardLogObject(event, kind) ? <ConcealedUnitIcon /> :
      sourceUnit ? unitPortrait(sourceUnit) :
      object(sourceRecord.sourceId, sourceRecord) ?? avatar)
  const action: LogSymbol = transfer
    ? kind === 'DRAW' ? 'drawCard' : placement === 'top' ? 'insertTop' : placement === 'bottom' ? 'insertBottom' : 'insertCard'
    : burningEvents.has(kind) ? 'burningCard' : kind === 'CARD_REMOVE' ? 'exile' : kind === 'PLACE_PLUGIN' || kind === 'PLUGIN_TRANSFER' ? 'plugin' :
    isLogInspection(event) ? 'eye' : kind === 'ATTACK' ? 'attack' : kind === 'SKILL_EFFECT' ? 'spark' :
    kind === 'IMAGE_ACTIVATE' ? 'projector' : kind === 'CIPHER_TRIGGER' ? 'cipherSeal' :
    kind === 'ADD_STUN' || kind === 'REMOVE_STUN' ? 'stun' :
    card?.action === 'draw' ? 'drawHand' : card?.action === 'inspect' ? 'eye' :
    card?.action === 'discard' ? 'discard' : groupIcon[logEvents[kind][1]]
  const keyword = (event.logChanges ?? event.skillLog?.changes)?.flatMap(item => item.changes)
    .find(change => change.field === '印记' || change.field === '沉默')
  const layerSign = kind === 'ADD_STUN' || kind === 'ADD_SLEEP' ? '+' :
    kind === 'REMOVE_STUN' || kind === 'REMOVE_SLEEP' || kind === 'IMAGE_DECAY' || kind === 'PLUGIN_DECAY' ? '−' : undefined
  const cardRelease = card?.action === 'draw' || card?.action === 'inspect' || card?.action === 'discard'
  // Hidden images still fetch and decode. Mount the secondary faces only
  // inside the expanded list or the active row's floating preview.
  const primary = face(first, 'log-first-object')
  const faces = collapsed && !preview ? primary : damage ? <>
    {primary}
    {[...new Set([...damage.targets.keys(), ...damage.effects?.keys() ?? []])].map(id => {
      const hit = damage.targets.get(id)
      const effect = damage.effects?.get(id)
      return <span className="log-target" key={id}>
        {face(<>{object(id, hit?.event, effect?.subject) ?? <ConcealedUnitIcon />}
          <b className={'log-damage-amount' + (!hit ? ' log-effect-amount' : '')}>{hit ? '−' + hit.amount : effect?.badge}</b></>)}
      </span>
    })}
  </> : <>
      {primary}
      {isRoll ? face(<>
        {kind === 'ROLL_DICE' && skin && <PlayerSkinAvatar skin={skin} className="log-portrait" artSurface="icon" />}
        <BattleIcon name="dice" />
        {typeof rolled === 'number' && <span className="log-dice-points">{rolled}</span>}
      </>, 'log-face-dice') : value !== undefined ? face(<span className={value > 0 ? 'log-gain' : 'log-loss'}>{value > 0 ? '+' : ''}{value}</span>)
        : face(<>{symbol(action)}{(layerSign || cardRelease) && <span className="log-action-mark">{layerSign ?? '✦'}</span>}</>,
          action === 'burningCard' ? 'log-face-burn' : '')}
      {transfer ? face(symbol(kind === 'DRAW' ? 'hand' : transfer))
        : event.targets.filter(id => id !== event.sourceId && id !== targetFirst).map(id => {
          const target = object(id)
          return target && <span className="log-target" key={id}>{face(target)}</span>
        })}
      {keyword && face(<>{symbol(keyword.field === '印记' ? 'mark' : 'silence')}
        <span className="log-action-mark">{keyword.after > keyword.before ? '+' : '−'}</span></>)}
    </>
  return <>
    <span ref={anchor} className="log-sequence" data-log-turn={turnTint} aria-hidden="true">{collapsed ? primary : faces}</span>
    {preview && <LogRowPreview anchor={anchor} turnTint={turnTint}>{faces}</LogRowPreview>}
  </>
}

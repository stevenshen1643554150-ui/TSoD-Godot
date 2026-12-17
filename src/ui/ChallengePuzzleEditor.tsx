import { t } from "./language"
import { useState } from 'react'
import { battleCatalog, packNames } from '../data/collection'
import { challengeUnitMaxHealth, setChallengeRound, swapChallengeLanes, syncChallengeSceneStatuses } from '../data/challenges'
import { attackOf, commands, currentHealthValue, handLimit, handLimitOf, isDerivedCard, lanes, naturalEnergyCap, originalHealthOf,
  playerDisplayKeywords, roundNumber, statLabel, type Card, type CardDefinition, type GameState, type Lane, type MatchCounter,
  type Player, type PriorCardUsage, type RemovedCard, type Unit } from '../engine/model'
import { createUnit } from '../engine/setup'
import { packUsageTotal, usageCardTypes, wulinPluginFamilies } from '../engine/matchCardUsage'
import { diceChances, diceSizes, dieSize, dieWeightsWithProbability } from '../engine/dice'
import { cardDamageBonus as totalCardDamageBonus } from '../engine/auras'
import { displayKeyword } from './KeywordReference'
import { characterKeyword, combatKeywords } from './keywords'
import { UnitArt } from './unitArt'
import { CardPreview, previewOfCard, useCardPreview, type PreviewBinding } from './CardPreview'
import { unitDetails } from './unitDetails'
import { displayCardName, displayPack } from './cardLanguage'
import { ChallengeDelayedEffects } from './ChallengeDelayedEffects'

const laneLabels = { left: '左路', middle: '中路', right: '右路' }
const statusLabels = { ALIVE: '已入场', NOT_DEPLOYED: '未入场', DORMANT: '休眠' }
const burdenLabels = { PLAY_CARD: '出牌', ATTACK: '攻击', SWAP: '换位', ENTER: '入场' }
const zones = [
  ['hand', '手牌'], ['deck', '牌堆'], ['discard', '弃牌堆'], ['ciphers', '场上密文'], ['destroyed', '已销毁'], ['removed', '移出对局区'],
] as const
const cardTypeLabels = { audio: '音轨', image: '影像', cipher: '密文', plugin: '插件' }
const unitDefinitions = Object.values(battleCatalog.units)
const cardDefinitions = Object.values(battleCatalog.cards)
const upgradedPluginIds = new Set(cardDefinitions.flatMap(card => card.pluginUpgrade ? [card.pluginUpgrade] : []))
const imageDefinitions = cardDefinitions.filter(card => card.type === 'image')
const pluginDefinitions = cardDefinitions.filter(card => card.type === 'plugin')
const wulinPlugins = wulinPluginFamilies(battleCatalog)
const usagePacks = Object.keys(packNames)
const puzzleUnitBuffs = ['block', 'taunt', 'cardImmune', 'cunning', 'keen', 'prudent', 'frenzy', 'evade', 'tough', 'sweep', 'chain'] as const
const playerRuleKeywords = [
  ['chain', 'chain'], ['block', 'block'], ['taunt', 'taunt'], ['cardImmune', 'cardImmune'],
  ['cunning', 'cunning'], ['tough', 'tough'], ['damageImmune', 'damageImmune'], ['skipDraw', 'skipNextTurnDraw'],
] as const

function newCard(definitionId: string): Card {
  const derived = battleCatalog.cards[definitionId].derivedOnly && !upgradedPluginIds.has(definitionId)
  return { id: crypto.randomUUID(), definitionId, ...(derived && { derived: true }) }
}

export function PuzzleNumber({ label, value, change, min, max, disabled }: {
  label: string; value: number; change: (value: number) => void; min?: number; max?: number; disabled?: boolean
}) {
  const [input, setInput] = useState<string>()
  return <label>{label}
    <input type="number" step={1} min={min} max={max} required disabled={disabled} value={input ?? value}
      onChange={event => {
        const field = event.currentTarget
        const next = field.valueAsNumber
        const valid = field.validity.valid && Number.isSafeInteger(next)
        setInput(valid ? undefined : field.value)
        if (valid) change(next)
      }}
      onBlur={() => setInput(undefined)} />
  </label>
}

function PuzzleUnit({ unit, scene, player, preview, change, swap }: {
  unit: Unit; scene: GameState; player: Player; preview: PreviewBinding; change: (unit: Unit) => void
  swap: (lane: Lane) => void
}) {
  const turn = scene.turn
  const definition = battleCatalog.units[unit.definitionId]
  const { active, passive = [] } = definition.skills
  const healthLimit = challengeUnitMaxHealth(unit)
  const originalAttack = unit.baseAttack + unit.permanentAttackModifier
  const originalHealth = originalHealthOf(unit)
  const attack = attackOf(unit)
  const plugin = unit.plugin
  const equipped = plugin && battleCatalog.cards[plugin.card.definitionId]
  const minimumMaxHealth = unit.status === 'ALIVE' ? 1 : 0
  function changeHealthStats(next: Unit) {
    change({ ...next, currentHealth: Math.min(next.currentHealth, challengeUnitMaxHealth(next)) })
  }
  function withStatus(next: Unit, status: Unit['status']): Unit {
    const updated = { ...next, status, sleep: status === 'DORMANT' ? Math.max(next.sleep || next.baseSleep, 1) : 0,
      enteredTurn: status === 'ALIVE' ? next.enteredTurn : null }
    if (updated.infiniteHealth) updated.currentHealth = status === 'DORMANT' ? 0 : 1
    if (status === 'ALIVE' && updated.currentHealth <= 0) updated.currentHealth = Math.max(1, next.baseMaxHealth)
    const limit = challengeUnitMaxHealth(updated)
    if (status === 'ALIVE' && limit < 1) updated.permanentHealthModifier += 1 - limit
    updated.currentHealth = Math.min(updated.currentHealth, challengeUnitMaxHealth(updated))
    return updated
  }
  const fields = [
    ['baseSleep', '基础休眠', 0], ['sleep', '剩余休眠', 0],
    ['stun', '眩晕层数', 0], ['attacks', '已攻击次数', 0],
  ] as const
  return <fieldset className="puzzle-unit">
    <legend>{t(laneLabels[unit.lane])}</legend>
    <div className="puzzle-unit-heading">
      <div className="puzzle-unit-art" tabIndex={0} aria-label={displayCardName(definition.name, definition.id)}
        {...preview(unit.id, { name: definition.name, caption: '随从', glyph: '◇', tone: definition.appearance, unitId: definition.id,
          unitStatus: unit.status,
          description: t('攻击 {attack}（{originalAttack}） · 生命 {health}（{originalHealth}）', {
            attack: statLabel(attack), originalAttack: unit.infiniteAttack ? '∞' : originalAttack,
            health: statLabel(currentHealthValue(unit)), originalHealth: unit.infiniteHealth ? '∞' : originalHealth,
          }) + '\n' + t('当前生命上限 {max}', { max: unit.infiniteHealth ? '∞' : healthLimit }) + '\n' + (definition.description ?? ''),
          unitDetails: unitDetails(unit, scene, battleCatalog, player.id),
        })}><UnitArt unitId={unit.definitionId} surface="detail" fallback={definition.name} /></div>
      <div className="puzzle-lane-swaps" role="group" aria-label={t('换位')}>
        {lanes.filter(lane => lane !== unit.lane).map(lane =>
          <button key={lane} type="button" className="lobby-button quiet" onClick={() => swap(lane)}>
            {t('与{lane}换位', { lane: t(laneLabels[lane]) })}
          </button>)}
      </div>
    </div>
    <label>{t("随从")}<select value={unit.definitionId} onChange={event => {
      const definition = battleCatalog.units[event.currentTarget.value]
      change(withStatus(createUnit(definition, unit.id, unit.order, unit.lane), unit.status))
    }}>
      {Object.entries(packNames).map(([pack, title]) => <optgroup label={title} key={pack}>
        {unitDefinitions.filter(definition => definition.pack === pack).map(definition =>
          <option key={definition.id} value={definition.id}>{definition.name}</option>)}
      </optgroup>)}
    </select></label>
    <label>状态<select value={unit.status} onChange={event => change(withStatus(unit, event.currentTarget.value as Unit['status']))}>
      {Object.entries(statusLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
    </select></label>
    <div className="puzzle-number-grid puzzle-unit-main-stats">
      {unit.infiniteAttack ? <label>{t('攻击力')}<select value={unit.infiniteAttack}
        onChange={event => change({ ...unit, infiniteAttack: event.currentTarget.value === 'zero' ? 'zero' : 'infinite' })}>
        <option value="infinite">∞</option><option value="zero">0</option>
      </select></label> : <PuzzleNumber label={t('攻击力')} value={attack}
        change={value => change({ ...unit, permanentAttackModifier: unit.permanentAttackModifier + value - attack })} />}
      {unit.infiniteHealth ? <><label>{t('生命值')}<output>{statLabel(currentHealthValue(unit))}</output></label>
        <label>{t('生命上限')}<output>∞</output></label></> : <>
        <PuzzleNumber label={t('生命值')} value={unit.currentHealth} min={unit.status === 'ALIVE' ? 1 : undefined} max={healthLimit}
          change={currentHealth => change({ ...unit, currentHealth })} />
        <PuzzleNumber label={t('生命上限')} value={healthLimit} min={minimumMaxHealth}
          change={value => changeHealthStats({ ...unit, permanentHealthModifier: unit.permanentHealthModifier + value - healthLimit })} />
      </>}
    </div>
    <details>
      <summary>{t('插件槽')}{plugin && equipped && <> · <span className="puzzle-card-name" tabIndex={0}
        {...preview(plugin.card.id, previewOfCard(equipped, undefined, plugin.card))}>
        {displayCardName(equipped.name, equipped.id)}
      </span></>}</summary>
      <label>{t('插件')}<select value={equipped?.id ?? ''} onChange={event => {
        const id = event.currentTarget.value
        const definition = battleCatalog.cards[id]
        const durability = definition?.durability
        const plugin = id && durability !== undefined ? { card: newCard(id), durability, maxDurability: durability } : undefined
        change({ ...unit, plugin })
      }}>
        <option value="">{t('无插件')}</option>
        {pluginDefinitions.map(card => <option key={card.id} value={card.id}>{displayCardName(card.name, card.id)}</option>)}
      </select></label>
      {plugin && equipped && <div className="puzzle-number-grid">
        {plugin.durability === null ? <small>{t('无限耐久')}</small>
          : <PuzzleNumber key={plugin.card.id} label={t('剩余耐久')} value={plugin.durability} min={1}
            change={durability => change({ ...unit, plugin: { ...plugin, durability,
              maxDurability: Math.max(plugin.maxDurability ?? equipped.durability ?? 1, plugin.durability ?? 1, durability) } })} />}
        <label className="puzzle-checkbox">
          <input type="checkbox" checked={isDerivedCard(plugin.card)} onChange={event =>
            change({ ...unit, plugin: { ...plugin, card: { ...plugin.card, derived: event.currentTarget.checked } } })} />
          {t('衍生牌')}
        </label>
        {(equipped.id === 'wulin-17' || equipped.id === 'wulin-17.1') && <PuzzleNumber
          label={t(equipped.id === 'wulin-17.1' ? '护心铠 · 本回合成功次数' : '护心铠 · 本回合投骰次数')}
          value={plugin.guardUses?.turn === turn ? plugin.guardUses.count : 0} min={0} max={2}
          change={count => change({ ...unit, plugin: { ...plugin, guardUses: count ? { turn, count } : undefined } })} />}
      </div>}
    </details>
    <details><summary>{t('进阶属性')}</summary>
      <div className="puzzle-number-grid">
        <label className="puzzle-checkbox"><input type="checkbox" checked={!!unit.infiniteAttack} disabled={definition.infiniteAttack}
          onChange={event => change({ ...unit, infiniteAttack: event.currentTarget.checked ? 'infinite' : undefined })} />{t('无限攻击')}</label>
        <label className="puzzle-checkbox"><input type="checkbox" checked={!!unit.infiniteHealth} disabled={definition.infiniteHealth}
          onChange={event => changeHealthStats({ ...unit, infiniteHealth: event.currentTarget.checked ? true : undefined,
            currentHealth: event.currentTarget.checked ? Number(unit.currentHealth > 0) : unit.currentHealth })} />{t('无限生命')}</label>
      </div>
      <div className="puzzle-number-grid">
        {!unit.infiniteAttack && <PuzzleNumber label={t('原攻击力')} value={originalAttack}
          change={value => change({ ...unit, permanentAttackModifier: value - unit.baseAttack })} />
        }
        {!unit.infiniteHealth && <PuzzleNumber label={t('原生命值')} value={originalHealth}
          min={originalHealth + minimumMaxHealth - healthLimit} change={value => changeHealthStats({
            ...unit, permanentHealthModifier: unit.permanentHealthModifier + value - originalHealth,
            ...(unit.healthRecord !== undefined && { healthRecord: value }),
          })} />}
        {!unit.infiniteAttack && <PuzzleNumber label={t('临时攻击力')} value={unit.temporaryAttackModifier}
          change={temporaryAttackModifier => change({ ...unit, temporaryAttackModifier })} />}
        {!unit.infiniteHealth && <PuzzleNumber label={t('临时生命值')} value={unit.temporaryHealthModifier}
          min={unit.temporaryHealthModifier + minimumMaxHealth - healthLimit}
          change={temporaryHealthModifier => changeHealthStats({ ...unit, temporaryHealthModifier })} />}
      </div>
    </details>
    <details><summary>{t('状态与技能')}</summary>
      <div className="puzzle-number-grid">
        {fields.map(([key, label, min]) => <PuzzleNumber key={key} label={label} value={unit[key]} min={min}
          change={next => change({ ...unit, [key]: next })} />)}
        {unit.marks && <PuzzleNumber label="印记数" min={0} value={unit.marks.count}
          change={count => change({ ...unit, marks: { ...unit.marks, count } })} />}
      </div>
      <label className="puzzle-checkbox"><input type="checkbox" disabled={unit.status !== 'ALIVE'} checked={unit.enteredTurn === turn}
        onChange={event => change({ ...unit, enteredTurn: event.currentTarget.checked ? turn : null })} />本回合刚入场</label>
      <fieldset className="puzzle-unit-buffs">
        <legend>{t('当前增益')}</legend>
        <div className="puzzle-buff-grid">
          {puzzleUnitBuffs.map(key => {
            const { name, meaning } = displayKeyword(combatKeywords[key])
            return <label className="puzzle-checkbox" key={key} title={meaning}>
              <input type="checkbox" checked={!!unit[key]} onChange={event => {
                const active = event.currentTarget.checked
                const next = { ...unit, [key]: active }
                if (key === 'block' && !active && next.effectOrigins?.block) {
                  next.effectOrigins = { ...next.effectOrigins }
                  delete next.effectOrigins.block
                }
                change(next)
              }} />{name}
            </label>
          })}
        </div>
      </fieldset>
      {(active || passive.length > 0 || definition.trackSkillActivations) && <fieldset className="puzzle-unit-buffs">
        <legend>{t('技能使用次数')}</legend>
        <div className="puzzle-number-grid">
          {active && (['turn', 'game'] as const).map(key => <PuzzleNumber key={key}
            label={t(key === 'turn' ? '主动技能 · 本回合' : '主动技能 · 本局')} min={0} max={key === 'turn' ? active.perTurn : active.perGame}
            value={unit.skillUses?.[key] ?? 0} change={used => change({ ...unit,
              skillUses: { turn: unit.skillUses?.turn ?? 0, game: unit.skillUses?.game ?? 0, [key]: used },
            })} />)}
          {passive.map((trigger, index) => <PuzzleNumber key={index} min={0} max={trigger.perTurn}
            label={t('被动技能 {number} · 本回合', { number: index + 1 })} value={unit.triggerUses?.[index] ?? 0}
            change={used => change({ ...unit, triggerUses: { ...unit.triggerUses, [index]: used } })} />)}
          {definition.trackSkillActivations && <PuzzleNumber label={t('累计发动次数')} min={0} value={unit.skillActivations ?? 0}
            change={skillActivations => change({ ...unit, skillActivations })} />}
        </div>
      </fieldset>}
    </details>
  </fieldset>
}

function PuzzleCardZones({ player, removedCards, preview, change, changeRemoved }: {
  player: Player; removedCards: RemovedCard[]; preview: PreviewBinding
  change: (player: Player) => void; changeRemoved: (cards: RemovedCard[]) => void
}) {
  const [zone, setZone] = useState<typeof zones[number][0]>('hand')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const cards: RemovedCard[] = zone === 'removed' ? removedCards : player[zone].map(card => ({ card }))
  const handFull = zone === 'hand' && cards.length >= handLimit
  const keyword = query.trim().toLowerCase()
  const choices = cardDefinitions.filter(card => (zone !== 'ciphers' || card.type === 'cipher') &&
    (card.name.toLowerCase().includes(keyword) || card.id.includes(keyword) || packNames[card.pack]?.includes(keyword)))
  const choice = choices.find(card => card.id === selected)
  function update(entries: RemovedCard[]) {
    if (zone === 'removed') changeRemoved(entries)
    else change({ ...player, [zone]: entries.map(entry => entry.card) })
  }
  function move(index: number, step: number) {
    const next = [...cards]
    const card = next[index]
    next[index] = next[index + step]
    next[index + step] = card
    update(next)
  }
  return <fieldset>
    <legend>游戏牌区域</legend>
    <div className="challenge-levels" role="group" aria-label="牌区">
      {zones.map(([id, name]) => <button key={id} type="button" className="lobby-button quiet" aria-pressed={zone === id}
        onClick={() => { setZone(id); setSelected(''); setQuery('') }}>{t(name)} · {id === 'removed' ? removedCards.length : player[id].length}</button>)}
    </div>
    <div className="puzzle-card-select">
      <label>搜索游戏牌<input type="search" placeholder="卡名、卡包或 ID" value={query} onChange={event => setQuery(event.currentTarget.value)} /></label>
      <label>选择游戏牌<select value={choice?.id ?? ''} onChange={event => setSelected(event.currentTarget.value)}>
        <option value="">选择游戏牌</option>
        {choices.map(card => <option key={card.id} value={card.id}>{card.name} · {cardTypeLabels[card.type]}</option>)}
      </select></label>
      <button type="button" className="lobby-button" disabled={!choice || handFull} onClick={() => {
        if (choice && !handFull) update([...cards, { card: newCard(choice.id), owner: player.id }])
      }}>{zone === 'removed' ? t('加入移出对局区') : '加入' + zones.find(([id]) => id === zone)?.[1]}</button>
    </div>
    {choice && <span className="puzzle-card-name" tabIndex={0} {...preview('candidate-' + choice.id, previewOfCard(choice))}>
      {displayCardName(choice.name, choice.id)}
    </span>}
    {zone === 'deck' && <small>第一张是牌堆顶。</small>}
    {zone === 'hand' && cards.length > handLimitOf(player) && <small role="status">起始手牌已超过手牌上限。</small>}
    <ol className="puzzle-card-list">
      {cards.map(({ card, owner }, index) => <li key={card.id}>
        <div className="puzzle-card-controls">
          <label className="puzzle-checkbox"><input type="checkbox" checked={!!card.phantom} onChange={event => {
            const phantom = event.currentTarget.checked ? true : undefined
            update(cards.map(item => item.card.id === card.id ? { ...item, card: { ...card, phantom } } : item))
          }} />{t("幻影")}</label>
          <label className="puzzle-checkbox"><input type="checkbox" checked={isDerivedCard(card)} onChange={event => {
            const derived = event.currentTarget.checked
            update(cards.map(item => item.card.id === card.id ? { ...item, card: { ...card, derived } } : item))
          }} />{t('衍生')}</label>
          <button type="button" className="lobby-button quiet" aria-label={`第 ${index + 1} 张牌上移`}
            disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
          <button type="button" className="lobby-button quiet" aria-label={`第 ${index + 1} 张牌下移`}
            disabled={index === cards.length - 1} onClick={() => move(index, 1)}>↓</button>
          <button type="button" className="lobby-button quiet puzzle-card-remove" aria-label={`移除第 ${index + 1} 张牌`}
            onClick={() => update(cards.filter(item => item.card.id !== card.id))}><span>{t('移除')}</span><span aria-hidden="true">×</span></button>
        </div>
        <div className="puzzle-card-summary">
          <span tabIndex={0} className="puzzle-card-name" {...preview(card.id, previewOfCard(battleCatalog.cards[card.definitionId], undefined, card))}>
            {displayCardName(battleCatalog.cards[card.definitionId].name, card.definitionId)}
          </span>
          {zone === 'removed' && <select aria-label={t('第 {number} 张牌的归属', { number: index + 1 })} value={owner ?? ''}
            onChange={event => {
              const nextOwner = (event.currentTarget.value || undefined) as RemovedCard['owner']
              update(cards.map(item => item.card.id === card.id ? { card, owner: nextOwner } : item))
            }}>
            <option value="">{t('无归属')}</option>
            <option value="p1">{t('己方')}</option>
            <option value="p2">{t('敌方')}</option>
            {owner && owner !== 'p1' && owner !== 'p2' && <option value={owner}>{owner}</option>}
          </select>}
        </div>
      </li>)}
    </ol>
  </fieldset>
}

function PuzzleDice({ player, change }: { player: Player; change: (player: Player) => void }) {
  const size = dieSize(player.diceSize)
  const chances = new Map(diceChances(player).map(({ face, probability }) => [face, probability]))
  return <fieldset>
    <legend>{t('骰点概率')}</legend>
    <label>{t('骰子面数')}<select value={size} onChange={event => change({ ...player, diceSize: dieSize(Number(event.currentTarget.value)) })}>
      {diceSizes.map(sides => <option key={sides} value={sides}>{sides}</option>)}
    </select></label>
    <div className="challenge-levels">
      <button type="button" className="lobby-button quiet" onClick={() => change({ ...player, diceWeights: undefined })}>
        {t('恢复均分')}
      </button>
    </div>
    <small>{t('修改某个点数的概率后，其余点数按原比例调整。')}</small>
    <div className="puzzle-number-grid">
      {Array.from({ length: size }, (_, index) => {
        const face = index + 1
        const percent = ((chances.get(face) ?? 0) * 100).toFixed(2)
        return <label key={`${face}:${percent}`}>{t('{face} 点（%）', { face })}
          <input type="number" min={0} max={100} step={0.01} required defaultValue={percent}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } }}
            onBlur={event => {
              const input = event.currentTarget
              if (!input.validity.valid) { input.value = percent; return }
              if (input.valueAsNumber !== Number(percent)) change({ ...player,
                diceWeights: dieWeightsWithProbability(player, face, input.valueAsNumber / 100),
              })
            }} />
        </label>
      })}
    </div>
  </fieldset>
}

function PuzzlePlayerKeywords({ player, change }: { player: Player; change: (player: Player) => void }) {
  return <details><summary>{t('牌手关键字')}</summary>
    <div className="puzzle-buff-grid">
      {playerRuleKeywords.map(([id, key]) => {
        const { name, meaning } = displayKeyword(characterKeyword(id))
        return <label className="puzzle-checkbox" key={id} title={meaning}>
          <input type="checkbox" checked={!!player[key]} onChange={event => change({ ...player, [key]: event.currentTarget.checked })} />{name}
        </label>
      })}
    </div>
    <fieldset className="puzzle-unit-buffs">
      <legend>{t('仅显示状态')}</legend>
      <div className="puzzle-buff-grid">
        {playerDisplayKeywords.map(id => {
          const selected = player.displayKeywords ?? []
          return <label className="puzzle-checkbox" key={id}>
            <input type="checkbox" checked={selected.includes(id)} onChange={event => change({ ...player,
              displayKeywords: event.currentTarget.checked ? [...selected, id] : selected.filter(keyword => keyword !== id),
            })} />{displayKeyword(characterKeyword(id)).name}
          </label>
        })}
      </div>
    </fieldset>
  </details>
}

function PuzzleMatchCounters({ player, turn, change }: { player: Player; turn: number; change: (player: Player) => void }) {
  const usage = player.priorCardUsage
  const selectedPlugins = new Set(usage?.wulinPlugins)
  const pluginCount = wulinPlugins.filter(({ card }) => selectedPlugins.has(card.id)).length
  const setCategory = (pack: string, type: CardDefinition['type'], count: number): PriorCardUsage => {
    const previous = usage?.byType?.[pack] ?? {}
    const total = Math.min(Number.MAX_SAFE_INTEGER, packUsageTotal(usage, pack) - (previous[type] ?? 0) + count)
    return { ...usage, packs: { ...usage?.packs, [pack]: total }, byType: { ...usage?.byType, [pack]: { ...previous, [type]: count } } }
  }
  const setPlugins = (selected: Set<string>) => {
    const pluginIds = [...selected]
    const count = Math.max(usage?.byType?.wulin?.plugin ?? 0, pluginIds.length)
    change({ ...player, priorCardUsage: { ...setCategory('wulin', 'plugin', count), wulinPlugins: pluginIds } })
  }
  const counters = player.priorMatchCounters
  const thisTurn = counters?.turn?.index === turn ? counters.turn.values : {}
  const countByType = (type: CardDefinition['type']) => Math.min(Number.MAX_SAFE_INTEGER, Object.values(usage?.byType ?? {})
    .reduce((sum, values) => sum + (values[type] ?? 0), 0))
  const setCounter = (key: MatchCounter, period: 'turn' | 'match', count: number, known = 0) => {
    if (period === 'match') {
      change({ ...player, priorMatchCounters: { ...counters, match: { ...counters?.match, [key]: count - known } } })
      return
    }
    const cardsUsed = usageCardTypes.some(type => type === key)
      ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, (player.cardsUsedThisTurn ?? 0) - (thisTurn[key] ?? 0)) + count)
      : player.cardsUsedThisTurn
    const match = { ...counters?.match, [key]: Math.max(counters?.match?.[key] ?? 0, count - known) }
    change({ ...player, cardsUsedThisTurn: cardsUsed,
      priorMatchCounters: { match, turn: { index: turn, values: { ...thisTurn, [key]: count } } } })
  }
  const counterRows: readonly (readonly [MatchCounter, string])[] = [
    ...usageCardTypes.map(type => [type, t('使用{type}次数', { type: t(cardTypeLabels[type]) })] as const),
    ['attack', t('攻击次数')], ['swap', t('换位次数')], ['enter', t('入场次数')], ['earlyWake', t('提前唤醒次数')],
    ['draw', t('抽牌数')], ['discard', t('弃牌数')], ['destroy', t('销毁牌数')], ['dismantle', t('摧毁牌数')],
  ]
  const otherCounters = [
    ['cardsUsedThisTurn', '本回合已使用游戏牌'],
    ['avalonCipherActivations', '本回合已发动密文'],
    ['avalonPendingExtraTurns', '莫甘娜下个回合待获得的额外回合'],
    ['activityDestroyed', '本局已销毁游戏牌（活动规则）'],
  ] as const
  return <details className="puzzle-console puzzle-match-counters">
    <summary>{t('对局计数')}</summary>
    <details className="puzzle-console" open>
      <summary>{t('各卡包用牌次数 · 本局')}</summary>
      {usagePacks.map(pack => {
        const total = packUsageTotal(usage, pack)
        const counts = usage?.byType?.[pack]
        const unclassified = Math.max(0, total - Object.values(counts ?? {}).reduce((sum, count) => sum + count, 0))
        return <details key={pack} className="puzzle-console puzzle-pack-counters">
          <summary>{displayPack(pack)} · {total}</summary>
          <div className="puzzle-number-grid">
            {usageCardTypes.map(type => <PuzzleNumber key={type} label={t(cardTypeLabels[type])}
              min={pack === 'wulin' && type === 'plugin' ? pluginCount : 0}
              value={counts?.[type] ?? 0} change={value => change({ ...player, priorCardUsage: setCategory(pack, type, value) })} />)}
            {unclassified > 0 && <PuzzleNumber label={t('未分类用牌（旧关卡）')} min={0}
              value={unclassified} change={value => change({ ...player, priorCardUsage: {
                ...usage, packs: { ...usage?.packs, [pack]: Math.min(Number.MAX_SAFE_INTEGER, total - unclassified + value) },
              } })} />}
          </div>
          {pack === 'wulin' && <details className="puzzle-console puzzle-pack-counters">
            <summary>{t('插件种类记录')} · {pluginCount}/{wulinPlugins.length}</summary>
            <small>{t('每种插件勾选一次。强化前后共用记录。')}</small>
            <div className="puzzle-counter-actions">
              <button type="button" className="lobby-button quiet" disabled={pluginCount === wulinPlugins.length}
                onClick={() => setPlugins(new Set(wulinPlugins.map(({ card }) => card.id)))}>{t('全选')}</button>
              <button type="button" className="lobby-button quiet" disabled={!pluginCount}
                onClick={() => setPlugins(new Set())}>{t('清空勾选')}</button>
            </div>
            <div className="puzzle-number-grid">
              {wulinPlugins.map(({ card }) => <label key={card.id} className="puzzle-checkbox">
                <input type="checkbox" checked={selectedPlugins.has(card.id)} onChange={event => {
                  const next = new Set(selectedPlugins)
                  if (event.currentTarget.checked) next.add(card.id)
                  else next.delete(card.id)
                  setPlugins(next)
                }} />
                {displayCardName(card.name, card.id)}
              </label>)}
            </div>
            <label className="puzzle-checkbox">
              <input type="checkbox" checked={!!player.wulinMasterOffered}
                onChange={event => change({ ...player, wulinMasterOffered: event.currentTarget.checked ? true : undefined })} />
              {t('本局已完成宗师选择')}
            </label>
          </details>}
        </details>
      })}
    </details>
    <details className="puzzle-console">
      <summary>{t('其他对局计数')}</summary>
      <div className="puzzle-event-counters">
        {counterRows.map(([key, label]) => {
          const known = usageCardTypes.find(type => type === key)
          const categorized = known ? countByType(known) : 0
          const current = thisTurn[key] ?? 0
          return <fieldset key={key}>
            <legend>{label}</legend>
            <div className="puzzle-number-grid">
              <PuzzleNumber label={t('本回合')} min={0} value={current}
                change={count => setCounter(key, 'turn', count, categorized)} />
              <PuzzleNumber label={t('本局')} min={Math.max(current, categorized)}
                value={Math.max(current, Math.min(Number.MAX_SAFE_INTEGER, (counters?.match?.[key] ?? 0) + categorized))}
                change={count => setCounter(key, 'match', count, categorized)} />
            </div>
          </fieldset>
        })}
      </div>
    </details>
    <details className="puzzle-console">
      <summary>{t('进阶对局状态')}</summary>
      <div className="puzzle-number-grid">
        {otherCounters.map(([key, label]) => <PuzzleNumber key={key} label={t(label)} min={0} value={player[key] ?? 0}
          change={count => change({ ...player, [key]: count || undefined })} />)}
        <PuzzleNumber label={t('幻影复制 · 本回合')} min={0} max={7}
          value={player.phantomCopies?.turn === turn ? player.phantomCopies.count : 0}
          change={count => change({ ...player, phantomCopies: count ? { turn, count } : undefined })} />
      </div>
      <label className="puzzle-checkbox">
        <input type="checkbox" checked={player.avalonOrKnightsPlayedTurn === turn}
          onChange={event => change({ ...player, avalonOrKnightsPlayedTurn: event.currentTarget.checked ? turn : undefined })} />
        {t('本回合已使用阿瓦隆或圆桌骑士牌')}
      </label>
      <label className="puzzle-checkbox">
        <input type="checkbox" checked={!!player.hasRolledDice}
          onChange={event => change({ ...player, hasRolledDice: event.currentTarget.checked ? true : undefined })} />
        {t('本局已投过骰子')}
      </label>
    </details>
  </details>
}

export function ChallengePuzzleEditor({ scene, change }: {
  scene: GameState; change: (scene: GameState) => void
}) {
  const [seat, setSeat] = useState<'p1' | 'p2'>('p1')
  const { current: inspection, bind: preview } = useCardPreview()
  const player = scene.players[seat]
  const round = roundNumber(scene)
  const firstSeat = scene.firstSeat ?? 'p1'
  const effectiveCardDamage = totalCardDamageBonus(scene, seat, battleCatalog)
  const update = (player: Player) => {
    const next = structuredClone({ ...scene, players: { ...scene.players, [seat]: player } })
    syncChallengeSceneStatuses(next, battleCatalog)
    change(next)
  }
  const energyFields = [['energy', '当前能量', 0],
    ['energyCap', '能量上限', 0]] as const

  return <fieldset className="puzzle-scene-editor">
    <legend>谜题场面</legend>
    {inspection?.anchor.isConnected && <CardPreview preview={inspection} />}
    <div className="puzzle-number-grid">
      <PuzzleNumber label="轮数" min={1} value={round} change={next => change(setChallengeRound(scene, next, firstSeat))} />
      <label>{t('先手牌手')}<select value={firstSeat} onChange={event => change(setChallengeRound(scene, round, event.currentTarget.value === 'p2' ? 'p2' : 'p1'))}>
        <option value="p1">{t('己方')}</option><option value="p2">{t('敌方')}</option>
      </select></label>
      <PuzzleNumber label="随机种子" min={0} max={0xffffffff} value={scene.randomState} change={randomState => change({ ...scene, randomState })} />
    </div>
    <div className="challenge-levels" role="group" aria-label="选择要编辑的牌手">
      <button type="button" className="lobby-button quiet" aria-pressed={seat === 'p1'} onClick={() => setSeat('p1')}>{t("己方")}</button>
      <button type="button" className="lobby-button quiet" aria-pressed={seat === 'p2'} onClick={() => setSeat('p2')}>敌方</button>
    </div>
    <div key={seat} className="puzzle-seat">
      <fieldset><legend>{seat === 'p1' ? '己方牌手' : '敌方牌手'}</legend>
        <small>{t(seat === firstSeat ? '先手' : '后手')} · {t('第 {round} 轮行动时的自然能量上限：{cap}', { round, cap: naturalEnergyCap(player, round) })}
          {round === 1 && seat !== firstSeat && ' · ' + t('首个回合开始时获得 3 点能量')}</small>
        <PuzzlePlayerKeywords player={player} change={update} />
        <div className="puzzle-number-grid">
          <PuzzleNumber label="当前生命" min={1} max={player.maxHealth} value={player.health}
            change={health => update({ ...player, health })} />
          <PuzzleNumber label="生命上限" min={1} value={player.maxHealth}
            change={maxHealth => update({ ...player, maxHealth, health: Math.min(player.health, maxHealth) })} />
          {energyFields.map(([key, label, min]) => <PuzzleNumber key={key} label={label} min={min} value={player[key]}
            change={next => update({ ...player, [key]: next })} />)}
          <PuzzleNumber label="剩余额外回合" min={0} value={player.extraTurns ?? 0}
            change={extraTurns => update({ ...player, extraTurns })} />
          <PuzzleNumber label={t('永久卡牌伤害增益')} min={0} value={player.cardDamageBonus ?? 0}
            change={cardDamageBonus => update({ ...player, cardDamageBonus })} />
          <PuzzleNumber label="手牌上限" min={1} max={handLimit} value={handLimitOf(player)}
            change={handLimit => update({ ...player, handLimit })} />
          {commands.map(command => <PuzzleNumber key={command} label={burdenLabels[command] + t('负担')} min={0}
            value={player.burden[command]} change={amount => update({ ...player, burden: { ...player.burden, [command]: amount } })} />)}
        </div>
        {effectiveCardDamage !== (player.cardDamageBonus ?? 0) && <small>{t('当前卡牌伤害增益：+{amount}', { amount: effectiveCardDamage })}</small>}
      </fieldset>
      <PuzzleMatchCounters player={player} turn={scene.turn} change={update} />
      <PuzzleDice player={player} change={update} />
      <div className="puzzle-lanes" aria-label="三路随从">
        {lanes.map(lane => {
          const unit = player.units.find(item => item.id === player.slots[lane])!
          return <PuzzleUnit key={lane} unit={unit} scene={scene} player={player} preview={preview}
            swap={destination => update(swapChallengeLanes(player, lane, destination))}
            change={next => update({ ...player, units: player.units.map(item => item.id === next.id ? next : item) })} />
        })}
      </div>
      <fieldset><legend>场上影像</legend>
        <div className="puzzle-card-select">
          <label>影像牌<select value={player.image?.card.definitionId ?? ''} onChange={event => {
            const id = event.currentTarget.value
            update({ ...player, image: id ? { card: newCard(id), durability: battleCatalog.cards[id].durability ?? 1 } : null })
          }}>
            <option value="">无影像</option>
            {imageDefinitions.map(card => <option key={card.id} value={card.id}>{card.name}</option>)}
          </select></label>
          {player.image && <PuzzleNumber label="当前耐久" min={1} value={player.image.durability}
            change={durability => update({ ...player, image: { ...player.image!, durability } })} />}
          {player.image && battleCatalog.cards[player.image.card.definitionId]?.active?.perTurn !== undefined && <PuzzleNumber
            label={t('影像 · 本回合发动次数')} min={0}
            max={battleCatalog.cards[player.image.card.definitionId].active!.perTurn}
            value={player.image.activeUse?.turn === scene.turn ? player.image.activeUse.count : 0}
            change={count => update({ ...player, image: { ...player.image!,
              activeUse: count ? { turn: scene.turn, count } : undefined } })} />}
        </div>
        {player.image && <span className="puzzle-card-name" tabIndex={0}
          {...preview(player.image.card.id, previewOfCard(battleCatalog.cards[player.image.card.definitionId], undefined, player.image.card))}>
          {displayCardName(battleCatalog.cards[player.image.card.definitionId].name, player.image.card.definitionId)}
        </span>}
      </fieldset>
      <PuzzleCardZones player={player} removedCards={scene.removedCards} preview={preview} change={update}
        changeRemoved={removedCards => change({ ...scene, removedCards })} />
    </div>
    <ChallengeDelayedEffects scene={scene} change={change} />
  </fieldset>
}

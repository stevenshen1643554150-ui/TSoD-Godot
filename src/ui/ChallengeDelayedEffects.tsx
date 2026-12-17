import { useState } from 'react'
import { battleCatalog } from '../data/collection'
import { addChallengeDelayedEffect, challengeDelayedCards, challengeDelayedCaster, challengeDelayedPlayerCards, challengeDelayedTargets,
  delayedPlayerPreset, delayedTimingLabels, validDelayedPlayerEffect } from '../data/challengeDelayedEffects'
import { type GameState } from '../engine/model'
import { displayCardName } from './cardLanguage'
import { t } from './language'

const sideName = (side: string) => side === 'p1' ? t('己方') : side === 'p2' ? t('敌方') : side
const laneNames = { left: '左路', middle: '中路', right: '右路' }
const cardName = (id: string) => displayCardName(battleCatalog.cards[id]?.name ?? id, id)
const commandNames: Record<string, string> = { ATTACK: '攻击', SWAP: '换位', PLAY_CARD: '出牌' }

export function ChallengeDelayedEffects({ scene, change }: { scene: GameState; change: (next: GameState) => void }) {
  const [definitionId, setDefinition] = useState('')
  const [caster, setCaster] = useState<'p1' | 'p2'>('p1')
  const [target, setTarget] = useState('')
  const preset = challengeDelayedCards[definitionId]
  const playerPreset = delayedPlayerPreset(definitionId)
  const targets = challengeDelayedTargets(scene, definitionId, caster)
  const blocked = definitionId === 'capital-12' && caster !== scene.active
  const canAdd = !blocked && (playerPreset
    ? validDelayedPlayerEffect({ definitionId, caster, parameter: target || undefined })
    : !!preset && (!preset.target || targets.some(({ unit }) => unit.id === target)))
  const timingLabel = preset ? delayedTimingLabels[preset.timing] : playerPreset?.timing
  const playerEntries = scene.challengeDelayedSetup ?? []
  const unitLabel = (seat: string, unit: GameState['players']['p1']['units'][number]) =>
    [sideName(seat), t(laneNames[unit.lane]), displayCardName(battleCatalog.units[unit.definitionId].name, unit.definitionId)].join(' · ')
  const targetLabel = (id: string) => {
    for (const player of Object.values(scene.players)) {
      if (player.id === id) return sideName(id)
      const unit = player.units.find(item => item.id === id)
      if (unit) return unitLabel(player.id, unit)
    }
    return id
  }
  const entries = [
    ...scene.turnEndEffects.map((entry, index) => ({ entry, index, zone: 'turnEndEffects' as const })),
    ...(scene.timedEffects ?? []).map((entry, index) => ({ entry, index, zone: 'timedEffects' as const })),
  ]

  return <fieldset>
    <legend>{t('延时卡牌效果')}</legend>
    <div className="puzzle-card-select">
      <label>{t('卡牌')}<select value={definitionId} onChange={event => { setDefinition(event.currentTarget.value); setTarget('') }}>
        <option value="">{t('选择卡牌')}</option>
        {[...Object.keys(challengeDelayedCards), ...Object.keys(challengeDelayedPlayerCards)].filter(id => battleCatalog.cards[id]).map(id =>
          <option key={id} value={id}>{cardName(id)}</option>)}
      </select></label>
      <label>{t('使用方')}<select value={caster} onChange={event => {
        setCaster(event.currentTarget.value === 'p2' ? 'p2' : 'p1')
        setTarget('')
      }}>
        <option value="p1">{t('己方')}</option><option value="p2">{t('敌方')}</option>
      </select></label>
      {preset?.target && <label>{t('目标随从')}<select value={target} onChange={event => setTarget(event.currentTarget.value)}>
        <option value="">{t('选择随从')}</option>
        {targets.map(({ seat, unit }) => <option key={unit.id} value={unit.id}>{unitLabel(seat, unit)}</option>)}
      </select></label>}
      {playerPreset?.input === 'command' && <label>{t('行为')}<select value={target} onChange={event => setTarget(event.currentTarget.value)}>
        <option value="">{t('选择行为')}</option>
        {Object.entries(commandNames).map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}
      </select></label>}
      {playerPreset?.input === 'energy' && <label>{t('额外能量')}<input type="number" min={0} step={1} value={target}
        onChange={event => setTarget(event.currentTarget.value)} /></label>}
      <button type="button" className="lobby-button" disabled={!canAdd}
        onClick={() => change(addChallengeDelayedEffect(scene, definitionId, caster, target || undefined))}>
        {t('添加延时效果')}
      </button>
    </div>
    {timingLabel && <small>{t(blocked ? '熔断须由当前回合的牌手使用。' : timingLabel)}</small>}
    {!!(entries.length || playerEntries.length) && <ul className="puzzle-delayed-effects">
      {entries.map(({ entry, index, zone }) => {
        const id = entry.origin?.definitionId
        const name = id ? entry.origin?.kind === 'unit' ? battleCatalog.units[id]?.name ?? id : cardName(id) : entry.sourceId
        const timing = id && challengeDelayedCards[id]?.timing
        return <li key={zone + index}>
          <span>{name} · {t('使用方')} {sideName(challengeDelayedCaster(entry))} · {targetLabel(entry.targetId)}
            {timing ? ' · ' + t(delayedTimingLabels[timing]) : ''}</span>
          <button type="button" className="lobby-button quiet" aria-label={t('移除{name}的延时效果', { name })}
            onClick={() => change({ ...scene, [zone]: (scene[zone] ?? []).filter((_, position) => position !== index) })}>
            {t('移除')}
          </button>
        </li>
      })}
      {playerEntries.map((entry, index) => {
        const name = cardName(entry.definitionId)
        const timing = delayedPlayerPreset(entry.definitionId)?.timing
        const parameter = entry.parameter && (commandNames[entry.parameter] ? t(commandNames[entry.parameter]) : entry.parameter)
        return <li key={'player' + index}>
          <span>{name} · {t('使用方')} {sideName(entry.caster)}
            {timing ? ' · ' + t(timing) : ''}{parameter ? ' · ' + parameter : ''}</span>
          <button type="button" className="lobby-button quiet" aria-label={t('移除{name}的延时效果', { name })}
            onClick={() => change({ ...scene, challengeDelayedSetup: playerEntries.filter((_, position) => position !== index) })}>
            {t('移除')}
          </button>
        </li>
      })}
    </ul>}
  </fieldset>
}

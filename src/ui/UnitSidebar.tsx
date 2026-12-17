import { memo } from 'react'
import { activeSkillCost, type Catalog, type Unit } from '../engine/model'
import { unitStateLabel } from './CardPreview'
import { cardTextSnapshot, displayCardName } from './cardLanguage'
import { KeywordReference } from './KeywordReference'
import { CharacterKeywordIcon } from './CharacterKeywordLayers'
import { BattleIcon } from './BattleIcon'
import { currentLanguage, t } from './language'
import type { CharacterStatus, UnitDetails } from './unitDetails'

export function StatusStrip({ details, name, player = false, showIcons = false }: {
  details: CharacterStatus; name: string; player?: boolean; showIcons?: boolean
}) {
  const { keywords, influences, requiredActions } = details
  const influenceNames = influences.map(name => displayCardName(t(name))).join(t('、'))
  if (!keywords.length && !influences.length && !requiredActions?.length) return null
  return <div className={'unit-effects' + (player ? ' player-effects' : '')} data-required-action={requiredActions?.length ? '' : undefined}>
    <div className="unit-effects-scroll" role="region" aria-label={t('{name}的状态', { name })} tabIndex={0} data-action-ui={showIcons || undefined}>
      {requiredActions?.map(requirement => <strong key={requirement} className="player-required-action"
        title={displayCardName('抗命意味着毁灭', 'avalon-9')}>{requirement}</strong>)}
      {keywords.length > 0 && <div className="unit-keywords" aria-label={t('当前关键词')}>
        {keywords.map(keyword => <KeywordReference key={keyword.name} keyword={keyword} className="keyword-chip"
          icon={showIcons ? <CharacterKeywordIcon id={keyword.id} /> : undefined} />)}
      </div>}
      {influences.length > 0 && <small className="unit-influences" title={t('受影响 · ') + influenceNames}>
        {(showIcons || player) && <span className={showIcons ? undefined : 'compact-influence'}><BattleIcon name="spark" /></span>}
        <span className="influence-prefix">{t('受影响 · ')}</span>{influenceNames}</small>}
    </div>
  </div>
}

export function UnitSidebar({ unit, laneLabel, details, catalog }: { unit: Unit; laneLabel: string; details: UnitDetails; catalog: Catalog }) {
  const definition = catalog.units[unit.definitionId]
  return <SidebarContent laneLabel={laneLabel} status={unit.status}
    stateLabel={unitStateLabel(unit)} definition={definition} details={details}
    cost={definition.skills.active && activeSkillCost(definition.skills.active, unit)}
    language={currentLanguage()} text={cardTextSnapshot()} />
}

type SidebarProps = {
  status: Unit['status']; laneLabel: string; stateLabel: string; definition: Catalog['units'][string]
  cost?: number; details: UnitDetails; language: ReturnType<typeof currentLanguage>; text: ReturnType<typeof cardTextSnapshot>
}

const sameLines = (a: string[], b: string[]) => a.length === b.length && a.every((value, i) => value === b[i])

// Replay snapshots recreate units on each hit. Only compare information
// painted in the sidebar, leaving hover and targeting on the live parent.
function sameSidebar(a: SidebarProps, b: SidebarProps) {
  const x = a.details, y = b.details
  return a.definition === b.definition && a.status === b.status && a.stateLabel === b.stateLabel &&
    a.laneLabel === b.laneLabel && a.cost === b.cost && a.language === b.language && a.text === b.text &&
    x.marks?.count === y.marks?.count && x.marks?.limit === y.marks?.limit &&
    sameLines(x.skillLimits, y.skillLimits) && sameLines(x.influences, y.influences) &&
    x.keywords.length === y.keywords.length && x.keywords.every((k, i) =>
      k.id === y.keywords[i].id && k.name === y.keywords[i].name && k.meaning === y.keywords[i].meaning)
}

const SidebarContent = memo(function SidebarContent({ definition, status, laneLabel, stateLabel, cost, details }: SidebarProps) {
  const { active, passive } = definition.skills
  const sidebarKeywords = details.keywords.filter(keyword => keyword.id !== 'sleep')
  const skills = [active && t('主动') + ' ' + cost + ' ' + t('能量'), !!passive?.length && t('被动') + ' ' + passive.length,
    definition.aura && t('光环')].filter(Boolean).join(' · ')
  return <div className="unit-sidebar">
    <span className="unit-cap">
      <span className="lane-label">{laneLabel}</span>
      {status !== 'DORMANT' && <span className={'unit-state state-' + status.toLowerCase()}>{stateLabel}</span>}
    </span>
    <div className="unit-info">
      <strong>{displayCardName(definition.name, definition.id)}</strong>
      <small>{skills || t('技能待录入')}</small>
      {details.skillLimits.length > 0 && <div className="unit-skill-uses" aria-label={t('技能使用次数')}>
        {details.skillLimits.map(limit => <small key={limit}>{limit}</small>)}
      </div>}
      {details.marks && <small title={t('印记数 / 上限')}>{t('印记')} {details.marks.count}/{details.marks.limit ?? '∞'}</small>}
    </div>
    <StatusStrip details={{ ...details, keywords: sidebarKeywords }} name={definition.name} />
  </div>
}, sameSidebar)

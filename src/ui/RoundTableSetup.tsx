import { roundTableOptionalRoles, roundTableRoles, roundTableRoster, roundTableSizes, validRoundTableSetup,
  type RoundTableSetup as Setup, type RoundTableSize } from '../data/roundTable'
import { t } from './language'

export function RoundTableSetup({ setup, host, busy, minimumSize, change }: {
  setup: Setup; host: boolean; busy: boolean; minimumSize: number; change: (setup: Setup) => void
}) {
  const roster = roundTableRoster(setup)
  const crown = roster.filter(role => roundTableRoles[role].side === 'crown')
  const shadow = roster.filter(role => roundTableRoles[role].side === 'shadow')
  const resize = (size: RoundTableSize) => {
    const next: Setup = { size, optional: [], lake: size >= 8 && setup.lake }
    for (const role of setup.optional) {
      const withRole = [...next.optional, role]
      if (validRoundTableSetup({ ...next, optional: withRole })) next.optional = withRole
    }
    change(next)
  }
  const rosterLabel = (roles: typeof roster) => [...new Set(roles)].map(role => {
    const count = roles.filter(item => item === role).length
    return t(roundTableRoles[role].name) + (count > 1 ? ' × ' + count : '')
  }).join(' · ')

  return <section className="round-table-setup" aria-label={t('开局配置')}>
    {host && <label className="round-table-setup-size"><strong>{t('对局人数')}</strong>
      <select value={setup.size} disabled={busy} onChange={event => resize(Number(event.currentTarget.value) as RoundTableSize)}>
        {roundTableSizes.map(size => <option key={size} value={size} disabled={size < minimumSize}>
          {t('{count} 人', { count: size })}
        </option>)}
      </select>
    </label>}
    <dl className="round-table-setup-roster">
      <div><dt>{t('王庭')} · {crown.length}</dt><dd>{rosterLabel(crown)}</dd></div>
      <div><dt>{t('暗盟')} · {shadow.length}</dt><dd>{rosterLabel(shadow)}</dd></div>
    </dl>
    {host ? <fieldset className="round-table-setup-options" disabled={busy}>
      <legend>{t('可选角色和能力')}</legend>
      {roundTableOptionalRoles.map(role => {
        const selected = setup.optional.includes(role)
        const next = { ...setup, optional: selected ? setup.optional.filter(item => item !== role) : [...setup.optional, role] }
        return <label key={role} title={t(roundTableRoles[role].ability)}>
          <input type="checkbox" checked={selected} disabled={!validRoundTableSetup(next)} onChange={() => change(next)} />
          <span>{t(roundTableRoles[role].name)}</span>
        </label>
      })}
      <label title={t('第二、第四场结算后，持有人可以私下查验并传递湖中仙女。')}>
        <input type="checkbox" checked={setup.lake} disabled={setup.size < 8} onChange={() => change({ ...setup, lake: !setup.lake })} />
        <span>{t('湖中仙女')} <small>{t('8 人起')}</small></span>
      </label>
    </fieldset> : setup.lake && <p>{t('湖中仙女已启用')}</p>}
    <details className="round-table-setup-notes">
      <summary>{t('角色说明')}</summary>
      <ul>{[...new Set(host ? [...roster, ...roundTableOptionalRoles] : roster)].map(role => <li key={role}>
        <strong>{t(roundTableRoles[role].name)}</strong> {t(roundTableRoles[role].ability)}
      </li>)}
      {(setup.lake || host) && <li><strong>{t('湖中仙女')}</strong> {t('第二、第四场结算后，持有人可以私下查验并传递湖中仙女。')}</li>}</ul>
    </details>
  </section>
}

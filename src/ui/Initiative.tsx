import { t } from './language'

/** The seat marker stays readable when a player rejoins during the reveal. */
export function Initiative({ first, name }: { first: boolean; name?: string }) {
  return <span className="initiative" data-first={first}>
    {name && <small>{name}</small>}
    <span className="initiative-label">
      <svg viewBox="-20 -20 40 40" fill="none" aria-hidden="true">
        <path d="M0 -19 18 0 0 19 -18 0Z" stroke="currentColor" strokeWidth="1.3" />
        <path d="M0 -15 14 0 0 15 -14 0Z" fill="currentColor" opacity=".22" />
        {first
          ? <path d="M0 -14 3 -3 13 0 3 3 0 14 -3 3 -13 0 -3 -3Z" fill="currentColor"/>
          : <path d="M2 -12A12 12 0 1 0 12 4Q-4 8 2 -12Z" fill="currentColor"/>}
      </svg>
      {t(first ? '先手' : '后手')}
    </span>
  </span>
}


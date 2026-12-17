import { memo } from 'react'

export type BattleIconName = 'attack' | 'health' | 'projector' | 'lock' | 'heart' | 'deck' | 'discard' | 'hand' | 'eye' | 'crossedSwords' | 'trophy' | 'spark' | 'friends' | 'settings' | 'music' | 'drawHand' | 'cipherSeal' |
  'insertCard' | 'drawCard' | 'insertTop' | 'insertBottom' | 'eventLog' | 'exile' | 'dice' | 'burningCard' |
  'playerObject' | 'unitObject' | 'systemObject' | 'playCard' | 'swap' | 'deploy'

const icons = {
  attack: <path d="m5 16 6-6 2 2-6 6m2-9 6 6M12 9l5-5h3v3l-5 5M4 17l3 3" />,
  playCard: <><path d="m4 8 8-3 5 13-8 3z" /><path d="m14 8 5-5m-4 0h4v4" /></>,
  swap: <path d="M4 8h15m-4-4 4 4-4 4m5 4H5m4-4-4 4 4 4" />,
  deploy: <><path d="M3 19h18M5 19v-7l7-7 7 7v7m-7-8v6m-2-2 2 2 2-2" /></>,
  health: <><path d="M12 20 4.7 13a4.6 4.6 0 0 1 6.5-6.5l.8.8.8-.8a4.6 4.6 0 0 1 6.5 6.5Z" /><path d="M5 12h4l1.4-2.5 2.1 5 1.3-2.5H19" /></>,
  projector: <><path d="M3 6h18v11H3zM9 21h6m-3-4v4" /><circle cx="12" cy="11.5" r="3" /><path d="M5.5 9v5m13-5v5" /></>,
  lock: <><path d="M5 10h14v10H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v2" /><path d="M3 4h3M3 4v3m18 10v3m-3 0h3" /></>,
  heart: <path d="M12 21 3.8 13a5.2 5.2 0 0 1 7.4-7.4l.8.8.8-.8a5.2 5.2 0 0 1 7.4 7.4Z" fill="currentColor" />,
  deck: <><rect x="4" y="6" width="13" height="15" rx="2" /><path d="M8 3h10a3 3 0 0 1 3 3v11M10.5 10l3 3.5-3 3.5-3-3.5Z" /></>,
  discard: <><path d="m7 4 10-1 2 14-10 2m4-13 7 2-3 13-7-2" /><rect x="4" y="7" width="10" height="14" rx="1.5" transform="rotate(-16 9 14)" /><path d="m7.5 13 3 2-2 2.8-3-2z" /></>,
  hand: <><rect x="3.7" y="6.3" width="7" height="13" rx="1.4" transform="rotate(-22 7 18)" fill="var(--panel, #101725)" /><rect x="13.3" y="6.3" width="7" height="13" rx="1.4" transform="rotate(22 17 18)" fill="var(--panel, #101725)" /><rect x="8.5" y="4" width="7" height="15" rx="1.4" fill="var(--panel, #101725)" /></>,
  insertCard: <path d="M19 19 5 5m0 9V5h9" />,
  drawCard: <path d="m5 5 14 14m-9 0h9v-9" />,
  insertTop: <path d="M16 16 4 4m0 7V4h7m7 10v8m-4-4h8" />,
  insertBottom: <path d="M16 16 4 4m0 7V4h7m3 14h8" />,
  eventLog: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6m-6 4h6m-6 4h4" /></>,
  exile: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="m9 9 6 6m0-6-6 6" /></>,
  dice: <><rect x="3.5" y="3.5" width="17" height="17" rx="3" /><path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01" strokeWidth="2.8" /></>,
  playerObject: <><circle cx="12" cy="8" r="3.5" /><path d="M5 21v-2a7 7 0 0 1 14 0v2Z" /></>,
  unitObject: <><path d="M5 21v-5l2-4V9a5 5 0 0 1 10 0v3l2 4v5Z" /><path d="M7 11h10" /></>,
  systemObject: <><rect x="3" y="5" width="18" height="13" rx="2" /><path d="M8 21h8M12 18v3M7 10h10m-10 3h6" /></>,
  burningCard: <><rect x="4" y="3.5" width="12" height="17" rx="1.5" transform="rotate(-13 10 12)" />
    <path d="M14 21c-3 0-5-2-5-4.5 0-2 1.4-3.4 2.8-4.6-.2 1.5.4 2.1 1 2.4 1.6-1.6 2.5-3.1 2.1-5.8 2.6 1.3 5.2 4.2 5.2 7.6 0 2.7-2 4.9-5 4.9Z" fill="var(--panel, #101725)" /><path d="M13.5 20.5c-1.2-1.3-.2-2.8 1.1-3.8 1.2 1 1.7 2.8.7 4" /></>,
  drawHand: <path d="M7 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v6a6 6 0 0 1-6 6h-1c-2 0-3.7-1-5-2.8L4 14a1.6 1.6 0 0 1 2.5-2l.5.6" />,
  cipherSeal: <><path d="M12 2.5 20 7v10l-8 4.5L4 17V7Z" /><path d="m12 6 4.5 6-4.5 6-4.5-6Z" /><circle cx="12" cy="12" r="1" fill="currentColor" /></>,
  eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.5" /></>,
  crossedSwords: <path d="M4 4h4l11 11m-5 5 6-6M4 4v4l11 11M20 4h-4l-4 4m8-4v4l-4 4m-4 4-3 3m-5-5 6 6m-1-8-4 4" />,
  trophy: <path d="M8 4h8v8a4 4 0 0 1-8 0zM8 6H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 4v4m-4 0h8" />,
  spark: <path d="M12 2c0 6 4 10 10 10-6 0-10 4-10 10 0-6-4-10-10-10 6 0 10-4 10-10Z" />,
  friends: <><circle cx="9" cy="7" r="3" /><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-16a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2" /></>,
  music: <><path d="M9 17V5l12-2v12M9 8l12-2" /><ellipse cx="6" cy="18" rx="3" ry="2" /><ellipse cx="18" cy="16" rx="3" ry="2" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="m10 3-.5 2.5-2 .9-2.2-1.1-2 3.4L5.2 10v2l-1.9 1.6 2 3.4 2.3-1 1.9 1 .5 2.5h4l.5-2.5 1.9-1 2.3 1 2-3.4-1.9-1.6v-2l1.9-1.3-2-3.4-2.2 1.1-2-.9L14 3z" transform="translate(0 .8)" /></>,
} satisfies Record<BattleIconName, React.ReactNode>

export const BattleIcon = memo(function BattleIcon({ name }: { name: BattleIconName }) {
  return <svg className="battle-icon" data-battle-icon={name} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{icons[name]}</svg>
})

export function ConcealedUnitIcon() {
  return <svg className="concealed-unit-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M7.5 8.5a4.5 4.5 0 1 1 9 0c0 3.5-4.5 3.7-4.5 7" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <circle cx="12" cy="20" r="1.15" fill="currentColor" />
  </svg>
}

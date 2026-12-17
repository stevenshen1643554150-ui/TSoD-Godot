import { MenuMark } from './themes/Astrolabe'
import { useTablePreload } from './starTable/StarTable'
import { teamModes, type TeamMode } from '../data/onlineTeam'
import { queueModeName } from '../data/onlineProtocol'
import { t } from './language'

export const onlineModeEntries = {
  ai: ['训练模式', '选择示例套牌作为对手', '◈'],
  casual: ['匹配', '按排队顺序对战', '◇'],
  ranked: ['排位', '按排队顺序对战，结算排位积分', '♜'],
  arena: [queueModeName.arena, '禁选随从，临时构筑套牌', '⚔'],
  activity: ['活动', '限时特殊规则', '✧'],
} as const satisfies Record<TeamMode, readonly [string, string, string]>

export const playModes = [...teamModes, 'challenge', 'tutorial'] as const
export type PlayMode = typeof playModes[number]

const playModeEntries = {
  ...onlineModeEntries,
  challenge: ['挑战', '固定对战、斩杀和生存谜题', '✦'],
  tutorial: ['新手教学', '五关基础教学、三场进阶对战', '✧'],
} as const

export function PlayModeMenu({ activityOpen, choose }: { activityOpen: boolean; choose: (mode: PlayMode) => void }) {
  useTablePreload()
  return <section className="online-card">
    <h1>{t('开始游戏')}</h1>
    <nav className="lobby-nav online-play-menu" aria-label={t('游戏模式')}>
      {playModes.map(mode => <OnlineModeEntry key={mode} mode={mode} entry={playModeEntries[mode]}
        closed={mode === 'activity' && !activityOpen} onClick={() => choose(mode)} />)}
    </nav>
  </section>
}

function OnlineModeEntry({ mode, entry: [label, description], closed, onClick }: {
  mode: PlayMode
  entry: readonly [string, string, string]
  closed?: boolean
  onClick: () => void
}) {
  return <button type="button" className="menu-entry" data-play-mode={mode} disabled={closed} data-click-sound="menu" onClick={onClick}>
    <span className="menu-icon" aria-hidden="true"><MenuMark name={mode === 'ai' ? 'training' : mode}/></span>
    <span><strong>{t(label)}</strong><small>{t(closed ? '活动尚未开放' : description)}</small></span>
    <span className="menu-arrow" aria-hidden="true"><MenuMark name={closed ? 'lock' : 'next'}/></span>
  </button>
}

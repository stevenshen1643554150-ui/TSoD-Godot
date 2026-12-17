import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { defaultProfile } from '../data/playerProfile'
import { readEconomy } from '../data/economy'
import { emptyRank, emptyRating } from '../data/rank'
import { currentLanguage, setLanguage, t } from './language'
import { PlayerProfileDialog } from './PlayerProfileDialog'
import { WelcomeDialog } from './WelcomeDialog'

it('中英文新手邀请都显示完成教学的金币奖励', () => {
  const previous = currentLanguage()
  try {
    for (const [language, reward] of [['zh-CN', '首次完成第 5 关可获得 50,000 金币。'], ['en', 'Clear Lesson 5 for the first time to earn 50,000 gold.']] as const) {
      setLanguage(language)
      const markup = renderToStaticMarkup(<WelcomeDialog step="tutorial-choice"
        saveNickname={async () => {}} chooseTutorial={async () => {}} />)
      expect(markup).toContain(reward)
    }
  } finally { setLanguage(previous) }
})

it('英文个人信息翻译本地和联机战绩、历史最高段位及最近结果', () => {
  const previous = currentLanguage()
  setLanguage('en')
  try {
    const profile = { ...defaultProfile, nickname: 'Player', recent: [{
      id: 'local-match', mode: 'local-ai', outcome: 'win', time: 1, durationMs: 65_000,
    }] as typeof defaultProfile.recent }
    const props = { profile, rank: emptyRank, close: () => undefined, rename: async () => undefined }
    const local = renderToStaticMarkup(<PlayerProfileDialog {...props} />)
    for (const text of ['Local Statistics', 'Matches Played', 'Wins', 'Losses', 'Win Rate', 'Win/Loss Streak', 'Local vs AI', '1m 5s']) {
      expect(local).toContain(text)
    }
    const rating = { ...emptyRating, points: 1100, highestPoints: 1500, placementMatches: 5 }
    const online = renderToStaticMarkup(<PlayerProfileDialog {...props} online rating={rating} />)
    expect(online.indexOf('>Close</button>')).toBeLessThan(online.indexOf('<select aria-label='))
    for (const text of ['Elite · 1100 RP', 'Peak Rank', 'Expert · 1500 RP', 'Traditional', 'Recent Matches']) {
      expect(online).toContain(text)
    }
    expect(t('斩杀谜题')).toBe('Execution Puzzle')
    expect(t('固定对战、斩杀和生存谜题')).toContain('execution puzzles')
  } finally {
    setLanguage(previous)
  }
})

it('称号选择以无称号开头，只显示已解锁项，成就展示 777 和胜场进度', () => {
  const previous = currentLanguage()
  try {
    setLanguage('en')
    const economy = { ...readEconomy(undefined, { getItem: () => null }), unlockedTitles: ['super-lucky-star'] as const,
      achievementStats: { matches: 3, wins: 2, jackpot: true } }
    const markup = renderToStaticMarkup(<PlayerProfileDialog profile={defaultProfile} rank={emptyRank} close={() => {}}
      rename={async () => {}} progression={{ economy, clearedChallengeCount: 0, equip: async () => {}, claim: async () => {} }} />)
    expect(markup).toContain('<option value="" selected="">None</option><option value="super-lucky-star">Super Lucky Star</option>')
    expect(markup).not.toContain('<option value="first-victory">')
    expect(markup).toContain('No Title')
    expect(markup).toContain('Win the 777 jackpot')
    expect(markup).toContain('2 / 10')
    expect(markup).toContain('Claim Reward')
  } finally { setLanguage(previous) }
})

it('成就依次显示待领奖、按比例递增的进行中、未开始和已领奖', () => {
  const previous = currentLanguage()
  try {
    setLanguage('en')
    const economy = { ...readEconomy(undefined, { getItem: () => null }), claimedAchievements: ['win-1'],
      achievementStats: { matches: 3, wins: 2, jackpot: true } }
    const markup = renderToStaticMarkup(<PlayerProfileDialog profile={defaultProfile} rank={emptyRank} close={() => {}}
      rename={async () => {}} progression={{ economy, clearedChallengeCount: 0, equip: async () => {}, claim: async () => {} }} />)
    const labels = ['Super Lucky Star', 'One Hundred Victories', 'A Hundred Battles', 'Seasoned Player',
      'Ten Victories', 'Finding Your Footing', 'Against All Odds', 'First Victory']
    const positions = labels.map(label => markup.indexOf(`<strong>${label}</strong>`))
    expect(positions.every((position, index) => position >= 0 && (index === 0 || position > positions[index - 1]))).toBe(true)
  } finally { setLanguage(previous) }
})

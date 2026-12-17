import { expect, it } from 'vitest'
import { releaseDrainText } from './releaseDrainText'

const empty = { playerMatches: 0, aiMatches: 0, aiSettlements: 0 }

it('explains why an older process still shows a full AI table without acceleration progress', () => {
  expect(releaseDrainText({ matches: empty }, { playerMatches: 0, aiMatches: 1 }))
    .toContain('不支持加速剩余的 1 场')
})

it('reports when only part of the observed full AI tables can be accelerated', () => {
  expect(releaseDrainText({ matches: { ...empty, aiMatches: 2 } }, { playerMatches: 0, aiMatches: 3 }))
    .toBe('正在加速 2 场广场全 AI 对局，另有 1 场按旧版速度结算。')
})

it('reports player matches, AI acceleration and payout saving as separate release stages', () => {
  expect(releaseDrainText({ matches: { ...empty, playerMatches: 1, aiMatches: 2 } })).toContain('等待 1 场玩家')
  expect(releaseDrainText({ matches: { ...empty, aiMatches: 2 }, teamAiFastForward: true })).toContain('正在加速完成 2 场')
  expect(releaseDrainText({ matches: { ...empty, aiSettlements: 1 }, teamAiFastForward: true })).toContain('正在保存 1 场')
  expect(releaseDrainText({ matches: empty, waitingForMatches: true })).toContain('等待对局结算写入')
  expect(releaseDrainText({ matches: empty, restartAt: 123 })).toContain('正在切换联机服')
})

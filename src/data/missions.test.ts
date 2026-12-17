import { expect, it } from 'vitest'
import { applyMissionActivity, currentMissions, grantMission, missionById, missionPeriods, missionReward, readMissionRewards,
  readMissions, removeMission, replaceMission, replacementOptions, writeMissionRewards, type MissionActivity } from './missions'

const monday = Date.UTC(2026, 10, 22, 16)
const tuesday = monday + 86_400_000
const daily = 'test-daily-A'
const weekly = 'test-weekly-A'
const empty = (time: number) => ({ ...currentMissions(undefined, time), daily: null, weekly: [null, null, null] as [null, null, null] })

it('splits daily and weekly tasks at Beijing midnight and on Monday', () => {
  expect(missionPeriods(monday - 1)).toEqual({ day: '2026-11-22', week: '2026-11-16', nextDay: monday })
  expect(missionPeriods(monday)).toEqual({ day: '2026-11-23', week: '2026-11-23', nextDay: tuesday })
  const assigned = grantMission(grantMission(empty(monday), daily), weekly)
  expect(currentMissions(assigned, tuesday - 1)).toEqual(assigned)
  expect(currentMissions(assigned, tuesday)).toMatchObject({ daily: expect.stringMatching(/^daily-/), weekly: [weekly, null, null] })
  const nextWeek = monday + 7 * 86_400_000
  const refreshed = currentMissions(assigned, nextWeek)
  expect(refreshed.daily).toMatch(/^daily-/)
  expect(refreshed.weekly.every(id => id?.startsWith('weekly-'))).toBe(true)
  expect(new Set(refreshed.weekly).size).toBe(3)
})

it('limits daily replacement to once across reloads and dev removal, then resets at the next midnight', () => {
  const initial = grantMission(empty(monday), daily)
  const replaced = replaceMission(initial, daily, () => 0)
  expect(replaced).toMatchObject({ daily: 'test-daily-B', replaced: true })
  const loaded = readMissions(JSON.parse(JSON.stringify(replaced)))
  const regranted = grantMission(removeMission(currentMissions(loaded, monday), replaced.daily!), daily)
  expect(() => replaceMission(regranted, daily)).toThrow('今日的任务替换次数已用完')
  const refreshed = currentMissions(regranted, tuesday)
  const tomorrow = grantMission(removeMission(refreshed, refreshed.daily!), daily)
  expect(replaceMission(tomorrow, daily).replaced).toBe(true)
})

it('replaces the chosen weekly slot from unused weekly missions and shares the daily quota', () => {
  const initial = [daily, weekly, 'test-weekly-B', 'test-weekly-C'].reduce(grantMission, empty(monday))
  expect(replacementOptions(initial, 'test-weekly-D')).toEqual([])
  expect(replacementOptions(initial, 'test-weekly-B').map(item => item.id)).toEqual(['test-weekly-D'])
  expect(() => replaceMission(initial, 'unknown')).toThrow('该任务当前无法替换')
  const weeklyReplaced = replaceMission(initial, 'test-weekly-B', () => 0)
  expect(weeklyReplaced).toMatchObject({ daily, weekly: [weekly, 'test-weekly-D', 'test-weekly-C'], replaced: true })
  for (const id of [daily, weekly, 'test-weekly-C', 'test-weekly-D']) {
    expect(replacementOptions(weeklyReplaced, id)).toEqual([])
    expect(() => replaceMission(weeklyReplaced, id)).toThrow('今日的任务替换次数已用完')
  }
  const dailyReplaced = replaceMission(initial, daily, () => 0)
  expect(() => replaceMission(dailyReplaced, weekly)).toThrow('今日的任务替换次数已用完')
  const tomorrow = currentMissions(readMissions(weeklyReplaced), tuesday)
  expect(tomorrow).toMatchObject({ daily: expect.stringMatching(/^daily-/), weekly: weeklyReplaced.weekly, replaced: false })
  expect(replaceMission(tomorrow, 'test-weekly-D', () => 0).weekly).toEqual(initial.weekly)
})

it('keeps one daily task and three independent weekly slots', () => {
  const state = ['test-weekly-A', 'test-weekly-B', 'test-weekly-C'].reduce(grantMission, empty(monday))
  expect(() => grantMission(state, 'test-weekly-D')).toThrow('位置已满')
  const freed = removeMission(state, 'test-weekly-B')
  expect(grantMission(freed, 'test-weekly-D').weekly).toEqual(['test-weekly-A', 'test-weekly-D', 'test-weekly-C'])
  expect(() => grantMission(freed, 'test-weekly-A')).toThrow('已拥有')
})

it('uses saved gold by individual mission, awards it once, and allows a zero reward', () => {
  const slots = ['daily-matches', 'weekly-matches', 'weekly-cards', 'test-weekly-A']
  const initial = { ...slots.reduce(grantMission, empty(monday)),
    progress: { 'daily-matches': 1, 'weekly-matches': 7, 'weekly-cards': 39 } }
  const stats = { matches: 1, cards: 1 } as MissionActivity
  let saved: string | null = null
  const storage = { getItem: () => saved, setItem: (_key: string, value: string) => { saved = value } }
  const custom = { 'daily-matches': 73, 'weekly-matches': 401, 'weekly-cards': 0 }

  expect(applyMissionActivity(initial, stats).gold).toBe(400)
  expect(readMissionRewards(storage)).toBeUndefined()
  writeMissionRewards(custom, storage)
  const rewards = readMissionRewards(storage)
  expect(rewards).toEqual(custom)
  expect(missionReward(missionById.get('daily-wins')!, rewards)).toBe(100)
  expect(missionReward(missionById.get('test-weekly-A')!, rewards)).toBe(0)
  const settled = applyMissionActivity(initial, stats, rewards)
  expect(settled.gold).toBe(474)
  expect(settled.missions.progress['weekly-cards']).toBe(40)
  expect(applyMissionActivity(settled.missions, stats, rewards).gold).toBe(0)
  for (const invalid of [{ 'weekly-matches': -1 }, { 'daily-matches': 1.5 }, { 'test-weekly-A': 100 }]) {
    expect(() => writeMissionRewards(invalid, storage)).toThrow('任务金币奖励')
  }
  expect(readMissionRewards(storage)).toEqual(custom)
})

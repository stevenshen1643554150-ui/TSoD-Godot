import { expect, it } from 'vitest'
import { defaultExampleDecks } from '../data/exampleDecks'
import { emptyRank, emptyRating } from '../data/rank'
import { accountView, administerOnlineAccount, changeAccount, cleanOnlineMatchHistory, collectOnlineArcade, incidentCompensation, newOnlineAccount, placePlazaWager, queueOpponentStats, recordOnlineChallengeClear, recordOnlineChallengePlay, recordOnlineResult, selectExampleOpponent, selectRoomIdentity,
  settlePlazaWager, settleHotPatchAccount, onlineProfileAvatar, type AccountData } from './accountData'
import { defaultPlayerSkin, officialPlayerSkins } from '../data/playerSkins'
import { missionActivity } from '../data/missionActivity'
import { eligibleMatchGold } from '../data/matchRewards'
import { battleCatalog, collection, sampleDeck } from '../data/collection'
import { validateChallengeReward } from '../data/challengeRewards'
import { achievementsFor } from '../data/achievements'
import { noteForecast } from '../data/forecastMilestones'
import { cosmeticCatalog, cosmeticPrize } from '../data/playerCosmetics'
import { changeArcade } from '../data/arcade'
import { purchaseLimit } from '../data/economy'
import { act, createMatch, event, resolve } from '../engine/game'
import { roundNumber } from '../engine/model'

it('热补丁原额退还下注，并对每位被中断对局的玩家仅补偿一次', () => {
  const starting: AccountData = { ...newOnlineAccount(), plazaWagers: { room: { side: 'p1', amount: 25 } } }
  const target = { interrupted: true, wagers: [{ room: 'room', payout: 25, outcome: 'refund' as const }] }
  const settled = settleHotPatchAccount(starting, 'release-id', target, 40)
  expect(settled.economy?.coins).toBe(525)
  expect(settled.plazaWagers).toEqual({})
  expect(settled.plazaNotices).toEqual([{ room: 'room', at: 40, payout: 25, outcome: 'refund', reason: 'hot-patch' }])
  expect(accountView('alice', settled).incidentNotices).toEqual([
    { id: 'hot-patch-release-id', at: 40, gold: 500, reason: 'hot-patch' },
  ])
  expect(settleHotPatchAccount(settled, 'release-id', target, 41)).toBe(settled)
  expect(settleHotPatchAccount(starting, 'release-id', { ...target, interrupted: false }, 40).economy?.coins).toBe(25)
})

it('联机测试确认按账号保存，要求当前须知版本和两个明确确认', () => {
  const starting = newOnlineAccount()
  const notice = accountView('tester', starting).testNotice
  const confirmation = { command: 'accept-test-notice', version: notice.version, adult: true, agreed: true }
  expect(notice.accepted).toBe(false)
  expect(() => changeAccount(starting, { ...confirmation, adult: false })).toThrow('请确认年龄')
  expect(() => changeAccount(starting, { ...confirmation, agreed: 'true' })).toThrow('请确认年龄')
  expect(() => changeAccount(starting, { ...confirmation, version: notice.version - 1 })).toThrow('须知已更新')

  const { data } = changeAccount(starting, confirmation, 'tester', 123)
  expect(accountView('tester', JSON.parse(JSON.stringify(data))).testNotice.accepted).toBe(true)
  expect(data.testNoticeAcceptance).toEqual({ version: notice.version, acceptedAt: 123 })
  expect(data.economy).toBe(starting.economy)
  expect(changeAccount(data, confirmation, 'tester', 456).data).toBe(data)
  expect(accountView('tester', { ...data, testNoticeAcceptance: { version: notice.version - 1, acceptedAt: 123 } })
    .testNotice.accepted).toBe(false)
})

it('第 1 轮通过死穴的投降选项获胜，照常发放对局金币', () => {
  const state = createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 42)
  state.players.p1.ciphers = [{ id: 'trap', definitionId: 'wulin-9' }]
  state.players.p1.image = { card: { id: 'image', definitionId: 'wulin-8' }, durability: 1 }
  resolve(state, battleCatalog, [event('IMAGE_DESTROY', 'p1', 'image', ['image'])])
  expect(state.players.p1.image).toBeNull()
  expect(state.players.p1.discard.some(card => card.id === 'image')).toBe(false)
  expect(state.history.find(event => event.type === 'IMAGE_DESTROY')).toMatchObject({
    stage: 'after', result: { cardId: 'image', destination: 'resolution' },
  })
  const result = act(state, battleCatalog, { type: 'CHOOSE_OPTION', optionId: 'surrender' })
  expect(result.ok).toBe(true)
  expect(roundNumber(result.state)).toBe(1)
  expect(result.state.winner).toBe('p1')
  expect(result.state.players.p1.discard.some(card => card.id === 'image')).toBe(true)
  const starting = newOnlineAccount()
  const saved = recordOnlineResult(starting, 'vital-point', result.state.winner, 'p1', 0, 1000, 2,
    undefined, 'casual', eligibleMatchGold(result.state))
  expect(saved.economy?.coins).toBe((starting.economy?.coins ?? 0) + 70)
  expect(saved.economy?.profile?.recent[0]?.goldAwarded).toBe(70)
})

it('广场头像仅能选择已解锁的牌手皮肤，并作为独立档案字段持久化', () => {
  const initial = newOnlineAccount()
  expect(onlineProfileAvatar(initial)).toBe(defaultPlayerSkin)
  expect(() => changeAccount(initial, { command: 'profile-avatar', skin: 'Lisa' })).toThrow('已解锁')
  const economy = { ...initial.economy!, skins: { 'skin:Lisa': true } }
  const result = changeAccount({ ...initial, economy }, { command: 'profile-avatar', skin: 'Lisa' })
  expect(onlineProfileAvatar(result.data)).toBe('Lisa')
  expect(accountView('avatar', result.data).economy.profile?.avatarSkin).toBe('Lisa')
  expect(result.data.decks).toBeUndefined()
})

it('联机保存套牌按卡包和牌号排序，保留随从站位与重复牌', () => {
  const deck = { id: 'ordered-deck', visibleIn: 0 as const, name: '排序测试', units: [...sampleDeck.units].reverse(),
    cards: ['capital-1', 'yuepunk-10', 'yuepunk-2', 'classic-01', 'yuepunk-2'] }
  const { data } = changeAccount({}, { command: 'save-deck', deck })
  expect(data.decks).toEqual([{ ...deck, cards: ['classic-01', 'yuepunk-2', 'yuepunk-2', 'yuepunk-10', 'capital-1'] }])
})

it('联机音频参数逐项保存到玩家档案，已有档案与其他音频参数一并保留', () => {
  const account = newOnlineAccount()
  const changedVolume = changeAccount(account, { command: 'audio-preference', key: 'music', value: 6 }).data
  const changedGap = changeAccount(changedVolume, { command: 'audio-preference', key: 'gapSeconds', value: 13 }).data
  const changedAutoplay = changeAccount(changedGap, { command: 'audio-preference', key: 'autoplay', value: false }).data
  expect(accountView('listener', changedAutoplay).economy.profile).toMatchObject({ onboarding: 'nickname',
    audio: { volumes: { master: 80, music: 6, effects: 100, voice: 100 }, autoplay: false, shuffle: true, gapSeconds: 13 } })
  expect(() => changeAccount(account, { command: 'audio-preference', key: 'effects', value: '15' })).toThrow('音频设置无效')
})

it('挑战首通将金币、随从、游戏牌和皮肤奖励分别入账，重试不会重复领取', () => {
  const starting = newOnlineAccount()
  const coins = recordOnlineChallengeClear(starting, 'coins', { type: 'coins', amount: 300 })
  const unit = recordOnlineChallengeClear(coins.data, 'unit', { type: 'unit', id: sampleDeck.units[0] })
  const cards = recordOnlineChallengeClear(unit.data, 'cards', { type: 'card', id: 'classic-01', amount: 2 })
  const skin = recordOnlineChallengeClear(cards.data, 'skin', { type: 'skin', id: 'Lisa' })
  expect(skin.data).toMatchObject({ clearedChallenges: ['coins', 'unit', 'cards', 'skin'],
    economy: { coins: 300, owned: { [sampleDeck.units[0]]: 1, 'classic-01': 2 }, skins: { 'skin:Lisa': true }, rank: starting.economy?.rank } })
  expect(recordOnlineChallengeClear(skin.data, 'cards', { type: 'card', id: 'classic-01', amount: 3 }))
    .toEqual({ data: skin.data, granted: undefined })
  const alreadyOwned = recordOnlineChallengeClear(skin.data, 'another', { type: 'skin', id: 'Lisa' })
  expect(alreadyOwned.granted).toEqual({ type: 'coins', amount: 7000 })
  expect(alreadyOwned.data.clearedChallenges).toContain('another')
  expect(alreadyOwned.data.economy).toEqual({ ...skin.data.economy, coins: 7300 })
  expect(recordOnlineChallengeClear(alreadyOwned.data, 'another', { type: 'skin', id: 'Lisa' }).granted).toBeUndefined()
})

it('首通重复尾迹和头像框各返 6000，重复通关只可补领后来添加的未拥有装饰', () => {
  const starting = newOnlineAccount()
  const reward = validateChallengeReward({ type: 'bundle', rewards: [{ type: 'trail', id: 'kite' }, { type: 'frame', id: 'kite' }] }, officialPlayerSkins)
  const first = recordOnlineChallengeClear(starting, 'first', reward)
  expect(first.granted).toEqual(reward)
  const duplicate = recordOnlineChallengeClear(first.data, 'second', reward)
  expect(duplicate.granted).toEqual({ type: 'bundle', rewards: [{ type: 'coins', amount: 6000 }, { type: 'coins', amount: 6000 }] })
  expect(duplicate.data.economy?.coins).toBe(12000)
  expect(recordOnlineChallengeClear(duplicate.data, 'second', reward).granted).toBeUndefined()
  const added = recordOnlineChallengeClear(duplicate.data, 'second', { type: 'trail', id: 'stargazer' })
  expect(added.granted).toEqual({ type: 'trail', id: 'stargazer' })
  expect(added.data.economy?.coins).toBe(12000)
})

it('挑战组合奖励发放完整卡包，旧通关只补领新增卡包且只能领取一次', () => {
  const starting = newOnlineAccount()
  const coins = { type: 'coins', amount: 500 } as const
  const reward = validateChallengeReward({ type: 'bundle', rewards: [coins, ...['classic', 'yuepunk', 'knights']
    .map(id => ({ type: 'pack', id }))] }, officialPlayerSkins)
  const playable = collection.filter(entry => ['classic', 'yuepunk', 'knights'].includes(entry.pack) && entry.playable)
  const initial = { ...starting, economy: { ...starting.economy!, owned: { 'classic-01': 3 } } }
  const freshClear = recordOnlineChallengeClear(initial, 'nova', reward)
  expect(freshClear.granted).toEqual(reward)
  expect(freshClear.data.economy?.coins).toBe(500)
  expect(freshClear.data.economy?.owned).toEqual(Object.fromEntries(playable.map(entry =>
    [entry.id, (entry.id === 'classic-01' ? 3 : 0) + purchaseLimit(entry)])))

  const oldClear = recordOnlineChallengeClear(initial, 'nova', coins)
  const retrofit = recordOnlineChallengeClear(oldClear.data, 'nova', reward)
  expect(retrofit.granted).toEqual({ type: 'bundle', rewards: ['classic', 'yuepunk', 'knights'].map(id => ({ type: 'pack', id })) })
  expect(retrofit.data).toEqual(freshClear.data)
  const restored = accountView('collector', JSON.parse(JSON.stringify(retrofit.data)))
  const sold = { ...retrofit.data, economy: { ...restored.economy, owned: {} } }
  expect(recordOnlineChallengeClear(sold, 'nova', reward)).toEqual({ data: sold, granted: undefined })
})

it('卡包首通奖励迁移关卡时沿用原领取记录，新玩家仍可领取', () => {
  const starting = newOnlineAccount()
  const original = recordOnlineChallengeClear(starting, 'old-puzzle', { type: 'pack', id: 'yuepunk' })
  const moved = { type: 'pack', id: 'yuepunk', claimLevel: 'old-puzzle' } as const
  const veteran = recordOnlineChallengeClear(original.data, 'new-duel', moved)
  expect(veteran.granted).toBeUndefined()
  expect(veteran.data.economy?.owned).toEqual(original.data.economy?.owned)
  expect(recordOnlineChallengeClear(starting, 'new-duel', moved).granted).toEqual(moved)
})

it('正常结算的联机对局和挑战共享新卡券进度，短投和重复结算不累计', () => {
  const starting = newOnlineAccount()
  const play = (data: AccountData, id: string, mode: 'casual' | 'challenge', minutes: number, valid = true) =>
    recordOnlineResult(data, id, 'p1', 'p1', 0, minutes * 60_000, 2, undefined, mode, valid, undefined, false, mode, minutes * 60_000)
  const first = play(starting, 'match', 'casual', 9)
  expect(play(first, 'match', 'casual', 9)).toBe(first)
  expect(play(first, 'short', 'casual', 9, false).economy?.newCardProgress).toEqual(first.economy?.newCardProgress)
  const clear = recordOnlineChallengePlay(first, 'challenge-attempt', 7 * 60_000)
  expect(recordOnlineChallengePlay(clear, 'challenge-attempt', 7 * 60_000)).toBe(clear)
  expect(clear.economy?.newCardProgress).toEqual({ tickets: 1, progressMs: 60_000 })
  const drawn = changeAccount(clear, { command: 'draw-new-card', pack: 'knights' })
  const [prize] = drawn.result as { id: string }[]
  expect(drawn.data.economy).toMatchObject({ owned: { [prize.id]: 1 }, coins: 70, newCardProgress: { tickets: 0, progressMs: 60_000 } })
  expect(prize.id).toMatch(/^knights-/)
  expect(() => changeAccount(drawn.data, { command: 'draw-new-card', pack: 'knights' })).toThrow('新卡券不足')
})

it('成就的胜场进度按结算累计，称号需解锁且达成奖励只可领一次', () => {
  const starting = newOnlineAccount()
  expect(() => changeAccount(starting, { command: 'equip-title', id: 'first-victory' })).toThrow('尚未解锁')
  expect(() => changeAccount(starting, { command: 'claim-achievement', id: 'win-1' })).toThrow('尚未达成')
  let data = starting
  for (let i = 0; i < 10; i++) data = recordOnlineResult(data, 'victory-' + i, 'p1', 'p1', 0, 60_000, 2,
    undefined, 'casual', true, undefined, false, 'casual', 60_000)
  expect(achievementsFor(data.economy!, 0).filter(item => item.metric === 'wins').map(item => item.progress)).toEqual([1, 10, 10])
  const claimed = changeAccount(data, { command: 'claim-achievement', id: 'win-10' }).data
  const equipped = changeAccount(claimed, { command: 'equip-title', id: 'ten-victories' }).data
  expect(queueOpponentStats(equipped, 'casual').title).toBe('ten-victories')
  expect(changeAccount(equipped, { command: 'claim-achievement', id: 'win-10' }).data.economy).toBe(equipped.economy)
  expect(changeAccount(equipped, { command: 'equip-title', id: '' }).data.economy?.equippedTitle).toBeUndefined()
  expect(equipped.economy?.coins).toBe(1200)
})

it('777 头奖正式到账后达成超级幸运星，挑战也能发放可装备称号', () => {
  const account = newOnlineAccount()
  const round = changeArcade(undefined, 100, { type: 'slots', stake: 10 }, 1000, limit => limit - 1)
  const starting = { ...account, economy: { ...account.economy!, coins: round.coins, arcade: round.arcade } }
  expect(collectOnlineArcade(starting, 'player', 2699).data.economy?.achievementStats).toBeUndefined()
  const settled = collectOnlineArcade(starting, 'player', 2700)
  expect(settled.jackpot?.payout).toBe(1390)
  expect(collectOnlineArcade(settled.data, 'player', 2701).data).toBe(settled.data)
  const claimed = changeAccount(settled.data, { command: 'claim-achievement', id: 'slots-777' }).data
  expect(claimed.economy?.unlockedTitles).toEqual(['super-lucky-star'])
  const prize = validateChallengeReward({ type: 'title', id: 'formation-breaker' }, officialPlayerSkins)
  const clear = recordOnlineChallengeClear(claimed, 'title-level', prize)
  expect(clear.granted).toEqual(prize)
  expect(recordOnlineChallengeClear(clear.data, 'title-level', prize).granted).toBeUndefined()
  expect(changeAccount(clear.data, { command: 'equip-title', id: 'formation-breaker' }).data.economy?.equippedTitle).toBe('formation-breaker')
})

it('预测成就使用严格阈值与终局结果，已达成的标记可以通过账号领奖', () => {
  const starting = newOnlineAccount()
  const threshold = {}
  noteForecast(threshold, 20)
  noteForecast(threshold, 80)
  expect(threshold).toEqual({})
  const forecast = {}
  noteForecast(forecast, 19)
  noteForecast(forecast, 81)
  const play = (winner: 'p1' | 'p2' | null, valid = true) => recordOnlineResult(starting, 'game', winner, 'p1', 0, 1000, 2,
    undefined, 'casual', valid, undefined, false, 'casual', 1000, forecast)
  expect(play(null).economy?.achievementStats).not.toHaveProperty('comeback')
  expect(play('p2', false).economy?.achievementStats).toBeUndefined()
  expect(play('p1').economy?.achievementStats).toMatchObject({ comeback: true })
  expect(play('p1').economy?.achievementStats).not.toHaveProperty('letItSlip')
  expect(play('p2').economy?.achievementStats).toMatchObject({ letItSlip: true })
  const comeback = changeAccount(play('p1'), { command: 'claim-achievement', id: 'comeback' }).data
  expect(comeback.economy).toMatchObject({ unlockedTitles: ['comeback'], cosmetics: { unlocked: { trail: ['wind'] } } })
  const slip = changeAccount(play('p2'), { command: 'claim-achievement', id: 'let-it-slip' }).data
  expect(slip.economy).toMatchObject({ unlockedTitles: ['let-it-slip'], cosmetics: { unlocked: { frame: ['sunglasses'] } } })
})

it('全部广场尾迹和头像框均可作挑战奖励，互斥装备同类，同名跨类独立保存', () => {
  const starting = newOnlineAccount()
  expect(() => changeAccount(starting, { command: 'equip-cosmetic', kind: 'trail', id: 'rainbow' })).toThrow('尚未解锁')
  const rewards = (['trail', 'frame'] as const).flatMap(type => Object.keys(cosmeticCatalog[type]).map(id => cosmeticPrize(type, id)))
  expect(rewards).toHaveLength(36)
  const reward = validateChallengeReward({ type: 'bundle', rewards }, officialPlayerSkins)
  const clear = recordOnlineChallengeClear(starting, 'wardrobe', reward)
  expect(clear.granted).toEqual(reward)
  expect(recordOnlineChallengeClear(clear.data, 'wardrobe', reward).granted).toBeUndefined()
  const trail = changeAccount(clear.data, { command: 'equip-cosmetic', kind: 'trail', id: 'rainbow' }).data
  const both = changeAccount(trail, { command: 'equip-cosmetic', kind: 'frame', id: 'rainbow' }).data
  const swapped = changeAccount(both, { command: 'equip-cosmetic', kind: 'trail', id: 'wind' }).data
  expect(swapped.economy?.cosmetics?.equipped).toEqual({ frame: 'rainbow', trail: 'wind' })
  const unequipped = changeAccount(swapped, { command: 'equip-cosmetic', kind: 'trail', id: '' }).data
  expect(JSON.parse(JSON.stringify(unequipped)).economy.cosmetics.equipped).toEqual({ frame: 'rainbow' })
})

it('100 胜沿用原领取记录与称号，100 局另领奖励长老', () => {
  const starting = newOnlineAccount()
  const economy = { ...starting.economy!, achievementStats: { matches: 100, wins: 100, jackpot: false } }
  const wins = changeAccount({ ...starting, economy }, { command: 'claim-achievement', id: 'win-100' }).data
  const played = changeAccount(wins, { command: 'claim-achievement', id: 'play-100' }).data
  expect(played.economy?.unlockedTitles).toEqual(['hundred-wins', 'elder'])
  const legacy: AccountData = JSON.parse(JSON.stringify({ ...starting, economy: { ...economy,
    claimedAchievements: ['win-100'], unlockedTitles: ['hundred-victories'], equippedTitle: 'hundred-victories' } }))
  expect(queueOpponentStats(legacy, 'casual').title).toBe('hundred-wins')
  expect(changeAccount(legacy, { command: 'claim-achievement', id: 'win-100' }).data.economy).toBe(legacy.economy)
  expect(changeAccount(legacy, { command: 'equip-title', id: 'hundred-wins' }).data.economy?.equippedTitle).toBe('hundred-wins')
})

it('管理员可以解锁或撤回称号和两类装饰，撤回卸下同一件并阻止重复获得', () => {
  const starting = ['grant title 长老', 'grant frame 骄傲', 'grant trail 骄傲']
    .reduce((data, line) => administerOnlineAccount(data, line).data, newOnlineAccount())
  const title = changeAccount(starting, { command: 'equip-title', id: 'elder' }).data
  const frame = changeAccount(title, { command: 'equip-cosmetic', kind: 'frame', id: 'rainbow' }).data
  const both = changeAccount(frame, { command: 'equip-cosmetic', kind: 'trail', id: 'rainbow' }).data
  const revoked = ['revoke title elder', 'revoke frame rainbow'].reduce((data, line) => administerOnlineAccount(data, line).data, both)
  expect(revoked.economy?.equippedTitle).toBeUndefined()
  expect(revoked.economy?.cosmetics?.equipped).toMatchObject({ trail: 'rainbow', frame: undefined })
  expect(() => changeAccount(revoked, { command: 'equip-cosmetic', kind: 'frame', id: 'rainbow' })).toThrow('尚未解锁')
  const cleared = recordOnlineChallengeClear(revoked, 'stage', { type: 'bundle', rewards: [
    { type: 'frame', id: 'rainbow' }, { type: 'title', id: 'elder' }, { type: 'coins', amount: 10 },
  ] })
  expect(cleared.granted).toEqual({ type: 'coins', amount: 10 })
  const restored = administerOnlineAccount(cleared.data, 'grant frame rainbow').data
  expect(restored.economy?.cosmetics?.unlocked?.frame).toEqual(['rainbow'])
  expect(restored.economy?.revokedRewards).toEqual(['title:elder'])
})

it('撤回一个成就保留真实进度和领取记录，恢复后不能重复领取同一奖励', () => {
  const starting = newOnlineAccount()
  const grant = (data: AccountData) => administerOnlineAccount(data, 'grant achievement 渐入佳境').data
  const claimed = changeAccount(grant(starting), { command: 'claim-achievement', id: 'play-10' }).data
  const revoked = administerOnlineAccount(claimed, 'revoke achievement play-10').data
  expect(achievementsFor(revoked.economy!, 0).find(item => item.id === 'play-10')).toMatchObject({ progress: 0, claimed: false })
  expect(() => changeAccount(revoked, { command: 'claim-achievement', id: 'play-10' })).toThrow('尚未达成')
  const restored = grant(revoked)
  const repeat = changeAccount(restored, { command: 'claim-achievement', id: 'play-10' }).data
  expect(repeat.economy?.coins).toBe(300)
  expect(repeat.economy?.achievementStats).toBeUndefined()
})

it('账号控制台分别反馈新授予、已达成待领奖、已领取和未知成就', () => {
  const starting = newOnlineAccount()
  const grant = (data: AccountData) => administerOnlineAccount(data, 'grant achievement slots-777')
  const granted = grant(starting)
  expect(granted.result).toBe('超级幸运星 · 已授予成就，奖励待领取。')
  expect(grant(granted.data).result).toBe('超级幸运星 · 已达成此成就，奖励待领取。')
  const claimed = changeAccount(granted.data, { command: 'claim-achievement', id: 'slots-777' }).data
  expect(grant(claimed).result).toBe('超级幸运星 · 已拥有此成就，奖励已领取。')
  expect(() => administerOnlineAccount(starting, 'grant achievement unknown')).toThrow('没有找到该成就。')
})

it('联机一键出售保留构筑所需份数和套牌，重复调用不会再次入账', () => {
  const unit = sampleDeck.units[0]
  const deck = defaultExampleDecks[0]
  const data = { decks: [deck], economy: { ...accountView('collector', {}).economy,
    coins: 10, owned: { [unit]: 3, 'classic-01': 5 } } }
  const sold = changeAccount(data, { command: 'surplus' })
  expect(sold.result).toEqual({ copies: 5, coins: 875 })
  expect(sold.data).toMatchObject({ decks: [deck], economy: { coins: 885, owned: { [unit]: 1, 'classic-01': 2 } } })
  const repeated = changeAccount(sold.data, { command: 'surplus' })
  expect(repeated.result).toEqual({ copies: 0, coins: 0 })
  expect(repeated.data.economy?.coins).toBe(885)
})

it('新联机账号保存昵称和教学选择，旧账号继续使用原资料', () => {
  expect(accountView('legacy', {}).economy.profile?.onboarding).toBeUndefined()
  const fresh = newOnlineAccount()
  expect(fresh.economy?.profile?.onboarding).toBe('nickname')
  expect(() => changeAccount(fresh, { command: 'onboarding-nickname', nickname: ' ' })).toThrow('有效昵称')
  const named = changeAccount(fresh, { command: 'onboarding-nickname', nickname: '  新牌手  ' }).data
  expect(named.economy?.profile).toMatchObject({ nickname: '新牌手', onboarding: 'tutorial-choice' })
  expect(() => changeAccount(named, { command: 'onboarding-nickname', nickname: '另一个昵称' })).toThrow('已设置')
  const completed = changeAccount(named, { command: 'finish-onboarding' }).data
  expect(completed.economy?.profile).toMatchObject({ nickname: '新牌手', onboarding: 'complete' })
  expect(recordOnlineResult(completed, 'tutorial', 'p1', 'p1', 0, 9000, 2, undefined, 'tutorial')).toBe(completed)
})

it('匹配、排位的金币一致，只有排位推进定级，联机人机只计入战绩', () => {
  const ranked = recordOnlineResult({}, 'ranked', 'p1', 'p1', 0, 9000, 2, undefined, 'ranked')
  const casual = recordOnlineResult({}, 'casual', 'p1', 'p1', 0, 9000, 2, undefined, 'casual')
  const ai = recordOnlineResult({}, 'ai', 'p1', 'p1', 0, 9000, 2, undefined, 'ai')
  expect(ranked).toMatchObject({ economy: { coins: 70, rank: { wins: 1 } }, rating: { points: 0, placementMatches: 1, placementWins: 1 } })
  expect(casual.rating).toBeUndefined()
  expect(ai.rating).toBeUndefined()
  expect(casual.economy).toMatchObject({ coins: 70, rank: emptyRank, profile: { byMode: { casual: { stats: { wins: 1 } } } } })
  expect(ai.economy).toMatchObject({ coins: 0, rank: emptyRank,
    profile: { recent: [{ mode: 'online-ai' }] } })
  expect(selectExampleOpponent(defaultExampleDecks[0].id).name).toMatch(/（AI）$/)
  expect(() => selectExampleOpponent('personal-deck')).toThrow('示例套牌')
})

it('同一模式的单挑和组队战绩分开记，旧的组队编号仍可识别', () => {
  const solo = recordOnlineResult({}, 'casual-win', 'p1', 'p1', 0, 9000, 2, undefined, 'casual')
  const oldTeam = { id: 'online-team-old', mode: 'casual', outcome: 'loss', time: 12_000, durationMs: 2000 } as const
  const profile = solo.economy!.profile!
  const oldMode = profile.byMode!.casual!
  const legacy = { ...solo, economy: { ...solo.economy!, profile: { ...profile, byFormat: undefined,
    byMode: { casual: { ...oldMode, stats: { ...oldMode.stats, played: 3, losses: 2 },
      recent: [oldTeam, ...oldMode.recent], totalBattleMs: 13_000 } } } } }
  const team = recordOnlineResult(legacy, 'online-team-new', 'p1', 'p1', 0, 15_000, 2, undefined, 'casual',
    true, undefined, false, 'casual', 0, undefined, '2v2')
  expect(team.economy?.profile?.byFormat?.casual).toMatchObject({
    '1v1': { stats: { played: 1, wins: 1 }, totalBattleMs: 9000 },
    '2v2': { stats: { played: 2, wins: 1, losses: 1 }, totalBattleMs: 17_000 },
    unclassified: { played: 1, totalBattleMs: 2000 },
  })
})

it('匹配成功时展示该模式的胜率和正式排位段位', () => {
  const casual = recordOnlineResult({}, 'casual-win', 'p1', 'p1', 0, 9000, 2, undefined, 'casual')
  const ranked = recordOnlineResult(casual, 'ranked-loss', 'p1', 'p2', 0, 9000, 2, undefined, 'ranked')
  const account = { ...ranked, rating: { ...emptyRating, points: 1000, placementMatches: 5 } }
  expect(queueOpponentStats(account, 'casual')).toEqual({ rank: 3, winRate: 10000 })
  expect(queueOpponentStats(account, 'ranked')).toEqual({ rank: 3, winRate: 0 })
  expect(queueOpponentStats(account, 'arena')).toEqual({ rank: 3, winRate: null })
})

it('清理旧混合战绩，保留排位胜点、已分类数据、可识别传统模式记录及账户资产', () => {
  const fresh = newOnlineAccount()
  const ranked = recordOnlineResult(fresh, 'new-ranked', 'p1', 'p1', 0, 1000, 2, undefined, 'ranked')
  const economy = ranked.economy!
  const profile = economy.profile!
  const arena = { id: 'old-arena', time: 100, outcome: 'loss', mode: 'arena', durationMs: 7000 } as const
  const legacy = { economy: { ...economy, coins: 230, owned: { 'classic-01': 1 }, rank: { ...economy.rank, played: 20, points: 33 },
    profile: { ...profile, nickname: '旧档案', totalBattleMs: 98_000, recent: [
      ...profile.recent, arena, { ...arena, id: 'unknown-mode', mode: 'online' as const, durationMs: 90_000 },
    ] } } }
  const migrated = cleanOnlineMatchHistory(legacy)
  expect(migrated).toMatchObject({ separateMatchHistory: true, economy: { coins: 230, owned: { 'classic-01': 1 },
    rank: { points: 33, played: 1, wins: 1 }, profile: { nickname: '旧档案', totalBattleMs: 8000,
      byMode: { ranked: { totalBattleMs: 1000 }, arena: { stats: { losses: 1 }, recent: [arena], totalBattleMs: 7000 } } } } })
  expect(migrated.economy!.profile!.recent.map(match => match.id)).toEqual(['new-ranked', 'old-arena'])
  expect(cleanOnlineMatchHistory(migrated)).toBe(migrated)
  const next = recordOnlineResult(migrated, 'new-arena', 'p1', 'p1', 1000, 4000, 2, undefined, 'arena')
  expect(next.economy!.rank).toEqual(migrated.economy!.rank)
  expect(next.economy!.profile!.byMode!.arena).toMatchObject({
    stats: { played: 2, wins: 1, losses: 1, points: 0 }, recent: [{ id: 'new-arena' }, arena], totalBattleMs: 10_000,
  })
})

it('公开战绩独立计数，活动正常结算给 100 金币，提前投降的活动不入账', () => {
  const fresh = newOnlineAccount()
  const casual = recordOnlineResult(fresh, 'c', 'p2', 'p1', 0, 1000, 2, undefined, 'casual')
  const ranked = recordOnlineResult(casual, 'r', 'p1', 'p1', 0, 2000, 2, undefined, 'ranked')
  const plaza = recordOnlineResult(ranked, 'p', null, 'p1', 0, 3000, 2, undefined, 'plaza')
  expect(recordOnlineResult(plaza, 'short', 'p2', 'p1', 0, 500, 2, undefined, 'activity', false)).toBe(plaza)
  const activity = recordOnlineResult(plaza, 'e', 'p2', 'p1', 0, 4000, 2, undefined, 'activity')
  expect(activity.economy!.coins - plaza.economy!.coins).toBe(100)
  expect(activity.economy?.profile?.byMode).toMatchObject({
    casual: { stats: { played: 1, losses: 1 }, totalBattleMs: 1000 },
    ranked: { stats: { played: 1, wins: 1, points: 0 }, totalBattleMs: 2000 },
    plaza: { stats: { played: 1, draws: 1 }, totalBattleMs: 3000 },
    activity: { stats: { played: 1, losses: 1 }, totalBattleMs: 4000 },
  })
  expect(recordOnlineResult(activity, 'e', 'p2', 'p1', 0, 4000, 2, undefined, 'activity')).toBe(activity)
})

it('活动人机的胜负平均按玩家活动的半额结算，提前投降仍没有奖励', () => {
  const fresh = newOnlineAccount()
  for (const winner of ['p1', 'p2', null] as const) {
    const result = recordOnlineResult(fresh, 'activity-ai', winner, 'p1', 0, 4000, 2, undefined, 'activity', true, undefined, true)
    expect(result.economy?.coins).toBe(50)
    expect(recordOnlineResult(result, 'activity-ai', winner, 'p1', 0, 4000, 2, undefined, 'activity', true, undefined, true)).toBe(result)
  }
  expect(recordOnlineResult(fresh, 'activity-ai-early', 'p2', 'p1', 0, 300, 2, undefined, 'activity', false, undefined, true)).toBe(fresh)
  expect(incidentCompensation('activity', 2, true)).toBe(250)
})

it('下注即时扣除整数金币，返点和退款只入账一次且保留小数', () => {
  const initial = administerOnlineAccount({}, 'grant gold 10').data
  expect(() => placePlazaWager(initial, 'r1', { side: 'p1', amount: 11 })).toThrow('余额')
  expect(() => placePlazaWager(initial, 'r1', { side: 'p1', amount: 1.1 })).toThrow('整数')
  const placed = placePlazaWager(initial, 'r1', { side: 'p1', amount: 1 })
  expect(placed.economy?.coins).toBe(9)
  const result = { room: 'r1', payout: 1.1, outcome: 'win' as const }
  const won = settlePlazaWager(placed, result)
  expect(accountView('bettor', won)).toMatchObject({ economy: { coins: 10.1 }, plazaNotices: [result] })
  expect(settlePlazaWager(won, result)).toBe(won)
  const second = placePlazaWager(won, 'r2', { side: 'p2', amount: 5 })
  const refund = { room: 'r2', payout: 5, outcome: 'refund' as const }
  expect(accountView('bettor', settlePlazaWager(second, refund))).toMatchObject({
    economy: { coins: 10.1 }, plazaNotices: [result, refund],
  })
})

it('赢家的小费不需要自己下注，清除通知后重试仍只入账一次', () => {
  const fresh = newOnlineAccount()
  const tip = { room: 'r1', payout: .1, outcome: 'tip' as const }
  const paid = settlePlazaWager(fresh, tip)
  expect(paid.economy?.coins).toBe(.1)
  expect(paid.plazaNotices?.[0]).toMatchObject(tip)
  const dismissed = { ...paid, plazaNotices: [] }
  expect(settlePlazaWager(dismissed, tip)).toBe(dismissed)
})

it('联机账号独立替换任务，在北京时间刷新；正式终局按席位累计任务并只领奖一次', () => {
  const time = Date.UTC(2026, 10, 22, 16)
  const nextDay = time + 86_400_000
  const alpha = accountView('alpha', {}, time)
  const beta = accountView('beta', {}, time)
  expect(alpha.missions.weekly.filter(Boolean)).toHaveLength(3)
  expect(alpha.missions.daily).not.toBe(beta.missions.daily)
  const replaced = changeAccount({}, { command: 'replace-mission', id: alpha.missions.daily }, 'alpha', time).data
  expect(accountView('alpha', replaced, time).missions.replaced).toBe(true)
  expect(accountView('beta', {}, time).missions.replaced).toBe(false)
  expect(() => changeAccount(replaced, { command: 'replace-mission', id: alpha.missions.weekly[0] }, 'alpha', time)).toThrow('次数已用完')
  expect(accountView('alpha', replaced, nextDay).missions.replaced).toBe(false)
  expect(accountView('alpha', replaced, nextDay).missions.weekly).toEqual(alpha.missions.weekly)

  const daily = { ...alpha.missions, daily: 'daily-wins', weekly: ['weekly-matches', null, null] as const }
  const starting: AccountData = { economy: { ...alpha.economy, missions: { ...daily, weekly: [...daily.weekly] } } }
  const state = act({ ...createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 42), round: 7 }, battleCatalog,
    { type: 'SURRENDER', playerId: 'p2' }).state
  const winner = { username: 'alpha', activity: missionActivity(state, 'p1') }
  const loser = { username: 'beta', activity: missionActivity(state, 'p2') }
  for (const [seat, mission] of [['p1', winner], ['p2', loser]] as const) {
    const earlySurrender = recordOnlineResult(starting, 'early-surrender', 'p1', seat, time, time + 1000, 2, mission, 'ranked', false)
    expect(earlySurrender.economy?.coins).toBe(starting.economy?.coins)
    expect(earlySurrender.economy?.missions?.progress).toEqual({})
    expect(earlySurrender.economy?.profile?.recent[0]?.goldAwarded).toBeUndefined()
    expect(earlySurrender.rating?.history[0]?.outcome).toBe(seat === 'p1' ? 'win' : 'loss')
  }
  const won = recordOnlineResult(starting, 'mission-match', 'p1', 'p1', time, time + 1000, 2, winner)
  const lost = recordOnlineResult(starting, 'mission-match', 'p1', 'p2', time, time + 1000, 2, loser)
  expect(won.economy).toMatchObject({ coins: 170, missions: { progress: { 'daily-wins': 1, 'weekly-matches': 1 } } })
  expect(lost.economy).toMatchObject({ coins: 50, missions: { progress: { 'weekly-matches': 1 } } })
  expect(won.economy?.profile?.recent[0]?.goldAwarded).toBe(170)
  expect(lost.economy?.profile?.recent[0]?.goldAwarded).toBe(50)
  expect(recordOnlineResult(won, 'mission-match', 'p1', 'p1', time, time + 1000, 2, winner)).toBe(won)
})

it.each([['ai', 'ai'], ['arena', 'arena'], ['ai', 'plazaArena'], ['plaza', 'plazaArena']] as const)(
  '有效 %s 对局（奖励模式 %s）完成芙提雅变身任务并发奖', (mode, rewardMode) => {
    const time = Date.UTC(2026, 11, 2, 9)
    const initial = newOnlineAccount()
    const missions = accountView('alpha', initial, time).missions
    const starting: AccountData = { ...initial, economy: { ...initial.economy!, missions: { ...missions, daily: null, weekly: ['weekly-transformed', null, null] } } }
    const state = createMatch(battleCatalog, { p1: { ...sampleDeck, units: ['classic-futiya', 'classic-as', 'classic-js'] }, p2: sampleDeck }, 312)
    const [futiya] = state.players.p1.units
    futiya.status = 'ALIVE'
    futiya.marks!.count = 19
    state.players.p1.energy = 1
    state.players.p2.deck = []
    resolve(state, battleCatalog, [event('TURN_END', 'p1'), event('DRAW', 'p2')])
    const recorded = recordOnlineResult(starting, 'task-transform', state.winner, 'p2', time, time + 1000, 3,
      { username: 'alpha', activity: missionActivity(state, 'p2') }, mode, eligibleMatchGold(state), undefined, mode === 'ai', rewardMode)
    expect(recorded.economy?.missions?.progress['weekly-transformed']).toBe(1)
    expect(recorded.economy?.profile?.recent[0]?.goldAwarded).toBe(150)
  })

it('联机账户控制台共用命令校验，只改指定账号的资料与持有记录', () => {
  const original: AccountData = { animationSpeed: 'fast', decks: [defaultExampleDecks[0]] }
  expect(administerOnlineAccount(original, 'show').data).toBe(original)
  const updated = ['grant gold 22.2', 'revoke gold 1.1', 'set wins 9', 'set points 70', 'set streak -2', 'set skinmisses 30',
    'set duration 3600', 'set nickname 测试账号', 'set copies 军用望远镜 2', 'set skin 丹尼尔 1']
    .reduce((data, line) => administerOnlineAccount(data, line).data, original)
  expect(updated).toMatchObject({ animationSpeed: 'fast', decks: original.decks, rating: { points: 70, highestPoints: 70 }, economy: {
    coins: 21.1, rank: { wins: 9, played: 9, streak: -2 }, skinMisses: 30,
    profile: { nickname: '测试账号', totalBattleMs: 3600000 }, owned: { 'classic-11': 2 }, skins: { 'skin:Daniel': true },
  } })
  expect(administerOnlineAccount(updated, 'show copies classic-11').result).toBe('军用望远镜 · 持有 2 张')
  expect(() => administerOnlineAccount(updated, 'set played 2')).toThrow('总场次至少')
  expect(() => administerOnlineAccount(updated, 'set skin 丹尼尔 2')).toThrow('皮肤解锁值')
})

it('撤销对局控制台权限保留其他账号数据，解封后需要重新解锁', () => {
  const original: AccountData = { ...newOnlineAccount(), battleConsole: { version: 'v1', enabled: true } }
  const revoked = administerOnlineAccount(original, 'revoke console').data
  expect(revoked.battleConsole).toEqual({ revoked: true })
  expect(revoked.economy).toBe(original.economy)
  const allowed = administerOnlineAccount(revoked, 'allow console').data
  expect(allowed).not.toHaveProperty('battleConsole')
  expect(allowed.economy).toBe(original.economy)
})

it('临时禁用拦截带两种牌的出战，皮肤临时回退且保留原绑定', () => {
  const template = defaultExampleDecks[0]
  const personal = { ...template, id: 'personal-deck', skin: 'Daniel' }
  const owned = Object.fromEntries([...personal.units.map(id => [id, 1]), ...personal.cards.map(id => [id, 2])])
  const account: AccountData = { decks: [personal], economy: {
    ...accountView('player', {}).economy, owned, skins: { 'skin:Daniel': true },
  } }
  for (const card of [template.units[0], template.cards[0]]) {
    expect(() => selectRoomIdentity('player', account, template.id, { cards: [card], skins: [] })).toThrow('暂时禁止使用')
    expect(() => selectRoomIdentity('player', account, personal.id, { cards: [card], skins: [] })).toThrow('暂时禁止使用')
  }
  expect(selectRoomIdentity('player', account, personal.id, { cards: [], skins: ['Daniel'] }).skin).toBe(defaultPlayerSkin)
  expect(account.decks?.[0].skin).toBe('Daniel')
  expect(account.economy?.skins['skin:Daniel']).toBe(true)
  expect(selectRoomIdentity('player', account, personal.id, { cards: [], skins: [] }).skin).toBe('Daniel')
  const steven = { ...account, decks: [{ ...personal, skin: defaultPlayerSkin }] }
  expect(selectRoomIdentity('player', steven, personal.id, { cards: [], skins: [defaultPlayerSkin] }).skin).toBe(defaultPlayerSkin)
})

it('从服务端存档确定参赛段位，胜负按同一份段位总和发放金币', () => {
  const veteran = accountView('veteran', {}).economy
  const p1: AccountData = { separateMatchHistory: true, rating: { ...emptyRating, placementMatches: 5, points: 3500, highestPoints: 3500 },
    economy: { ...veteran, rank: { ...emptyRank, played: 10, wins: 9, losses: 1, points: 100, streak: 3 } } }
  const p2: AccountData = {}
  const deckId = defaultExampleDecks[0].id
  const tierSum = selectRoomIdentity('veteran', p1, deckId).tier + selectRoomIdentity('new_player', p2, deckId).tier
  expect(tierSum).toBe(10)

  const loser = recordOnlineResult(p1, 'match', 'p2', 'p1', 1000, 4000, tierSum)
  const winner = recordOnlineResult(p2, 'match', 'p2', 'p2', 1000, 4000, tierSum)
  expect(loser.economy).toMatchObject({ coins: 250, rank: { played: 11, losses: 2, streak: -1 } })
  expect(loser.rating?.points).toBe(3380)
  expect(winner.rating?.placementWins).toBe(1)
  expect(winner.economy).toMatchObject({ coins: 350, rank: { played: 1, wins: 1, streak: 1 },
    profile: { recent: [{ mode: 'ranked', outcome: 'win', durationMs: 3000 }] } })
  expect(recordOnlineResult(winner, 'match', 'p2', 'p2', 1000, 8000, tierSum)).toBe(winner)
})

it('联机平局双方各获平均段位乘 60 金币，已定级积分不变，连胜连败归零', () => {
  const deckId = defaultExampleDecks[0].id
  const p1: AccountData = { separateMatchHistory: true, rating: { ...emptyRating, placementMatches: 5, points: 500 }, economy: { ...accountView('alpha', {}).economy, coins: 100,
    rank: { ...emptyRank, played: 3, wins: 1, losses: 2, points: 6, streak: 1 } } }
  const p2: AccountData = { separateMatchHistory: true, rating: { ...emptyRating, placementMatches: 5, points: 1020 }, economy: { ...accountView('beta', {}).economy, coins: 140,
    rank: { ...emptyRank, played: 3, wins: 2, losses: 1, points: 20, streak: -1 } } }
  const tierSum = selectRoomIdentity('alpha', p1, deckId).tier + selectRoomIdentity('beta', p2, deckId).tier
  expect(tierSum).toBe(7)

  const draw1 = recordOnlineResult(p1, 'draw', null, 'p1', 1000, 4000, tierSum)
  const draw2 = recordOnlineResult(p2, 'draw', null, 'p2', 1000, 4000, tierSum)
  expect(draw1.economy).toMatchObject({ coins: 310, rank: { played: 4, draws: 1, points: 6, streak: 0 } })
  expect(draw2.economy).toMatchObject({ coins: 350, rank: { played: 4, draws: 1, points: 20, streak: 0 } })
  expect([draw1.rating?.points, draw2.rating?.points]).toEqual([500, 1020])
  expect(recordOnlineResult(draw1, 'draw', null, 'p1', 1000, 5000, tierSum)).toBe(draw1)
  expect(recordOnlineResult(draw2, 'draw', null, 'p2', 1000, 5000, tierSum)).toBe(draw2)
})

it('联机存档重新载入仍有排位积分和永久对局去重记录，普通人机不改变排位', () => {
  const initial: AccountData = { rating: { ...emptyRating, points: 1380, highestPoints: 1380, placementMatches: 5 } }
  const opponent = { ...emptyRating, points: 2000, placementMatches: 5 }
  const result = recordOnlineResult(initial, 'ranked-unique', 'p1', 'p1', 0, 2000, 2, undefined, 'ranked', true,
    { p1: initial.rating!, p2: opponent })
  expect(result.rating).toMatchObject({ points: 1500, highestPoints: 1500 })
  const loaded: AccountData = JSON.parse(JSON.stringify(result))
  loaded.economy = { ...loaded.economy!, rewarded: [] }
  expect(recordOnlineResult(loaded, 'ranked-unique', 'p1', 'p1', 0, 3000, 2)).toBe(loaded)
  expect(recordOnlineResult(loaded, 'practice', 'p1', 'p1', 0, 3000, 2, undefined, 'ai').rating).toBe(loaded.rating)
})

it('联机保存所有四档动画速度，旧快速档仍可读取且拒绝无效值', () => {
  const old: AccountData = { animationSpeed: 'fast' }
  expect(accountView('player', old).animationSpeed).toBe('fast')
  for (const value of ['normal', 'quick', 'fast', 'off']) {
    const { data } = changeAccount(old, { command: 'animation-speed', value })
    expect(accountView('player', data).animationSpeed).toBe(value)
  }
  expect(() => changeAccount(old, { command: 'animation-speed', value: 'toString' })).toThrow('有效的动画速度')
})

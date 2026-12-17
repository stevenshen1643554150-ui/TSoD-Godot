import { describe, expect, it } from 'vitest'
import { sampleDeck } from '../src/data/collection'
import { defaultPlazaLayout, plazaTableApproach } from '../src/data/plazaLayout'
import { createOfflinePlaza } from './offlinePlaza'
import { createOfflineProfile } from './offlineProfile'
import { createOfflineReplay } from './offlineReplay'
import { createTrainingSession } from './training'
import type { PlazaView, RoomView } from '../src/data/onlineProtocol'
import { plazaFrame } from './plazaBattle'

describe('原生离线功能', () => {
  it('首通、首次完成教学和抽卡存档共用网页版的规则，重启后保留', async () => {
    let document: string | null = null
    const storage = { read: async () => document, async save(economy: object) { document = JSON.stringify(economy) } }
    const profile = await createOfflineProfile(storage)
    for (const stage of [1, 2, 3, 4, 5] as const) await profile.tutorial(stage)
    const initial = profile.summary()
    expect(initial.coins).toBe(50_000)
    expect(initial.tutorialStage).toBe(5)
    expect(await profile.tutorial(5)).toEqual([])
    expect(profile.summary().coins).toBe(50_000)
    const reward = await profile.challenge('native-smoke-challenge', { type: 'pack', id: 'classic' })
    expect(reward).toMatchObject([{ type: 'pack', id: 'classic' }])
    expect(await profile.challenge('native-smoke-challenge', { type: 'pack', id: 'classic' })).toEqual([])
    const draw = await profile.transaction({ action: 'lottery', count: 10, packs: ['classic', 'yuepunk', 'knights'] })
    expect(draw.prizes).toHaveLength(10)
    expect(profile.summary().coins).toBe(48_000)
    const reopened = (await createOfflineProfile(storage)).read()
    expect(reopened).toMatchObject({
      coins: profile.read().coins, owned: profile.read().owned, skins: profile.read().skins,
      clearedChallenges: profile.read().clearedChallenges, tutorialStage: profile.read().tutorialStage,
    })
  })

  it('前四个教程调用相同动作和视图规则，并能完成教程结算', () => {
    for (const stage of [1, 2, 3, 4] as const) {
      const session = createTrainingSession(36)
      session.startTutorial(0, stage)
      for (let step = 0; step < 25; step++) {
        const view = session.snapshot()
        if (view.phase === 'ended') break
        if (view.lesson && !view.lesson.action) {
          expect(view.actions).toEqual([])
          session.lessonNavigation(view.revision, 1)
        } else if (view.ourDecision) {
          const action = view.actions[0]
          expect(action).toBeDefined()
          session.action(view.revision, action.index)
        } else session.step()
      }
      expect(session.result()?.cleared).toBe(true)
    }
  })

  it('可逐步播放原生录像，并拒绝损坏的录像', () => {
    const session = createTrainingSession(12)
    session.surrender(0)
    const tape = session.exportReplay()
    const player = createOfflineReplay()
    expect(player.open(JSON.stringify(tape), []).index).toBe(0)
    expect(() => player.open('invalid', [])).toThrow()
    const final = player.frame(tape.frames.length - 1, 'p1', true, [])
    expect(final.phase).toBe('ended')
    expect(final.presentation.length).toBeGreaterThan(0)
    expect(() => player.frame(-1, 'p1', true, [])).toThrow()
  })

  it('观战传统禁选只传公开的随从构筑', () => {
    const spectatorView = { revision: 1, serverTime: 100, spectatorDraft: [
      { seat: 'p1', name: '玩家一', units: [sampleDeck.units[0]] },
    ] } as RoomView
    const frame = plazaFrame({ view: spectatorView, seat: 'p1', spectator: true }, [], false)
    expect(frame).toMatchObject({ spectatorDraft: [{ seat: 'p1', name: '玩家一', units: [expect.any(String)] }] })
    expect(frame.draft).toBeUndefined()
    expect(frame.cards).toBeUndefined()
  })

  it('旁观者走到 AI 桌后才能打开对局，返回时恢复原桌详情', async () => {
    let time = Date.now()
    const table = { id: 21, x: 0.45, y: 0.46, ai: true }
    const profile = await createOfflineProfile()
    const plaza = await createOfflinePlaza(profile, () => time, { ...defaultPlazaLayout, tables: [table], walkers: 5 })
    const send = async (command: string, fields: object = {}) => (await plaza.handle({ command, ...fields }, () => sampleDeck)).view as PlazaView
    let view = await send('plaza')
    for (let attempt = 0; attempt < 160 && (!view.tables[0].match || view.tables[0].match.open); attempt++) {
      time += 700
      plaza.tick()
      view = await send('plaza')
    }
    const match = view.tables[0].match
    expect(match?.open).toBe(false)
    const approach = await send('plaza-approach-watch', { room: match!.room })
    expect(approach.watchApproach).toMatchObject({ room: match!.room })
    for (let attempt = 0; attempt < 12 && !view.watchApproach?.ready; attempt++) {
      time += 700
      plaza.tick()
      view = await send('plaza')
    }
    expect(view.watchApproach?.ready).toBe(true)
    let watched = plaza.battle({ operation: 'watch', room: match!.room }, [])
    for (let attempt = 0; attempt < 15 && !('snapshot' in watched); attempt++) {
      time += 500
      plaza.tick()
      watched = plaza.battle({ operation: 'poll' }, [])
    }
    if (!('snapshot' in watched)) throw Error('观战未进入战场')
    expect(watched.snapshot).toMatchObject({ spectator: true, ourDecision: false, actions: [] })
    expect(plaza.battle({ operation: 'close' }, [])).toMatchObject({ closed: true, plaza: { view: { returnedToTable: table.id } } })
  })

  it('本地游戏厅可走到桌边、入座、配置十人阿瓦隆并通过实际规则开局', async () => {
    let time = Date.now()
    const profile = await createOfflineProfile()
    const table = { id: 400, x: 0.6, y: 0.55, game: 'round-table' as const }
    const plaza = await createOfflinePlaza(profile, () => time, { ...defaultPlazaLayout, tables: [...defaultPlazaLayout.tables, table] })
    const send = (payload: unknown) => plaza.handle(payload, () => sampleDeck)
    const entered = await send({ command: 'plaza' })
    expect(entered.view).toHaveProperty('tables')
    await send({ command: 'plaza-area', area: 'game-hall' })
    await send({ command: 'plaza-move', point: plazaTableApproach(table) })
    time += 5_000
    const member = await send({ command: 'plaza-game', table: table.id, operation: 'join' })
    expect(member.view).toMatchObject({ host: true, seat: 0 })
    await send({ command: 'plaza-game', table: table.id, operation: 'round-table-setup',
      setup: { size: 10, optional: ['oberon', 'mordred'], lake: true } })
    const started = await send({ command: 'plaza-game', table: table.id, operation: 'start' })
    expect(started.view).toMatchObject({ state: { game: 'round-table', phase: 'turn', lake: true },
      roundTableSetup: { size: 10 } })
  })

  it.each(['classic', 'arena'] as const)('使用离线广场 %s 房间坐下、邀约人机并提交起手选择', async mode => {
    let time = Date.now()
    const profile = await createOfflineProfile()
    const table = { id: 1, x: 0.45, y: 0.46, mode }
    const plaza = await createOfflinePlaza(profile, () => time, { ...defaultPlazaLayout, tables: [table], walkers: 5 })
    const send = (payload: unknown) => plaza.handle(payload, () => sampleDeck)
    await send({ command: 'plaza' })
    await send({ command: 'plaza-approach-table', table: table.id })
    time += 5_000
    plaza.tick()
    await send({ command: 'sit', table: table.id, seat: 'p1' })
    time += 5_000
    plaza.tick()
    const seated = (await send({ command: 'plaza' })).view as PlazaView
    if (!seated.tables[0].seats.p2) await send({ command: 'plaza-invite' })
    await send({ command: 'prepare', deckId: 'native-sample' })
    for (let step = 0; step < 16; step++) {
      time += 750
      plaza.tick()
    }
    const started = (await send({ command: 'plaza' })).view as PlazaView
    expect(started.own?.ticket).toBeDefined()
    let frame = plaza.battle({ operation: 'open' }, [])
    let cardPicks = 0
    let reordered = false
    if (mode === 'arena') {
      for (let attempt = 0; attempt < 100 && !('snapshot' in frame); attempt++) {
        time += 2500
        plaza.tick()
        frame = plaza.battle({ operation: 'poll' }, [])
        if (!('draft' in frame) || !frame.draft || frame.draft.revealUntil > time) continue
        const { draft, draftSeat } = frame
        if (draft.action === 'card' && draft.offers.length) {
          if (!reordered) {
            const units = [...draft.units[draftSeat]].reverse()
            const ordered = plaza.battle({ operation: 'draft', move: { kind: 'order', units } }, [])
            expect('draft' in ordered && ordered.draft?.units[draftSeat]).toEqual(units)
            reordered = true
          }
          frame = plaza.battle({ operation: 'draft', move: { kind: 'card', step: draft.step, id: draft.offers[0] } }, [])
          cardPicks++
        } else if (draft.action !== 'card' && draft.actor === draftSeat) {
          const taken = [draft.banned, ...Object.values(draft.units)].flat()
          const id = draft.pool.find(unit => !taken.includes(unit))
          frame = plaza.battle({ operation: 'draft', move: { kind: draft.action, step: draft.step, id } }, [])
        }
      }
      expect(cardPicks).toBeGreaterThan(1)
      expect(reordered).toBe(true)
    }
    const snapshot = 'snapshot' in frame ? frame.snapshot : undefined
    expect(snapshot?.phase).toBe('setup')
    const keep = snapshot!.actions.find(action => action.type === 'KEEP_OPENING')!
    expect(keep).toBeDefined()
    expect(() => plaza.battle({ operation: 'action', index: keep.index, revision: snapshot!.revision }, [])).not.toThrow()
  })
})

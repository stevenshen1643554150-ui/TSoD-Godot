import { describe, expect, it } from 'vitest'
import { battleCatalog } from '../src/data/collection'
import { publishedExampleDecks } from '../src/data/exampleDecks'
import { createMatch, createTeamMatch } from '../src/engine/game'
import { projectBoard } from './boardProjection'
import { createTrainingSession } from './training'

describe('原生战场牌堆', () => {
  it('仅展示服务器已提供的队友手牌，敌方、隐藏牌和交接视角继续使用牌背', () => {
    const list = publishedExampleDecks[0]
    const state = createTeamMatch(battleCatalog, { p1: list, p2: list, p3: list, p4: list }, 12)
    const options = { viewer: 'p1', revealTeammateHand: true } as const
    const visible = projectBoard(state, options)
    expect(visible.hands.p3).toHaveLength(state.players.p3.hand.length)
    expect(visible.hands.p2).toBeUndefined()
    expect(visible.hands.p4).toBeUndefined()
    state.players.p3.hand[0] = { ...state.players.p3.hand[0], id: 'hidden-team-0' }
    expect(projectBoard(state, options).hands.p3).toEqual([])
    expect(projectBoard(state, { ...options, blind: true }).hands).toEqual({})
  })

  it('仅为当前可操作的局面生成可展开的行动提示', () => {
    const training = createTrainingSession(12)
    const opening = training.snapshot()
    const keep = opening.actions.find(move => move.type === 'KEEP_OPENING')!
    expect(training.hints(opening.revision)).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: expect.objectContaining({ type: 'KEEP_OPENING' }), label: expect.any(String), reason: expect.any(String) }),
    ]))
    training.action(opening.revision, keep.index)
    expect(training.hints(opening.revision)).toEqual([])
  })

  it('按视角区分牌堆情报，公开弃牌和移出对局区只显示各自的牌', () => {
    const list = publishedExampleDecks[0]
    const state = createMatch(battleCatalog, { p1: list, p2: list }, 12)
    const card = { id: 'public-discard', definitionId: 'classic-09' }
    state.players.p1.discard = [card, { ...card, id: 'derived-discard', derived: true }]
    state.players.p1.deckKnowledge = {
      p1: [{ definitionId: 'classic-13', uncertain: true }],
      p2: [{ definitionId: 'classic-09', uncertain: false }],
    }
    state.removedCards = [
      { card: { ...card, id: 'removed-with-owner' }, owner: 'p2' },
      { card: { ...card, id: 'removed-without-owner', derived: true } },
    ]

    const own = projectBoard(state, { viewer: 'p1' })
    const other = projectBoard(state, { viewer: 'p2' })
    const blind = projectBoard(state, { viewer: 'p1', blind: true, openInformation: true })
    expect(own.players.p1.knownDeck).toMatchObject([{ art: 'classic-13', count: 1, uncertain: true }])
    expect(other.players.p1.knownDeck).toMatchObject([{ art: 'classic-09', count: 1, uncertain: false }])
    expect(blind.players.p1.knownDeck).toEqual([])
    expect(blind.players.p1.discard.map(entry => entry.id)).toEqual(['public-discard'])
    expect(blind.removedCards.map(entry => [entry.id, entry.ownerName])).toEqual([
      ['removed-with-owner', blind.players.p2.name],
      ['removed-without-owner', undefined],
    ])
  })
})

describe('原生 1v1', () => {
  it('已布置密文通过会话设置重新开启询问，旧版本动作不能修改当前状态', () => {
    const training = Array.from({ length: 16 }, (_, index) => createTrainingSession(index + 1)).find(session =>
      session.snapshot().opening?.groups.some(group => group.cards.some(card => card.art === 'classic-13')))!
    const opening = training.snapshot()
    const group = opening.opening!.groups.findIndex(group => group.cards.some(card => card.art === 'classic-13'))
    const keep = opening.actions.find(move => move.type === 'KEEP_OPENING' && move.group === group)!
    training.action(opening.revision, keep.index)
    for (let turns = 0; turns < 8 && !training.snapshot().ourDecision; turns++) training.step()
    const live = training.snapshot()
    const cipher = live.hand.find(card => card.art === 'classic-13')!
    const deploy = live.actions.find(move => move.type === 'PLAY_CARD' && move.source === cipher.id)!
    training.action(live.revision, deploy.index)
    const stationed = training.snapshot()
    expect(stationed.players.p1.ciphers).toMatchObject([{ id: cipher.id, muted: false }])
    training.setCipherPrompt(stationed.revision, cipher.id, false)
    const quiet = training.snapshot()
    expect(quiet.players.p1.ciphers[0].muted).toBe(true)
    expect(() => training.setCipherPrompt(stationed.revision, cipher.id, true)).toThrow()
    expect(training.snapshot().players.p1.ciphers[0].muted).toBe(true)
    training.setCipherPrompt(quiet.revision, cipher.id, true)
    expect(training.snapshot().players.p1.ciphers[0].muted).toBe(false)
  })

  it('使用网页套牌码、双方选定的套牌与起手组，并隐藏对方的选择内容', () => {
    const training = createTrainingSession(12)
    const [, player, rival] = training.deckOptions()
    const initial = training.snapshot()
    expect(() => training.startMatch(initial.revision, '无效牌码', rival.id, 'p2')).toThrow()
    expect(training.snapshot()).toEqual(initial)
    const composition = (deck: typeof player) => Object.fromEntries(deck.cards.map(card => [card.art, card.count]))
    expect(composition(training.inspectDeck(player.code, rival.id).p1)).toEqual(composition(player))
    training.startMatch(initial.revision, player.code, rival.id, 'p2')
    const next = training.snapshot()
    expect(next.active).toBe('p2')
    expect(next.decks.p1.name).toBe(player.name)
    expect(next.decks.p2.id).toBe(rival.id)
    expect(next.opening?.groups).toHaveLength(3)
    expect(next.players.p2.units.every(unit => !Object.hasOwn(unit, 'art'))).toBe(true)
    expect(next.actions).toEqual([])
    expect(() => training.startMatch(initial.revision, player.code, rival.id, 'p1')).toThrow('对局状态已变更')
    for (let steps = 0; steps < 8 && !training.snapshot().ourDecision; steps++) training.step()
    const ready = training.snapshot()
    const keep = ready.actions.find(move => move.type === 'KEEP_OPENING' && move.group === 1)!
    const selected = ready.opening!.groups[1].cards
    training.action(ready.revision, keep.index)
    expect(training.snapshot().players.p1.units.map(unit => unit.art)).toEqual(player.units.map(unit => unit.art))
    expect(training.snapshot().hand.map(card => card.id)).toEqual(selected.map(card => card.id))
    expect(training.snapshot().opening).toBeUndefined()
  })

  it.each([
    ['劫后余生', '魔王降世'],
    ['不分你我', '劫后余生'],
    ['魔王降世', '不分你我'],
  ])('用 %s 对阵 %s 完成整场本地对局', (player, rival) => {
    const training = createTrainingSession(410)
    const decks = training.deckOptions()
    const p1 = decks.find(deck => deck.name === player)!
    const p2 = decks.find(deck => deck.name === rival)!
    training.startMatch(0, p1.id, p2.id, 'p1')
    let turns = 0
    let frames = 0
    for (let attempts = 0; attempts < 400; attempts++) {
      const state = training.snapshot()
      if (state.phase === 'ended') {
        expect(state.winner).toBeTruthy()
        expect(turns).toBeGreaterThan(1)
        expect(frames).toBeGreaterThan(0)
        return
      }
      turns = state.turn
      if (!state.ourDecision) training.step()
      else {
        const move = ['KEEP_OPENING', 'BEGIN_TURN', 'CHOOSE_OPTION', 'ATTACK', 'ENTER', 'END_TURN']
          .flatMap(type => state.actions.filter(action => action.type === type))[0] ?? state.actions[0]
        expect(move).toBeDefined()
        training.action(state.revision, move.index)
      }
      const played = training.snapshot(true)
      frames += played.presentation.length
      for (const step of played.presentation) for (const cue of step.cues) {
        if (cue.owner === 'p2' && cue.handMotion?.direction === 'in') expect(cue.display).toBeUndefined()
      }
    }
    throw new Error('对局未在验证时限内结算')
  }, 35_000)
})

it('本地 2v2 从四席起手推进到结算，并可导出一致的终局录像', () => {
  const training = createTrainingSession(410)
  training.startMatch(0, 'native-sample', 'example-after-disaster', 'p1', [], { mode: 'team' })
  expect(Object.keys(training.snapshot().players)).toHaveLength(4)
  for (let attempt = 0; attempt < 900; attempt++) {
    const view = training.snapshot()
    if (view.phase === 'ended') {
      expect(view.settlement).toBeDefined()
      expect(training.exportReplay().frames.at(-1)?.board.winner).toBe(view.settlement?.winner)
      return
    }
    if (!view.ourDecision) training.step()
    else {
      const priorities = ['KEEP_OPENING', 'BEGIN_TURN', 'CHOOSE_OPTION', 'ATTACK', 'ENTER', 'END_TURN']
      const move = priorities.flatMap(type => view.actions.filter(action => action.type === type))[0] ?? view.actions[0]
      expect(move).toBeDefined()
      training.action(view.revision, move.index)
    }
  }
  throw Error('2v2 对局未在验证时限内结算')
}, 35_000)

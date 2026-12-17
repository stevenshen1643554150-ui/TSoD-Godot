import { describe, expect, it } from 'vitest'
import { defaultFourSymbolRules, fourSymbolClaimSlots, fourSymbolDeck, FourSymbolGame, fourSymbolScore,
  type FourSymbolRank, type FourSymbolSlot } from './fourSymbols'

const hand = (ranks: FourSymbolRank[], colors: number[] = []): FourSymbolSlot[] => ranks.map((rank, index) => ({
  card: { rank, color: colors[index] ?? 2, id: 200 + index }, river: [], open: false, muted: false, seen: false,
}))
const rules = (changes = {}) => ({ ...defaultFourSymbolRules, ...changes })
const seeded = (state: number) => () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32)

describe('Four Symbols', () => {
  it('deals the 104-card deck without duplicating cards and masks private tiles in the projected view', () => {
    const game = new FourSymbolGame(rules({ showHand: false }), seeded(18), 0)
    const dealt = game.hands.flat().map(slot => slot.card)
    expect(new Set([...dealt, ...game.deck, ...(game.draw ? [game.draw] : [])].map(card => card.id)).size).toBe(104)
    expect(fourSymbolDeck().filter(card => card.rank === 0)).toHaveLength(8)
    const hidden = game.hands[0].findIndex(slot => typeof slot.card.rank === 'number' && slot.card.rank > 0)
    expect(game.view(0).hands[0][hidden].card).toBeNull()
    game.act(0, { kind: 'reveal', slot: hidden }, 1)
    expect(game.view(0).hands[0][hidden].card).toEqual(game.hands[0][hidden].card)
    expect(game.view(1).hands[0][hidden].card).toBeNull()
    expect(game.view(1).draw).toBeUndefined()
    expect(game.view(1).upcoming.filter(card => card && typeof card.rank === 'number').every(card => card?.rank === 0)).toBe(true)
  })

  it('adds scoring patterns and ignores a revealed zero for the concealed-hand bonus', () => {
    const slots = hand([8, 7, 6, 5, 4, 3, 2, 1, 0], Array(9).fill(0))
    slots[8].open = true
    const score = fourSymbolScore(slots, 0)
    expect(score).toMatchObject({ legal: true, ownColor: 45000, repeats: 0, clean: 10000, multiplier: 7, value: 385000 })
    expect(score.hands.map(item => item.name)).toEqual(['九连阶', '四方归一', '同花顺'])
    expect(fourSymbolScore(slots, 0, { claimed: true }).clean).toBe(0)
    const specials = hand(['天', '地', '人', '地', '天', '人', '人', '地', '天'])
    expect(fourSymbolScore(specials, 0)).toMatchObject({ legal: true, repeats: 9000, multiplier: 9 })
    expect(fourSymbolScore(hand([9, 8, 7, '天', 5, 4, 2, 2, 0]), 0).legal).toBe(false)
  })

  it('considers all discards per slot for River Sequence and requires exactly four open tiles for Four Spirits', () => {
    const slots = hand([9, 9, 9, 9, 7, 6, 4, 2, 1], [0, 1, 2, 3])
    for (const [index, slot] of slots.entries()) {
      slot.open = index < 4
      slot.river.push({ card: { id: 20 + index, color: 2, rank: 9 - index }, direct: false })
      slot.river.push({ card: { id: 40 + index, color: 2, rank: index === 8 ? 0 : '天' }, direct: true })
    }
    expect(fourSymbolScore(slots, 0).hands).toContainEqual({ name: '明河九序', bonus: 1 })
    expect(fourSymbolScore(slots, 0).hands).toContainEqual({ name: '魑魅魍魉', bonus: 3 })
    slots[4].open = true
    expect(fourSymbolScore(slots, 0).hands.some(item => item.name === '魑魅魍魉')).toBe(false)
  })

  function claimFixture(extraTurn = false) {
    const game = new FourSymbolGame(rules({ threshold: 1000, extraTurn }), seeded(4), 0)
    game.hands[1] = hand([9, '天', 5, 4, 3, 2, 1, 0, 1])
    game.hands[2] = hand([9, '地', 5, 4, 3, 2, 1, 1, 0], Array(9).fill(2))
    game.hands[3] = hand([9, '天', '人', 4, 3, 2, 1, 1, 0])
    game.draw = { id: 106, rank: 8, color: 2 }
    return game
  }

  it('automatically executes a prepared lower-priority claim after the higher-priority player passes', () => {
    const game = claimFixture()
    expect(game.view(-1).sounds.map(item => item.kind)).toEqual(['deal', 'draw'])
    expect(fourSymbolClaimSlots(game.hands[3], game.draw!)).toEqual([])
    expect(fourSymbolClaimSlots(game.hands[1], { id: 0, rank: 0, color: 0 })).toEqual([])
    expect(game.act(0, { kind: 'place', slot: 0, direct: true }, 1)).toBe(true)
    expect(game.actor).toBe(1)
    expect(game.act(2, { kind: 'claim', slot: 1 }, 2)).toBe(true)
    expect(game.view(2).prepared).toBe(1)
    expect(game.phase).toBe('claim')
    expect(game.view(-1).sounds.map(item => item.kind)).toEqual(['deal', 'draw', 'discard'])
    game.act(1, { kind: 'pass' }, 3)
    expect(game.phase).toBe('win')
    expect(game.hands[0][0].river).toHaveLength(0)
    expect(game.hands[2].slice(0, 3).map(slot => slot.open)).toEqual([true, true, true])
    expect(game.view(2).handScore?.clean).toBe(0)
    expect(game.result).toBeUndefined()
    game.act(2, { kind: 'win' }, 4)
    expect(game.result?.source).toBe(0)
    expect(game.result?.payments).toEqual([game.result?.total, 0, 0, 0])
    expect(game.scores.reduce((sum, score) => sum + score, 0)).toBe(120000)
    expect(game.view(-1).sounds.map(item => item.kind)).toEqual(['deal', 'draw', 'discard', 'claim', 'win'])
  })

  it('resumes at the discarder’s next seat after the optional extra turn', () => {
    const game = claimFixture(true)
    game.rules = { ...game.rules, claimWin: false }
    game.act(0, { kind: 'place', slot: 0, direct: true }, 1)
    game.act(1, { kind: 'pass' }, 2)
    game.act(2, { kind: 'claim', slot: 1 }, 3)
    expect(game.turn).toBe(2)
    game.draw = { id: 108, rank: 0, color: 1 }
    game.act(2, { kind: 'place', slot: 3, direct: true }, 4)
    expect(game.turn).toBe(1)
    expect(game.view(-1).sounds.slice(-2).map(item => item.kind)).toEqual(['discard', 'draw'])
  })

  it('rotates the green seat through a complete four-hand match and conserves tiles and points', () => {
    const game = new FourSymbolGame(rules(), seeded(123), 0)
    for (let round = 0; round < 4; round++) {
      expect(game.color(round)).toBe(0)
      for (let step = 0; step < 300 && game.phase !== 'result' && game.phase !== 'finished'; step++) {
        expect(game.automate(step * 100, true)).toBe(true)
        const cards = [...game.deck, ...(game.draw ? [game.draw] : []),
          ...game.hands.flatMap(slots => slots.flatMap(slot => [slot.card, ...slot.river.map(item => item.card)]))]
        expect(cards).toHaveLength(104)
        expect(new Set(cards.map(card => card.id)).size).toBe(104)
      }
      expect(game.scores.reduce((sum, score) => sum + score, 0)).toBe(120000)
      expect(game.phase).toBe(round < 3 ? 'result' : 'finished')
      expect(game.act(0, { kind: 'next' }, 31_000)).toBe(round < 3)
    }
  })
})

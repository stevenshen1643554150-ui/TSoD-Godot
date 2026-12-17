import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { act, createMatch, createTeamMatch } from './game'
import { other, unitAt } from './model'

const list = { ...sampleDeck, units: ['gods-laguier', ...sampleDeck.units.slice(0, 2)] }

for (const mode of ['solo', 'team', 'full']) {
  const team = mode !== 'solo'
  const turns = team ? ['p1', 'p2', 'p3', 'p4'] as const : ['p1', 'p2'] as const
  for (const active of turns) {
    it(`${mode} ${active} 战场扫荡不追加命中拉贵尔阵亡后唤醒的中位随从，仍命中原先存活的右位随从`, () => {
      const state = team
        ? createTeamMatch(battleCatalog, { p1: list, p2: list, p3: list, p4: list }, 17, false, undefined, true, mode === 'full')
        : createMatch(battleCatalog, { p1: list, p2: list }, 17)
      state.active = active
      state.players[active].energy = 7
      state.players[active].hand = [{ id: 'sweep', definitionId: 'classic-03' }]
      const defender = state.players[mode === 'full' ? ({p1:'p4',p2:'p3',p3:'p2',p4:'p1'} as const)[active] : other(active)]
      const left = unitAt(defender, 'left')!
      const middle = unitAt(defender, 'middle')!
      const right = unitAt(defender, 'right')!
      expect(left.definitionId).toBe('gods-laguier')
      Object.assign(left, { status: 'ALIVE', currentHealth: 3 })
      Object.assign(middle, { status: 'DORMANT', currentHealth: 0, sleep: 1 })
      Object.assign(right, { status: 'ALIVE', currentHealth: right.baseMaxHealth })
      const result = act(state, battleCatalog, { type: 'PLAY_CARD', cardId: 'sweep' })
      if (!result.ok) throw new Error(result.error)
      const events = result.state.history.slice(state.history.length)
      const death = events.findIndex(e => e.type === 'DEATH' && e.sourceId === left.id)
      const wake = events.findIndex(e => e.type === 'WAKE' && e.sourceId === middle.id)
      const hit = events.findIndex(e => e.type === 'RECEIVE_DAMAGE' && e.targets.includes(right.id))
      expect(death).toBeGreaterThanOrEqual(0)
      expect(wake).toBeGreaterThan(death)
      expect(hit).toBeGreaterThan(wake)
      expect(events.some(e => e.type === 'RECEIVE_DAMAGE' && e.targets.includes(middle.id))).toBe(false)
      expect(unitAt(result.state.players[defender.id], 'middle')).toMatchObject({
        status: 'ALIVE', currentHealth: middle.baseMaxHealth,
      })
    })
  }
}

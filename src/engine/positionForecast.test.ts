import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { createMatch } from './game'
import type { GameState, Player } from './model'
import { forecastPosition } from './positionForecast'

const match = () => createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 416)
function sleep(player: Player, layers: number) {
  for (const unit of player.units) Object.assign(unit, { status: 'DORMANT', currentHealth: 0, sleep: layers })
}
function deploy(player: Player, attack: number) {
  for (const unit of player.units) Object.assign(unit, { status: 'ALIVE', currentHealth: 8, baseAttack: attack })
}
const forecast = (state: GameState, seat: 'p1' | 'p2' = 'p1') => forecastPosition(state, battleCatalog, seat)

it('对手隐藏牌、未入场随从身份和随机状态无法影响当前视角的整个预测', () => {
  const state = match()
  const before = forecast(state)
  const enemy = state.players.p2
  enemy.hand = enemy.hand.map(card => ({ ...card, definitionId: 'classic-02' }))
  enemy.deck.reverse()
  enemy.deck = enemy.deck.map(card => ({ ...card, definitionId: 'classic-10' }))
  for (const unit of enemy.units) Object.assign(unit, { definitionId: 'classic-kc', baseAttack: 100,
    baseMaxHealth: 100, currentHealth: 100, taunt: true, stun: 6 })
  enemy.skipNextTurnDraw = true
  enemy.cardImmune = true
  state.randomState++
  expect(forecast(state)).toEqual(before)
  enemy.ciphers = [{ id: 'hidden', definitionId: 'classic-13' }]
  const withCipher = forecast(state)
  enemy.ciphers[0].definitionId = 'classic-08'
  expect(forecast(state)).toEqual(withCipher)
})

it('三名随从都休眠时，若能撑过攻击并等到敌方空抽，仍可判断为占优', () => {
  const state = match()
  const { p1, p2 } = state.players
  sleep(p1, 6)
  deploy(p2, 2)
  p2.deck = p2.deck.slice(0, 2)
  p1.hand = []
  p2.hand = []
  const result = forecast(state)
  expect(result.chance).toBeGreaterThan(57)
  expect(result.reasons).toContain('对手预计先遇到空牌堆抽牌')
  p1.health = 3
  expect(forecast(state).chance).toBeLessThan(43)
})

it('己方能用手牌清除公开威胁，为空抽路线买到时间', () => {
  const state = match()
  const { p1, p2 } = state.players
  sleep(p1, 6)
  deploy(p2, 5)
  for (const unit of p2.units) unit.currentHealth = 3
  p1.health = 13
  p1.energy = 1
  p2.deck = p2.deck.slice(0, 2)
  p1.hand = [{ id: 'response', definitionId: 'classic-01' }]
  expect(forecast(state).chance).toBeLessThan(43)
  p1.hand[0].definitionId = 'classic-03'
  const result = forecast(state)
  expect(result.chance).toBeGreaterThan(57)
  expect(result.reasons).toContain('对手预计先遇到空牌堆抽牌')
  expect(result.reasons).toContain('己方手牌改善了预测局势')
})

it('即将自然唤醒比长期休眠有利，已知致胜手牌能扭转单方预测', () => {
  const state = match()
  const { p1, p2 } = state.players
  deploy(p2, 2)
  sleep(p1, 5)
  p1.hand = []
  p2.hand = []
  const dormant = forecast(state)
  sleep(p1, 1)
  const waking = forecast(state)
  expect(waking.chance).toBeGreaterThan(dormant.chance)
  expect(waking.reasons).toContain('己方下次回合预计唤醒 3 名随从')

  sleep(p1, 6)
  deploy(p2, 5)
  p1.health = 3
  p2.health = 5
  p1.energy = 1
  p1.hand = [{ id: 'option', definitionId: 'classic-01' }]
  const losing = forecast(state)
  const enemy = forecast(state, 'p2')
  p1.hand[0].definitionId = 'classic-02'
  const comeback = forecast(state)
  expect(losing.chance).toBeLessThan(43)
  expect(comeback.chance).toBeGreaterThan(63)
  expect(comeback.reasons).toContain('己方手牌改善了预测局势')
  expect(forecast(state, 'p2')).toEqual(enemy)
  expect(comeback.chance + enemy.chance).not.toBe(100)
})

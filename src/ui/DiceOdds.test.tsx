import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { battleCatalog, sampleDeck } from '../data/collection'
import { createMatch } from '../engine/game'
import { DiceOdds } from './DiceOdds'

const playerFor = () => createMatch(battleCatalog, { p1: sampleDeck, p2: sampleDeck }, 19).players.p1

it('hides the die for uniform odds even after rolling', () => {
  const player = playerFor()
  player.hasRolledDice = true
  player.diceSize = 8
  player.diceWeights = [...Array(8).fill(3), 9]
  expect(renderToStaticMarkup(<DiceOdds player={player} />)).toBe('')
})

it('shows uneven odds before any roll, including all zero-probability faces', () => {
  const player = playerFor()
  player.diceSize = 20
  player.diceWeights = [...Array(19).fill(0), 1]
  expect(player.hasRolledDice).toBeUndefined()
  const markup = renderToStaticMarkup(<DiceOdds player={player} />)
  expect(markup).toContain('dice-odds-icon')
  expect(markup.match(/data-dice-face=/g)).toHaveLength(20)
  expect(markup).toContain('<dt>1 点</dt><dd>0%</dd>')
  expect(markup).toContain('<dt>20 点</dt><dd>100%</dd>')
})

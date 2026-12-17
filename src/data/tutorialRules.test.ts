import { expect, it } from 'vitest'
import { ruleLessons, runRuleTrial } from './tutorialRules'
import { characterKeywordList } from '../ui/keywords'

it('covers the ten requested rules and shares the current character glossary', () => {
  expect(ruleLessons.map(lesson => lesson.id)).toEqual([
    'burden', 'discard', 'earlyWake', 'activeSkill', 'deckOut', 'turnEnergy', 'marks', 'keywords', 'plugin', 'cipher',
  ])
  expect(ruleLessons.every(lesson => !!lesson.options[lesson.correct])).toBe(true)
  expect(characterKeywordList.length).toBeGreaterThan(10)
})

it('demonstrates the rule outcomes through the battle engine', () => {
  expect(runRuleTrial('burden')?.values).toEqual({ a: 4, b: 1 })
  expect(runRuleTrial('discard')?.values).toEqual({ a: 1, b: 1 })
  expect(runRuleTrial('earlyWake')?.values).toEqual({ a: 0, b: 6 })
  expect(runRuleTrial('activeSkill')?.values).toEqual({ a: 5, b: 2 })
  expect(runRuleTrial('deckOut')).toEqual({ key: '首次抽牌后还有 {a} 点生命，第二次无牌可抽时判负。', values: { a: 40 } })
  expect(runRuleTrial('turnEnergy')?.values).toEqual({ a: 2, b: 3, cap: 2 })
  expect(runRuleTrial('marks')?.values).toEqual({ a: 3 })
  expect(runRuleTrial('plugin')?.values).toEqual({ a: 5 })
  expect(runRuleTrial('cipher')?.values).toEqual({ a: 0, b: 40 })
  expect(runRuleTrial('cipher', false)?.values).toEqual({ a: 1, b: 36 })
})

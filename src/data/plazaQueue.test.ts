import { expect, it } from 'vitest'
import { movePlazaGuest } from './plazaQueue'

it('按头像身份移动到目标的当前位次，保留其他人的先后顺序', () => {
  const order = ['one', 'two', 'three', 'four']
  expect(movePlazaGuest(order, 'one', 'three')).toEqual(['two', 'three', 'one', 'four'])
  expect(movePlazaGuest(order, 'four', 'two')).toEqual(['one', 'four', 'two', 'three'])
  expect(order).toEqual(['one', 'two', 'three', 'four'])
})

it('拖到自己或拖动期间人机离开候场队列时不提交变更', () => {
  const order = ['one', 'two']
  expect(movePlazaGuest(order, 'one', 'one')).toBeUndefined()
  expect(movePlazaGuest(order, 'one', 'seated')).toBeUndefined()
  expect(movePlazaGuest(order, 'seated', 'one')).toBeUndefined()
})

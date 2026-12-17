import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { ArenaDraftView } from '../data/onlineProtocol'
import { ArenaDraftScreen, ArenaSpectatorDraftScreen, arenaTurnCue, arenaUnitChanges } from './ArenaDraft'

const draft: ArenaDraftView = {
  packs: ['classic', 'knights', 'gods'], pool: ['knights-gaowen', 'knights-kai', 'gods-biexibu'],
  banned: ['knights-kai'], units: { p1: [], p2: ['gods-biexibu'] }, step: 2, action: 'ban', actor: 'p1',
  serverTime: 5000, revealUntil: 4000, cards: [], offers: ['classic-01'], opponentCount: 0,
}
function render(changes: Partial<ArenaDraftView> = {}, pending = false) {
  return renderToStaticMarkup(<ArenaDraftScreen draft={{ ...draft, ...changes }} seat="p1"
    names={{ p1: '玩家', p2: '对手' }} pending={pending} move={() => {}} />)
}
const availableCards = (html: string) => html.match(/aria-disabled="false"/g) ?? []

it('传统观战只渲染已选随从及其牌手', () => {
  const html = renderToStaticMarkup(<ArenaSpectatorDraftScreen draft={[
    { seat: 'p1', name: '第一席', units: ['knights-gaowen'] },
    { seat: 'p2', name: '第二席', units: [] },
  ]} />)
  expect(html).toContain('第一席 · 1/3')
  expect(html).toContain('第二席 · 0/3')
  expect(html).toContain('高文')
  expect(html).not.toContain('arena-card-offers')
  expect(html).not.toContain('<button')
})

it('传统人机没有截止时间时仍可禁选和构筑，已禁用和已选随从保持锁定', () => {
  const html = render()
  expect(availableCards(html)).toHaveLength(1)
  expect(html).not.toContain('role="timer"')
  expect(availableCards(render({ action: 'card', actor: undefined }))).toHaveLength(1)
})

it('抽取卡包、等待对手、等待服务器和已超时都禁止选牌', () => {
  expect(availableCards(render({ revealUntil: 9000 }))).toHaveLength(0)
  expect(availableCards(render({ actor: 'p2' }))).toHaveLength(0)
  expect(availableCards(render({}, true))).toHaveLength(0)
  const expired = render({ deadline: 1000 })
  expect(availableCards(expired)).toHaveLength(0)
  expect(expired).toContain('role="timer">0 秒')
  expect(expired).toContain('时间到，正在同步禁选进度…')
  expect(availableCards(render({ deadline: 9000 }))).toHaveLength(1)
})

it('固定卡包始终可见，两条轮轴滚动结束后显示服务端确定的卡包', () => {
  const rolling = render({ revealUntil: 8000 })
  expect(rolling.match(/class="arena-pack-reel"/g)).toHaveLength(2)
  expect(rolling).toContain('<strong class="arena-pack-slot"><span class="arena-pack-name">次元召唤</span>')
  const settled = render()
  expect(settled).not.toContain('class="arena-pack-reel"')
  expect(settled).toContain('<span class="arena-pack-name">圆桌骑士</span>')
  expect(settled).toContain('<span class="arena-pack-name">罪名与荣耀</span>')
})

it('构筑时将禁用列表显示为双方合计', () => {
  const html = render({ action: 'card', actor: undefined, banned: ['knights-kai', 'gods-biexibu', 'knights-gaowen', 'knights-yawen'] })
  expect(html).toContain('双方共禁用 4 个随从')
})

it('双方都能区分已禁用和已选随从，只有当前行动者会看到轮到自己的高亮', () => {
  const html = render()
  expect(html).toContain('data-unit-result="ban"')
  expect(html).toContain('data-unit-result="pick"')
  expect(html).toContain('data-unit-side="opponent"')
  expect(html).toContain('data-your-turn="true"')
  expect(render({ actor: 'p2' })).not.toContain('data-your-turn="true"')
})

it('从服务端快照识别双方的新操作，包括进入构筑时的最后一次选将', () => {
  const finished: ArenaDraftView = {
    ...draft, action: 'card', actor: undefined, step: 0,
    banned: [...draft.banned, 'knights-gaowen'],
    units: { ...draft.units, p2: [...draft.units.p2, 'knights-yawen'] },
  }
  expect(arenaUnitChanges(draft, finished)).toEqual([
    { kind: 'ban', id: 'knights-gaowen' },
    { kind: 'pick', id: 'knights-yawen', owner: 'p2' },
  ])
  expect(arenaUnitChanges(finished, { ...finished, units: { ...finished.units, p2: [...finished.units.p2].reverse() } })).toEqual([])
})

it('连续禁选两个随从共用一次轮到你提示', () => {
  const first: ArenaDraftView = { ...draft, step: 3, unitStep: { total: 2, completed: 0 } }
  const second: ArenaDraftView = { ...first, step: 4, unitStep: { total: 2, completed: 1 } }
  expect(arenaTurnCue(first, 'p1', true, false)).toBe(arenaTurnCue(second, 'p1', true, false))
  expect(arenaTurnCue(first, 'p2', true, false)).toBeUndefined()
  expect(arenaTurnCue(first, 'p1', false, false)).toBeUndefined()
  expect(arenaTurnCue(first, 'p1', true, true)).toBeUndefined()
})

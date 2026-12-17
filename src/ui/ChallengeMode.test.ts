import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { challengeLevels, defaultChallengeScene, type Challenge, type ChallengeMapView } from '../data/challenges'
import { emptyContentRestrictions } from '../data/contentRestrictions'
import { battleCatalog, sampleDeck } from '../data/collection'
import { ChallengeBrowser } from './ChallengeMode'
import { ChallengeRoutes } from './ChallengeMap'
import { ChallengePuzzleEditor } from './ChallengePuzzleEditor'

it('谜题编辑器显示已保存的本局用牌次数和逐种插件记录', () => {
  const scene = defaultChallengeScene(battleCatalog, sampleDeck, 40)
  scene.players.p1.priorCardUsage = { packs: { knights: 6, wulin: 2 }, byType: { knights: { audio: 6 }, wulin: { plugin: 2 } },
    wulinPlugins: ['wulin-4', 'wulin-7.1'] }
  scene.players.p1.priorMatchCounters = { turn: { index: scene.turn, values: { attack: 2 } }, match: { attack: 4 } }
  const markup = renderToStaticMarkup(createElement(ChallengePuzzleEditor, { scene, change: () => {} }))
  expect(markup).toContain('<summary>各卡包用牌次数 · 本局</summary>')
  expect(markup).toContain('<summary>圆桌骑士 · 6</summary>')
  expect(markup).toContain('音轨<input type="number" step="1" min="0" required="" value="6"')
  expect(markup).toMatch(/<summary>武林大会 · 2<\/summary>.*?<summary>插件种类记录 · 2\/7<\/summary>/)
  const attacks = markup.match(/<legend>攻击次数<\/legend>.*?<\/fieldset>/)?.[0]
  expect(attacks).toMatch(/本回合<input[^>]*value="2".*本局<input[^>]*value="4"/)
  expect(markup).toContain('checked=""/>斩首大刀')
  expect(markup).not.toContain('斩首大刀（强化）</label>')
})

it('从大厅打开第一张地图，结算返回时定位到刚打过的关卡', () => {
  const pages = [{ id: 'main', title: '新星之路' }, { id: 'later', title: '祷言回廊' }]
  const map: ChallengeMapView = {
    pages, levels: pages.flatMap((page, index) => [1, 2].map(position => ({
      id: page.id + '-' + position, pageId: page.id, title: page.title + position,
      kind: 'duel', description: '', blocked: false, locked: false, cleared: true,
      number: 2 * index + position, position: { x: 20 * position, y: 30 }, opponentSkin: 'Steven',
    }))),
  }
  const render = (returnLevel?: string) =>
    renderToStaticMarkup(createElement(ChallengeBrowser, { map, returnLevel, start: () => {} }))
  expect(render()).toContain('aria-label="新星之路" aria-pressed="true"')
  const returned = render('later-1')
  expect(returned).toContain('aria-label="祷言回廊" aria-pressed="true"')
  expect(returned).toContain('<h2>祷言回廊1</h2>')
  expect(render('removed-stage')).toContain('aria-label="新星之路" aria-pressed="true"')
})

it('谜题之路有清场关卡时单独列为第三条路线', () => {
  const stages = (['survive', 'lethal', 'clear'] as const).map(kind => ({
    kind, id: kind, pageId: 'puzzles', title: { survive: '生存第一关', lethal: '斩杀第一关', clear: '清场第一关' }[kind],
    description: '', blocked: false, locked: false, cleared: false, number: 1, position: { x: 10, y: 10 }, opponentSkin: 'Daniel',
  }))
  const markup = renderToStaticMarkup(createElement(ChallengeRoutes, { layout: 'puzzle-routes', levels: stages, active: 'clear', onSelect: () => {} }))
  expect(markup).toContain('data-route-count="3"')
  expect(markup).toContain('data-challenge-track="clear"')
  expect(markup).toContain('清场第一关')
})

it.each(['potato', 'gods'])('锁定关卡的金币和卡包组合奖励仍显示完整卡包标记（%s）', pack => {
  const levels: Challenge[] = [
    { id: 'one', title: '前置关卡', kind: 'duel', description: '', opponent: sampleDeck },
    { id: 'two', title: '奖励关卡', kind: 'duel', description: '', opponent: sampleDeck, prerequisiteId: 'one',
      reward: { type: 'bundle', rewards: [{ type: 'coins', amount: 500 }, { type: 'pack', id: pack }] } },
  ]
  const pages = [{ id: 'main', title: '新星之路', layout: 'duel-route' as const }]
  const map = { levels: challengeLevels(levels, emptyContentRestrictions, [], undefined, pages), pages }
  const markup = renderToStaticMarkup(createElement(ChallengeBrowser, { map, returnLevel: 'two', start: () => {} }))
  expect(markup).toContain('data-locked="true"')
  expect(markup).toContain('class="challenge-route-prize" title="完整卡包"')
  expect(markup).toContain(pack === 'potato' ? '冰封土豆' : '罪名与荣耀')
})

it.each([29, undefined])('生存详情显示自定义开局生命，并兼容旧联机房间（%s）', startingHealth => {
  const map: ChallengeMapView = {
    pages: [{ id: 'survive', title: '生存谜题', layout: 'survive-route' }],
    levels: [{ id: 'puzzle', kind: 'survive', title: '惊雷前低首', pageId: 'survive', description: '',
      number: 1, position: { x: 10, y: 10 }, opponentSkin: 'Daniel', cleared: false, locked: false, blocked: false,
      startingHealth, damage: 39 }],
  }
  const markup = renderToStaticMarkup(createElement(ChallengeBrowser, { map, start: () => {} }))
  expect(markup).toContain('你以 ' + (startingHealth ?? 1) + ' 点生命开局')
  expect(markup).toContain('39 点伤害')
})

it.each([
  ['survive', 'survive-route', '生存谜题'],
  ['lethal', 'lethal-route', '斩杀谜题'],
  ['clear', 'clear-route', '清场谜题'],
] as const)('返回 %s 关卡时打开对应的独立谜题地图', (kind, layout, title) => {
  const map: ChallengeMapView = {
    pages: [{ id: 'main', title: '新星之路', layout: 'duel-route' }, { id: kind, title, layout }],
    levels: [{ id: 'puzzle', pageId: kind, title: '第一关', kind, description: '', blocked: false,
      locked: false, cleared: false, number: 1, position: { x: 10, y: 10 }, opponentSkin: 'Daniel' }],
  }
  const markup = renderToStaticMarkup(createElement(ChallengeBrowser, { map, returnLevel: 'puzzle', start: () => {} }))
  expect(markup).toContain('aria-label="' + title + '" aria-pressed="true"')
  expect(markup).toContain('data-route-count="1"')
  expect(markup).toContain('data-challenge-track="' + kind + '"')
})

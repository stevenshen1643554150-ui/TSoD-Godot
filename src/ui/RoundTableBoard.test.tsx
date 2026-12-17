import { createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { RoundTableGame } from '../data/roundTable'
import { RoundTableBoard } from './RoundTableBoard'
import { RoundTableSetup } from './RoundTableSetup'
import { DefeatVisual } from './presentation/playback'

it('renders five seats and shows the portrait and controls only in the appropriate view', () => {
  const game = new RoundTableGame(() => .01, 0)
  const members = ['瑟', '琳', '溪', '月', '星'].map(name => ({ name, skin: '' }))
  const render = (seat: number) => renderToStaticMarkup(<RoundTableBoard screen={createRef()} state={game.view(seat)}
    members={members} timed={false} now={0} host={false} busy={false} controls={null} alert={null}
    act={() => {}} start={() => {}} />)
  const playing = render(0)
  expect(playing.match(/class="rt-back"/g)).toHaveLength(5)
  expect(playing).not.toContain('round-table-portrait')
  expect(playing).not.toContain('先知候选')
  expect(playing).not.toContain('确认提名')
  const watching = render(-1)
  expect(watching).not.toContain('rt-deck')
  expect(watching.match(/aria-current="step"/g)).toHaveLength(2)
  expect(watching).toContain('第 5 场')
  expect(watching).toContain('先赢 3 场')
  expect(watching).toContain('观战中')
  expect(watching).not.toContain('round-table-portrait')
  expect(watching).not.toContain('先知候选')
  expect(watching).not.toContain('aria-pressed=')
  expect(watching).not.toContain('defeat-cinematic')

  game.act(0, { kind: 'round-table', move: 'nominate', crew: [0, 1] }, 0)
  const voting = render(0)
  expect(voting).toContain('round-table-portrait')
  expect(voting).toContain('先知候选')
  expect(voting).toContain('第 1 轮 · 秘密投票开始')
  expect(voting).toContain('决定是否让选中的队伍出发')
  expect(voting.match(/data-crew="true"/g)).toHaveLength(2)
  expect(voting).toContain('data-intent="positive"')
  expect(voting).toContain('data-intent="negative"')
  for (let seat = 0; seat < 5; seat++) game.act(seat, { kind: 'round-table', move: 'vote', approve: true }, 0)
  const expedition = render(0)
  expect(expedition).toContain('秘密选择本场远征指令')
  expect(expedition).toContain('全员推进时，本场获得 1 点进度')
  expect(expedition).not.toContain('data-intent="negative"')
  expect(expedition).toContain('投票记录')
  for (const seat of [0, 1]) game.act(seat, { kind: 'round-table', move: 'expedition', order: 'advance' }, 0)
  for (const seat of [-1, 0]) {
    const history = render(seat)
    expect(history).toContain('2 票成功')
    expect(history).toContain('0 票失败')
    expect(history).not.toContain('rt-reveal')
  }
})

it('skips the deal when a timed captain rejoins with little time to act', () => {
  const game = new RoundTableGame(() => .01, 0)
  const members = Array.from({ length: 5 }, (_, i) => ({ name: String(i), skin: '' }))
  const table = renderToStaticMarkup(<RoundTableBoard screen={createRef()} state={game.view(0)}
    members={members} timed now={game.deadline - 15000} host busy={false} controls={null} alert={null}
    act={() => {}} start={() => {}} />)
  expect(table).not.toContain('rt-deck')
  expect(table).toContain('确认提名')
  expect(table).toContain('轮到你')
  expect(table.match(/aria-pressed=/g)).toHaveLength(5)
})

it('reuses the player defeat slash for a seat portrait without requiring a battle result', () => {
  const to = { x: 70, y: 120, left: 70, top: 120, width: 42, height: 42 } as DOMRect
  const view = renderToStaticMarkup(<DefeatVisual duration={1840} viewport={{ width: 390, height: 844 }}
    skin="" portrait={<span>座位头像</span>} item={{ to, cue: { defeatStyle: 'slash', eventId: 17 } }} />)
  expect(view).toContain('data-defeat-style="slash"')
  expect(view).not.toContain('NaN')
  expect(view).toContain('defeat-screen-slash')
  expect(view).toContain('defeat-fragment-top')
  expect(view).toContain('defeat-fragment-bottom')
  expect(view.match(/座位头像/g)).toHaveLength(2)
})

it('renders the ten-seat layout and a host-only starting roster editor', () => {
  const setup = { size: 10, optional: ['oberon', 'mordred', 'lancelot'], lake: true } as const
  const options = { ...setup, optional: [...setup.optional] }
  const members = Array.from({ length: 10 }, (_, index) => ({ name: '玩家' + (index + 1), skin: '' }))
  const game = new RoundTableGame(() => .01, 0, options)
  const table = renderToStaticMarkup(<RoundTableBoard screen={createRef()} state={game.view(0)}
    members={members} timed={false} now={0} host busy={false} controls={null} alert={null}
    act={() => {}} start={() => {}} />)
  expect(table.match(/class="rt-back"/g)).toHaveLength(10)
  expect(table).toContain('data-large="true"')
  const editor = renderToStaticMarkup(<RoundTableSetup setup={options} host busy={false} minimumSize={5} change={() => {}} />)
  expect(editor).toContain('10 人')
  expect(editor).toContain('忠臣 × 3')
  expect(editor.match(/type="checkbox"/g)).toHaveLength(4)
  const guest = renderToStaticMarkup(<RoundTableSetup setup={options} host={false} busy={false} minimumSize={5} change={() => {}} />)
  expect(guest).toContain('莫德雷德')
  expect(guest).not.toContain('type="checkbox"')
})

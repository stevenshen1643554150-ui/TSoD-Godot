import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { CharacterAttackBadges, CharacterKeywordAuras, CharacterKeywordLayers } from './CharacterKeywordLayers'
import { characterKeyword, characterKeywordList } from './keywords'
import { ImpactEffect } from './presentation/ImpactEffects'

it('每个角色关键词有图标或图层，暴走火焰只在可用第二次攻击时出现', () => {
  const html = renderToStaticMarkup(<><CharacterKeywordAuras keywords={characterKeywordList} />
    <CharacterAttackBadges keywords={characterKeywordList} />
    <CharacterKeywordLayers keywords={characterKeywordList} frenzyReady /></>)
  for (const { id } of characterKeywordList) expect(html).toContain('data-character-keyword="' + id + '"')
  expect(html).toContain('keyword-glass')
  expect(html).toContain('keyword-smoke-rim')
  expect(html).toContain('keyword-fire-rim')
  const before = renderToStaticMarkup(<CharacterKeywordLayers keywords={characterKeywordList} />)
  expect(before).not.toContain('keyword-fire-rim')
})

it('狡诈的九张笑脸只出现在带有狡诈的角色图层', () => {
  const html = renderToStaticMarkup(<CharacterKeywordAuras keywords={[characterKeyword('cunning')]} />)
  expect(html).toContain('data-keyword-aura="cunning"')
  expect(html.match(/viewBox="0 0 48 44"/g)).toHaveLength(9)
  expect(renderToStaticMarkup(<CharacterKeywordAuras keywords={[characterKeyword('block')]} />)).not.toContain('keyword-cunning-smiles')
})

it('格挡、眩晕和沉默一直显示图层，魔免光罩只在用牌寻找目标时出现', () => {
  const keywords = (['block', 'stun', 'silence', 'tough', 'cardImmune'] as const).map(id => characterKeyword(id))
  const idle = renderToStaticMarkup(<CharacterKeywordAuras keywords={keywords} />)
  for (const id of ['block', 'stun', 'silence', 'tough']) {
    expect(idle).toContain('data-keyword-aura="' + id + '"')
  }
  expect(idle).not.toContain('keyword-immunity-halo')
  const aiming = renderToStaticMarkup(<CharacterKeywordAuras keywords={keywords} aimingCard />)
  expect(aiming).toContain('keyword-immunity-halo')
  expect(renderToStaticMarkup(<CharacterKeywordAuras keywords={[]} aimingCard />)).toBe('')
})

it('连锁特效以目标实际宽度画横链，只有真实连锁状态显示图标', () => {
  const html = renderToStaticMarkup(<ImpactEffect effect="chain" at={{ x: 130, y: 100, size: 65, width: 100 }}
    from={{ x: 30, y: 100 }} duration={800} />)
  expect(html.match(/class="keyword-chain-band"/g)).toHaveLength(1)
  expect(html).not.toContain('data-character-keyword="chain"')
  expect(html).toContain('left:130px;top:100px;width:100px')
  expect(renderToStaticMarkup(<CharacterKeywordLayers keywords={[characterKeyword('block')]} />))
    .not.toContain('data-character-keyword="chain"')
  const badges = renderToStaticMarkup(<CharacterKeywordLayers keywords={[characterKeyword('block'), characterKeyword('chain')]} />)
  expect([...badges.matchAll(/data-character-keyword="([^"]+)"/g)].map(match => match[1])).toEqual(['block', 'chain'])
})

it.each([['gold-chain', 'data-chain-tone="gold"'], ['rune-chain', 'impact-rune-ribbon']] as const)(
  '%s 在两个定位点之间独立渲染，不加连锁状态图标', (effect, visual) => {
    const html = renderToStaticMarkup(<ImpactEffect effect={effect} at={{ x: 130, y: 100, size: 65 }}
      from={{ x: 30, y: 100 }} duration={800} />)
    expect(html).toContain(visual)
    expect(html).not.toContain('data-character-keyword="chain"')
  })

it('四个攻击图标依指定顺序排在上方，不叠加卡面图层', () => {
  const keywords = (['keen', 'prudent', 'heavyStrike'] as const).map(id => characterKeyword(id))
  const above = renderToStaticMarkup(<CharacterAttackBadges keywords={keywords} sweeping />)
  expect(above).toContain('character-attack-symbols')
  expect([...above.matchAll(/data-character-keyword="([^"]+)"/g)].map(match => match[1]))
    .toEqual(['heavyStrike', 'sweep', 'prudent', 'keen'])
  expect(renderToStaticMarkup(<CharacterKeywordLayers keywords={keywords} />)).toBe('')
  expect(renderToStaticMarkup(<CharacterKeywordAuras keywords={keywords} />)).toBe('')
})

it('随从格挡在牌背，连锁和攻击图标共享牌面运动层，牌手不使用随从运动层', () => {
  const keywords = [characterKeyword('block'), characterKeyword('chain'), characterKeyword('keen')]
  const unit = renderToStaticMarkup(<CharacterKeywordAuras piece keywords={keywords}>
    <CharacterAttackBadges keywords={keywords} />
  </CharacterKeywordAuras>)
  const [back, front] = unit.split('class="piece-auras"')
  expect(back).toContain('class="piece-guard"')
  expect(back).toContain('keyword-shield')
  expect(front).not.toContain('keyword-shield')
  expect(front).toContain('keyword-chain-layer')
  expect(front).toContain('character-attack-symbols')
  expect(renderToStaticMarkup(<CharacterKeywordAuras keywords={keywords} />)).not.toContain('piece-')
})


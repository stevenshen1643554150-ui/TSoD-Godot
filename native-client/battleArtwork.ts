import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { projectileCells } from '../src/ui/presentation/ThrownEffect'
import { BattleIcon, ConcealedUnitIcon, type BattleIconName } from '../src/ui/BattleIcon'
import { CharacterKeywordAuras, CharacterKeywordIcon, CharacterKeywordLayers } from '../src/ui/CharacterKeywordLayers'
import { characterKeyword, characterKeywordList, type CharacterKeywordId } from '../src/ui/keywords'
import { DaggerDraw } from '../src/ui/presentation/DaggerDraw'
import { DriftingEffect } from '../src/ui/presentation/DriftingEffect'
import { FangBite } from '../src/ui/presentation/FangBite'
import { ScytheDefeatVisual } from '../src/ui/presentation/ScytheDefeatVisual'
import { SurrenderFlag } from '../src/ui/presentation/SurrenderFlag'
import { daggerFlightShare, isThrownEffect, mistSwapBeat, rappelImpactBeat, visualEffects, windowBreakBeat, windowImpactBeat,
  type VisualEffect, type ThrownStyle } from '../src/ui/presentation/visualEffects'

export const projectileArtwork = Object.fromEntries((Object.keys(visualEffects) as VisualEffect[])
  .filter((style): style is ThrownStyle => isThrownEffect(style))
  .map(style => [style, projectileCells[style]]))

const preview = { at: { x: 0, y: 0, size: 100 }, duration: 1000 }
const svgElements = (markup: string) => [...markup.matchAll(/<svg\b[\s\S]*?<\/svg>/g)]
  .map(([svg]) => svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '))
const battleHudIcons: BattleIconName[] = ['attack', 'health', 'heart', 'hand', 'deck', 'discard',
  'dice', 'eventLog', 'exile', 'settings', 'music', 'playCard', 'swap', 'deploy']
export const battleIconArtwork = Object.fromEntries([...battleHudIcons.map(name =>
  [name, svgElements(renderToStaticMarkup(createElement(BattleIcon, { name })))[0]]),
  ['concealed', svgElements(renderToStaticMarkup(createElement(ConcealedUnitIcon)))[0]]]
  .map(([name, svg]) => [name, svg.replaceAll('currentColor', '#fff').replaceAll('var(--panel, #101725)', '#101725')]))
const fang = svgElements(renderToStaticMarkup(createElement(FangBite, preview)))[0]
const [knife, sheath] = svgElements(renderToStaticMarkup(createElement(DaggerDraw, preview)))
const [, scythe] = svgElements(renderToStaticMarkup(createElement(ScytheDefeatVisual, { skin: 'Steven', flipX: false })))
export const texturedBattleArtwork = {
  'defeat-scythe': scythe.replace(/ style="[^"]*"/, ''),
  'surrender-flag': svgElements(renderToStaticMarkup(createElement(SurrenderFlag)))[0],
  // Hide the opposite jaw intact, including all its nested SVG groups.
  'fang-upper': fang.replace('<g class="fang-lower">', '<g display="none">'),
  'fang-lower': fang.replace('<g class="fang-upper">', '<g display="none">'),
  'dagger-knife': knife.replace(/<g class="dagger-glint">[\s\S]*?<\/g>/, ''),
  'dagger-sheath': sheath,
  'drift-heart': svgElements(renderToStaticMarkup(createElement(DriftingEffect, { ...preview, style: 'drift-heart' })))[0],
  'drift-soul': svgElements(renderToStaticMarkup(createElement(DriftingEffect, { ...preview, style: 'drift-soul' })))[0],
}
export const battleArtworkTiming = { daggerFlightShare, mistSwapBeat, rappelImpactBeat, windowBreakBeat, windowImpactBeat }
export const keywordBadgeArtwork = Object.fromEntries(characterKeywordList.map(({ id }) => [
  id, svgElements(renderToStaticMarkup(createElement(CharacterKeywordIcon, { id })))[0].replaceAll('currentColor', '#f8ead2'),
]))
const auraPaint = {
  block: '.keyword-shield-metal{fill:#25435d;stroke:#cae6f7;stroke-width:2.8}.keyword-shield-trim{fill:#437b9e;stroke:#7abbdf;stroke-width:1.5}',
  stun: 'svg{stroke:#ffe796;stroke-width:5;stroke-linecap:round}.keyword-stun-stars{fill:#ffffcb;stroke:none}',
  silence: 'svg{fill:none;stroke:#f4c9ff;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}',
  tough: '.keyword-tough-arc{fill:none;stroke:#ffd476;stroke-width:1.6}.keyword-tough-rays{fill:none;stroke:#ffdc8f;stroke-width:1.2}.keyword-tough-light{fill:#fff2a8}',
  chain: 'path{fill:none;stroke:#4c6480;stroke-width:4}rect{fill:#17324c;stroke:#c1d5e8;stroke-width:2.1}rect:nth-of-type(even){fill:#688399;stroke:#e0f0fa}',
  taunt: 'svg{fill:none;stroke:#ffde9e;stroke-width:2.8;stroke-linecap:round;stroke-linejoin:round}',
  cunning: '',
  frenzy: 'svg{fill:#ff622b;fill-opacity:.55;stroke:#ffd083;stroke-width:1.4;stroke-linejoin:round}',
} satisfies Partial<Record<CharacterKeywordId, string>>
export const keywordAuraArtwork = Object.fromEntries(Object.entries(auraPaint).map(([id, paint]) => {
  const keywords = [characterKeyword(id as CharacterKeywordId)]
  const markup = id === 'frenzy'
    ? renderToStaticMarkup(createElement(CharacterKeywordLayers, { keywords, frenzyReady: true }))
    : renderToStaticMarkup(createElement(CharacterKeywordAuras, { keywords }))
  const svg = svgElements(markup)[0].replace(/ style="[^"]*"/, '')
  return [id, svg.replace(/^(<svg[^>]*>)/, '$1<style>' + paint + '</style>')]
}))

export const plazaIconArtwork = Object.fromEntries((['crossedSwords', 'trophy', 'deck', 'spark'] as const).map(name => [
  name, renderToStaticMarkup(createElement(BattleIcon, { name })).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
    .replaceAll('currentColor', '#ffffff'),
]))

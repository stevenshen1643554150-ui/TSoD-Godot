import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { UiThemeId } from '../themes/uiTheme'
import { TableGuardian } from './TableGuardian'

const pairs = [
  ['chinese-classical', 'dragon', 'tiger'],
  ['european-classical', 'griffin', 'lion'],
  ['dark-magic', 'onyx', 'ivory'],
  ['armored', 'cobalt', 'pearl'],
  ['summer-beach', 'dolphin', 'whale'],
  ['winter-snow', 'frost', 'berry'],
  ['rainy-courtyard', 'frog', 'snail'],
  ['cyberpunk', 'aqua', 'neon'],
  ['modern-city', 'sunset', 'twilight'],
] as const satisfies readonly (readonly [UiThemeId, string, string])[]

it.each(pairs)('keeps the two inward-facing %s illustrations in their assigned corners', (theme, home, away) => {
  for (const side of ['home', 'away'] as const) {
    const markup = renderToStaticMarkup(createElement(TableGuardian, { theme, side, critical: true }))
    expect(markup).toContain('guardian-' + side)
    expect(markup).toContain('data-painted-pair=')
    expect(markup.match(/<image\b/g)).toHaveLength(1)
    expect(markup).toContain('guardian-' + (side === 'home' ? home : away) + '.webp')
    expect(markup).toContain('data-critical="true"')
  }
})

it('keeps the shared paper plane eligible for mirroring', () => {
  const away = renderToStaticMarkup(createElement(TableGuardian, { theme: 'paper', side: 'away', critical: false }))
  expect(away).not.toContain('data-painted-pair=')
  expect(away).toContain('guardian-away')
})


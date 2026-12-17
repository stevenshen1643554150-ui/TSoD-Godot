import { displayOptionArtwork } from '../data/collection'
import type { ViewOption } from '../engine/view'
import { DisplayCardArt } from './CardPreview'
import cancelArtwork from '../../美术/卡绘/通用展示项/否.png?url'
import confirmArtwork from '../../美术/卡绘/通用展示项/是.png?url'
import addArtwork from '../../美术/卡绘/通用展示项/加.png?url'
import subtractArtwork from '../../美术/卡绘/通用展示项/减.png?url'
import upArtwork from '../../美术/卡绘/通用展示项/上.png?url'
import downArtwork from '../../美术/卡绘/通用展示项/下.png?url'
import playArtwork from '../../美术/卡绘/通用展示项/出牌.png?url'
import attackArtwork from '../../美术/卡绘/通用展示项/攻击.png?url'
import swapArtwork from '../../美术/卡绘/通用展示项/换位.png?url'
import enterArtwork from '../../美术/卡绘/通用展示项/入场.png?url'

type DisplayAction = Extract<ViewOption, { kind: 'text' }>
const symbols: Record<string, string> = {
  buy: '↑', sell: '↓', bottom: '↓', leave: '✚', keep: '◎',
  change: '↻', stable: '◇', ATTACK: '⚔', SWAP: '⇄', PLAY_CARD: '▣', ENTER: '↥',
}
const actionSymbols = { confirm: '✓', cancel: '×', previous: '←', next: '→' }
const commandArt: Record<string, string> = { PLAY_CARD: playArtwork, ATTACK: attackArtwork, SWAP: swapArtwork, ENTER: enterArtwork }
const commonArt = {
  'common/add': [addArtwork, '+'], 'common/subtract': [subtractArtwork, '−'],
  'common/up': [upArtwork, '↑'], 'common/down': [downArtwork, '↓'],
  'common/confirm': [confirmArtwork, '✓'], 'common/cancel': [cancelArtwork, '×'],
} as const
export function displayActionTone(option: DisplayAction) {
  if (option.id === 'sell' || option.action === 'cancel') return 'ember'
  if (option.action === 'previous' || option.action === 'next') return 'violet'
  return 'jade'
}

export function ViewOptionArt({ option }: { option: DisplayAction }) {
  const common = option.artwork && Object.hasOwn(commonArt, option.artwork) ? commonArt[option.artwork as keyof typeof commonArt] : undefined
  const art = common?.[0] ?? displayOptionArtwork(option.artwork) ?? (Object.hasOwn(commandArt, option.id) ? commandArt[option.id] : undefined)
    ?? (option.action === 'cancel' ? cancelArtwork : undefined)
  const symbol = common?.[1] ?? (/^[1-9]\d*$/.test(option.id) ? option.id
    : option.label === '回到首页' ? '↶' : symbols[option.id] ?? actionSymbols[option.action])
  if (art) return <DisplayCardArt art={art} glyph={symbol} />
  return <span className="display-card-art view-action-art" aria-hidden="true">
    <span className="view-action-symbol">{symbol}</span>
  </span>
}

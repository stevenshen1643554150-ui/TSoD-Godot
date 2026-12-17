import { isDerivedCard, type Card } from '../engine/model'

const markInfo = {
  derived: { glyph: '✦', label: '衍生牌' },
  phantom: { glyph: '◌', label: '幻影牌' },
} as const
export type CardMark = keyof typeof markInfo

export function cardMarksOf(card: Card): CardMark[] {
  const marks: CardMark[] = []
  if (isDerivedCard(card)) marks.push('derived')
  if (card.phantom) marks.push('phantom')
  return marks
}

export function CardMarks({ marks }: { marks?: readonly CardMark[] }) {
  if (!marks?.length) return null
  return <span className="card-marks">{marks.map(mark => {
    const { glyph, label } = markInfo[mark]
    return <span key={mark} className={'card-mark mark-' + mark} role="img" aria-label={label} title={label}>{glyph}</span>
  })}</span>
}

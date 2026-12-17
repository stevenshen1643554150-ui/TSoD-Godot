import { t } from "./language"
import { placement, rankName, rankOf, type RatingResult, type RatingSnapshot } from '../data/rank'
import './ranked-rating.css'

const outcomes = { win: '胜利', loss: '失败', draw: '平局' }
export const signedRating = (points: number) => points > 0 ? '+' + points : String(points)

export function RatingStatus({ rating }: { rating: RatingSnapshot }) {
  const rank = rankOf(rating)
  return <span>{rank ? `${t(rankName(rank))} · ${rating.points} RP`
    : t('尚未定级 · {played}/{total} 场', { played: rating.placementMatches, total: placement.matches })}</span>
}

export function RatingBreakdown({ result, animate = false }: { result: RatingResult; animate?: boolean }) {
  const { before, after, base, modifier, change, opponentRank, placementPoints } = result
  const preRank = rankOf(before)
  const newRank = rankOf(after)
  const movement = !preRank && newRank ? '定级完成' : newRank > preRank ? '晋级成功' : newRank < preRank ? '段位下降' : ''
  const rows = [
    ['我的赛前段位', t(rankName(preRank))], ['对手赛前段位', t(rankName(opponentRank))],
    ['基础胜负积分', signedRating(base)], ['跨段位修正', signedRating(modifier)],
    ...(!preRank ? [['定级进度', t('{played}/{total} 场 · {wins} 胜', { played: after.placementMatches, total: placement.matches, wins: after.placementWins })]] : []),
    ...(!preRank && newRank ? [['定级初始积分', signedRating(placementPoints)]] : []),
    ...(preRank && change !== base + modifier ? [['0 分下限修正', signedRating(change - base - modifier)]] : []),
    ['赛前积分', before.points], ['赛后积分', after.points],
  ]
  return <section className="rating-breakdown" aria-label={t("排位积分结算")}>
    <header><h3>{t('排位{outcome}', { outcome: t(outcomes[result.outcome]) })}</h3><strong>{signedRating(change)} RP</strong></header>
    <dl>{rows.map(([label, value]) => <div key={label}><dt>{t(String(label))}</dt><dd>{value}</dd></div>)}</dl>
    {movement && <p className="rating-movement" data-promoted={animate && newRank > preRank || undefined}>
      <strong>{t(movement)}</strong> {t(rankName(preRank))} → {t(rankName(newRank))}
    </p>}
  </section>
}

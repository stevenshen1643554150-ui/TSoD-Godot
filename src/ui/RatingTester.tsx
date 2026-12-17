import { t } from './language'
import { useState } from 'react'
import { calculateRating, emptyRating, placement, rankName, rankOf, rankedTiers, ratingStep,
  type MatchOutcome, type RatingResult, type RatingSnapshot } from '../data/rank'
import { RatingBreakdown } from './RankedRating'

const defaultSelf: RatingSnapshot = { points: 1380, placementMatches: placement.matches, placementWins: 0 }
const defaultOpponent: RatingSnapshot = { ...defaultSelf, points: 2000 }

function RatingFields({ label, value, change }: { label: string; value: RatingSnapshot; change: (value: RatingSnapshot) => void }) {
  const rank = rankOf(value)
  return <fieldset>
    <legend>{label}</legend>
    <label>{t("段位")}<select value={rank} onChange={event => {
      const tier = Number(event.target.value)
      change(tier ? { ...value, points: (tier - 1) * ratingStep, placementMatches: placement.matches } : emptyRating)
    }}>
      <option value={0}>{t(rankName(0))}</option>
      {rankedTiers.map(({ name }, index) => <option key={name} value={index + 1}>{t(name)}</option>)}
    </select></label>
    {rank ? <label>{t("当前积分")}<input type="number" min="0" step="1" value={value.points} onChange={event => {
      const number = event.target.valueAsNumber || 0
      if (Number.isSafeInteger(number)) change({ ...value, points: Math.max(0, number) })
    }} /></label> : <>
      <label>{t("已完成定级场次")}<select value={value.placementMatches} onChange={event => {
        const placementMatches = Number(event.target.value)
        change({ ...value, placementMatches, placementWins: Math.min(placementMatches, value.placementWins) })
      }}>
        {Array.from({ length: placement.matches }, (_, count) => <option key={count}>{count}</option>)}
      </select></label>
      <label>{t("已有定级胜场")}<select value={value.placementWins} onChange={event => change({ ...value, placementWins: Number(event.target.value) })}>
        {Array.from({ length: value.placementMatches + 1 }, (_, count) => <option key={count}>{count}</option>)}
      </select></label>
    </>}
  </fieldset>
}

export function RatingTester() {
  const [self, setSelf] = useState(defaultSelf)
  const [opponent, setOpponent] = useState(defaultOpponent)
  const [result, setResult] = useState<RatingResult>()
  const [otherResult, setOtherResult] = useState<RatingResult>()
  function simulate(outcome: MatchOutcome) {
    setResult(calculateRating(self, opponent, outcome, 'rank-simulation', 0))
    setOtherResult(calculateRating(opponent, self, outcome === 'win' ? 'loss' : outcome === 'loss' ? 'win' : 'draw', 'rank-simulation', 0))
  }
  return <section className="lobby-panel">
    <h2>{t("排位积分测试")}</h2>
    <p>{t("试算仅使用本面板的数据。")}</p>
    <div className="rating-test-fields">
      <RatingFields label={t("测试牌手")} value={self} change={setSelf} />
      <RatingFields label={t("测试对手")} value={opponent} change={setOpponent} />
    </div>
    <div className="rating-test-actions">
      <button className="lobby-button accent" onClick={() => simulate('win')}>{t("模拟胜利")}</button>
      <button className="lobby-button" onClick={() => simulate('loss')}>{t("模拟失败")}</button>
      <button className="lobby-button" onClick={() => simulate('draw')}>{t("模拟平局")}</button>
      <button className="lobby-button quiet" disabled={!result || !otherResult} onClick={() => {
        if (result && otherResult) { setSelf(result.after); setOpponent(otherResult.after) }
      }}>{t("沿用赛后数据")}</button>
      <button className="lobby-button quiet" onClick={() => {
        setSelf(defaultSelf); setOpponent(defaultOpponent); setResult(undefined); setOtherResult(undefined)
      }}>{t("恢复默认")}</button>
    </div>
    {result && otherResult && <div className="rating-test-fields"><div><h3>{t("测试牌手")}</h3><RatingBreakdown result={result} /></div>
      <div><h3>{t("测试对手")}</h3><RatingBreakdown result={otherResult} /></div></div>}
  </section>
}

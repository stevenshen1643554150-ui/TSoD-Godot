import { useId } from 'react'
import { diceChances, dieSize, type DiceSize } from '../engine/dice'
import type { Player } from '../engine/model'
import { InspectionPopup, useInspection } from './CardPreview'
import { t } from './language'

const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 2 })

export function DiceOdds({ player }: { player: Player }) {
  const chances = diceChances(player, { includeZero: true })
  if (chances.every(({ probability }) => probability === chances[0]?.probability)) return null
  return <UnevenDiceOdds size={dieSize(player.diceSize)} chances={chances} />
}

function UnevenDiceOdds({ size, chances }: { size: DiceSize; chances: ReturnType<typeof diceChances> }) {
  const id = useId()
  const { current, bind } = useInspection<number>(id, { keepFocusOnLeave: true, openOnClick: true })
  const label = t('查看投骰概率')
  const odds = <>
    <strong>{t('{size} 面骰 · 当前概率', { size })}</strong>
    <dl>{chances.map(({ face, probability }) => <div key={face} data-dice-face={face}>
      <dt>{t('{face} 点', { face })}</dt><dd>{percent.format(probability)}</dd></div>)}</dl>
  </>
  return <div className="dice-odds">
    <button type="button" className="dice-odds-icon" {...bind(id, chances.length)}
      aria-label={label} aria-describedby={id} aria-haspopup="dialog" data-action-ui>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="4" fill="none" stroke="currentColor" strokeWidth="1.6" />
        {[['7.5','7.5'],['12','12'],['16.5','16.5']].map(([x,y]) =>
          <circle key={x} cx={x} cy={y} r="1.5" fill="currentColor" />)}
      </svg>
    </button>
    {current ? <InspectionPopup inspection={current} id={id} className="dice-odds-panel" name={label}>{odds}</InspectionPopup>
      : <div hidden id={id}>{odds}</div>}
  </div>
}

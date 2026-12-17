import { useRef, useState } from 'react'
import { t } from '../language'
import { playBattleSound } from '../clickSound'
import { standardDice } from './dieGeometry'
import { RollingDie } from './RollingDie'
import { battleCueTimes } from './presentationTiming'

export function DiePreview() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [size, setSize] = useState(6)
  const [custom, setCustom] = useState('100')
  const [points, setPoints] = useState('42')
  const [roll, setRoll] = useState<{ size: number; result: number; id: number }>()
  const run = (s: number, n: number) => {
    setRoll(prev => ({ size: s, result: n, id: (prev?.id ?? 0) + 1 }))
    playBattleSound('fx-dice', 0)
  }
  return <>
    <button type="button" className="lobby-button" onClick={() => { dialog.current?.showModal(); setSize(6); run(6, 1) }}>{t('预览骰子动画')}</button>
    <dialog ref={dialog} className="die-preview" aria-label={t('预览骰子动画')} onClose={() => setRoll(undefined)}>
      <header><strong>{t('预览骰子动画')}</strong>
        <button type="button" className="lobby-button" onClick={() => dialog.current?.close()}>{t('关闭')}</button></header>
      <div>{[...standardDice, 0].map(n => <button type="button" key={n} className="lobby-button"
        aria-pressed={size === n} onClick={() => { setSize(n); if (n) run(n, 1); else setRoll(undefined) }}>
        {n ? 'D' + n : t('通用骰子')}</button>)}</div>
      <section className="dice-visual-panel" key={roll?.id}>
        {roll && <RollingDie {...roll} duration={battleCueTimes.dice}>
          D{roll.size} · {t('{count} 点', { count: roll.result })}
        </RollingDie>}
      </section>
      {size ? <div>{Array.from({ length: size }, (_, i) => <button type="button" className="lobby-button" key={i}
        aria-pressed={roll?.result === i + 1} onClick={() => run(size, i + 1)}>{i + 1}</button>)}</div>
        : <form onSubmit={e => { e.preventDefault(); run(Number(custom), Number(points)) }}>
          <label>{t('骰子面数')}<input type="number" required min={2} step={1} max={Number.MAX_SAFE_INTEGER} value={custom} onChange={e => setCustom(e.target.value)} /></label>
          <label>{t('指定点数')}<input type="number" required min={1} step={1} max={Number(custom)} value={points} onChange={e => setPoints(e.target.value)} /></label>
          <button type="submit" className="lobby-button">{t('播放动画')}</button>
        </form>}
    </dialog>
  </>
}

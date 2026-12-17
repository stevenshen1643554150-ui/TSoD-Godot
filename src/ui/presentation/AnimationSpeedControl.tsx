import { t } from '../language'
import type { AnimationSpeed } from '../../data/animationSpeed'
import './animation-speed.css'

// Keep the saved 'fast' value at its original playback speed.
const options = [
  { value: 'normal', label: '正常', arrows: 1 },
  { value: 'quick', label: '快速', arrows: 2 },
  { value: 'fast', label: '极快', arrows: 3 },
  { value: 'off', label: '不播放动画', arrows: 0 },
] as const

export function AnimationSpeedControl({ value, onChange, disabled }: {
  value: AnimationSpeed; onChange: (value: AnimationSpeed) => void; disabled?: boolean
}) {
  return <div className="animation-speed-control" role="group" aria-label={t("战斗动画速度")}>
    {options.map(option => <button key={option.value} type="button"
      aria-label={t(option.label)} title={t(option.label)} aria-pressed={value === option.value} disabled={disabled}
      onClick={() => { if (value !== option.value) onChange(option.value) }}>
      {option.arrows > 0 ? <span className="animation-speed-arrows" aria-hidden="true">
        {Array.from({ length: option.arrows }, (_, index) => <i key={index} />)}
      </span> : <span className="animation-speed-off" aria-hidden="true" />}
    </button>)}
  </div>
}

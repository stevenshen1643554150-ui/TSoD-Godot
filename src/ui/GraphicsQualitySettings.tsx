import { PerformanceSettings } from './PerformanceSettings'
import { choosePerformance } from './performancePolicy'
import { useId } from 'react'
import { TableSettings } from './starTable/StarTable'
import { graphicsQualities } from '../data/graphicsQuality'
import { t, useLanguage } from './language'
import { useGraphicsQuality } from './artworkPreview'

const presets = {
  smooth: { label: '流畅', detail: '手牌用较小的缩略图，并减轻转场和特效。' },
  standard: { label: '标准', detail: '使用标准尺寸的卡绘缩略图，保留转场和主要特效。' },
  high: { label: '高画质', detail: '随从和头像使用更大尺寸的卡绘，并开启完整特效。' },
} as const

export function GraphicsQualitySettings() {
  const english = useLanguage() === 'en'
  const heading = useId()
  const help = useId()
  const quality = useGraphicsQuality()
  return <section className="lobby-panel settings-panel" aria-labelledby={heading}>
    <h2 id={heading}>{english ? 'Performance & memory' : '性能与内存'}</h2>
    <PerformanceSettings />
    <label className="quality-device">{t('画面质量')}
      <select value={quality} aria-describedby={help} onChange={event => {
        const selected = graphicsQualities.find(option => option === event.currentTarget.value)
        if (!selected) return
        choosePerformance({quality:selected})
      }}>
        {graphicsQualities.map(option => <option key={option} value={option}>{t(presets[option].label)}</option>)}
      </select>
    </label>
    <p id={help}>{t(presets[quality].detail)}</p>
    <TableSettings />
  </section>
}

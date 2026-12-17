import { useRef, useState } from 'react'
import soloArt from './assets/match-formats/1v1.png'
import teamArt from './assets/match-formats/2v2.png'
import { t } from './language'
import { playMatchFormatSwitch } from './clickSound'

type Format = 'solo' | 'team'
const formats = [{ id: 'team', label: '2v2' }, { id: 'solo', label: '1v1' }] as const

export function MatchFormatPicker({ label, soloDisabled, teamDisabled, choose }: {
  label: string
  soloDisabled: boolean
  teamDisabled: boolean
  choose: (format: Format) => void
}) {
  const [selected, setSelected] = useState<Format>('solo')
  const [tapped, setTapped] = useState<Format>()
  const currentFormat = useRef<Format>('solo')
  const pointer = useRef('')

  function selectFormat(format: Format) {
    if (currentFormat.current === format) return
    currentFormat.current = format
    setSelected(format)
    playMatchFormatSwitch(format === 'team' ? 'high' : 'low')
  }

  function preview(format: Format) {
    selectFormat(format)
    setTapped(undefined)
  }

  return <nav className="online-format-picker" aria-label={label} data-format={selected}>
    <div className="online-format-art" aria-hidden="true">
      <img src={soloArt} data-format="solo" alt="" width={1670} height={941} draggable={false} />
      <img src={teamArt} data-format="team" alt="" width={1670} height={941} draggable={false} />
    </div>
    {formats.map(({ id, label: formatLabel }) => {
      const disabled = id === 'solo' ? soloDisabled : teamDisabled
      return <button key={id} type="button" className="online-format-side" data-format={id}
        aria-label={formatLabel} aria-pressed={selected === id} aria-disabled={disabled || undefined}
        data-click-sound="none"
        onPointerMove={event => {
          if (event.pointerType === 'mouse' && (currentFormat.current !== id || tapped)) preview(id)
        }}
        onPointerDown={event => { pointer.current = event.pointerType }}
        onFocus={event => { if (event.currentTarget.matches(':focus-visible')) preview(id) }}
        onClick={event => {
          const touch = event.detail !== 0 && (pointer.current === 'touch' || pointer.current === 'pen')
          pointer.current = ''
          if (touch && tapped !== id) {
            selectFormat(id)
            setTapped(disabled ? undefined : id)
            return
          }
          if (disabled) return
          if (!touch && event.detail !== 0 && currentFormat.current !== id) preview(id)
          else {
            playMatchFormatSwitch(id === 'team' ? 'high' : 'low')
            choose(id)
          }
        }}>
        {tapped === id && !disabled && <span className="online-format-hint">{t('再点一次进入')}</span>}
      </button>
    })}
  </nav>
}

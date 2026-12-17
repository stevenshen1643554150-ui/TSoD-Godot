import { useState } from 'react'
import type { PlazaActor } from '../data/plazaLayout'
import { t } from './language'
import { displayAiPlayerName } from './displayNames'
import { usePlayerSkinRegistry } from './PlayerSkinRegistry'

export function PlazaGuestPicker({ guests, disabled, invite }: {
  guests: readonly PlazaActor[]; disabled?: boolean; invite: (actorId?: string) => void
}) {
  const { registry } = usePlayerSkinRegistry()
  const [selected, setSelected] = useState('')
  const available = guests.find(guest => guest.id === selected)
  return <>
    <label className="plaza-guest-picker">{t('人机')}<select value={available?.id ?? ''}
      disabled={disabled || !guests.length} onChange={event => setSelected(event.target.value)}>
      <option value="">{t(guests.length ? '邀请最近的人机' : '暂无空闲人机')}</option>
      {guests.map(guest => <option key={guest.id} value={guest.id}>{displayAiPlayerName(guest.name, guest.skin, registry)}</option>)}
    </select></label>
    <button type="button" className="lobby-button" disabled={disabled || !guests.length}
      onClick={() => invite(available?.id)}>{t('邀请人机')}</button>
  </>
}

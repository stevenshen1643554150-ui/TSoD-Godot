import { useEffect, useState } from 'react'
import { readArenaAi, writeArenaAi } from '../data/arenaSettings'
import { readSharedReleaseSettings, saveSharedReleaseSettings } from './sharedReleaseSettings'

export function ArenaSettings() {
  const [open, setOpen] = useState(readArenaAi)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void readSharedReleaseSettings().then(({ settings, saved }) => {
      if (active && saved) setOpen(settings.arenaTrainingOpen)
    }).catch(() => undefined)
    return () => { active = false }
  }, [])
  return <section className="lobby-panel settings-panel">
    <h2>传统模式配置</h2>
    <label><input type="checkbox" checked={open} onChange={async event => {
      try {
        const enabled = event.currentTarget.checked
        await saveSharedReleaseSettings({ arenaTrainingOpen: enabled })
        writeArenaAi(enabled)
        setOpen(enabled)
        setError('')
      } catch { setError('无法保存传统模式配置。') }
    }} /> 开放传统人机</label>
    <p>更新联机服后生效。</p>
    {error && <p role="alert">{error}</p>}
  </section>
}

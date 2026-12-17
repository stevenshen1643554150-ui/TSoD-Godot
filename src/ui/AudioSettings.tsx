import { t } from "./language"
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { transitionSettings, volumeChannels, volumeKeys, type AudioPreferenceKey, type AudioPreferences, type TransitionKey, type VolumeChannel } from '../data/audioPreferences'
import { previewVolume } from './audioMixer'
import { playBattleSound } from './clickSound'
import { BattleIcon } from './BattleIcon'
import { LanguageSettings } from './LanguageSettings'
import { AppearanceSettings } from './AppearanceSettings'
import { GraphicsQualitySettings } from './GraphicsQualitySettings'
import { useDialogBackdrop } from './useDialogBackdrop'

type NumericAudioKey = VolumeChannel | TransitionKey
const sliders = [...volumeKeys, ...Object.keys(transitionSettings) as TransitionKey[]]
const volumeChannel = (key: AudioPreferenceKey): key is VolumeChannel => Object.hasOwn(volumeChannels, key)
function numericSettings({ volumes, gapSeconds, fadeInSeconds, fadeOutSeconds }: AudioPreferences) {
  return { ...volumes, gapSeconds, fadeInSeconds, fadeOutSeconds }
}

type AudioSettingsProps = {
  preferences: AudioPreferences
  save: (key: AudioPreferenceKey, value: boolean | number) => Promise<void>
}

export function QuickSettingsButton({ open }: { open: () => void }) {
  return <button type="button" className="lobby-button quiet hud-icon-button" title={t("游戏设置")} aria-label={t("游戏设置")}
    aria-haspopup="dialog" onClick={open}><BattleIcon name="settings" /></button>
}

export function QuickAudioSettings({ close, children, ...props }: AudioSettingsProps & { close: () => void; children?: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const backdrop = useDialogBackdrop(close)
  const title = useId()
  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => node?.close()
  }, [])
  return <dialog ref={dialog} className="lobby-panel quick-audio-settings" aria-labelledby={title} {...backdrop}
    onCancel={event => { event.preventDefault(); close() }}>
    <header className="online-friends-heading"><h2 id={title}>{t("游戏设置")}</h2>
      <button type="button" className="lobby-button quiet" onClick={close}>{t("关闭")}</button></header>
    <div className="quick-settings-body">
      <div>
        <AppearanceSettings compact />
        <LanguageSettings />
        <GraphicsQualitySettings />
      </div>
      <div>
        <AudioSettings {...props} />
        {children}
      </div>
    </div>
  </dialog>
}

export function AudioSettings({ preferences, save }: AudioSettingsProps) {
  const [levels, setLevels] = useState(() => numericSettings(preferences))
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const pending = useRef(false)
  const heading = useId()
  useEffect(() => setLevels(numericSettings(preferences)), [preferences])

  async function commit(key: AudioPreferenceKey, value: boolean | number) {
    const volume = volumeChannel(key)
    if (pending.current || value === (volume ? preferences.volumes[key] : preferences[key])) return
    pending.current = true
    setSaving(true)
    setSaveError(false)
    try { await save(key, value) }
    catch {
      setSaveError(true)
      if (volume) previewVolume(key, preferences.volumes[key])
      setLevels(numericSettings(preferences))
    } finally { pending.current = false; setSaving(false) }
  }

  const saveLevel = (key: NumericAudioKey, element: HTMLInputElement) => void commit(key, element.valueAsNumber)
  return <section className="lobby-panel settings-panel" aria-labelledby={heading}>
    <h2 id={heading}>{t("音频")}</h2>
    <label className="audio-option"><input type="checkbox" checked={preferences.autoplay} disabled={saving}
      onChange={event => void commit('autoplay', event.currentTarget.checked)} /><span>{t("自动播放音乐")}</span></label>
    <label className="audio-option"><input type="checkbox" checked={preferences.shuffle} disabled={saving}
      onChange={event => void commit('shuffle', event.currentTarget.checked)} /><span>{t("随机播放")}</span></label>
    {sliders.map(key => {
      const channel = volumeChannel(key)
      const id = heading + '-volume-' + key
      const value = levels[key]
      const label = t(channel ? volumeChannels[key] : transitionSettings[key].label)
      const formatted = channel ? value === 0 ? t('静音') : value + '%' : t('{seconds} 秒', { seconds: value })
      return <div className="volume-setting" key={key}>
        <label htmlFor={id}>{label}</label>
        <input id={id} type="range" min={0} max={channel ? 100 : transitionSettings[key].max} value={value} data-click-sound="none" disabled={saving}
          aria-valuetext={formatted} onChange={event => {
            const level = event.currentTarget.valueAsNumber
            if (channel) previewVolume(key, level)
            setLevels(current => ({ ...current, [key]: level }))
          }} onPointerUp={event => saveLevel(key, event.currentTarget)} onKeyUp={event => saveLevel(key, event.currentTarget)}
          onBlur={event => saveLevel(key, event.currentTarget)} />
        <output htmlFor={id}>{formatted}</output>
      </div>
    })}
    <button type="button" className="lobby-button quiet" data-click-sound="none"
      disabled={!levels.master || !levels.effects} onClick={() => playBattleSound('draw')}>{t("试听音效")}</button>
    <details className="page-note">
      <summary>{t("音效署名")}</summary>
      <p>{t("「找到对局」取自 Erokia 的")} <a href="https://freesound.org/people/Erokia/sounds/427396/" target="_blank" rel="noreferrer">Plasma - Lazer Pistol Gun Shot 1</a>{t("，依据")} <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a> {t("使用，已降调并调低音量。")}</p>
    </details>
    <p className="page-note">{t("语音音量已可设置，等待素材接入。")}</p>
    {saveError && <p role="alert">{t("音频设置未能保存，请重试。")}</p>}
  </section>
}

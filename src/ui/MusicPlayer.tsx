import { t, useLanguage } from "./language"
import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { connectMusic, useMusicPreferences } from './audioMixer'
import { BattleIcon } from './BattleIcon'
import { audioAccept, bundledMusic, importedTrack, readExcludedMusic, readMusic, removeMusic, saveExcludedMusic, saveMusic, shuffledMusic,
  type MusicTrack, type StoredTrack } from './musicLibrary'

type PlayerControls = {
  tracks: MusicTrack[]; excluded: string[]; current?: string; playing: boolean; waiting: boolean; notice: string
  play: (id?: string) => void; pause: () => void; move: (offset: number) => void
  pauseForIdleCheck: () => () => void
  toggleTrack: (id: string) => void; addFiles: (files: File[]) => void; removeTrack: (id: string) => void
}
const MusicContext = createContext<PlayerControls | null>(null)

export const useMusicControls = () => useContext(MusicContext)

function restoreMusicRate(element: HTMLAudioElement) {
  if (element.defaultPlaybackRate !== 1) element.defaultPlaybackRate = 1
  if (element.playbackRate !== 1) element.playbackRate = 1
  if ('preservesPitch' in element && !element.preservesPitch) element.preservesPitch = true
}

export function MusicPlayerProvider({ children }: { children: ReactNode }) {
  const { scope, autoplay, shuffle, gapSeconds, fadeInSeconds, fadeOutSeconds } = useMusicPreferences()
  const audio = useRef<HTMLAudioElement>(null)
  const routing = useRef<ReturnType<typeof connectMusic> | undefined>(undefined)
  const active = useRef<{ id: string; objectUrl?: string } | undefined>(undefined)
  const attempt = useRef(0)
  const autoStart = useRef(true)
  const advancing = useRef(false)
  const pendingAdvance = useRef<number | undefined>(undefined)
  const nextTrack = useRef<() => void>(() => {})
  const fade = useRef({ started: false, ending: false })
  const [stored, setStored] = useState<StoredTrack[]>([])
  const [libraryLoaded, setLibraryLoaded] = useState(false)
  const [excluded, setExcluded] = useState(readExcludedMusic)
  const [current, setCurrent] = useState<string>()
  const [playing, setPlaying] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [notice, setNotice] = useState('')
  const tracks = useMemo(() => [...bundledMusic, ...stored], [stored])
  const enabled = useMemo(() => tracks.filter(track => !excluded.includes(track.id)), [tracks, excluded])
  const initialOrder = useMemo(() => shuffle ? shuffledMusic(enabled) : enabled, [enabled, shuffle, scope])
  const [cycle, setCycle] = useState<{ initial: MusicTrack[]; order: MusicTrack[] }>()
  const order = cycle?.initial === initialOrder ? cycle.order : initialOrder
  const first = order[0]

  const clearAdvance = useCallback(() => {
    window.clearTimeout(pendingAdvance.current)
    pendingAdvance.current = undefined
  }, [])

  useEffect(() => {
    let live = true
    void readMusic().then(items => {
      if (live) setStored(current => [...new Map([...items, ...current].map(item => [item.id, item])).values()])
    }, () => { if (live) setNotice('浏览器无法读取已保存的导入音乐。') })
      .finally(() => { if (live) setLibraryLoaded(true) })
    const element = audio.current
    return () => {
      live = false
      clearAdvance()
      attempt.current++
      element?.pause()
      if (active.current?.objectUrl) URL.revokeObjectURL(active.current.objectUrl)
      routing.current?.dispose()
    }
  }, [clearAdvance])

  const start = useCallback((track: MusicTrack, automatic = false, restart = false) => {
    const element = audio.current
    if (!element || !scope) return
    if (!automatic) autoStart.current = false
    advancing.current = true
    clearAdvance()
    setWaiting(false)
    const proceeding = ++attempt.current
    const changed = active.current?.id !== track.id
    if (changed) {
      element.pause()
      if (active.current?.objectUrl) URL.revokeObjectURL(active.current.objectUrl)
      const objectUrl = 'file' in track ? URL.createObjectURL(track.file) : undefined
      active.current = { id: track.id, objectUrl }
      element.src = 'url' in track ? track.url : objectUrl!
      setCurrent(track.id)
    }
    setNotice('')
    restoreMusicRate(element)
    const musicOutput = routing.current ??= connectMusic(element)
    if (changed || restart) {
      if (restart && !changed) element.currentTime = 0
      fade.current = { started: false, ending: false }
    }
    if (!fade.current.started) musicOutput.fade(fadeInSeconds > 0 ? 0 : 1)
    musicOutput.resume()
    void element.play().then(() => { if (proceeding === attempt.current) autoStart.current = false }).catch((error: unknown) => {
      if (proceeding !== attempt.current) return
      setNotice(error instanceof DOMException && error.name === 'NotAllowedError'
        ? '点击播放以开始音乐。' : '这首曲目无法播放，可以切换下一首。')
    })
  }, [clearAdvance, fadeInSeconds, scope])

  const pause = useCallback(() => {
    autoStart.current = false
    advancing.current = false
    attempt.current++
    clearAdvance()
    setWaiting(false)
    audio.current?.pause()
  }, [clearAdvance])

  useLayoutEffect(() => {
    if (scope && autoplay) autoStart.current = true
    else pause()
  }, [scope, autoplay, pause])

  const pauseForIdleCheck = useCallback(() => {
    const element = audio.current
    const track = element && !element.paused ? enabled.find(item => item.id === active.current?.id) : undefined
    const wasWaiting = pendingAdvance.current !== undefined
    pause()
    const interrupted = attempt.current
    return () => {
      if (attempt.current !== interrupted) return
      if (track) start(track, true)
      else if (wasWaiting) nextTrack.current()
    }
  }, [enabled, pause, start])

  useEffect(() => {
    if (!scope || !autoplay || !first || !libraryLoaded) return
    const element = audio.current
    const selected = order.find(track => track.id === active.current?.id) ?? first
    if (autoStart.current && element?.paused && pendingAdvance.current === undefined) start(selected, true)
    const unlock = (event: Event) => {
      if (!event.isTrusted || (event.target instanceof Element && event.target.closest('[data-music-player]'))) return
      if (event instanceof KeyboardEvent && (event.key !== 'Enter' && event.key !== ' ')) return
      routing.current?.resume()
      if (autoStart.current) start(selected)
    }
    window.addEventListener('click', unlock, true)
    window.addEventListener('keydown', unlock, true)
    return () => {
      window.removeEventListener('click', unlock, true)
      window.removeEventListener('keydown', unlock, true)
    }
  }, [scope, autoplay, first, order, libraryLoaded, start])

  function move(offset: number) {
    if (!order.length) return
    const index = order.findIndex(track => track.id === active.current?.id)
    if (shuffle && index === order.length - 1 && offset > 0) {
      const nextOrder = shuffledMusic(enabled, active.current?.id)
      setCycle({ initial: initialOrder, order: nextOrder })
      start(nextOrder[0], false, true)
      return
    }
    const next = index < 0 ? (offset > 0 ? 0 : order.length - 1) : (index + offset + order.length) % order.length
    start(order[next], false, true)
  }

  useLayoutEffect(() => { nextTrack.current = () => move(1) })

  function ended() {
    setPlaying(false)
    if (!scope || !advancing.current) return
    if (!gapSeconds) { move(1); return }
    clearAdvance()
    setWaiting(true)
    pendingAdvance.current = window.setTimeout(() => {
      clearAdvance()
      nextTrack.current()
    }, gapSeconds * 1000)
  }

  function leaveTrack(id: string) {
    if (active.current?.id !== id) return
    const element = audio.current
    const keepPlaying = waiting || element && !element.paused
    pause()
    if (element) {
      element.removeAttribute('src')
      element.load()
    }
    if (active.current.objectUrl) URL.revokeObjectURL(active.current.objectUrl)
    active.current = undefined
    setCurrent(undefined)
    const index = order.findIndex(track => track.id === id)
    const next = index < 0 ? first : [...order.slice(index + 1), ...order.slice(0, index)][0]
    if (keepPlaying && next && next.id !== id) start(next)
  }

  function toggleTrack(id: string) {
    const included = excluded.includes(id)
    const updated = included ? excluded.filter(item => item !== id) : [...excluded, id]
    setExcluded(updated)
    if (!included) leaveTrack(id)
    if (!saveExcludedMusic(updated)) setNotice('播放列表改动仅在本次打开期间保留。')
  }

  async function addFiles(files: File[]) {
    const additions = files.flatMap(file => importedTrack(file) ?? [])
    if (!additions.length) { setNotice('没有可导入的音频文件。'); return }
    setStored(current => [...new Map([...current, ...additions].map(item => [item.id, item])).values()])
    const writes = await Promise.allSettled(additions.map(saveMusic))
    if (writes.some(result => result.status === 'rejected')) setNotice('部分音乐只在本次打开期间可用。浏览器未能保存。')
    else setNotice(additions.length < files.length ? '已导入音频，其他文件已跳过。' : '')
  }

  async function removeTrack(id: string) {
    leaveTrack(id)
    setStored(items => items.filter(track => track.id !== id))
    try { await removeMusic(id) }
    catch { setNotice('已从本次播放列表移除，浏览器未能修改已保存的音乐。') }
  }

  return <MusicContext.Provider value={{ tracks, excluded, current, playing, waiting, notice, pause, pauseForIdleCheck, move, toggleTrack,
    addFiles: files => { void addFiles(files) }, removeTrack: id => { void removeTrack(id) },
    play: id => {
      if (waiting && !id) { move(1); return }
      const track = enabled.find(item => item.id === (id ?? active.current?.id)) ?? (id ? undefined : first)
      if (track) start(track)
    },
  }}>
    <audio ref={audio} crossOrigin="anonymous" preload="none" onRateChange={({ currentTarget }) => restoreMusicRate(currentTarget)} onPlay={({ currentTarget }) => {
      if (!scope || !advancing.current) { currentTarget.pause(); return }
      setPlaying(true)
    }} onPause={() => setPlaying(false)}
      onPlaying={({ currentTarget }) => {
        if (fade.current.started) return
        fade.current.started = true
        const seconds = Number.isFinite(currentTarget.duration) ? Math.min(fadeInSeconds, currentTarget.duration / 2) : fadeInSeconds
        routing.current?.fade(1, seconds)
      }} onTimeUpdate={({ currentTarget }) => {
        const left = currentTarget.duration - currentTarget.currentTime
        if (!fade.current.started || fade.current.ending || !fadeOutSeconds || !Number.isFinite(left) || left <= 0 ||
            left > Math.min(fadeOutSeconds, currentTarget.duration / 2)) return
        fade.current.ending = true
        routing.current?.fade(0, left)
      }} onEnded={ended} onError={() => { if (active.current) setNotice('这首曲目无法播放，可以切换下一首。') }} />
    {children}
  </MusicContext.Provider>
}

// Keep the playlist controls independent of battle-frame updates.
export const MusicPlayerButton = memo(function MusicPlayerButton() {
  useLanguage()
  const player = useContext(MusicContext)
  const dialog = useRef<HTMLDialogElement>(null)
  if (!player) return null
  const current = player.tracks.find(track => track.id === player.current)
  const available = player.tracks.some(track => !player.excluded.includes(track.id))
  return <>
    <button type="button" className="lobby-button quiet music-player-trigger" aria-label={t("音乐播放器")} title={t("音乐播放器")}
      aria-haspopup="dialog" data-action-ui data-music-player onClick={() => dialog.current?.showModal()}>
      <BattleIcon name="music" />
    </button>
    <dialog ref={dialog} className="lobby-panel music-player" aria-label={t("音乐播放器")} data-action-ui data-music-player
      onClick={event => { if (event.target === event.currentTarget) {
        const bounds = event.currentTarget.getBoundingClientRect()
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.current?.close()
      } }}>
      <div className="panel-heading"><h2>{t("音乐播放器")}</h2>
        <button type="button" className="lobby-button quiet" onClick={() => dialog.current?.close()}>{t("关闭")}</button></div>
      <p className="music-current" role="status" title={player.waiting ? undefined : current?.name}>
        {player.waiting ? t('等待下一首') : current ? `${player.playing ? '正在播放' : '已暂停'} · ${current.name}` : t('当前未播放')}
      </p>
      <div className="music-actions">
        <button type="button" className="lobby-button quiet" disabled={!available} onClick={() => player.move(-1)}>{t("上一首")}</button>
        <button type="button" className="lobby-button accent" disabled={!available}
          onClick={() => player.playing ? player.pause() : player.play()}>{player.playing ? t('暂停') : t('播放')}</button>
        <button type="button" className="lobby-button quiet" disabled={!available} onClick={() => player.move(1)}>{t("下一首")}</button>
        <label className="lobby-button quiet music-import">{t("导入音乐")}
          <input className="sr-only" type="file" accept={audioAccept} multiple onChange={({ currentTarget }) => {
            player.addFiles(Array.from(currentTarget.files ?? []))
            currentTarget.value = ''
          }} />
        </label>
      </div>
      {!!player.notice && <p className="reason" role="status">{player.notice}</p>}
      {player.tracks.length ? <ul className="music-tracks" aria-label={t("播放列表")}>
        {player.tracks.map(track => {
          const included = !player.excluded.includes(track.id)
          return <li key={track.id} data-current={track.id === player.current || undefined}>
            <label className="music-track-eligibility"><input type="checkbox" checked={included} onChange={() => player.toggleTrack(track.id)}
              aria-label={t('在播放列表中播放{track}', { track: track.name })} /><span title={track.name}>{track.name}</span></label>
            {'file' in track && <button type="button" className="lobby-button quiet" aria-label={t('移除') + track.name}
              onClick={() => player.removeTrack(track.id)}>{t("移除")}</button>}
            <button type="button" className="lobby-button quiet" disabled={!included} aria-label={t('播放') + track.name} onClick={() => player.play(track.id)}>▶</button>
          </li>
        })}
      </ul> : <p className="muted">{t("曲目列表为空。可以导入设备中的音乐。")}</p>}
    </dialog>
  </>
})

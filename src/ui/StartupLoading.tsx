import { Spark } from './themes/Spark'
import { t } from "./language"
import { useEffect, useState, type ReactNode } from 'react'
import { preloadArtwork, startupArtwork } from './startupAssets'
import { artworkStillNeeded, rememberArtwork } from './onlineArtworkCache'

export function StartupLoading({ online, children }: { online: boolean; children: ReactNode }) {
  const [assets] = useState(() => {
    const urls = startupArtwork()
    try { return online ? artworkStillNeeded(urls, localStorage) : urls }
    catch { return urls }
  })
  const [pending, setPending] = useState(assets)
  const [processed, setProcessed] = useState(0)
  const [failed, setFailed] = useState<string[]>([])
  const [entered, setEntered] = useState(assets.length === 0)

  useEffect(() => {
    // Only the wallpaper can hold the launch screen. Continue its existing
    // request in the background if a slow connection exhausts the grace period.
    if (entered) return
    const timer = window.setTimeout(() => setEntered(true), 1200)
    return () => window.clearTimeout(timer)
  }, [entered])

  useEffect(() => {
    if (!pending.length) return
    const abort = new AbortController()
    const alreadyProcessed = assets.length - pending.length
    void preloadArtwork(pending, abort.signal, count => setProcessed(alreadyProcessed + count), online).then(errors => {
      if (abort.signal.aborted) return
      if (online) {
        const failures = new Set(errors)
        try { rememberArtwork(pending.filter(url => !failures.has(url)), localStorage) } catch { /* Storage may be disabled. */ }
      }
      setFailed(errors)
      if (!errors.length) setEntered(true)
    })
    return () => abort.abort()
  }, [assets.length, online, pending])

  if (entered) return children
  return <main className="startup-screen" aria-labelledby="startup-title">
    <section className="startup-panel">
      <span className="startup-mark" aria-hidden="true"><Spark /></span>
      <h1 id="startup-title">{t("次元召唤")}</h1>
      <progress aria-label={t("素材加载进度")} value={processed} max={Math.max(1, assets.length)} />
      <p role="status">{failed.length ? t('{count} 项素材暂未加载', { count: failed.length })
        : t('正在加载素材 {loaded} / {total}', { loaded: processed, total: assets.length })}</p>
      <div className="startup-actions">
        {failed.length > 0 && <button type="button" className="lobby-button accent" onClick={() => {
          setProcessed(assets.length - failed.length)
          setPending(failed)
          setFailed([])
        }}>{t("重试")}</button>}
        <button type="button" className="lobby-button quiet" onClick={() => setEntered(true)}>{t("先进入游戏")}</button>
      </div>
    </section>
  </main>
}

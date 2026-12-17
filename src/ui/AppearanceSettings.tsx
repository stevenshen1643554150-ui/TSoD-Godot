import { t, useLanguage } from "./language"
import { useId, useState, useSyncExternalStore, type ReactNode } from 'react'
import { pendingUiTheme, subscribePendingTheme, randomUiThemeOnLoad, readUiTheme, saveUiTheme, selectRandomUiTheme, uiThemes, type UiThemeId } from './themes/uiTheme'

const icons: Record<UiThemeId, ReactNode> = {
  'modern-city': <path d="M2 21h20M4 21V9h7v12m0 0V3l8 4v14M7 13h1m-1 4h1m6-8h2m-2 4h2m-2 4h2" />,
  cyberpunk: <path d="m12 2 10 10-10 10L2 12 12 2Zm2 3-7 8h5l-2 6 7-8h-5l2-6Z" />,
  'sci-fi': <><circle cx="12" cy="12" r="6" /><ellipse cx="12" cy="12" rx="11" ry="3" transform="rotate(-33 12 12)" /><path d="M18 4h4m-2-2v4" /></>,
  armored: <><path d="m12 2 8 4v8c0 3.5-4 6-8 8-4-2-8-4.5-8-8V6Z" /><path d="m8 10 4 3 4-3m-8 4 4 3 4-3" /></>,
  paper: <><path d="M6 3h9l4 4v14H6Zm9 0v5h4M9 12h7m-7 4h5" /></>,
  pixel: <path d="M8 3h8v3h3v3h3v6h-3v3h-3v3H8v-3H5v-3H2V9h3V6h3Zm0 7h2v2H8Zm6 0h2v2h-2Z" />,
  cute: <path d="M12 21 4 13C-1 8 6 2 10 6l2 2 2-2c4-4 11 2 6 7Z" />,
  'dark-magic': <><path d="M17 15.5A7 7 0 0 1 8.5 7a8 8 0 1 0 8.5 8.5ZM17 3v7m-3.5-3.5h7" /><path d="M21 14v4m-2-2h4" /></>,
  'chinese-classical': <path d="M2 10c4 0 7-3 10-7 3 4 6 7 10 7H2Zm2 6c3 0 5-2 8-6 3 4 5 6 8 6H4Zm3 0v5m10-5v5M4 21h16" />,
  'european-classical': <path d="m2 9 10-6 10 6H2Zm2 2h16M6 11v8m6-8v8m6-8v8M4 19h16M2 22h20" />,
  'summer-beach': <path d="M3 11a9 9 0 0 1 18 0Zm9 0v8m-7 2h14M7 11a11 11 0 0 1 5-9 11 11 0 0 1 5 9" />,
  'winter-snow': <path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3m-6 16 3-3 3 3M3.5 10.5l4-1-1-4m11 13  -1-4 4-1M3.5 13.5l4 1-1 4m11-13-1 4 4 1" />,
  christmas: <path d="m12 2 2.5 4h-5L12 2Zm0 4 5 6h-3l5 6H5l5-6H7Zm-2 12v4h4v-4" />,
  halloween: <><path d="M12 6c-1-2 0-3 1-4m-1 5C6 3 2 8 2 14s6 8 10 6c4 2 10 0 10-6s-4-11-10-7Z" /><path d="m6 13 2-2 2 2m4 0 2-2 2 2m-9 3 3 1 3-1" /></>,
  valentines: <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="m2 7 5 4m15-4-5 4m-5 5-3-3c-2-2 1-4 3-2 2-2 5 0 3 2Z" /></>,
  'rainy-courtyard': <path d="M3 10c3 0 5-2 9-6 4 4 6 6 9 6H3Zm2 4-1 2m5-2-1 2m5-2-1 2m5-2-1 2m5-2-1 2M7 19l-1 2m6-2-1 2m6-2-1 2" />,
}

const names: Record<UiThemeId, [string, string]> = {
  'sci-fi': ['科幻', 'Sci-Fi'], armored: ['武装', 'Armor'], paper: ['简约', 'Paper'], pixel: ['像素', 'Pixel'],
  cute: ['可爱', 'Cute'], 'dark-magic': ['暗黑', 'Magic'], 'chinese-classical': ['中式', 'Jade'], 'european-classical': ['欧式', 'Regal'],
  'summer-beach': ['海滩', 'Beach'], 'winter-snow': ['冬雪', 'Snow'], christmas: ['圣诞', 'Noël'], halloween: ['万圣', 'Spooky'],
  valentines: ['情人节', 'Love'], 'rainy-courtyard': ['梅雨', 'Rain'], 'modern-city': ['都市', 'City'], cyberpunk: ['赛博', 'Neon'],
}

export function AppearanceSettings({ compact = false }: { compact?: boolean }) {
  const heading = useId()
  const english = useLanguage() === 'en'
  const pending = useSyncExternalStore(subscribePendingTheme, pendingUiTheme, () => undefined)
  const [theme, setTheme] = useState(() => pending ?? readUiTheme())
  const [randomOnLoad, setRandomOnLoad] = useState(randomUiThemeOnLoad)
  return <section className="lobby-panel settings-panel appearance-settings" aria-labelledby={heading}>
    <div className="appearance-heading">
      <h2 id={heading}>{t("界面风格")}</h2>
      <span role="status">{pending ? t("切换中…") : t(uiThemes.find(item => item.id === theme)!.label)}</span>
      <button type="button" className="appearance-option appearance-random" aria-pressed={randomOnLoad}
        aria-label={t("随机风格")} title={t("随机风格 · 每次加载时重新抽取")}
        onClick={() => {
          setTheme(selectRandomUiTheme(compact))
          setRandomOnLoad(true)
        }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"
          strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d="M3 6h3c5 0 6 12 11 12h4m-3-3 3 3-3 3M3 18h3c1.8 0 3.1-1.6 4.4-4m3.2-4c1.3-2.4 2.6-4 4.4-4h3m-3-3 3 3-3 3" />
        </svg>
        {english ? 'Random' : '随机'}
      </button>
    </div>
    {!compact && <div className="appearance-preview" data-theme-preview={theme} aria-hidden="true">
      <b>{t("次元召唤")}</b>
      <div className="deck-fan">
        {[0, 1, 2].map(index => <span className="card-back" key={index}>◇</span>)}
      </div>
    </div>}
    <div className="appearance-options" role="group" aria-labelledby={heading}>
      {uiThemes.map(item => <button key={item.id} type="button" className="appearance-option" data-ui-theme-option={item.id}
        aria-label={t(item.label)} title={t(item.label)} aria-pressed={!randomOnLoad && theme === item.id} aria-disabled={!item.ready || undefined}
        onClick={() => {
          if (saveUiTheme(item.id, compact)) {
            setTheme(item.id)
            setRandomOnLoad(false)
          }
        }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
          strokeLinejoin="round" aria-hidden="true" focusable="false">{icons[item.id]}</svg>
        <span>{names[item.id][english ? 1 : 0]}</span>
      </button>)}
    </div>
  </section>
}

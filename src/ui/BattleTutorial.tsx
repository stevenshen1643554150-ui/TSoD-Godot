import { t } from './language'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { GameState } from '../engine/model'
import type { Hint } from './battleHints'
import { PlayerSkinAvatar } from './PlayerSkin'
import './tutorial.css'

type Lesson = { title: string; text: string; hints?: readonly Hint[] }

export function useTutorialGuide(enabled: boolean, state: GameState, busy: boolean, waiting: boolean, hints: readonly Hint[]) {
  const [dismissed, setDismissed] = useState<GameState>()
  const visible = enabled && dismissed !== state && !busy
  let lesson: Lesson | undefined
  if (visible && !waiting && hints[0]) {
    const title = state.opening ? '我会这样处理起手' : state.pendingChoice?.mode === 'cipher' ? '我会这样处理密文'
      : state.pendingChoice ? '我会这样选择' : '如果是我，这一步会这样打'
    lesson = { title, text: hints[0].reason, hints }
  }
  return { lesson, skip: () => setDismissed(state), reset: () => setDismissed(undefined) }
}

export function StevenGuide({ lesson, skip, placement }: {
  lesson: Lesson; skip: () => void; placement: 'battle' | 'opening' | 'choice' | 'settlement'
}) {
  const bodyId = useId()
  const [collapsed, setCollapsed] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const content = useRef<HTMLDivElement>(null)
  const explanation = useRef<HTMLDivElement>(null)
  const hint = lesson.hints?.[0]
  const alternative = lesson.hints?.[1]
  const canExplain = !!(hint?.detail || alternative)
  useEffect(() => {
    const scroller = content.current
    if (!scroller) return
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || !event.deltaY || scroller.scrollHeight <= scroller.clientHeight) return
      const pixels = event.deltaMode === 1 ? event.deltaY * 12
        : event.deltaMode === 2 ? event.deltaY * scroller.clientHeight : event.deltaY
      event.preventDefault()
      scroller.scrollTop += Math.sign(pixels) * Math.min(28, Math.abs(pixels))
    }
    scroller.addEventListener('wheel', wheel, { passive: false })
    return () => scroller.removeEventListener('wheel', wheel)
  }, [])
  useLayoutEffect(() => {
    const scroller = content.current
    if (!scroller || !expanded || !explanation.current) { if (scroller) scroller.scrollTop = 0; return }
    scroller.scrollTop += explanation.current.getBoundingClientRect().top - scroller.getBoundingClientRect().top
  }, [collapsed, expanded, hint?.label, alternative?.label])
  const toggleLabel = t(collapsed ? '展开史蒂文提示' : '收起史蒂文提示')
  return <aside className="steven-guide" data-steven-placement={placement} data-collapsed={collapsed || undefined}
    data-action-ui aria-label={t("史蒂文的提示")}>
    <button type="button" className="steven-speaker" aria-controls={bodyId} aria-expanded={!collapsed}
      aria-label={toggleLabel} title={toggleLabel} onClick={() => setCollapsed(value => !value)}>
      <PlayerSkinAvatar skin="Steven" /><strong>{t("史蒂文")}</strong><span aria-hidden="true">{collapsed ? '▸' : '−'}</span>
    </button>
    <div id={bodyId} className="steven-content" ref={content} tabIndex={0} hidden={collapsed}>
      <button type="button" className="steven-bubble" onClick={skip} aria-label={t('略过提示：{hint}', { hint: t(lesson.title) })}>
        <strong>{t(lesson.title)}</strong>
        {hint && <b>{hint.label}</b>}
        <span>{t(lesson.text)}</span>
        <small>{t("点气泡略过")}</small>
      </button>
      {expanded && canExplain && <div className="steven-explanation" ref={explanation}>
        {hint?.detail && <p>{hint.detail}</p>}
        {alternative && <p><strong>{t('次选 · {move}', { move: alternative.label })}</strong>{alternative.reason} {alternative.detail}</p>}
      </div>}
    </div>
    {!collapsed && canExplain && <button type="button" className="steven-why" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      {t(expanded ? '收起理由' : '为什么？')}
    </button>}
  </aside>
}

import { useCallback, useLayoutEffect, useRef, useState } from 'react'

export function useBattleLogScroll(visible: boolean) {
  // Don't mount a whole match of portraits, card art and hover handlers.
  // Request older pages only while reading back through the log.
  const pageSize = 24
  const [limit, setLimit] = useState(pageSize)
  const mountedLimit = useRef(pageSize)
  const anchor = useRef<{ list: HTMLOListElement; row: Element; top: number } | null>(null)
  useLayoutEffect(() => {
    mountedLimit.current = limit
    const saved = anchor.current
    anchor.current = null
    if (saved && saved.row.parentElement === saved.list) {
      // Only compensate for space the browser didn't already anchor.
      saved.list.scrollTop += saved.row.getBoundingClientRect().top - saved.top
    }
  }, [limit])
  // Playback snapshots replace the history array on every cue, even when
  // the visible log is identical. Only follow changes to the rendered rows.
  const ref = useCallback((list: HTMLOListElement | null) => {
    if (!visible || !list) return
    let followLatest = true
    let previousTop = list.scrollTop
    const track = () => {
      followLatest = list.scrollHeight - list.clientHeight - list.scrollTop <= 2
      if (followLatest) setLimit(pageSize)
      else if (!anchor.current && (list.scrollTop < previousTop || list.scrollTop <= 2) &&
          list.scrollTop < list.clientHeight && list.childElementCount >= mountedLimit.current) {
        const row = list.firstElementChild!
        anchor.current = { list, row, top: row.getBoundingClientRect().top }
        setLimit(count => count + pageSize)
      }
      previousTop = list.scrollTop
    }
    const follow = () => {
      if (!followLatest) return
      if (list.querySelector('li:hover, li:focus-within')) track()
      else { list.scrollTop = list.scrollHeight; previousTop = list.scrollTop }
    }
    // The initial resize notification also positions newly mounted lists
    // after layout, before paint. Leave manual readers at their position.
    const resize = new ResizeObserver(follow)
    resize.observe(list)
    // Reading scrollHeight inside a mutation callback forces layout while
    // the board is still changing. Re-arm even when the list is fixed-size.
    const rows = new MutationObserver(() => {
      if (!followLatest) return
      resize.unobserve(list)
      resize.observe(list)
    })
    rows.observe(list, { childList: true, subtree: true, characterData: true })
    list.addEventListener('scroll', track)
    return () => {
      anchor.current = null
      list.removeEventListener('scroll', track)
      rows.disconnect()
      resize.disconnect()
    }
  }, [visible])
  return { ref, limit }
}

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { movePlazaGuest, shufflePlazaQueue, type PlazaQueueControls, type PlazaQueueEntry } from '../data/plazaQueue'
import { requestOnlinePublisher } from './OnlinePublisher'
import { PlayerSkinAvatar } from './PlayerSkin'

const sources = { draft: '开场顺序草稿', local: '本地实时', online: '联机实时' } as const
type QueueStatus = { queue?: PlazaQueueEntry[]; applied?: string }
type QueueDrag = { id: string; pointer: number; startX: number; startY: number; x: number; y: number; dx: number; dy: number; width: number }
type DragPreview = { id: string; target?: string; x: number; y: number; width: number }

export function PlazaQueuePanel({ draft, onDraft, local }: {
  draft: PlazaQueueEntry[]; onDraft: (order: string[]) => void; local?: PlazaQueueControls
}) {
  const [source, setSource] = useState<keyof typeof sources>('draft')
  const [snapshot, setSnapshot] = useState<QueueStatus>()
  const [localSnapshot, setLocalSnapshot] = useState<PlazaQueueEntry[]>()
  const [submission, setSubmission] = useState<{ id: string; time: number }>()
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const list = useRef<HTMLOListElement>(null)
  const drag = useRef<QueueDrag>(undefined)
  const [preview, setPreview] = useState<DragPreview>()
  const dragging = !!preview

  useEffect(() => {
    if (source !== 'local' || !local) return
    const refresh = () => setLocalSnapshot(local.plazaQueue())
    refresh()
    const timer = window.setInterval(refresh, 1000)
    return () => window.clearInterval(timer)
  }, [source, local])

  useEffect(() => {
    if (source !== 'online') return
    let disposed = false
    let loading = false
    async function refresh() {
      if (loading) return
      loading = true
      try {
        const next = await requestOnlinePublisher<QueueStatus>({ command: 'plaza-queue-status' })
        if (!disposed) setSnapshot(next)
      } catch (failure) {
        if (!disposed) setError(failure instanceof Error ? failure.message : '读取联机队列失败。')
      } finally { loading = false }
    }
    void refresh()
    const timer = window.setInterval(refresh, 1000)
    return () => { disposed = true; window.clearInterval(timer) }
  }, [source])

  useEffect(() => {
    if (!submission) return
    if (snapshot?.applied === submission.id) {
      setSubmission(undefined)
      setNotice('已调整联机候场顺序。')
    } else if (Date.now() - submission.time > 10_000) {
      setSubmission(undefined)
      setError('未收到联机确认。请查看当前顺序后再试。')
    }
  }, [snapshot, submission])

  const entries = source === 'draft' ? draft : source === 'local' ? localSnapshot : snapshot?.queue
  const waiting = entries?.filter(entry => entry.status === 'waiting') ?? []
  const busy = sending || !!submission

  function targetAt(x: number, y: number) {
    const hit = document.elementFromPoint(x, y)
    if (!hit || !list.current?.contains(hit)) return
    const item = hit.closest<HTMLElement>('[data-plaza-guest]')
    if (item) return item.dataset.plazaGuest
    let target: string | undefined
    let distance = Infinity
    for (const candidate of list.current.querySelectorAll<HTMLElement>('[data-plaza-guest]')) {
      const rect = candidate.getBoundingClientRect()
      const nextDistance = Math.hypot(x - (rect.left + rect.width / 2), y - (rect.top + rect.height / 2))
      if (nextDistance < distance) { target = candidate.dataset.plazaGuest; distance = nextDistance }
    }
    return target
  }

  useEffect(() => {
    if (!dragging) return
    let frame: number
    const scroll = () => {
      const current = drag.current
      if (!current) return
      const edge = 60
      const push = current.y < edge ? current.y - edge : Math.max(0, current.y - (window.innerHeight - edge))
      if (push) {
        window.scrollBy({ top: Math.sign(push) * Math.min(16, Math.abs(push) / 4), behavior: 'instant' })
        const target = targetAt(current.x, current.y)
        setPreview(value => value && value.target !== target ? { ...value, target } : value)
      }
      frame = requestAnimationFrame(scroll)
    }
    frame = requestAnimationFrame(scroll)
    return () => cancelAnimationFrame(frame)
  }, [dragging])

  async function reorder(order: string[]) {
    setError('')
    setNotice('')
    if (source === 'draft') { onDraft(order); return }
    if (source === 'local') { setLocalSnapshot(local?.setPlazaQueue(order)); setNotice('已调整本地候场顺序。'); return }
    setSending(true)
    try {
      const { id } = await requestOnlinePublisher<{ id: string }>({ command: 'plaza-queue-set', order })
      setSubmission({ id, time: Date.now() })
    } catch (failure) { setError(failure instanceof Error ? failure.message : '调整人机队列失败。') }
    finally { setSending(false) }
  }

  function move(guest: string, target: string) {
    const order = movePlazaGuest(waiting.map(entry => entry.skin), guest, target)
    if (order && !busy) void reorder(order)
  }

  function begin(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (!event.isPrimary || event.button !== 0 || busy || waiting.length < 2 || !list.current) return
    const { left, top, width } = event.currentTarget.getBoundingClientRect()
    const { pointerId, clientX: x, clientY: y } = event
    drag.current = { id, pointer: pointerId, startX: x, startY: y, x, y, dx: x - left, dy: y - top, width }
    list.current.setPointerCapture(pointerId)
  }

  function updateDrag(event: PointerEvent<HTMLOListElement>) {
    const current = drag.current
    if (current?.pointer !== event.pointerId) return
    const { clientX: x, clientY: y } = event
    if (!preview && Math.hypot(x - current.startX, y - current.startY) < 5) return
    current.x = x
    current.y = y
    setPreview({ id: current.id, x: x - current.dx, y: y - current.dy, width: current.width, target: targetAt(x, y) })
  }

  function stopDrag(pointer: number) {
    if (drag.current?.pointer !== pointer) return
    drag.current = undefined
    setPreview(undefined)
  }

  function finishDrag(event: PointerEvent<HTMLOListElement>) {
    const current = drag.current
    if (current?.pointer !== event.pointerId) return
    if (Math.hypot(event.clientX - current.startX, event.clientY - current.startY) >= 5) {
      const target = targetAt(event.clientX, event.clientY)
      if (target !== undefined) move(current.id, target)
    }
    stopDrag(event.pointerId)
  }

  function moveByKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const to = event.key === 'ArrowLeft' ? index - 1 : event.key === 'ArrowRight' ? index + 1 :
      event.key === 'Home' ? 0 : event.key === 'End' ? waiting.length - 1 : undefined
    if (to === undefined || !waiting[to]) return
    event.preventDefault()
    move(waiting[index].skin, waiting[to].skin)
  }

  const lifted = preview && waiting.find(entry => entry.skin === preview.id)
  useEffect(() => {
    if (dragging && !lifted && drag.current) stopDrag(drag.current.pointer)
  }, [dragging, lifted])

  return <section className="plaza-queue-editor" aria-label="广场人机队列">
    <div className="panel-heading"><h3>广场人机队列{entries && <small> · {waiting.length} 位候场</small>}</h3>
      <button type="button" className="lobby-button" onClick={() => {
        const order = waiting.map(entry => entry.skin)
        const shuffled = shufflePlazaQueue(order)
        if (shuffled.every((id, index) => id === order[index])) shuffled.push(shuffled.shift()!)
        void reorder(shuffled)
      }} disabled={busy || waiting.length < 2}>打乱候场队列</button>
    </div>
    <div className="online-actions" aria-label="队列来源">
      {Object.entries(sources).map(([id, label]) => <button type="button" key={id} className="lobby-button quiet"
        aria-pressed={source === id} disabled={busy} onClick={() => {
          if (drag.current) stopDrag(drag.current.pointer)
          setSource(id as keyof typeof sources); setError(''); setNotice('')
        }}>{label}</button>)}
    </div>
    <p className="page-note">{source === 'draft' ? '此顺序在启动本地广场或发布联机版时使用，点击「保存广场布局」保存。'
      : '这里显示候场人机，调整会立即生效。'}</p>
    {!entries ? <p>{source === 'local' ? '进入一次本地广场后可查看实时队列。' : '等待运行中的联机服上报队列。'}</p> : <>
      {!waiting.length && <p>暂无候场人机。</p>}
      {!!waiting.length && <><p className="page-note">拖动头像到想放的位置。也可聚焦头像后用左右方向键移动。</p>
        <ol ref={list} className="plaza-queue-list" onPointerMove={updateDrag} onPointerUp={finishDrag}
          onPointerCancel={event => stopDrag(event.pointerId)} onLostPointerCapture={event => stopDrag(event.pointerId)}>
          {waiting.map((entry, index) => <li key={entry.skin} data-plaza-guest={entry.skin}
            data-queue-lifted={lifted?.skin === entry.skin || undefined}
            data-queue-target={!!lifted && preview?.target === entry.skin && lifted.skin !== entry.skin || undefined}>
            <button type="button" className="plaza-queue-avatar" disabled={busy} title={entry.name}
              aria-label={`第 ${index + 1} 位 ${entry.name}`}
              onPointerDown={event => begin(event, entry.skin)} onKeyDown={event => moveByKey(event, index)}>
              <PlayerSkinAvatar skin={entry.skin} /><span className="plaza-queue-position" aria-hidden="true">{index + 1}</span>
              <strong>{entry.name}</strong>
            </button>
          </li>)}
        </ol>
      </>}
    </>}
    {preview && lifted && createPortal(<div className="plaza-queue-drag-avatar" aria-hidden="true"
      style={{ left: preview.x, top: preview.y, width: preview.width }}><PlayerSkinAvatar skin={lifted.skin} /></div>, document.body)}
    {busy && <p role="status">正在同步队列…</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="profile-error">{error}</p>}
  </section>
}

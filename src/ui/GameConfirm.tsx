import { t } from "./language"
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

type Confirmation = { title: string; description?: string; confirmLabel: string; cancelLabel?: string }
type Request = Confirmation & { resolve: (accepted: boolean) => void }
const ConfirmContext = createContext<{ confirm: (options: Confirmation) => Promise<boolean>; confirming: boolean } | null>(null)

export function useGameConfirm() {
  const context = useContext(ConfirmContext)
  if (!context) throw new Error('GameConfirmProvider is required.')
  return context
}

export function GameConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<Request>()
  const pending = useRef<Request>(undefined)
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const description = useId()

  function confirm(options: Confirmation) {
    if (pending.current) return Promise.resolve(false)
    return new Promise<boolean>(resolve => {
      const next = { ...options, resolve }
      pending.current = next
      setRequest(next)
    })
  }

  function finish(accepted: boolean) {
    const current = pending.current
    if (!current) return
    pending.current = undefined
    dialog.current?.close()
    setRequest(undefined)
    current.resolve(accepted)
  }

  useLayoutEffect(() => {
    if (!request) return
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [request])

  return <ConfirmContext.Provider value={{ confirm, confirming: !!request }}>
    {children}
    {request && <dialog ref={dialog} className="lobby-panel game-confirm" role="alertdialog"
      aria-labelledby={title} aria-describedby={request.description ? description : undefined}
      onCancel={event => { event.preventDefault(); finish(false) }}>
      <h2 id={title}>{t(request.title)}</h2>
      {request.description && <p id={description}>{t(request.description)}</p>}
      <div className="game-confirm-actions">
        <button type="button" className="lobby-button quiet" data-click-sound="back" autoFocus onClick={() => finish(false)}>{t(request.cancelLabel ?? '取消')}</button>
        <button type="button" className="lobby-button game-confirm-accept" data-click-sound="confirm" onClick={() => finish(true)}>
          {t(request.confirmLabel)}
        </button>
      </div>
    </dialog>}
  </ConfirmContext.Provider>
}

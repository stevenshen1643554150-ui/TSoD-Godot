import { t } from "./language"
import { useEffect, useRef, useState } from 'react'
import { decodeDeck, recoverDeckDraft, type ImportedDeck } from '../data/deckCode'

export function DeckCodeDialog({ code, onClose, onImport }: {
  code?: string; onClose: () => void; onImport: (deck: ImportedDeck, invalid?: true) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const [draftCode, setDraftCode] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const exporting = code !== undefined

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    field.current?.focus()
    if (exporting) field.current?.select()
    return () => element.close()
  }, [exporting])

  async function copy() {
    try {
      await navigator.clipboard.writeText(code!)
      setNotice('套牌码已复制。')
    } catch {
      field.current?.focus()
      field.current?.select()
      setNotice('已选中套牌码，请按 Ctrl+C 复制。')
    }
  }

  function importDeck() {
    try {
      onImport(decodeDeck(draftCode))
    } catch (error) {
      setError('组牌码有误。' + (error instanceof Error ? error.message : ''))
    }
  }

  return <dialog ref={dialog} className="lobby-panel deck-code-dialog" aria-labelledby="deck-code-title"
    onCancel={event => { event.preventDefault(); onClose() }}>
    <div className="panel-heading">
      <h2 id="deck-code-title">{exporting ? t('导出套牌') : t('导入套牌')}</h2>
      <button className="lobby-button quiet" type="button" onClick={onClose}>{t("关闭")}</button>
    </div>
    <label htmlFor="deck-code">{t("套牌码")}</label>
    <textarea id="deck-code" ref={field} rows={3} spellCheck={false} autoCapitalize="off"
      readOnly={exporting} value={code ?? draftCode} onChange={event => {
        setDraftCode(event.target.value)
        setError('')
      }} />
    <p className="page-note">{t("前 46 位每两位对应一张牌，前三张随从按左、中、右排列。请保留大小写和末尾的套牌名称信息。旧版套牌码仍可导入。")}</p>
    {error && <><p role="alert">{error}</p>
      <button className="lobby-button quiet" type="button" onClick={() => onImport(recoverDeckDraft(draftCode), true)}>{t("继续构筑为草稿")}</button>
    </> }
    {notice && <p role="status">{notice}</p>}
    {exporting
      ? <button className="lobby-button accent" type="button" onClick={copy}>{t("复制套牌码")}</button>
      : <button className="lobby-button accent" type="button" disabled={!draftCode.trim()} onClick={importDeck}>{t("导入为新套牌")}</button>}
  </dialog>
}

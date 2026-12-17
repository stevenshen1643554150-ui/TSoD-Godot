import { t } from "./language"
import { useEffect, useId, useRef, useState } from 'react'
import type { Catalog } from '../engine/model'
import { CharacterAttackBadges, CharacterKeywordAuras, CharacterKeywordLayers } from './CharacterKeywordLayers'
import { characterKeywordList, type CharacterKeywordId } from './keywords'
import { UnitArt, illustratedUnits } from './unitArt'
import { displayCardName } from './cardLanguage'
import { displayKeyword } from './KeywordReference'
import './keyword-layer-preview.css'

const previewLayers = characterKeywordList
const allIds = previewLayers.map(layer => layer.id)

export function KeywordLayerPreview({ catalog }: { catalog: Catalog }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<CharacterKeywordId[]>(['taunt'])
  const [frenzyReady, setFrenzyReady] = useState(true)
  const [aimingCard, setAimingCard] = useState(true)
  const choices = illustratedUnits.filter(id => catalog.units[id])
  const [art, setArt] = useState(choices[0] ?? '')
  const unit = catalog.units[art]
  const keywords = characterKeywordList.filter(keyword => selected.includes(keyword.id))
  const layerCount = selected.filter(id => id !== 'frenzy' || frenzyReady).length
  const dormant = selected.includes('sleep')
  const showFrenzyOption = selected.includes('frenzy')
  const showAimingOption = selected.includes('cardImmune')

  useEffect(() => {
    const element = dialog.current
    if (!open || !element) return
    element.showModal()
    return () => element.close()
  }, [open])

  return <section className="lobby-panel settings-panel keyword-preview-entry">
    <h2>{t("随从关键词图层")}</h2>
    <button type="button" className="lobby-button" onClick={() => setOpen(true)}>{t("打开关键词图层预览")}</button>
    {open && <dialog ref={dialog} className="lobby-panel keyword-preview-dialog" aria-labelledby={title}
      onCancel={event => { event.preventDefault(); setOpen(false) }}>
      <header className="panel-heading">
        <h2 id={title}>{t("随从关键词图层预览")}</h2>
        <button type="button" className="lobby-button quiet" onClick={() => setOpen(false)}>{t("关闭")}</button>
      </header>
      <div className="keyword-preview-layout">
        <div className="keyword-preview-stage">
          <label>{t("卡绘")}<select value={art} onChange={event => setArt(event.target.value)}>
            {choices.map(id => <option key={id} value={id}>{displayCardName(catalog.units[id].name, id)}</option>)}
          </select></label>
          <div className="unit-card card-surface keyword-preview-card" data-card-tone={unit?.appearance}
            data-unit-status={dormant ? 'DORMANT' : 'ALIVE'} aria-label={unit ? displayCardName(unit.name, art) : t('随从')}>
            <CharacterKeywordAuras keywords={keywords} aimingCard={aimingCard} />
            <CharacterAttackBadges keywords={keywords} />
            <div className="portrait card-art" aria-hidden="true">
              <UnitArt unitId={art} surface="board" fallback={<span className="sigil">◇</span>} />
              <CharacterKeywordLayers keywords={keywords} frenzyReady={frenzyReady} />
              {dormant && <span className="unit-sleep-count">3</span>}
            </div>
          </div>
          <span role="status">{t('{visible} / {total} 个图层', { visible: layerCount, total: allIds.length })}</span>
        </div>
        <div className="keyword-preview-controls">
          <div className="keyword-preview-actions">
            <button type="button" className="lobby-button" onClick={() => setSelected(allIds)}>{t("全选")}</button>
            <button type="button" className="lobby-button quiet" onClick={() => setSelected([])}>{t("清空")}</button>
          </div>
          <div className="keyword-preview-list" aria-label={t("选择要查看的关键词")}>
            {previewLayers.map(keyword => {
              const label = displayKeyword(keyword)
              return <button key={keyword.id} className="lobby-button quiet" type="button"
                aria-pressed={selected.includes(keyword.id)} title={label.meaning}
                onClick={() => setSelected(ids => ids.includes(keyword.id) ? ids.filter(id => id !== keyword.id) : [...ids, keyword.id])}>
                {label.name}
              </button>
            })}
          </div>
          <label className="keyword-preview-toggle" data-inactive={!showFrenzyOption || undefined}>
            <input type="checkbox" disabled={!showFrenzyOption} checked={frenzyReady} onChange={event => setFrenzyReady(event.target.checked)} />
            {t("模拟已攻击一次且可再次攻击")}
          </label>
          <label className="keyword-preview-toggle" data-inactive={!showAimingOption || undefined}>
            <input type="checkbox" disabled={!showAimingOption} checked={aimingCard} onChange={event => setAimingCard(event.target.checked)} />
            {t("模拟用牌寻找目标")}
          </label>
          <p className="page-note">{t("伤害免疫和禁抽目前会显示在牌手头像上。")}</p>
        </div>
      </div>
    </dialog>}
  </section>
}

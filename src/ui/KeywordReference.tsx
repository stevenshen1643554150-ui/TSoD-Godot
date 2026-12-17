import { t } from "./language"
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { glossary, keywordsInText, phantomKeyword, type Keyword } from './keywords'
import { currentLanguage } from './language'
import { displayCardDescription } from './cardLanguage'
import { keywordEnglish } from './translations/keywordEnglish'

export function displayKeyword(keyword: Keyword): Keyword {
  if (currentLanguage() !== 'en') return keyword
  const [key, ...suffix] = keyword.name.split(' ')
  const localized = Object.hasOwn(keywordEnglish, key) ? keywordEnglish[key] : undefined
  if (!localized) return keyword
  return { name: [localized[0], ...suffix].join(' '), meaning: t(keyword.meaning) === keyword.meaning ? localized[1] : t(keyword.meaning) }
}

export function PhantomText({ text, localized = false }: { text: string; localized?: boolean }) {
  const phantom = displayKeyword(phantomKeyword).name
  return (localized ? text : displayCardDescription(text)).split('\n').map((line, lineIndex) => <Fragment key={lineIndex}>
    {lineIndex > 0 && <br />}
    {line.split(phantom).map((part, index) => <span key={index}>
      {index > 0 && <mark className="card-keyword">{phantom}</mark>}{part}
    </span>)}
  </Fragment>)
}

export function CardDescription({ text, className }: { text: string; className?: string }) {
  return <>
    <p className={className}><PhantomText text={text} /></p>
    <KeywordDefinitions keywords={keywordsInText(text)} />
  </>
}

export function KeywordDefinitions({ keywords }: { keywords: readonly Keyword[] }) {
  if (!keywords.length) return null
  return <dl className="preview-keywords" aria-label={t("关键词释义")}>
    {keywords.map(keyword => {
      const { name, meaning } = displayKeyword(keyword)
      return <div key={keyword.name}><dt>{name}</dt><dd>{meaning}</dd></div>
    })}
  </dl>
}

function KeywordDialog({ keyword, close }: { keyword?: Keyword; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return createPortal(<dialog ref={dialog} className="lobby-panel keyword-dialog" aria-labelledby={title} data-action-ui
    onCancel={event => { event.preventDefault(); close() }}
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <section>
      <header className="panel-heading">
        <h2 id={title}>{keyword ? displayKeyword(keyword).name : t('关键词说明')}</h2>
        <button type="button" className="lobby-button quiet" aria-label={t("关闭关键词说明")} autoFocus onClick={close}>×</button>
      </header>
      {keyword ? <p>{displayKeyword(keyword).meaning}</p> : <KeywordDefinitions keywords={glossary} />}
    </section>
  </dialog>, document.body)
}

export function KeywordReference({ keyword, className = 'lobby-button quiet', compact = false, icon }: {
  keyword?: Keyword; className?: string; compact?: boolean; icon?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const label = keyword ? displayKeyword(keyword).name : t('关键词')
  return <>
    <button type="button" className={className} aria-haspopup="dialog" data-action-ui
      aria-label={compact ? label : undefined} title={compact ? label : undefined} onClick={() => setOpen(true)}>
      {icon}
      {compact ? <><span className="team-toolbar-label">{label}</span><span className="team-toolbar-compact" aria-hidden="true">?</span></> : label}
    </button>
    {open && <KeywordDialog keyword={keyword} close={() => setOpen(false)} />}
  </>
}

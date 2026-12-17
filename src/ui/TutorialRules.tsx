import { useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ruleLessons, runRuleTrial, type RuleLessonId } from '../data/tutorialRules'
import { KeywordDefinitions } from './KeywordReference'
import { characterKeywordList } from './keywords'
import { t } from './language'

export function TutorialRules({ completed, onComplete, onClose, onKeywords }: {
  completed: readonly RuleLessonId[]
  onComplete: (lesson: RuleLessonId) => void
  onClose: () => void
  onKeywords: () => void
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(() => Math.max(0, ruleLessons.findIndex(lesson => !completed.includes(lesson.id))))
  const [answers, setAnswers] = useState<Partial<Record<RuleLessonId, number>>>({})
  const [trial, setTrial] = useState<ReturnType<typeof runRuleTrial>>()
  const lesson = ruleLessons[index]
  const answer = answers[lesson.id]

  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  function chooseLesson(next: number) {
    setIndex(next)
    setTrial(undefined)
    scroll.current?.scrollTo(0, 0)
  }

  return createPortal(<dialog ref={dialog} className="lobby-panel tutorial-rules" aria-labelledby={titleId}
    data-action-ui onCancel={event => { event.preventDefault(); onClose() }}>
    <header className="tutorial-rules-header">
      <div>
        <h2 id={titleId}>{t('规则练习')}</h2>
        <span>{t('已完成 {count} / {total} 课', { count: completed.length, total: ruleLessons.length })}</span>
      </div>
      <button type="button" className="lobby-button quiet" onClick={onClose}>{t('返回练习对局')}</button>
    </header>
    <div className="tutorial-rules-body">
      <nav className="tutorial-rules-lessons" aria-label={t('教学目录')}>
        {ruleLessons.map((item, position) => <button key={item.id} type="button"
          className="lobby-button quiet" aria-current={position === index ? 'step' : undefined}
          onClick={() => chooseLesson(position)}>
          <span aria-hidden="true">{completed.includes(item.id) ? '✓' : position + 1}</span> {t(item.title)}
          {completed.includes(item.id) && <span className="sr-only"> {t('已完成')}</span>}
        </button>)}
      </nav>
      <div ref={scroll} className="tutorial-rules-content" key={lesson.id}>
        <h3>{t(lesson.title)}</h3>
        <p>{t(lesson.overview)}</p>
        {lesson.id === 'keywords' && <>
          <button type="button" className="lobby-button quiet" onClick={onKeywords}>{t('打开右上角关键词表')}</button>
          <KeywordDefinitions keywords={characterKeywordList} />
        </>}
        {lesson.id !== 'keywords' && <div className="tutorial-rules-trial">
          {lesson.id === 'cipher' ? <>
            <button type="button" className="lobby-button quiet" onClick={() => setTrial(runRuleTrial('cipher'))}>{t('演示发动')}</button>
            <button type="button" className="lobby-button quiet" onClick={() => setTrial(runRuleTrial('cipher', false))}>{t('演示放弃')}</button>
          </> : <button type="button" className="lobby-button quiet"
            onClick={() => setTrial(runRuleTrial(lesson.id))}>{t('演示结算')}</button>}
          {trial && <output aria-live="polite">{t(trial.key, trial.values)}</output>}
        </div>}
        <fieldset className="tutorial-rules-question">
          <legend>{t(lesson.question)}</legend>
          {lesson.options.map((option, position) => <button key={option} type="button"
            className="lobby-button quiet" aria-pressed={answer === position} onClick={() => {
              setAnswers(previous => ({ ...previous, [lesson.id]: position }))
              if (position === lesson.correct) onComplete(lesson.id)
            }}>{t(option)}</button>)}
          {answer !== undefined && <p role="status" data-correct={answer === lesson.correct || undefined}>
            {answer === lesson.correct ? t(lesson.explanation) : t('再看看本课的规则，试一次。')}
          </p>}
        </fieldset>
      </div>
    </div>
    <footer className="tutorial-rules-footer">
      <button type="button" className="lobby-button quiet" disabled={index === 0} onClick={() => chooseLesson(index - 1)}>{t('上一课')}</button>
      {index + 1 < ruleLessons.length
        ? <button type="button" className="lobby-button accent" onClick={() => chooseLesson(index + 1)}>{t('下一课')}</button>
        : <button type="button" className="lobby-button accent" onClick={onClose}>{t('返回练习对局')}</button>}
    </footer>
  </dialog>, document.body)
}

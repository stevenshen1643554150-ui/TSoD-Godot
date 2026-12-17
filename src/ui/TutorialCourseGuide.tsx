import type { tutorialCourseStep } from '../data/tutorialCourse'
import { t } from './language'
import { PlayerSkinAvatar } from './PlayerSkin'
import { defaultPlayerSkin } from '../data/playerSkins'

export function TutorialCourseGuide({ step, advance, previous }: {
  step: NonNullable<ReturnType<typeof tutorialCourseStep>>
  advance?: () => void
  previous?: () => void
}) {
  return <aside className="tutorial-lesson tutorial-course-guide" data-placement="battle" data-action-ui aria-label={t('新手教学')}>
    <header className="tutorial-lesson-header">
      <PlayerSkinAvatar skin={defaultPlayerSkin} />
      <strong>{t(step.lesson)}</strong>
      <span className="tutorial-lesson-count">{step.index + 1}/{step.total}</span>
    </header>
    <div className="tutorial-lesson-body tutorial-lesson-message" aria-live="polite">
      <strong>{t(step.title)}</strong>
      <p>{t(step.text)}</p>
    </div>
    {(previous || advance) && <div className="tutorial-course-controls">
      {previous && <button className="lobby-button quiet" type="button" onClick={previous}>{t('上一步')}</button>}
      {advance && <button className="lobby-button quiet tutorial-course-continue" type="button" onClick={advance}>{t('继续')}</button>}
    </div>}
  </aside>
}

import { useId, useState, type ReactNode } from 'react'
import { tutorialMilestones, type TutorialMilestone } from '../data/tutorial'
import { legalActions } from '../engine/game'
import type { Action, Catalog, GameState } from '../engine/model'
import { describeHint } from './battleHints'
import { t } from './language'
import { PlayerSkinAvatar } from './PlayerSkin'

const steps: Record<TutorialMilestone, { title: string; instruction: string }> = {
  opening: {
    title: '选起手牌',
    instruction: '从三组里选一组开始。每组都可以替换一次，试着留一张你想先用的牌。',
  },
  enter: {
    title: '让随从入场',
    instruction: '点己方一张待入场的随从，选「入场」。刚入场的随从本回合不能普通攻击。',
  },
  play: {
    title: '使用手牌',
    instruction: '先点一张手牌。有目标就点目标，没有目标就再点一次。也可以把牌拖到战场。',
  },
  pass: {
    title: '交出回合',
    instruction: '点「结束回合」让对方行动。下次轮到你时，你会补充能量和抽牌。',
  },
  attack: {
    title: '发起攻击',
    instruction: '点一名可行动的随从，选「攻击」。通常先打对位随从，空路才会打到敌方牌手。',
  },
}

type Lesson = { title: string; instruction: string; action?: Action; step?: TutorialMilestone }
type GuideOptions = {
  state: GameState
  catalog: Catalog
  completed: readonly TutorialMilestone[]
  available: boolean
  preferred?: Action
}

export function getTutorialLesson({ state, catalog, completed, available, preferred }: GuideOptions): Lesson {
  if (state.phase === 'ended') return {
    title: state.winner === 'p1' ? '赢下练习对局' : '练习对局结束',
    instruction: '回到关卡列表可以重玩这一关，试试不同的开局。',
  }
  if (state.opening) {
    if (completed.includes('opening')) return { title: '等待对手选牌', instruction: '你的起手牌已确认。双方都选完就开战。' }
    return { ...steps.opening, step: 'opening' }
  }
  if (state.pendingChoice?.owner === 'p1') {
    return state.pendingChoice.mode === 'cipher'
      ? { title: '回应密文', instruction: '满足条件的密文会在这里出现。点卡牌发动，也可以先保留它。' }
      : { title: '处理当前选择', instruction: '先看选项上的卡绘和说明，选完之后继续结算。' }
  }
  if (state.active !== 'p1') return {
    title: '观察对手',
    instruction: '看对手让哪些随从入场。记一下还有哪条路空着，轮到你时就知道该从哪里进攻。',
  }

  const next = tutorialMilestones.find(step => !completed.includes(step))
  if (!next) return { title: '开始自由实战', instruction: '继续这场对局，先让对手的生命归零就能赢。' }
  if (!available) return { ...steps[next], step: next }
  const actions = legalActions(state, catalog)
  const actionFor = { opening: 'KEEP_OPENING', enter: 'ENTER', play: 'PLAY_CARD', pass: 'END_TURN', attack: 'ATTACK' } as const
  // Teach what the player can do now. A spent action or a summoning delay should never stall the guide.
  for (const step of tutorialMilestones) {
    if (completed.includes(step)) continue
    const type = actionFor[step]
    const candidates = actions.filter(action => action.type === type)
    if (!candidates.length) continue
    const action = candidates.find(candidate => JSON.stringify(candidate) === JSON.stringify(preferred)) ??
      candidates.find(candidate => candidate.type === 'PLAY_CARD' && !candidate.targetId) ?? candidates[0]
    if (action.type === 'PLAY_CARD') {
      const card = state.players.p1.hand.find(item => item.id === action.cardId)
      const type = card && catalog.cards[card.definitionId].type
      if (type === 'image') return { ...steps[step], step, action,
        instruction: '这张牌会作为影像留在桌上。再点一次手牌即可使用，然后在影像区查看效果和耐久。' }
      if (type === 'cipher') return { ...steps[step], step, action,
        instruction: '这张牌会设为密文。再点一次手牌即可设置，条件满足时，再决定是否发动。' }
    }
    return { ...steps[step], step, action }
  }
  const replacement = actions.find(action => action.type === 'ENTER')
  if (next === 'attack' && replacement && state.players.p1.units.every(unit => unit.status !== 'ALIVE')) {
    return { ...steps.enter, step: next, action: replacement }
  }
  return {
    title: '准备下一回合',
    instruction: '还练不了剩下的操作时，可以先交出回合。也可以先用本回合剩余的行动。',
    action: actions.find(action => action.type === 'END_TURN'),
  }
}

export function TutorialLesson({ lesson, catalog, state, completed, placement, collapsed, onToggle, rulesEntry }: {
  lesson: Lesson
  catalog: Catalog
  state: GameState
  completed: readonly TutorialMilestone[]
  placement: 'opening' | 'battle' | 'choice' | 'settlement'
  collapsed: boolean
  onToggle: () => void
  rulesEntry?: ReactNode
}) {
  const bodyId = useId()
  const [stepsOpen, setStepsOpen] = useState(false)
  return <aside className="tutorial-lesson" data-placement={placement} data-collapsed={collapsed || undefined}
    data-action-ui aria-label={t('新手教学')}>
    <button className="tutorial-lesson-header" type="button" onClick={onToggle} aria-expanded={!collapsed} aria-controls={bodyId}>
      <PlayerSkinAvatar skin="Steven" />
      <strong>{t('史蒂文')}</strong>
      <span className="tutorial-lesson-meter" aria-label={t('已完成 {count} / {total} 步', { count: completed.length, total: tutorialMilestones.length })}>
        {tutorialMilestones.map(step => <i key={step} data-done={completed.includes(step) || undefined} aria-hidden="true" />)}
      </span>
      <span className="tutorial-lesson-count" aria-hidden="true">{completed.length}/{tutorialMilestones.length}</span>
      <span aria-hidden="true">{collapsed ? '▸' : '▾'}</span>
    </button>
    <div className="tutorial-lesson-body" id={bodyId} hidden={collapsed}>
      <div className="tutorial-lesson-message" aria-live="polite">
        <strong>{t(lesson.title)}</strong>
        <p>{t(lesson.instruction)}</p>
        {lesson.action && <span className="tutorial-lesson-action">{describeHint(lesson.action, state, 'p1', catalog)}</span>}
      </div>
      {rulesEntry}
      {placement !== 'opening' && placement !== 'choice' && <button className="tutorial-lesson-list-toggle" type="button"
        aria-expanded={stepsOpen} onClick={() => setStepsOpen(value => !value)}>
        {t(stepsOpen ? '收起练习步骤' : '查看练习步骤')}
      </button>}
      {stepsOpen && (placement === 'battle' || placement === 'settlement') && <ol className="tutorial-lesson-list">
        {tutorialMilestones.map(step => <li key={step} data-done={completed.includes(step) || undefined}
          aria-current={lesson.step === step ? 'step' : undefined}>
          <span aria-hidden="true">{completed.includes(step) ? '✓' : '○'}</span>
          {t(steps[step].title)}
          {completed.includes(step) && <span className="sr-only"> {t('已完成')}</span>}
        </li>)}
      </ol>}
    </div>
  </aside>
}

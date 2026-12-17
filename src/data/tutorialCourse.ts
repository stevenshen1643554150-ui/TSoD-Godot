import { createOpeningMatch } from '../engine/game'
import { lanes, type Action, type Card, type GameState, type Unit } from '../engine/model'
import type { DuelPlayerId } from '../engine/events'
import { createState, createUnit } from '../engine/setup'
import { battleCatalog } from './collection'
import { defaultExampleDecks } from './exampleDecks'
import type { ChallengeMapView } from './challenges'
import { completedTutorial } from './tutorial'
import type { ChallengeReward } from './challengeRewards'

export const tutorialStages = [1, 2, 3, 4, 5, 6, 7, 8] as const
export type TutorialStage = typeof tutorialStages[number]
type GuidedStage = 1 | 2 | 3 | 4
export const isGuidedTutorial = (stage: TutorialStage | undefined): stage is GuidedStage =>
  stage !== undefined && stage < 5
export const tutorialFirstClearGold = 50_000
export const tutorialAchievementId = 'tutorial-complete'
export const isTutorialStage = (value: unknown): value is TutorialStage => tutorialStages.some(stage => stage === value)
export const readTutorialStage = (value: unknown) => isTutorialStage(value) ? value : 0
export const nextTutorialStage = (cleared: unknown) => tutorialStages.find(stage => stage > readTutorialStage(cleared))

export const tutorialCourseDecks = {
  p1: defaultExampleDecks.find(deck => deck.id === 'example-demon-king')!,
  p2: defaultExampleDecks.find(deck => deck.id === 'example-after-disaster')!,
}

const advancedLessons = {
  6: { title: '骰落星河', deckId: 'example-loaded-dice', skin: '千翔', pack: 'classic', claimLevel: 'chapter-1-1-open' },
  7: { title: '火书焚天', deckId: 'example-explosion-magic', skin: 'William', pack: 'yuepunk', claimLevel: 'chapter-1-2-puzzle' },
  8: { title: '一线穿云', deckId: 'example-precision-strike', skin: '千夏', pack: 'knights', claimLevel: 'chapter-7-3-puzzle' },
} as const

const advancedLesson = (stage: TutorialStage) => stage > 5 ? advancedLessons[stage as keyof typeof advancedLessons] : undefined
export function tutorialOpponent(stage: TutorialStage, defaultSkin: string) {
  const lesson = advancedLesson(stage)
  const deck = lesson && defaultExampleDecks.find(item => item.id === lesson.deckId)
  return deck && lesson ? { deck, skin: lesson.skin } : { deck: tutorialCourseDecks.p2, skin: defaultSkin }
}

export function tutorialStageReward(stage: TutorialStage): ChallengeReward | undefined {
  if (stage === 5) return { type: 'coins', amount: tutorialFirstClearGold }
  const lesson = advancedLesson(stage)
  if (lesson) return { type: 'bundle', rewards: [
    { type: 'coins', amount: 500 }, { type: 'pack', id: lesson.pack, claimLevel: lesson.claimLevel },
  ] }
}

const basicLessons = [
  { title: '看懂战场', description: '认识战场上的数字，从空路攻击并击败残血牌手。' },
  { title: '操作随从', description: '练习入场、换位、主动技能和普通攻击。' },
  { title: '手牌与费用', description: '辨认四类游戏牌，学会在行动负担提高时安排能量。' },
  { title: '关键词与牌堆', description: '认识玄惑、坚韧和魔免，观察抽牌失败如何决定胜负。' },
  { title: '自由对局', description: '魔王降世对阵劫后余生。从起手牌开始，按自己的方式打完一局。' },
] as const

const lessons = [...basicLessons, ...Object.values(advancedLessons).map(({ title, deckId }) => ({
  title, description: '使用「魔王降世」，击败使用「' + defaultExampleDecks.find(deck => deck.id === deckId)!.name + '」的对手。',
}))]

export function tutorialMap(cleared: unknown, opponentSkin: string): ChallengeMapView {
  const completed = readTutorialStage(cleared)
  return {
    pages: [{ id: 'tutorial', title: '新手教学' }],
    levels: tutorialStages.map((stage, index) => ({
      ...lessons[index], kind: 'fixed', pageId: 'tutorial', id: String(stage), number: stage,
      position: { x: 14 + index * 72 / (tutorialStages.length - 1), y: index % 2 ? 63 : 37 },
      opponentSkin: tutorialOpponent(stage, opponentSkin).skin,
      cleared: stage <= completed, locked: stage > completed + 1, blocked: false,
      ...(stage >= 5 && { reward: tutorialStageReward(stage) }),
      ...(index > 0 && { prerequisiteId: String(index), prerequisiteTitle: lessons[index - 1].title }),
    })),
  }
}

type Focus = 'life' | 'lanes' | 'piles' | 'turn' | 'hand' | 'resources' | 'keywords'
type CourseStep = { title: string; text: string; focus?: Focus; action?: Action }
const left = 'p1-unit-0', middle = 'p1-unit-1', right = 'p1-unit-2'
const enemyLeft = 'p2-unit-0'
const drone = 'tutorial-drone', booster = 'tutorial-booster', draw = 'tutorial-draw'

const steps: Record<GuidedStage, readonly CourseStep[]> = {
  1: [
    { title: '牌手生命', text: '上方是对手，下方是你。血条旁的数字是当前生命和生命上限。对手只剩 4 点生命。', focus: 'life' },
    { title: '三条路', text: '场上有左、中、右三条路。随从牌下方的两个数字是攻击力和生命值。普通攻击一般先打对位随从，空路可以直击牌手。', focus: 'lanes' },
    { title: '手牌和牌堆', text: '下方是你的手牌。牌堆旁的数字是剩余张数，点弃牌堆可以查看已经弃置的牌。', focus: 'piles' },
    { title: '回合和能量', text: '上方显示第几轮、由谁行动。血条附近显示剩余能量。现在是你的回合。', focus: 'turn' },
    { title: '从空路攻击', text: '点击己方左路随从，再点「攻击」。左路没有敌方随从，这一击会直接打到对方牌手。', action: { type: 'ATTACK', unitId: left } },
  ],
  2: [
    { title: '入场', text: '点己方左路尚未入场的随从，选择「入场」。入场会把随从带到战场上，刚入场的随从这一回合不能普通攻击。', action: { type: 'ENTER', unitId: left, lane: 'left' } },
    { title: '换位', text: '点己方右路随从，选择「换位」。它会与己方中路的亨利交换位置，从有阻挡的右路换到空着的中路。', action: { type: 'SWAP', lane: 'right' } },
    { title: '主动技能', text: '点换到右路的亨利，选择「技能」，看看己方「医疗后援」的耐久如何变化。', action: { type: 'ACTIVE_SKILL', unitId: middle } },
    { title: '从中路收尾', text: '用刚换到中路的随从攻击，击败残血的对方牌手。', action: { type: 'ATTACK', unitId: right } },
  ],
  3: [
    { title: '四类手牌', text: '点开手牌查看类别。音轨使用后结算，影像留在影像位，密文布下后等条件触发，插件装备在随从身上。普通对局手牌最多 7 张。', focus: 'hand' },
    { title: '第一次出牌', text: '对己方左路使用「军用强心剂」，增加它的攻击和生命。现在出牌消耗 1 点能量。', action: { type: 'PLAY_CARD', cardId: booster, targetId: left } },
    { title: '出牌负担', text: '看看能量附近的图标。下一次出牌需要 2 点能量。对敌方左路使用「军用无人机」，清开直击牌手的路。', action: { type: 'PLAY_CARD', cardId: drone, targetId: enemyLeft } },
    { title: '四种行动各算各的', text: '现在出牌要 4 点能量。攻击、换位和入场都有各自的负担，主动技能按技能费用支付。通常同类行动越做越贵，下次自己的回合开始时重置。', focus: 'resources' },
    { title: '把最后一点能量留给攻击', text: '本回合还没攻击过，首次攻击只需 1 点。让左路随从攻击，结束战斗。', action: { type: 'ATTACK', unitId: left } },
  ],
  4: [
    { title: '玄惑与坚韧', text: '让己方中路随从普通攻击。左路带玄惑的敌人会吸引这次攻击，它的坚韧会抵挡一次致死伤害，留下 1 点生命。', action: { type: 'ATTACK', unitId: middle } },
    { title: '魔免与关键词入口', text: '选中「军用无人机」时，注意带魔免的敌方右路不会成为合法目标。遇到陌生图标，可以点右上角的「关键词」查阅。', focus: 'keywords' },
    { title: '选择合法目标', text: '对敌方左路使用「军用无人机」。它的坚韧已用掉，现在可以击倒它。', action: { type: 'PLAY_CARD', cardId: drone, targetId: enemyLeft } },
    { title: '抽走最后一张牌', text: '对方牌堆还剩 1 张牌。使用「通敌」，令双方各抽一张，然后观察对方的生命。', action: { type: 'PLAY_CARD', cardId: draw } },
    { title: '抽不到牌才会落败', text: '对方牌堆已空，牌手仍然存活。点「结束回合」，对方回合开始时需要抽牌，抽不到就会落败。', focus: 'piles', action: { type: 'END_TURN' } },
  ],
}

const card = (id: string, definitionId: string): Card => ({ id, definitionId })

export function createTutorialStage(stage: TutorialStage, simultaneous = false) {
  if (!isGuidedTutorial(stage)) return createOpeningMatch(battleCatalog, {
    p1: tutorialCourseDecks.p1, p2: tutorialOpponent(stage, 'Daniel').deck,
  }, 234, { simultaneous, groupedOpening: true })
  const state = createState(battleCatalog, tutorialCourseDecks, 234)
  state.phase = 'action'
  state.round = 3
  state.turn = 5
  const { p1, p2 } = state.players
  p1.ownTurns = 3
  p2.ownTurns = 2
  p1.health = 24
  p1.energy = p1.energyCap = stage === 3 || stage === 4 ? 4 : 5
  p2.health = stage === 3 ? 6 : stage === 4 ? 40 : 4
  const place = (side: DuelPlayerId, slot: number, definitionId: string, setup: Partial<Unit> = {}) => {
    state.players[side].units[slot] = { ...createUnit(battleCatalog.units[definitionId], `${side}-unit-${slot}`, slot, lanes[slot]),
      status: 'ALIVE', ...setup }
  }
  for (const player of [p1, p2]) player.deck = player.deck.slice(0, 9)
  if (stage === 1) {
    place('p1', 0, 'classic-futiya')
    place('p2', 1, 'knights-jielante')
    p1.hand = [card('tutorial-audio', 'classic-01'), card('tutorial-image', 'classic-12')]
  } else if (stage === 2) {
    place('p1', 0, 'classic-kc', { status: 'NOT_DEPLOYED' })
    place('p1', 1, 'capital-hengli')
    place('p1', 2, 'classic-futiya')
    place('p2', 2, 'knights-jielante')
    p1.image = { card: card('tutorial-image', 'classic-12'), durability: 1 }
  } else if (stage === 3) {
    place('p1', 0, 'classic-futiya')
    place('p2', 0, 'knights-jielante')
    p1.hand = [card(booster, 'classic-05'), card(drone, 'classic-02'), card('tutorial-image', 'classic-12'),
      card('tutorial-cipher', 'classic-13'), card('tutorial-plugin', 'wulin-16')]
  } else {
    place('p1', 1, 'classic-futiya')
    place('p2', 0, 'knights-jielante', { taunt: true, tough: true })
    place('p2', 2, 'classic-kc', { cardImmune: true })
    p1.hand = [card(drone, 'classic-02'), card(draw, 'potato-15')]
    p2.deck = p2.deck.slice(0, 1)
  }
  return state
}

export function matchesTutorialAction(expected: Action, actual: Action) {
  if (expected.type === 'ATTACK') return actual.type === 'ATTACK' && expected.unitId === actual.unitId
  if (expected.type === 'ENTER') return actual.type === 'ENTER' && expected.unitId === actual.unitId && expected.lane === actual.lane
  if (expected.type === 'SWAP') return actual.type === 'SWAP' && expected.lane === actual.lane
  if (expected.type === 'ACTIVE_SKILL') return actual.type === 'ACTIVE_SKILL' && expected.unitId === actual.unitId
  if (expected.type === 'PLAY_CARD') return actual.type === 'PLAY_CARD' && expected.cardId === actual.cardId && expected.targetId === actual.targetId
  return expected.type === actual.type
}

export function tutorialCourseCursor(stage: GuidedStage, state: GameState) {
  const lesson = steps[stage]
  let start = 0
  for (const event of state.history) {
    if (event.playerId !== 'p1' || event.parentId !== null || event.rewound || event.status !== 'resolved') continue
    const action = event.type === 'TURN_END' ? { type: 'END_TURN' as const } : event.payload.action as Action | undefined
    if (!action) continue
    const expected = lesson.findIndex((step, index) => index >= start && step.action)
    if (expected !== -1 && matchesTutorialAction(lesson[expected].action!, action)) start = expected + 1
  }
  return start
}

export function tutorialCourseStep(stage: TutorialStage | undefined, state: GameState, readThrough = 0, cursor?: number, reviewIndex?: number) {
  if (!isGuidedTutorial(stage) || state.phase === 'ended' || state.active !== 'p1' || state.pendingTurnStart) return undefined
  const lesson = steps[stage]
  const nextIndex = Math.max(cursor ?? tutorialCourseCursor(stage, state), readThrough)
  const index = Math.min(nextIndex, reviewIndex ?? nextIndex)
  const step = lesson[index]
  return step && { ...step, index, total: lesson.length, lesson: lessons[stage - 1].title }
}

export function tutorialCourseAllows(stage: TutorialStage | undefined, state: GameState, action: Action) {
  if (!isGuidedTutorial(stage) || action.type === 'SURRENDER' || action.type === 'BEGIN_TURN') return true
  const expected = steps[stage].slice(tutorialCourseCursor(stage, state)).find(item => item.action)?.action
  return !!expected && matchesTutorialAction(expected, action)
}

export function clearedTutorialStage(stage: TutorialStage, state: GameState) {
  return completedTutorial(state) && (stage === 5 || state.winner === 'p1')
}

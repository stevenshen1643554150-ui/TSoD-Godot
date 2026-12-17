import { battleCatalog as catalog, sampleDeck } from './collection'
import { defaultChallengeScene } from './challenges'
import { act, event, resolve } from '../engine/game'
import { burdenCost, type Action, type Card, type Unit } from '../engine/model'
import { createUnit } from '../engine/setup'

type Lesson = {
  id: RuleLessonId
  title: string
  overview: string
  question: string
  options: readonly string[]
  correct: number
  explanation: string
}

export type RuleLessonId = 'burden' | 'discard' | 'earlyWake' | 'activeSkill' | 'deckOut' | 'turnEnergy' | 'marks' | 'keywords' | 'plugin' | 'cipher'

export const ruleLessons: readonly Lesson[] = [
  {
    id: 'burden', title: '行动负担',
    overview: '出牌、攻击、换位和入场各算各的负担。通常每做一次，同类行动的费用就翻倍。你的回合开始时重置，可看能量附近的四个图标了解当前费用。',
    question: '本回合已经普通出牌两次，还没有普通攻击。下一次出牌和攻击各花多少能量？',
    options: ['出牌 2，攻击 2', '出牌 4，攻击 1', '出牌 4，攻击 4'], correct: 1,
    explanation: '出牌费用按 1、2、4 增长。攻击的负担还没增加，费用仍是 1。',
  },
  {
    id: 'discard', title: '弃牌堆与衍生牌',
    overview: '点击弃牌堆图标可查看内容。普通牌被弃置后留在弃牌堆，之后可能被其他效果取回。带四角星标记的衍生牌进入弃牌堆时会被销毁。',
    question: '普通牌和衍生牌各弃置一张，之后在弃牌堆能找到几张？',
    options: ['两张', '一张衍生牌', '一张普通牌'], correct: 2,
    explanation: '普通牌留在弃牌堆，衍生牌被销毁。弃置和销毁都有各自的事件。',
  },
  {
    id: 'earlyWake', title: '提前唤醒',
    overview: '随从阵亡后进入休眠。通常每到自己的回合，休眠减一。只剩一层时，点击该随从即可选择「提前唤醒」，支付当前入场费用。',
    question: '没有额外卡牌效果时，剩几层休眠可以主动提前唤醒？',
    options: ['只剩 1 层', '只剩 2 层', '有任意层数'], correct: 0,
    explanation: '普通的提前唤醒要求恰好剩 1 层休眠。有些牌会改变休眠层数或直接唤醒。',
  },
  {
    id: 'activeSkill', title: '随从主动技能',
    overview: '点场上随从可在操作菜单里找到主动技能。查看随从旁的费用和使用次数。主动技能用自己的费用，沉默时无法发动。',
    question: '亨利的主动技能写着 2 能量，当前出牌费用是 4。满足技能条件时该付多少？',
    options: ['4 点', '2 点', '6 点'], correct: 1,
    explanation: '发动亨利的技能支付 2 点能量，为己方影像增加耐久。出牌费用不计入这次技能。',
  },
  {
    id: 'deckOut', title: '牌堆抽空',
    overview: '抽走最后一张牌时，牌手仍可继续行动。下一次需要抽牌却没有牌可抽时，通常会被消灭，即使生命还是满的。',
    question: '牌堆只剩一张牌，有一个效果让你抽两张，按普通规则会发生什么？',
    options: ['抽走最后一张就立刻倒下', '只抽到一张，继续对局', '第一张抽到，第二张抽不到时倒下'], correct: 2,
    explanation: '致命的是抽牌失败。检查剩余张数时，记得把额外抽牌效果也算进去。',
  },
  {
    id: 'turnEnergy', title: '先手与后手',
    overview: '普通 1v1 中，先手第一个回合有 2 点能量，首回合跳过常规抽牌。后手第一个回合有 3 点能量，虽然此时上限显示为 2。',
    question: '普通 1v1 中，后手第一个回合能花多少能量？',
    options: ['3 点', '2 点', '4 点'], correct: 0,
    explanation: '后手开局是 3/2。从双方各自的第二个回合起，常规能量按上限补满。',
  },
  {
    id: 'marks', title: '随从印记',
    overview: '看随从卡上的菱形计数或详情中的印记数。印记是随从技能使用的计数，不同随从有不同的获得方式、门槛和用途。',
    question: '你结束回合时还留着 3 点能量。芙提雅仍在场、没有沉默且距离上限足够远，她会获得几枚印记？',
    options: ['1 枚', '3 枚', '0 枚'], correct: 1,
    explanation: '芙提雅在你的回合结束后，每剩 1 点能量便获得 1 枚印记。其他随从要读各自的说明。',
  },
  {
    id: 'keywords', title: '随从关键词',
    overview: '下方列出了当前游戏的角色关键词及状态。实战中，右上角的「关键词」入口可以随时查阅。看到陌生图标时，也可以在随从详情中点关键词。',
    question: '回避和玄惑同时出现时，哪条描述正确？',
    options: ['回避可以避开所有普通攻击', '玄惑只提高随从生命', '玄惑可以吸引攻击，回避无法阻止玄惑'], correct: 2,
    explanation: '回避躲开的是对位攻击。存在玄惑时，普通攻击优先在玄惑角色中选目标。',
  },
  {
    id: 'plugin', title: '随从插件',
    overview: '插件是装备在随从身上的游戏牌。在手牌选插件，再选合法的随从。插件会在随从牌边显示图标，有些插件还有耐久，耗尽时会摧毁。',
    question: '要让拳刃发挥效果，该把它放在哪里？',
    options: ['装备到符合条件的随从', '布置到牌手的密文区', '直接压在牌堆顶'], correct: 0,
    explanation: '插件效果依附于装备者。需要哪个目标和什么时候会失去耐久，按该插件的说明判断。',
  },
  {
    id: 'cipher', title: '设置与发动密文',
    overview: '从手牌使用密文会先把它布置到密文区。满足触发条件后，选择卡牌发动，或选择「放弃发动」让当前事件继续结算。',
    question: '你不想把「预谋」交在这一击上，触发提示里该怎么选？',
    options: ['选择预谋，发动后还能收回', '选择放弃发动，留给以后', '再点结束回合，强制取消触发'], correct: 1,
    explanation: '放弃发动只跳过这次机会，密文仍留在场上。主动静音则会停止该密文后续弹出询问，直到恢复。',
  },
]

function practiceCard(definitionId: string, derived = false): Card {
  return { id: 'rule-trial-' + definitionId, definitionId, ...(derived && { derived: true }) }
}

export function runRuleTrial(id: RuleLessonId, activate = true): { key: string; values: Record<string, number> } | undefined {
  let game = defaultChallengeScene(catalog, sampleDeck, 234)
  const p1 = () => game.players.p1
  const p2 = () => game.players.p2
  p1().energy = 7
  p1().energyCap = 7
  const setUnit = (definitionId: string, status: Unit['status'] = 'ALIVE') => {
    const { id, order, lane } = p1().units[0]
    const unit = { ...createUnit(catalog.units[definitionId], id, order, lane), status }
    p1().units[0] = unit
    return unit
  }
  const play = (action: Action) => {
    const result = act(game, catalog, action)
    if (!result.ok) throw new Error(result.error)
    game = result.state
  }
  switch (id) {
    case 'burden': {
      p1().hand = [practiceCard('classic-07'), practiceCard('classic-05')]
      const unit = setUnit('knights-gaowen')
      for (const card of [...p1().hand]) play({ type: 'PLAY_CARD', cardId: card.id, targetId: unit.id })
      return { key: '现在出牌要 {a} 点，攻击要 {b} 点。', values: { a: burdenCost(p1(), 'PLAY_CARD'), b: burdenCost(p1(), 'ATTACK') } }
    }
    case 'discard': {
      const printed = practiceCard('classic-07')
      const derived = practiceCard('capital-8', true)
      resolve(game, catalog, [printed, derived].map(card => event('DISCARD_INSERT', 'p1', card.id, [card.id], { card })))
      return { key: '弃牌堆新增 {a} 张，销毁 {b} 张。', values: { a: p1().discard.length, b: p1().destroyed.length } }
    }
    case 'earlyWake': {
      const unit = setUnit('knights-gaowen', 'DORMANT')
      unit.sleep = 1
      unit.currentHealth = 0
      play({ type: 'ENTER', unitId: unit.id, lane: unit.lane })
      return { key: '高文已唤醒，休眠层数 {a}，还剩 {b} 点能量。', values: { a: p1().units[0].sleep, b: p1().energy } }
    }
    case 'activeSkill': {
      const unit = setUnit('capital-hengli')
      p1().image = { card: practiceCard('classic-12'), durability: 1 }
      p1().burden.PLAY_CARD = 2
      play({ type: 'ACTIVE_SKILL', unitId: unit.id })
      return { key: '还剩 {a} 点能量，医疗后援的耐久升到 {b}。', values: { a: p1().energy, b: p1().image!.durability } }
    }
    case 'deckOut': {
      p1().deck = [practiceCard('classic-07')]
      resolve(game, catalog, [event('DRAW', 'p1')])
      const surviving = p1().health
      resolve(game, catalog, [event('DRAW', 'p1')])
      if (game.winner !== 'p2') throw new Error('Empty deck trial did not end in a defeat.')
      return { key: '首次抽牌后还有 {a} 点生命，第二次无牌可抽时判负。', values: { a: surviving } }
    }
    case 'turnEnergy': {
      game.firstSeat = 'p1'
      game.turn = 1
      p1().ownTurns = 0
      p2().ownTurns = 0
      resolve(game, catalog, [event('TURN_START', 'p1')])
      const firstEnergy = p1().energy
      play({ type: 'END_TURN' })
      return { key: '先手 {a} 点能量，后手 {b}/{cap}。', values: { a: firstEnergy, b: p2().energy, cap: p2().energyCap } }
    }
    case 'marks': {
      setUnit('classic-futiya')
      p1().energy = 3
      play({ type: 'END_TURN' })
      return { key: '结算后，芙提雅共有 {a} 枚印记。', values: { a: p1().units[0].marks!.count } }
    }
    case 'plugin': {
      const unit = setUnit('knights-gaowen')
      const card = practiceCard('wulin-16')
      p1().hand = [card]
      play({ type: 'PLAY_CARD', cardId: card.id, targetId: unit.id })
      return { key: '高文已装备拳刃，耐久为 {a}。', values: { a: p1().units[0].plugin!.durability! } }
    }
    case 'cipher': {
      const card = practiceCard('classic-13')
      p1().hand = [card]
      play({ type: 'PLAY_CARD', cardId: card.id })
      play({ type: 'END_TURN' })
      resolve(game, catalog, [event('RECEIVE_DAMAGE', 'p2', 'p2', ['p1'], { amount: 4 })])
      play({ type: 'CHOOSE_OPTION', optionId: activate ? card.id : 'cipher:decline' })
      return { key: '结算后还有 {a} 张密文，牌手剩余 {b} 点生命。', values: { a: p1().ciphers.length, b: p1().health } }
    }
    case 'keywords': return undefined
  }
}

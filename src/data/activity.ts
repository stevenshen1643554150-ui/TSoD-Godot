import { eligibleMatchGold } from './matchRewards'
import { publishedMatchRewards } from './publishedContent'

export const eligibleActivityResult = (state: Parameters<typeof eligibleMatchGold>[0]) =>
  eligibleMatchGold(state, publishedMatchRewards.surrenderRewardRound)

export const activityRules = {
  emptyHand: '事件链结算完毕后，手牌为空的牌手抽一张牌。',
  burdenCap: '四种行动负担的费用最高为 2。',
  deckCopies: '第 7 轮之前，己方回合开始时，随机查看牌堆中三张牌，将所选牌的三张复制置入自己的牌堆。',
  imageDurability: '手牌中的影像初始耐久翻倍。',
  viewOpportunity: '每次查看额外加入一张衍生「机遇」。',
  destructionSleep: '累计销毁二十张牌时，使所有己方随从的基础休眠变为 1，已阵亡随从的当前休眠也变为 1。',
  expanded: '手牌上限为 10，能量最高上限为 15，初始生命与生命上限为 60。',
  controlSwap: '从第 4 轮起，每个回合开始时，系统投掷一枚六面骰。若掷出 6 点，双方交换牌手控制权。',
} as const

export type ActivityRule = keyof typeof activityRules
export type ActivityConfig = { open: boolean; title: string; rule: ActivityRule; opponentId?: string }
export const defaultActivity: ActivityConfig = { open: false, title: '限时活动', rule: 'emptyHand' }
const activityKey = 'tsod.activity'

export function validActivity(value: unknown): value is ActivityConfig {
  const config = value as Partial<ActivityConfig> | null | undefined
  return !!config && typeof config.open === 'boolean' && typeof config.title === 'string' &&
    !!config.title.trim() && config.title.length <= 50 &&
    typeof config.rule === 'string' && Object.hasOwn(activityRules, config.rule) &&
    (config.opponentId === undefined || typeof config.opponentId === 'string' && config.opponentId.length <= 80)
}

export function readActivity(storage: Pick<Storage, 'getItem'> = localStorage) {
  try {
    const config: unknown = JSON.parse(storage.getItem(activityKey) ?? 'null')
    return validActivity(config) ? { open: config.open, title: config.title, rule: config.rule, opponentId: config.opponentId } : defaultActivity
  } catch { return defaultActivity }
}

export function writeActivity(config: ActivityConfig, storage: Pick<Storage, 'setItem'> = localStorage) {
  if (!validActivity(config)) throw new Error('活动配置无效。')
  storage.setItem(activityKey, JSON.stringify(config))
}


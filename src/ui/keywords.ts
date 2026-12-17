export type Keyword = { name: string; meaning: string }

export const combatKeywords = {
  block: { name: '格挡', meaning: '抵消下一次受到的伤害，随后失去格挡。' },
  cardImmune: { name: '魔免', meaning: '要求避开魔免的游戏牌无法选中该角色。' },
  cunning: { name: '狡诈', meaning: '此随从未受伤时，每次受到的伤害至多为 1。' },
  keen: { name: '穿心', meaning: '以攻击对敌方随从造成实际伤害后，使其阵亡。' },
  prudent: { name: '谨慎', meaning: '攻击随从时，对方不会造成反伤。' },
  frenzy: { name: '暴走', meaning: '普通攻击次数上限为每回合 2 次。' },
  taunt: { name: '玄惑', meaning: '敌方普通攻击优先选中存活的玄惑角色。有多个候选时随机选择。回避无法阻止玄惑吸引攻击。' },
  evade: { name: '回避', meaning: '避开对位普通攻击。玄惑仍可使其被选中。' },
  heavyStrike: { name: '重击', meaning: '攻击实际伤到随从时，使其眩晕至少 3 层。' },
  sweep: { name: '横扫', meaning: '攻击对随从造成实际伤害后，对其相邻随从各造成等量伤害。' },
  chain: { name: '连锁', meaning: '受到实际伤害或获得实际治疗后，失去连锁，并向逆时针方向下一个拥有连锁的角色传递等量伤害或治疗。未生效则停止传递。' },
  tough: { name: '坚韧', meaning: '抵挡一次致死伤害并保留 1 点生命。直接消灭会绕过坚韧。' },
} as const satisfies Record<string, Keyword>

export const statusKeywords = {
  stun: { name: '眩晕', meaning: '无法普通攻击或反伤。任一牌手回合结束时减少 1 层。' },
  silence: { name: '沉默', meaning: '无法发动主动或被动随从技能。' },
  sleep: { name: '休眠', meaning: '随从阵亡后留在原位。其所属牌手每次开始回合时减少 1 层，减到 0 时唤醒。' },
  damageImmune: { name: '伤害免疫', meaning: '抵消受到的伤害。生效条件由提供免疫的效果决定。' },
  skipDraw: { name: '禁抽', meaning: '跳过下个回合开始时的常规抽牌。' },
} as const satisfies Record<string, Keyword>

const characterKeywords = { ...combatKeywords, ...statusKeywords }
export type CharacterKeywordId = keyof typeof characterKeywords
export type CharacterKeyword = Keyword & { id: CharacterKeywordId }

export function characterKeyword(id: CharacterKeywordId, text?: Partial<Keyword>): CharacterKeyword {
  return { id, ...characterKeywords[id], ...text }
}

export const characterKeywordList = (Object.keys(characterKeywords) as CharacterKeywordId[]).map(id => characterKeyword(id))

export const phantomKeyword = { name: '幻影', meaning: '在牌手的回合结束后的事后处理阶段，销毁其手牌中剩余的幻影牌。' } as const satisfies Keyword

export const glossary = [...Object.values(combatKeywords), ...Object.values(statusKeywords), phantomKeyword]

export function keywordsInText(text: string): Keyword[] {
  return glossary.map(keyword => ({ keyword, index: text.indexOf(keyword.name) }))
    .filter(({ index }) => index >= 0)
    .sort((left, right) => left.index - right.index)
    .map(({ keyword }) => keyword)
}

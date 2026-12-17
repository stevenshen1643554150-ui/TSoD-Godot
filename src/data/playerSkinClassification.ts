export const skinGenders = [
  ['male', '男'], ['female', '女'], ['mixed', '男和女'], ['nonHuman', '非人类'],
] as const

export type SkinGender = typeof skinGenders[number][0]
export type SkinClassification = { gender?: SkinGender; sexiness: number; englishName?: string }
export type SkinClassifications = Record<string, SkinClassification>
export const maxSkinEnglishNameLength = 60

const storageKey = 'tsod:player-skin-classifications'
const defaults = new Map<string, SkinClassification>()
const englishNames: Readonly<Partial<Record<string, string>>> = {
  艾瑟琳: 'Aislin', 白绾: 'Bai Wan', 茯苓: 'Fuling', 卡特琳娜: 'Katarina',
  蕾娜: 'Reina', 露米娅: 'Rumia', 娜塔莎: 'Natasha', 清婉: 'Qingwan', 若琪: 'Ruoqi',
  塞巴斯蒂安: 'Sebastian', 赛琳娜: 'Selena', 小满: 'Xiaoman', 小雨: 'Xiaoyu', 伊薇特: 'Yvette',
  佐伊: 'Zoe', 真由纪: 'Mayuki', 照野: 'Zhaoye', 云舒: 'Yunshu',
  月咏美琴: 'TsukuyomiMikoto', 羽乃花: 'Honoka', 悠介: 'Yusuke', 以俊: 'Yi-jun',
  伊织: 'Iori', 阳平: 'Yohei', 心: 'Kokoro', 小奈酱: 'Sana-chan', 小奈: 'Sana',
  西蒙: 'Simon', 雾赊: 'Wushe', 文森特: 'Vincent', 温妮莎: 'Vanessa',
  维斯佩拉: 'Vespera', 威廉: 'William', 瓦莱丽: 'Valerie', 索菲亚: 'Sophia',
  史蒂文: 'Steven', 时允: 'Si-yun', 诗乃: 'Shino', 沙耶: 'Saya', 塞西莉亚: 'Cecilia',
  佩佩: 'Pepe', 诺娅: 'Noa', 那由多: 'Nayuta', 零: 'Rei', 美咲: 'Misaki', 美玲: 'Mirei',
  露娜: 'Luna', 琉璃: 'Ruri', 莉莉: 'Lily', 丽莎: 'Lisa', 礼司: 'Reiji', 凯文: 'Kevin',
  军官芙提雅: 'Officer Future', 杰瑞米: 'Jeremy', 顾朗: 'Gu Lang', 慧敏: 'Hye-min',
  芙提雅: 'Future', 枫: 'Kaede', 多萝西: 'Dorothy', 丹尼尔: 'Daniel', 凛: 'Rin',
  沧月: 'Cangyue', 奥莉薇娅: 'Olivia', 爱莎: 'Aisha', 爱丽丝: 'Alice',
  暮雨朝云: 'Evening Rain, Morning Clouds', 千夏: 'Chinatsu', 千翔: 'Chihiro', 茵黛可: 'Indigo',
  雫: 'Shizuku', 既明: 'Jiming', 湊: 'Minato',
  薇克丝: 'Vex', 薇洛妮卡: 'Veronica', 罗彬: 'Robin', 扎克: 'Zack', 雾咲: 'Kirisaki',
  妮姬: 'Nikki', 瑞秋: 'Rachel', 隼人: 'Hayato', 小百合: 'Sayuri',
}
const defaultEnglishName = (artwork: string) => Object.hasOwn(englishNames, artwork) ? englishNames[artwork] : undefined

function addDefaults(gender: SkinGender, byScore: Readonly<Record<number, readonly string[]>>) {
  for (const [score, names] of Object.entries(byScore)) {
    for (const name of names) defaults.set(name, { gender, sexiness: Number(score) })
  }
}

addDefaults('male', {
  1: ['丹尼尔', '凯文', '那由多', '阳平', '威廉', '以俊', '照野'],
  2: ['湊', '杰瑞米', '史蒂文', '西蒙', '伊织'],
  3: ['既明', '千翔', '时允'],
  4: ['雾赊', '悠介'],
  7: ['礼司', '文森特'],
})
addDefaults('female', {
  1: ['多萝西', '枫', '莉莉', '真由纪', '羽乃花'],
  2: ['爱丽丝', '奥莉薇娅', '沧月', '诗乃', '军官芙提雅', '诺娅'],
  3: ['芙提雅', '千夏'],
  4: ['露娜', '佩佩', '沙耶'],
  5: ['小奈酱', '心', '雫'],
  6: ['小奈', '月咏美琴'],
  7: ['美玲', '丽莎', '维斯佩拉', '云舒', '佐伊'],
  8: ['爱莎', '慧敏', '琉璃', '索菲亚', '瓦莱丽', '温妮莎'],
  9: ['美咲', '塞西莉亚'],
})
addDefaults('mixed', { 5: ['暮雨朝云', '暮云朝雨'] })

export function loadSkinClassifications(storage: Pick<Storage, 'getItem'>): SkinClassifications {
  const result: SkinClassifications = Object.create(null)
  try {
    const saved: unknown = JSON.parse(storage.getItem(storageKey) ?? '{}')
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return result
    for (const [artwork, value] of Object.entries(saved)) {
      if (!value || !Number.isInteger(value.sexiness) || value.sexiness < 1 || value.sexiness > 10) continue
      const englishName = typeof value.englishName === 'string' ? value.englishName.trim() : undefined
      result[artwork] = {
        gender: skinGenders.find(([id]) => id === value.gender)?.[0],
        sexiness: value.sexiness,
        ...(englishName !== undefined && englishName.length <= maxSkinEnglishNameLength ? { englishName } : {}),
      }
    }
  } catch { /* An unreadable stored value falls back to the artwork defaults. */ }
  return result
}

export function saveSkinClassifications(storage: Pick<Storage, 'getItem' | 'setItem'>, updates: SkinClassifications) {
  const next = loadSkinClassifications(storage)
  for (const [artwork, update] of Object.entries(updates)) {
    const { englishName, ...classification } = update
    const name = englishName?.trim()
    if (name && name.length > maxSkinEnglishNameLength) throw new Error('皮肤英文名不能超过 60 个字符。')
    next[artwork] = name === undefined || name === defaultEnglishName(artwork) ? classification : { ...classification, englishName: name }
  }
  storage.setItem(storageKey, JSON.stringify(next))
  return next
}

export function skinClassification(artwork: string, saved: SkinClassifications): SkinClassification {
  const classification = (Object.hasOwn(saved, artwork) ? saved[artwork] : defaults.get(artwork)) ?? { sexiness: 1 }
  const englishName = defaultEnglishName(artwork)
  return classification.englishName === undefined && englishName !== undefined ? { ...classification, englishName } : classification
}

export function matchesSkinGender(gender: SkinGender | undefined, group: SkinGender | undefined) {
  return gender === group || (gender === 'mixed' && (group === 'male' || group === 'female'))
}

export const compareSkinNames = new Intl.Collator('zh-Hans-u-co-pinyin', { numeric: true, sensitivity: 'base' }).compare

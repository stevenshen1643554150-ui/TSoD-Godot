const files: Partial<Record<string, string>> = import.meta.glob<string>(
  '../../美术/卡绘/{武林大会,阿瓦隆}/随从/*.png', { eager: true, query: '?url', import: 'default' },
)

export const wulinArt = (name: string) => files[`../../美术/卡绘/武林大会/随从/${name}.png`]
export const avalonArt = (name: string) => files[`../../美术/卡绘/阿瓦隆/随从/${name}.png`]

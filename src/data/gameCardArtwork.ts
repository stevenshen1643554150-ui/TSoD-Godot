import { draftGameCardFiles } from './draftGameCardArtwork'

const files = import.meta.glob<string>([
  '../../美术/卡绘/*/卡牌/**/*.{png,jpg,jpeg,webp,avif,PNG,JPG,JPEG,WEBP,AVIF}',
  '!../../美术/卡绘/武林大会/卡牌/**',
  '!../../美术/卡绘/阿瓦隆/卡牌/**',
], { eager: true, query: '?url', import: 'default' })

const normalize = (value: string) => value.trim().normalize('NFKC').toLowerCase()
const avalonFilenames: Partial<Record<string, string>> = {
  'avalon-10': '爱意蒙蔽了双眼',
  'avalon-11': '知识不再是力量',
}

export function indexGameCardArtwork(paths: Readonly<Record<string, string>>) {
  const artwork = new Map<string, string>()
  for (const [path, url] of Object.entries(paths).sort(([a], [b]) => a.localeCompare(b))) {
    const match = /\/卡绘\/([^/]+)\/卡牌\/(?:.*\/)?([^/]+)\.[^.]+$/.exec(path)
    if (match) {
      const key = `${normalize(match[1])}/${normalize(match[2])}`
      if (!artwork.has(key)) artwork.set(key, url)
    }
  }
  return (pack: string, name: string, id: string) => {
    const prefix = normalize(pack) + '/'
    const canonical = artwork.get(prefix + normalize(id)) ?? artwork.get(prefix + normalize(name))
    if (canonical) return canonical
    const filename = pack === '阿瓦隆' ? avalonFilenames[id]
      : pack === '武林大会' ? name.replace(/（强化）$/, '强化') : undefined
    return filename ? artwork.get(prefix + normalize(filename)) : undefined
  }
}

export const importedGameCardArt = indexGameCardArtwork({ ...files, ...draftGameCardFiles })

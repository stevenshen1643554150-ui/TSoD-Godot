import { readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'

const folders = {
  'sci-fi': '次元召唤科幻风', armored: '武装风', paper: '简约风', pixel: '像素风', cute: '粉嫩可爱风',
  'dark-magic': '暗黑魔法风', 'chinese-classical': '中式古典风', 'european-classical': '欧式古典风',
  'summer-beach': '夏日海滩风', 'winter-snow': '冬日雪季风', christmas: '圣诞主题', halloween: '万圣主题',
  valentines: '情人节主题', 'rainy-courtyard': '梅雨庭院', 'modern-city': '现代都市风', cyberpunk: '赛博朋克风',
}
const files = ['armored.css', 'paper.css', 'cute.css', 'illustrated-palettes.css', 'seasonal-palettes.css',
  'city-palettes.css', 'sci-fi/theme.css']
const roles = {
  ink: ['theme-ink', 'reading-ink'], raised: ['theme-raised', 'reading-card'],
  panel: ['panel'], edge: ['edge'], muted: ['muted'], gold: ['gold'], home: ['theme-home', 'teal'],
  away: ['theme-away', 'theme-warning'], ground: ['theme-ground', 'paper-board', 'steel-ink', 'cute-soft'],
  plaza_rim: ['plaza-rim'], plaza_shine: ['plaza-shine'], plaza_mirror: ['plaza-mirror'], plaza_table: ['plaza-table'],
}

function palette(source, id) {
  const marker = ':root[data-ui-theme="' + id + '"]'
  const start = source.indexOf(marker)
  const end = source.indexOf(':root[data-ui-theme=', start + marker.length)
  const rules = source.slice(start, end < 0 ? undefined : end)
  const values = Object.fromEntries([...rules.matchAll(/^  --([\w-]+):\s*([^;]+);/gm)].map(([, key, value]) => [key, value.trim()]))
  function resolve(value, visited = new Set()) {
    if (/^#[0-9a-f]{6}$/i.test(value ?? '')) return value
    const key = value?.match(/^var\(--([\w-]+)\)$/)?.[1]
    if (!key || visited.has(key)) return
    return resolve(values[key], new Set([...visited, key]))
  }
  return Object.fromEntries(Object.entries(roles).map(([role, keys]) => [role, keys.map(key => resolve(values[key])).find(Boolean)]))
}

async function prepareImage(source, output, size) {
  const sourceInfo = await stat(source).catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
  if (!sourceInfo) return false
  const prior = await stat(output).catch(() => undefined)
  if (!prior || prior.mtimeMs < sourceInfo.mtimeMs) {
    await sharp(source).resize(size, size, { fit: 'inside' }).webp({ quality: 87 }).toFile(output)
  }
  return true
}

function mixColors(first, second, share) {
  const channels = [1, 3, 5].map(start => Math.round(Number.parseInt(first.slice(start, start + 2), 16) * share +
    Number.parseInt(second.slice(start, start + 2), 16) * (1 - share)))
  return '#' + channels.map(channel => channel.toString(16).padStart(2, '0')).join('')
}

async function preparePlazaMarkers(theme, outputArt) {
  const { id, colors } = theme
  const paper = id === 'paper'
  const { plaza_rim: rim, plaza_shine: shine, plaza_mirror: mirror, plaza_table: table } = colors
  const rimNormal = paper ? rim : mixColors(rim, table, .58)
  const light = mixColors('#ffffff', rim, .47)
  const classical = id === 'european-classical'
  const raised = classical ? '#664935' : mixColors(mirror, table, .70)
  const depth = classical ? '#28170f' : mixColors(table, '#02080e', .43)
  const surface = classical ? '#36231e' : mixColors(table, '#08121d', .56)
  const svg = (width, height, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${body}</svg>`
  const tableSvg = (material, edge, watch = false) => {
    const [top, bottom] = material === 'game' ? ['#876139', '#442e20'] : classical
      ? ['#446b5c', '#192e27'] : [mixColors(shine, mirror, .72), mirror]
    return svg(164, 80, `<defs><radialGradient id="felt" cx="47%" cy="5%" r="94%">
      <stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/>
      </radialGradient><pattern id="grain" width="4" height="4" patternTransform="rotate(15)" patternUnits="userSpaceOnUse">
      <path d="M1 0v4" stroke="white" opacity=".12"/></pattern></defs>
      <rect x="1" y="12" width="162" height="67" rx="16" fill="#020508" opacity=".45"/>
      <rect x="1" y="8" width="162" height="68" rx="16" fill="${depth}"/>
      <rect x="1" y="5" width="162" height="68" rx="16" fill="${raised}"/>
      <rect x="1" y="1" width="162" height="68" rx="${paper ? 20 : 16}" fill="url(#felt)" stroke="${edge}" stroke-width="2"/>
      ${material === 'game' ? '' : '<rect x="3" y="3" width="158" height="64" rx="14" fill="url(#grain)" opacity=".6"/>'}
      <rect x="5" y="4" width="154" height="62" rx="12" fill="none" stroke="${watch ? '#96ffe3' : '#ffffff'}" opacity=".26" stroke-width="2"/>
      <path d="M19 4h126" stroke="white" opacity=".40"/>`)
  }
  const portal = paper ? svg(108, 116, `<defs><radialGradient id="door"><stop stop-color="${shine}"/>
    <stop offset=".72" stop-color="${mirror}"/><stop offset="1" stop-color="#0b1328"/></radialGradient></defs>
    <circle cx="54" cy="58" r="52" fill="${depth}"/><circle cx="54" cy="55" r="51" fill="url(#door)" stroke="${rim}"/>
    <circle cx="54" cy="55" r="44" fill="none" stroke="${rim}" stroke-dasharray="1 9" stroke-width="4"/>
    <circle cx="54" cy="55" r="35" fill="none" stroke="${shine}"/>`)
    : svg(122, 128, `<defs><radialGradient id="door" cx="50%" cy="34%" r="74%">
    <stop stop-color="${raised}"/><stop offset=".70" stop-color="${surface}"/><stop offset="1" stop-color="${depth}"/></radialGradient></defs>
    <ellipse cx="61" cy="114" rx="59" ry="13" fill="${depth}" opacity=".72"/>
    <path d="M9 99V61C9 28 31 5 61 5s52 23 52 56v38q0 15-14 15H23Q9 114 9 99Z" fill="${depth}"/>
    <path d="M9 95V59C9 26 31 3 61 3s52 23 52 56v36q0 15-14 15H23Q9 110 9 95Z" fill="url(#door)" stroke="${rimNormal}" stroke-width="3"/>
    <path d="M13 95V59C13 30 33 7 61 7s48 23 48 52v36q0 11-11 11H24Q13 106 13 95Z" fill="none" stroke="${light}" opacity=".64"/>
    <ellipse cx="61" cy="108" rx="59" ry="12" fill="${shine}" fill-opacity=".18" stroke="${rimNormal}"/>`)
  for (const [name, markup] of Object.entries({ table: tableSvg('regular', rimNormal),
    'table-game': tableSvg('game', rimNormal), 'table-watch': tableSvg('regular', '#9af9d8', true),
    'table-wait': tableSvg('regular', '#ffcf8f'), portal })) {
    await sharp(Buffer.from(markup), { density: 144 }).webp({ lossless: true })
      .toFile(join(outputArt, `plaza-marker-${id}-${name}.webp`))
  }
  Object.assign(colors, { plaza_depth: depth, plaza_light: light, plaza_state_rim: rimNormal })
}

export async function prepareNativeThemes(root, outputArt) {
  const dir = join(root, '美术', '界面')
  const styles = (await Promise.all(files.map(file => readFile(join(root, 'src', 'ui', 'themes', file), 'utf8')))).join('\n')
  const plazaStyles = (await readFile(join(root, 'src', 'ui', 'plazaMap.css'), 'utf8'))
    .replace(':root {', ':root[data-ui-theme="sci-fi"] {').replaceAll('; --', ';\n  --')
  const themes = []
  for (const [id, label] of Object.entries(folders)) {
    const directory = join(dir, label)
    const assets = await readdir(directory)
    const theme = { id, label, colors: { ...Object.fromEntries(Object.entries(palette(plazaStyles, id)).filter(([, color]) => color)),
      ...Object.fromEntries(Object.entries(palette(styles, id)).filter(([, color]) => color)) } }
    const hall = ['大厅质感.jpg', '大厅背景.jpg', '大厅背景.svg', '大厅条纹.svg', '大厅钢板.svg', '纸张纹理.svg']
    const field = ['战场质感.jpg', '战场背景.jpg', '战场纹理.svg', '战场波点.svg', '战场钢板.svg', '纸张纹理.svg']
    const frame = ['随从装甲框.svg', '卡框.svg', '节日饰边.svg', '爱心缝线卡框.svg', '铆钉卡框.svg']
    const back = ['牌背.svg', '纸质牌背.svg', '爱心印章.svg', '盾形徽记.svg']
    const rim = ['通用控制台框.svg', ...frame]
    for (const [role, options, size] of [['hall', hall, 1400], ['field', field, 1400], ['frame', frame, 360],
      ['back', back, 360], ['rim', rim, 144]]) {
      const selected = options.find(name => assets.includes(name))
      const art = 'theme-' + id + '-' + role
      if (selected && await prepareImage(join(directory, selected), join(outputArt, art + '.webp'), size)) theme[role] = art
    }
    const map = 'plaza-' + id
    if (await prepareImage(join(dir, '联机广场', id + '.jpg'), join(outputArt, map + '.webp'), 1500)) theme.plaza = map
    await preparePlazaMarkers(theme, outputArt)
    themes.push(theme)
  }
  await writeFile(join(outputArt, 'themes.json'), JSON.stringify(themes))
}

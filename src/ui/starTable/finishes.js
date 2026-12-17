import { readyTile, loadTile } from './tiles'
import { engrave } from './engravings.js'
import { inlay } from './inlay.js'
import { map } from './maps.js'

// Felt, rail, inlay, home and away enamel, corner bevel, die cut, insignia.
// Paths share a 48 × 48 engraving die, reused on the rail and centre seal.
const finishes = {
  armored: [
    '#303b3c',
    '#72817a',
    '#eebe67',
    '#ffcb59',
    '#ff8057',
    1.22,
    0.085,
    'M6 9L24 3 42 9V25L24 44 6 25ZM14 17L24 25 34 17M14 24L24 32 34 24',
  ],
  paper: [
    '#f3eddd',
    '#a9ae9e',
    '#faf6dd',
    '#467465',
    '#a6553f',
    0.23,
    0.009,
    'M3 19L44 5 31 42 20 27 44 5 15 24ZM15 24L16 36 21 29',
  ],
  pixel: [
    '#244538',
    '#668359',
    '#d6e48b',
    '#92f18c',
    '#ff946a',
    0.1,
    0.001,
    'M4 13H12V6H36V13H44V25H37V32H30V39H18V32H11V25H4ZM12 19H36M18 10V25H24V32',
  ],
  cute: [
    '#ffd4e1',
    '#d783a2',
    '#fff1d2',
    '#ad497d',
    '#d54e54',
    0.65,
    0.048,
    'M24 42Q-8 20 9 9Q18 3 24 16Q30 3 39 9Q56 20 24 42ZM11 18Q12 13 16 14',
  ],
  'dark-magic': [
    '#2a1b37',
    '#795883',
    '#e5b977',
    '#de9aff',
    '#ff8662',
    1.48,
    0.105,
    'M24 3L37 41 4 17H44L11 41ZM24 3L44 17 37 41H11L4 17Z',
  ],
  'chinese-classical': [
    '#e2e4cf',
    '#42796a',
    '#e4bc75',
    '#186859',
    '#ad493c',
    0.48,
    0.032,
    'M24 3L45 24 24 45 3 24ZM16 16H32V32H16V21H26V26H22',
  ],
  'european-classical': [
    '#ecd9b1',
    '#854d46',
    '#edc67c',
    '#635287',
    '#982e45',
    0.88,
    0.059,
    'M24 44Q14 36 21 29Q7 9 9 28Q-4 17 10 14Q16 12 21 23Q15 12 24 3Q33 12 27 23Q32 12 38 14Q52 17 39 28Q41 9 27 29Q34 36 24 44ZM14 29H34',
  ],
  'summer-beach': [
    '#f4e3bf',
    '#469698',
    '#fff0a8',
    '#147883',
    '#d4633b',
    0.79,
    0.042,
    'M3 31Q12 20 23 30T45 27M4 39Q13 28 23 38T44 35M14 22A11 11 0 1 1 35 23',
  ],
  'winter-snow': [
    '#daeef7',
    '#78a9c7',
    '#f2fdff',
    '#24769e',
    '#a34a62',
    1.08,
    0.084,
    'M24 2V46M5 13L43 35M5 35L43 13M17 7L24 13 31 7M17 41L24 35 31 41M6 21L14 18 13 9M42 27L34 30 35 39M13 39L14 30 6 27M35 9L34 18 42 21',
  ],
  christmas: [
    '#21463b',
    '#873f3d',
    '#fad188',
    '#ace9a1',
    '#ff8271',
    0.7,
    0.045,
    'M24 3L36 18H31L41 29H34L44 39H4L14 29H7L17 18H12ZM24 39V46',
  ],
  halloween: [
    '#30213c',
    '#734d75',
    '#ffac49',
    '#da9bff',
    '#ff8943',
    1.28,
    0.092,
    'M24 12C-2 2 -5 45 24 41C53 45 50 2 24 12L29 3M11 19L18 24H11ZM37 19L30 24H37ZM13 30L21 35 24 31 27 35 35 30',
  ],
  valentines: [
    '#fae3d8',
    '#a14962',
    '#ffd694',
    '#933c69',
    '#ce474d',
    0.94,
    0.054,
    'M16 37Q-4 23 5 15Q10 10 16 18Q23 10 28 15Q37 23 16 37ZM31 31Q11 17 20 9Q25 4 31 12Q38 4 43 9Q52 17 31 31Z',
  ],
  'rainy-courtyard': [
    '#d0e4d7',
    '#558577',
    '#d3c999',
    '#316d57',
    '#98516a',
    0.56,
    0.034,
    'M24 3Q3 32 24 33Q45 32 24 3ZM12 29C-14 40 61 40 36 29M5 36Q24 47 43 36',
  ],
  'modern-city': [
    '#d4e4eb',
    '#688797',
    '#efc394',
    '#276385',
    '#a95438',
    0.34,
    0.018,
    'M3 40H45M7 40V18H16V40M19 40V9L30 5V40M34 40V23H41V40M24 12V28',
  ],
  cyberpunk: [
    '#17192e',
    '#583e80',
    '#ef65cf',
    '#47f9ee',
    '#ff599c',
    1.33,
    0.115,
    'M3 32L19 6H33L17 32ZM15 42L31 16H45L29 42ZM3 40H9M39 7H45',
  ],
}

function describeFinish(id) {
  if (!Object.hasOwn(finishes, id)) return null
  const [field, rim, gold, home, away, cut, slot, path] = finishes[id]
  return { id, field, rim, gold, home, away, cut, slot, path }
}

// Reading the root style after a theme change flushes the entire battlefield
// before its new guardians mount. Keep that read on the async fallback only.
export function readyFinish(id) {
  const finish = describeFinish(id)
  if (!finish) return null
  const tile = readyTile(id)
  return tile ? { ...finish, ...tile } : undefined
}

// A mounted board switches its paint, rims and guardians together. A late
// texture belongs only to this finish; dispose detaches its onWeave callback.
export function switchFinish(id) {
  const ready = readyFinish(id)
  if (ready !== undefined) return ready
  const finish = describeFinish(id)
  void loadTile(id).then(tile => {
    if (!tile) return
    Object.assign(finish, tile)
    finish.onWeave?.()
  })
  return finish
}

export async function loadFinish(id) {
  const finish = describeFinish(id)
  if (!finish) return null
  const style = getComputedStyle(document.documentElement)
  const prop = { armored: '--steel-floor', paper: '--paper-fiber', cute: '--cute-dots' }[id] || '--theme-field-art'
  const tile = style.getPropertyValue(prop).trim()
  finish.cover = !tile || tile === 'none'
  const url = (finish.cover ? style.getPropertyValue('--theme-board-art').trim() : tile).match(
    /^url\(["']?(.*?)["']?\)$/,
  )?.[1]
  if (url) {
    const img = new Image()
    img.src = url
    // Give local art a short head start. A slow optional texture must not
    // trip the watchdog for the entire 3D renderer.
    let timer
    const decoded = img.decode().then(() => {
      finish.image = img
      finish.onWeave?.()
    }).catch(() => { /* Keep the engraved base if the weave is unavailable. */ })
    await Promise.race([decoded, new Promise(resolve => { timer = setTimeout(resolve, 80) })])
    clearTimeout(timer)
  }
  return finish
}

function stamp(c, finish, x, y, size, color) {
  c.save()
  c.translate(x - size / 2, y - size / 2)
  c.scale(size / 48, size / 48)
  c.strokeStyle = color
  c.lineWidth = 2.6
  c.lineJoin = finish.id === 'pixel' ? 'miter' : 'round'
  c.stroke(new Path2D(finish.path))
  c.restore()
}
export function emblem(f) {
  return map(128, 128, (c) => {
    c.fillStyle = f.rim
    c.fillRect(0, 0, 128, 128)
    stamp(c, f, 64, 67, 105, '#15132688')
    stamp(c, f, 64, 63, 105, f.gold)
  })
}
export function fabric(f, scale) {
  return map(
    1600,
    856,
    (c) => {
      c.fillStyle = f.field
      c.fillRect(0, 0, 1600, 856)
      if (f.image) {
        c.globalAlpha = f.cover ? 0.26 : 0.32
        if (f.cover) c.drawImage(f.image, 0, 0, 1600, 856)
        else {
          const pattern = c.createPattern(f.image, 'repeat')
          if (pattern) {
            c.fillStyle = pattern
            c.fillRect(0, 0, 1600, 856)
          }
        }
      }
      const shade = c.createRadialGradient(740, 370, 60, 800, 428, 905)
      shade.addColorStop(0, '#fffae815')
      shade.addColorStop(0.71, '#11102008')
      shade.addColorStop(1, '#11102059')
      c.globalAlpha = 1
      c.fillStyle = shade
      c.fillRect(0, 0, 1600, 856)
      inlay(c, f)
      engrave(c, f)
    },
    scale,
    // Rasterise the repeating SVG once on the CPU before uploading the
    // finished texture. City photographs use the normal drawImage path.
    f.image && !f.cover ? { willReadFrequently: true } : undefined,
  )
}

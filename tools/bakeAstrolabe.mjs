import sharp from 'sharp'
import { fileURLToPath } from 'node:url'

const size = 896
const marks = Array.from({length: 12}, (_, i) => `
  <g transform="rotate(${i * 30})">
    <path d="M-9 -86L0 -103 9 -86 0 -69Z" fill="#844617" fill-opacity=".4" stroke="#ffd476"/>
    <path fill="#fffde8" d="M0 -105L2 -87 10 -85 2 -83 0 -68 -2 -83 -10 -85 -2 -87Z"/>
    <path stroke="#ffce71" d="M-5 -96L0 -107 5 -96M-4 -73L0 -66 4 -73"/>
    <circle r="1.7" cy="-95" transform="rotate(15)" fill="#fff0cb"/>
  </g>`).join('')
const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"
  viewBox="-110 -110 220 220" fill="none" stroke="#ffe8aa" stroke-width=".6">
  <circle r="92" stroke-dasharray=".65 2.36" stroke-width="2.3" stroke="#ffd188"/>
  <circle r="88"/><circle r="85"/><circle r="81" stroke-width=".32"/>
  <circle r="50" stroke-dasharray="2 1" stroke-width=".45"/>
  <path d="M0 -85L74 42H-74ZM0 85L74 -42H-74Z" opacity=".8"/>
  <path d="M0 -79L68 39H-68ZM0 79L68 -39H-68Z" opacity=".6" stroke-width=".3"/>
  ${marks}
</svg>`)
const glow = await sharp(svg).blur(7).tint('#ffac39').png().toBuffer()
await sharp(glow).composite([{input:glow}, {input:svg}]).webp({quality:96, alphaQuality:98})
  .toFile(fileURLToPath(new URL('../src/ui/presentation/astrolabe.webp',import.meta.url)))

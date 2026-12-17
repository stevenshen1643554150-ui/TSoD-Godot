import sharp from 'sharp'
import { fileURLToPath } from 'node:url'

// Only the rigid art is baked. The scene still owns the arc, tumble,
// cast shadow, liquid motion and individual particle lifetimes.
const output = name => fileURLToPath(new URL('../src/ui/presentation/' + name, import.meta.url))
const tile = 256
const art = name => sharp(fileURLToPath(new URL('./throw-art/' + name + '.svg', import.meta.url)),
  { density: 288 }).resize(tile, tile).ensureAlpha()
const names = ['egg', 'cake', 'beer', 'slipper', 'hammer', 'dirt-bomb']
const layers = await Promise.all(names.map(async (name, i) => ({
  input: await art(name).png().toBuffer(), top: 0, left: i * tile,
})))
await sharp({ create: { width: tile * names.length, height: tile, channels: 4, background: '#00000000' } })
  .composite(layers).webp({ lossless: true }).toFile(output('throws.webp'))
for (const name of ['splash', 'ale', 'yolk', 'cream']) {
  await art(name).webp({ lossless: true }).toFile(output('throw-' + name + '.webp'))
}


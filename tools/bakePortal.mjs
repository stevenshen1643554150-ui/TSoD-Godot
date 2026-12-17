// Run from the project root using Playwright and local Chromium.
// Rasterize the existing materials once. Their motion stays on separate layers.
import { createRequire } from 'node:module'
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 384, height: 384 }, deviceScaleFactor: 2 })
  await page.setContent(`<!doctype html><style>
    body { margin: 0; }
.portal-current { position:absolute; inset:0; border-radius:50%; }
.well {
  position: absolute; inset: 8%; border-radius: 50%;
  background: radial-gradient(ellipse at 63% 33%, #8573dd 0%, #482b7a 26%, #211142 62%, #140c25 87%);
  box-shadow: inset 0 0 17px #e1b5ffad, 0 0 25px #9d54f3b3;
}
.portal-depth i, .portal-depth b {
  position: absolute; inset: 0; filter: blur(4px);
  background: radial-gradient(ellipse at 60% 41%, #a28ffaab, transparent 30%),
    radial-gradient(ellipse at 36% 61%, #753abbc2, transparent 33%),
    radial-gradient(ellipse at 70% 75%, #a25bc3ad, transparent 21%),
    repeating-linear-gradient(151deg, transparent 0% 11%, #c3acf33a 15%, transparent 20% 27%);
}
.portal-depth b {
  filter: blur(3px);
  background: linear-gradient(132deg, #c0b9fd, #a288e9 42%, #5e3b9c 65%, #301655);
  clip-path: polygon(0 82%, 14% 64%, 25% 72%, 40% 42%, 52% 64%, 72% 26%, 87% 51%, 100% 37%, 100% 100%, 0 100%);
}
.portal-current {
  box-shadow: inset 0 0 10px #d779f58c, 0 0 18px #9a5ef37d;
  background: conic-gradient(from 25deg, transparent, #b27bff95, #e1caff, #9d57f69c, transparent 43%, #c28bffb5 63%, #c9abfc 75%, transparent 89%);
  mask-image: radial-gradient(transparent 62%, #000 65%, #000 69%, transparent 72%);
}
</style><div class="portal-depth"></div>`)
  for (const [name, markup] of [
    ['well', '<div class="well"></div>'], ['haze', '<i></i>'],
    ['horizon', '<b></b>'], ['current', '<div class="portal-current"></div>'],
  ]) {
    await page.locator('.portal-depth').evaluate((node, html) => { node.innerHTML = html }, markup)
    const png = await page.screenshot({ omitBackground: true })
    await sharp(png).webp({ quality: 96, alphaQuality: 100 })
      .toFile(fileURLToPath(new URL('../src/ui/presentation/portal-' + name + '.webp', import.meta.url)))
  }
} finally {
  await browser.close()
}

// Bake the rigid surfaces at 4x. Keep the expressive paths and glow live.
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
import { writeFile } from 'node:fs/promises'
const asset = name => fileURLToPath(new URL('../src/ui/starTable/' + name, import.meta.url))
const defs = `<defs>
      <radialGradient id="skin" cx=".48" cy=".2" r=".82">
        <stop stop-color="#ffdc79"/><stop offset=".23" stop-color="#ff9225"/>
        <stop offset=".58" stop-color="#cf4513"/><stop offset=".86" stop-color="#782034"/>
        <stop offset="1" stop-color="#35112e"/>
      </radialGradient>
      <linearGradient id="rim" x2="0" y2="1">
        <stop stop-color="#ffe99d"/><stop offset=".36" stop-color="#ed7425"/>
        <stop offset=".75" stop-color="#672232"/><stop offset="1" stop-color="#a667be"/>
      </linearGradient>
</defs>`
const shell = `
      <path d="M74 39 Q92 25 78 9 L94 3 Q96 21 112 33Z" fill="#513038" stroke="#281332" stroke-width="4"/>
      <path d="M84 10 L91 7 97 25 91 21Z" fill="#b19252"/>
      <g fill="url(#skin)" stroke="url(#rim)" stroke-width="2">
        <ellipse cx="43" cy="76" rx="28" ry="42"/>
<ellipse cx="137" cy="76" rx="28" ry="42"/>
<ellipse cx="64" cy="76" rx="28" ry="50"/>
<ellipse cx="116" cy="76" rx="28" ry="50"/>
<ellipse cx="90" cy="76" rx="30" ry="54"/>
      </g>
      <path d="M28 53 Q34 36 48 38 M52 40 Q62 27 72 31 M77 35 Q87 21 98 31 M114 31 Q124 30 130 40" fill="none" stroke="#ffe597" stroke-width="3" stroke-linecap="round" opacity=".72"/>
`
const collar = `
      <path d="M56 116 Q21 115 3 80 L13 84 Q1 67 5 41 Q17 51 24 48 Q18 28 37 15 Q33 36 66 40" fill="#321b39" stroke="url(#rim)" stroke-width="2"/>
      <path d="M48 104 Q9 90 12 61 M63 48 C42 13 68 2 72 16 Q74 26 65 21" fill="none" stroke="#fdac49" stroke-width="2"/>
`
for (const [name, body] of [['shell', shell], ['collar', collar + '<g transform="translate(180) scale(-1 1)">' + collar + '</g>']]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="560" viewBox="0 0 180 140">${defs}${body}</svg>`
  await sharp(Buffer.from(svg)).webp({ lossless: true }).toFile(asset('jack-' + name + '.webp'))
}

// Keep a square icon in a variable-width repeating cell.
const icon = await sharp(asset('lantern.svg'), { density: 288 }).resize(96,96).png().toBuffer()
const dim = await sharp(icon).grayscale().linear(.53).png().toBuffer()
for (const [mode, png] of [['light', icon], ['dim', dim]]) {
  const data = png.toString('base64')
  await writeFile(asset('jack-' + mode + '.svg'), '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 48 48"><image width="48" height="48" xlink:href="data:image/png;base64,' + data + '"/></svg>')
}

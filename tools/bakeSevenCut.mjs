// A tapered hot seam, diffraction lines and broad red bloom. Compositing
// a single strip keeps each pass independent of the screen diagonal.
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'

const width = 1536, height = 96
const pixels = Buffer.alloc(width * height * 4)
const bell = d => Math.exp(-d*d)
const clamp = x => Math.max(0, Math.min(1, x))
for (let x = 0; x < width; x++) {
  const u = (x+.5) / width
  const taper = Math.sin(Math.PI * u) ** .68
  const front = bell((u-.88)/.082)
  for (let y = 0; y < height; y++) {
    const v = (y+.5-height/2) / 8
    const radius = taper * (.46 + .15*Math.sin(5*u)) + front*.22
    const edge = clamp((radius-Math.abs(v)) * 6 + .5)
    const thread = .64 * bell((v-.52-.44*(1-u))/.085)*bell((u-.73)/.15)
      + .77 * bell((v+.34+1.6*(u-.8)**2)/.06)*bell((u-.44)/.21)
    const heat = bell(v/.96)*.73 + edge*.56 + thread + front*.19
    const white = clamp(heat)
    const i = (y*width+x)*4
    pixels[i] = 241 + white*14
    pixels[i+1] = 23 + white*229
    pixels[i+2] = 52 + white*186
    pixels[i+3] = 255 * clamp(heat + .57*bell(v/2.63)) * clamp(taper*1.72)
  }
}
await sharp(pixels, {raw: {width, height, channels: 4}}).webp({lossless:true})
  .toFile(fileURLToPath(new URL('../src/ui/presentation/seven-cut.webp', import.meta.url)))


const spark = Buffer.alloc(96*96*4)
for (let y=0;y<96;y++) for(let x=0;x<96;x++) {
  const d = Math.hypot(x-47.5,y-47.5)/48
  const i = (y*96+x)*4
  spark[i] = 255
  spark[i+1] = 22+230*bell(d/.24)
  spark[i+2] = 40+210*bell(d/.17)
  spark[i+3] = 255*clamp(.65*bell(d/.4)+.94*bell(d/.16))
}
await sharp(spark,{raw:{width:96,height:96,channels:4}}).webp({lossless:true})
  .toFile(fileURLToPath(new URL('../src/ui/presentation/seven-flare.webp',import.meta.url)))

// Bake seven individual fractures at twice portrait resolution. Strokes
// stay aligned to the impact axis while their offshoots break up the star.
const scars = []
for (let n=0;n<7;n++) {
  let seed = 910+n
  const rand = () => (seed = seed*16807%2147483647)/2147483647
  const fault = [[0,48]]
  const chips = []
  for (let j=1;j<24;j++) {
    const x = j*32+rand()*12-6
    const y = 48+(rand()-.5)*8*Math.min(1,Math.abs(x-384)/88)
    fault.push([x,y])
    if (j%3===n%3 && Math.abs(x-384)>40) {
      const d = rand()>.5?1:-1
      const u = x+(x<384?-1:1)*(10+rand()*21)
      const v = y+d*(6+rand()*9)
      chips.push(`M${x} ${y} L${u} ${v} l${u-x} ${d*2} l${(u-x)*.35} ${d*9}`)
    }
  }
  fault.push([768,48])
  const seam = 'M'+fault.join(' L')
  const ink = `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="96">
    <g fill="none" stroke-linejoin="round">
      <path d="${seam}" stroke="#ff270d" stroke-width="19" opacity=".58"/>
      <path d="${seam}" stroke="#400b19" stroke-width="10"/>
      <path d="${chips.join(' ')}" stroke="#741722" stroke-width="4"/>
      <path d="${chips.join(' ')}" stroke="#ffbe92" stroke-width="1.8"/>
      <path d="${seam}" stroke="#ff6938" stroke-width="5"/>
      <path d="${seam}" stroke="#fff1d2" stroke-width="2.8" transform="translate(0,-1)"/>
    </g></svg>`
  const input = Buffer.from(ink)
  const glow = await sharp(input).blur(8).png().toBuffer()
  scars.push({input:glow,left:0,top:96*n},{input,left:0,top:96*n})
}
await sharp({create:{width:768,height:96*7,channels:4,background:'#0000'}})
  .composite(scars).webp({lossless:true})
  .toFile(fileURLToPath(new URL('../src/ui/presentation/seven-scars.webp',import.meta.url)))

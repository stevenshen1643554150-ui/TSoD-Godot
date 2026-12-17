// Linear-light falloff is encoded in the alpha channel. All moving elements
// are independent layers so the source, target and screen size can vary.
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'

const clamp = x => Math.max(0, Math.min(1, x))
const bell = d => Math.exp(-d*d)
const smooth = x => clamp(x)**2 * (3 - 2*clamp(x))

async function paint(name, width, height, shader) {
  const pixels = Buffer.alloc(width*height*4)
  for (let j=0; j<height; j++) for (let i=0; i<width; i++) {
    const [intensity, white] = shader((i+.5)/width, (j+.5)/height)
    const p = (j*width+i)*4
    pixels[p] = 255
    pixels[p+1] = 161 + 94*clamp(white*1.35)
    pixels[p+2] = 43 + 212*clamp(white)
    pixels[p+3] = 255*clamp(intensity)
  }
  await sharp(pixels, {raw: {width,height,channels:4}}).webp({quality:95,alphaQuality:98})
    .toFile(fileURLToPath(new URL('../src/ui/presentation/platinum-'+name+'.webp',import.meta.url)))
}

// A bundle of fine diverging rays. The outer strands fade before reaching
// the far cap, so even a short beam dissolves into the target.
await paint('ray',1024,384,(u,v)=>{
  const y = 2*v-1, r = Math.abs(y)
  const spread = .024+.64*u**.86
  const d = y/spread
  const hot = bell(d*3.1)
  let strands = 0
  for (let i=0; i<13; i++) {
    const p = (i-6)*.17 + .031*Math.sin(i*37)
    strands += bell((d-p)*69)*(.38+.25*Math.sin(i*41+u*5))
  }
  const ends = smooth(u*46)*smooth((1-u)*7)
  const core = .69*bell(d*1.38)+.54*hot+strands
  const bloom = .34*bell(r/(spread*.97+.11))
  const hotLine = .91*bell(r/(.006+u*.026))
  return [(core+bloom+hotLine)*ends*smooth((1-r)*6), .25+.57*hot+.36*hotLine+.46*strands]
})

await paint('column',384,768,(u,v)=>{
  const x = 2*u-1
  const width = .91-.32*v
  const d = x/width
  const halo = .6*bell(d*3)+.19*bell(d*1.65)
  const shaft = .96*bell(d*10)
  const rails = .58*bell((Math.abs(d)-.43)*72)+.27*bell((Math.abs(d)-.56)*92)
  const threads = (.1+.08*Math.sin(v*17+d*3))*(.5+.5*Math.cos(d*121))**8*bell(d*2.7)
  return [(halo+shaft+rails+threads)*smooth((1-v)*6)*smooth((1-Math.abs(x))*8), .31+.75*shaft+.42*rails]
})

await paint('nova',512,512,(u,v)=>{
  const x = 2*u-1, y = 2*v-1
  const r = Math.hypot(x,y), a = Math.atan2(y,x)
  const bloom = .78*bell(r*2.6)+.28*bell(r*1.74)
  const flare = bell(y*69)*bell(x*2.1)+bell(x*57)*bell(y*2.6)
  const facets = (.5+.5*Math.cos(a*12))**9*bell(r*2.7)
  const core = bell(r*5)
  return [(bloom+core+.44*facets+flare)*smooth((1-r)*4), .21+1.35*core+flare+.36*facets]
})

await paint('ring',512,512,(u,v)=>{
  const r = Math.hypot(2*u-1,2*v-1)
  const edge = bell((r-.78)*138)
  return [edge + .46*bell((r-.78)*22) + .35*bell((r-.73)*188), .3+.7*edge]
})


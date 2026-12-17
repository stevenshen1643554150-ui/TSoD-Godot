import sharp from 'sharp'
import { fileURLToPath } from 'node:url'

// Each texture spans twice the viewport. Its centre is positioned at the
// impact point, including off-centre portraits in multi-seat knockouts.
const gradients = {
  virgo: [[0,'fff3cc76'],[.25,'ffcb6840'],[.64,'1717259c'],[1,'070813cc']],
  mordred: [[0,'2c0917ff'],[.70,'04030bff']],
  hole: [[0,'12091a38'],[.68,'050413eb']],
}
const size = 320
for (const [name, stops] of Object.entries(gradients)) {
  const pixels = Buffer.alloc(size*size*4)
  const colors = stops.map(([t,h]) => [t,Buffer.from(h,'hex')])
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const d = Math.hypot(x+.5-size/2,y+.5-size/2)*Math.SQRT2*2/size
    const j = colors.findIndex(([t])=>t>=d)
    const [a,c] = colors[j>0 ? j-1 : colors.length-1]
    const [b,e] = colors[j>0 ? j : colors.length-1]
    const k = a===b ? 0 : (d-a)/(b-a)
    const alpha = c[3]*(1-k)+e[3]*k
    const i = (y*size+x)*4
    pixels[i+3] = Math.round(alpha)
    for (let channel=0;channel<3;channel++)
      pixels[i+channel] = Math.round((c[channel]*c[3]*(1-k)+e[channel]*e[3]*k)/alpha)
  }
  await sharp(pixels, {raw: {width:size,height:size,channels:4}}).webp({lossless:true})
    .toFile(fileURLToPath(new URL('../src/ui/presentation/light-'+name+'.webp',import.meta.url)))
}

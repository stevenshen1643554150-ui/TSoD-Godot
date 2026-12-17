// Polar ribbons for the two faces of the accretion disk. Both halves sample
// the same texture so that the hot arcs pass continuously behind the horizon.
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'

const size = 768
const data = Buffer.alloc(size * size * 4)
const clamp = x => Math.max(0, Math.min(1, x))
const bell = x => Math.exp(-x*x)
for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    const u = (x + .5) / size * 2 - 1
    const v = (y + .5) / size * 2 - 1
    const r = Math.hypot(u, v)
    if (r > 1 || r < .45) continue
    const a = Math.atan2(v, u)
    const w = r + .011 * Math.sin(3*a + r*22) + .008 * Math.cos(5*a - r*40)
    const flow = a + w * 9
    const threads = .42 * Math.sin(137*w + 2*a) + .24 * Math.sin(301*w - 3*a) + .19 * Math.cos(549*w + 4*a)
    const hot = clamp(.45 + .46*Math.sin(flow*2) + .17*Math.cos(3*flow + 1.8))
    const falloff = .52 * bell((w-.724)/.115) + .43 * bell((w-.69)/.033)
    const rim = bell((w-.66)/.009) + .56*bell((w-.802)/.006)
    const intensity = clamp((falloff*(1+threads*.68) + rim) * (.3+.89*hot))
    const white = clamp(intensity**2 + rim*.32)
    const cool = clamp((w-.68)*5 + .37*Math.sin(flow) + .24)
    const i = (y*size+x)*4
    data[i] = 255 - 117*cool*(1-white)
    data[i+1] = 121 + 134*white + 38*cool*(1-white)
    data[i+2] = 65 + 190*(cool + (1-cool)*white)
    data[i+3] = 255*intensity*clamp((1-r)*15)*clamp((r-.45)*12)
  }
}
await sharp(data, {raw: {width: size, height: size, channels: 4}})
  .webp({quality: 94, alphaQuality: 96})
  .toFile(fileURLToPath(new URL('../src/ui/presentation/accretion.webp', import.meta.url)))


// Lensed background and dark horizon. Bake the light falloff once to avoid
// compiling conic gradients, blur and blend shaders at the instant of impact.
for (const part of ['halo', 'horizon']) {
  data.fill(0)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + .5) / size * 2 - 1
      const v = (y + .5) / size * 2 - 1
      const r = Math.hypot(u, v)
      if (r >= 1) continue
      const a = Math.atan2(v, u)
      const i = (y * size + x) * 4
      if (part === 'horizon') {
        const d = r - .44
        const flare = bell(d/.013)
        const corona = bell(d/.06)
        const rim = bell((d+.016)/.031)
        data[i] = 255 * clamp(.29 * bell(d/.19) + .28*rim + .64*flare)
        data[i+1] = 255 * clamp(.13 * bell(d/.17) + .14*rim + .67*flare)
        data[i+2] = 255 * clamp(.53 * bell(d/.19) + .19*rim + .23*flare)
        data[i+3] = 255 * (d < 0 ? 1 : clamp(.58*bell(d/.18) + .63*corona))
      } else {
        const phase = a + .68 + (r-.52) * 2.8
        const hot = .5 + .5*Math.sin(phase)
        const arc = .5 + .5*Math.cos(phase*2)
        const thread = .09*Math.sin(r*134 + a*3) + .055*Math.cos(r*223 - a*2)
        const crest = bell((r-.518)/.055)
        const light = clamp(.09 + .65*arc + .45*crest + thread)
        data[i] = 255 * clamp(.3 + .58*hot + light*.39)
        data[i+1] = 255 * clamp(.21 + .6*light)
        data[i+2] = 255 * clamp(.7 - .48*hot + .43*light)
        data[i+3] = 255 * clamp(light*(bell((r-.56)/.179) + .23*crest)*clamp((1-r)*9))
      }
    }
  }
  await sharp(data, {raw: {width: size, height: size, channels: 4}})
    .webp({quality: 94, alphaQuality: 96})
    .toFile(fileURLToPath(new URL('../src/ui/presentation/accretion-' + part + '.webp', import.meta.url)))
}

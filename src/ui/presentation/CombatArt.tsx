import { policy, onRelease } from '../performancePolicy'
import { plume, prepareThermal, releaseThermal } from './thermal'
import { illuminate, lightColor } from './ImpactLight'
import { useLayoutEffect, useRef } from 'react'
import { battleVisualBudget, effectFrameClock } from './visualBudget'
import { isSkillRayEffect, skillRayColors } from './UtilityEffects'
import { projectileContact, siphonContact, type VisualEffect } from './visualEffects'

type Ctx = CanvasRenderingContext2D
type Point = { x: number; y: number }
type Paint = string | CanvasGradient
const styles = new Set<VisualEffect>([
  'block-break',
  'hammer',
  'blast',
  'large-blast',
  'mushroom-blast',
  'quake-fissure',
  'heavy',
  'steal',
  'slash',
  'claw',
  'fire',
  'ice',
  'poison',
  'lightning',
  'judgement-lightning',
  'execution-lightning',
  'heal-gold',
  'heal-green',
  'buff-up',
  'buff-gold',
  'debuff-down',
  'debuff-black',
  'wake',
  'mark',
])
export const usesCombatArt = (name: VisualEffect) => styles.has(name) || isSkillRayEffect(name)
const { sin, cos, PI, max, min } = Math
const tau = PI * 2
const sat = (x: number) => min(1, max(0, x))
const out = (x: number) => 1 - (1 - sat(x)) ** 3
const fade = (x: number, start = 0.6) => 1 - sat((x - start) / (1 - start))
const seeds = Array.from({ length: 384 }, (_, i) => {
  const x = sin(i * 83.97 + 12.21) * 31753.47
  return x - Math.floor(x)
})
const rand = (i: number) => seeds[i % seeds.length]

function fill(c: Ctx, paint: Paint, alpha = 1) {
  const a = c.globalAlpha
  c.globalAlpha *= sat(alpha)
  c.fillStyle = paint
  c.fill()
  c.globalAlpha = a
}
function line(c: Ctx, paint: Paint, width: number, alpha = 1) {
  if (width <= 0) return
  const a = c.globalAlpha
  c.globalAlpha *= sat(alpha)
  c.strokeStyle = paint
  c.lineWidth = width
  c.stroke()
  c.globalAlpha = a
}
function poly(c: Ctx, paint: Paint, ...xy: number[]) {
  c.beginPath()
  for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1])
  c.closePath()
  fill(c, paint)
}
function haze(c: Ctx, x: number, y: number, r: number, color: string, a: number) {
  if (a <= 0 || r <= 0) return
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, 'transparent')
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  fill(c, g, a)
}
function star(c: Ctx, x: number, y: number, r: number, color: string) {
  poly(
    c,
    color,
    x - r,
    y,
    x - r * 0.13,
    y - r * 0.14,
    x,
    y - r * 1.35,
    x + r * 0.13,
    y - r * 0.14,
    x + r,
    y,
    x + r * 0.13,
    y + r * 0.14,
    x,
    y + r * 1.35,
    x - r * 0.13,
    y + r * 0.14,
  )
}
function sparks(c: Ctx, t: number, color: string, n: number, radius = 120, gravity = 76) {
  for (let i = 0; i < n; i++) {
    const u = (t - rand(i) * 0.08) / (0.47 + rand(i + 30) * 0.53)
    if (u <= 0 || u >= 1) continue
    const a = i * 2.39996,
      d = radius * (0.26 + rand(i + 72) * 0.74)
    const x = cos(a) * d * out(u),
      y = sin(a) * d * out(u) + gravity * u * u
    c.save()
    c.translate(x, y)
    c.rotate(a + u * rand(i + 90) * 5)
    c.globalAlpha *= fade(u, 0.4)
    const w = (0.38 + rand(i + 55) * 1.12) * (1 - u)
    poly(c, i % 3 ? color : '#fff8d5', -w * (2 + 5 * (1 - u)), 0, 0, -w, w * 1.5, 0, 0, w)
    c.restore()
  }
}
function fracture(c: Ctx, t: number, n: number) {
  c.save()
  c.scale(1, 0.55)
  for (let i = 0; i < n; i++) {
    c.rotate(2.4)
    const reach = out(t * 3 - rand(i) * 0.35) * (65 + rand(i + 18) * 84)
    if (!reach) continue
    c.beginPath()
    c.moveTo(0, 0)
    for (let j = 1; j <= 7; j++) {
      const x = (j * reach) / 7,
        y = (rand(i * 7 + j) - 0.5) * reach * 0.21
      c.lineTo(x, y)
      if (j === 4) {
        c.lineTo(x + reach * 0.22, y + reach * 0.19)
        c.moveTo(x, y)
      }
    }
    line(c,'#110e18',9*fade(t),.76)
    c.save()
    c.translate(0,-2.8)
    line(c,'#b19b7c',2.4*fade(t),.75)
    c.restore()
    line(c, '#301b22', 4.5 * fade(t), 0.9)
    line(c, '#ff9344', 1.6 * fade(t))
    line(c, '#fff4bd', fade(t))
  }
  c.restore()
}

// A broken, expanding rim with calligraphic tips. Width falls off along each arc.
function wave(c: Ctx, t: number, r: number, color: string, tilt = 0.34) {
  if (t <= 0 || t >= 1) return
  c.save()
  c.scale(1, tilt)
  c.globalAlpha *= fade(t, 0.18)
  const d = r * out(t)
  for (let i = 0; i < 5; i++) {
    c.rotate(tau / 5)
    c.beginPath()
    c.arc(0, 0, d, 0.12, 1.31)
    c.quadraticCurveTo(d * 0.9, d * 0.7, d * cos(0.12), d * sin(0.12))
    fill(c, color, 0.72)
    c.beginPath()
    c.arc(0, 0, d, 0.04, 1.25)
    line(c, '#fff6ce', 1.8)
  }
  c.restore()
}

function ramp(c: Ctx, x: number, y: number, xx: number, yy: number, ...colors: string[]) {
  const g = c.createLinearGradient(x, y, xx, yy)
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v))
  return g
}

function brokenWard(c:Ctx,t:number,n:number) {
  const fall=sat((t-.21)/.79)
  const split=out(fall)
  const scale=.62+.38*out(t*5)-.08*Math.sin(split*PI)
  c.save()
  c.scale(scale,scale)
  for(const dir of [-1,1]){
    c.save()
    c.translate(dir*split*53,fall*fall*92-26*split)
    c.rotate(dir*(split*.32+fall*.53))
    c.globalAlpha*=fade(fall,.29)
    // The two rims share the same fracture line until impact.
    c.beginPath()
    c.moveTo(0,-70)
    c.quadraticCurveTo(dir*29,-51,dir*59,-50)
    c.bezierCurveTo(dir*57,17,dir*51,48,0,76)
    c.lineTo(9,32); c.lineTo(-8,23); c.lineTo(8,-5)
    c.lineTo(-6,-18); c.lineTo(3,-47); c.closePath()
    line(c,'#122747',8)
    line(c,ramp(c,0,-66,25,72,'#fffada','#b18a57','#ffeda3','#785739'),5)
    fill(c,ramp(c,dir*54,-54,0,69,'#9bdeee','#1d5983','#123456','#4e97ac'))
    c.clip()
    c.scale(dir,1)
    poly(c,'#b3f6ff33',0,-65,53,-45,0,28)
    poly(c,'#060f2d72',0,28,53,-45,50,53,0,75)
    c.beginPath()
    c.moveTo(0,-58);c.lineTo(47,-40);c.quadraticCurveTo(46,34,0,61)
    line(c,'#afefff',2,.76)
    poly(c,'#ffecab',0,-35,31,-12,14,-9,0,30)
    poly(c,'#874521',0,-25,19,-13,8,-12,0,17)
    c.restore()
  }
  c.restore()
  if(fall>0){
    haze(c,0,0,94,'#81f1ff',1-sat(fall*3))
    star(c,0,0,56*(1-sat(fall*4)),'#fff')
    sparks(c,fall,'#a2edff',n,128,112)
    for(let i=0;i<n/2;i++){
      const a=i*2.4,r=split*(38+rand(i)*95)
      crystal(c,cos(a)*r,sin(a)*r+60*fall*fall,(3+rand(i+9)*7)*fade(fall,.31),a+fall*8,'#75deff')
    }
  }
}

function hammer(c:Ctx,t:number) {
  const p=sat(t/projectileContact)
  const u=sat((t-projectileContact)/(1-projectileContact))
  const swing=1.48*(1-p**2.5)+.22*sin(u*13)*Math.exp(-u*5)
  const lift=32*out(u*2.6)+42*u*u
  c.save()
  c.globalAlpha*=fade(u,.19)
  c.translate(123, -31-lift)
  if (p>.48 && u<.24) {
    for(let i=0;i<5;i++){
      c.beginPath()
      c.arc(0,0,110+9*i,PI+swing,PI+swing+1.05*p)
      line(c,i%2?'#ffbc5f':'#e5f6ff',i===2?6:1.4,.33*fade(u/.24,.1))
    }
  }
  c.rotate(swing)
  c.translate(-123,0)
  c.rotate(.06+.19*u)
  // Rotate a chamfered steel billet around the handle. Each facet samples
  // a fixed studio reflection rather than rotating a painted highlight.
  const roll=.32+.42*(1-p)-.36*sin(9*u)*Math.exp(-3*u)
  const grip=ramp(c,0,-10,0,10,'#24141a','#ac6942','#74412f','#381e22','#211827')
  poly(c,grip,25,-10,145,-9,145,9,25,10)
  for(let i=0;i<9;i++){
    const x=65+8*i
    poly(c,'#190f1999',x,-9,x+2,-9,x+7,9,x+5,9)
  }
  const gold=ramp(c,0,-14,0,14,'#754029','#ffda86','#fff5b0','#975324','#523333','#ce9653')
  for(const x of [44,135])poly(c,gold,x,-14,x+11,-14,x+11,14,x,14)
  const profile=[[-44,-36],[-36,-44],[36,-44],[44,-36],[44,23],[36,31],[-36,31],[-44,23]]
  const vertex=(x:number,i:number):[number,number]=>{
    const [y,z]=profile[i%8]
    const depth=y*sin(roll)+z*cos(roll)
    return [x+depth*.21,y*cos(roll)-z*sin(roll)]
  }
  for(const i of [1,2,3,4,5,6,7,0]){
    const a=vertex(-34,i), b=vertex(-34,i+1)
    if(b[1]>=a[1])continue
    const l=sin(roll+i*PI/4)
    const metal=ramp(c,-32,a[1],19,b[1],
      l<-.3?'#344058':'#8299b2','#253349','#647b98',l<-.4?'#a1b9cc':'#e5efe9','#52637d')
    poly(c,metal,...a,...b,...vertex(35,i+1),...vertex(35,i))
    for(const x of [-36,26]){
      poly(c,ramp(c,x,a[1],x,b[1],'#67432e','#d1944c','#fff0ad','#b27036'),...vertex(x,i),...vertex(x,i+1),...vertex(x+10,i+1),...vertex(x+10,i))
      poly(c,'#fffae697',...vertex(x,i),...vertex(x,i+1),...vertex(x+1.5,i+1),...vertex(x+1.5,i))
    }
  }
  poly(c,ramp(c,-44,-32,-32,41,'#cad9df','#586a82','#20334e','#a6b0bd'),...profile.flatMap((_,i)=>vertex(-36,i)))
  c.restore()
}

// Layered flame silhouettes. The crown lifts away from the stem on the final beat.
function detonate(c: Ctx, t: number, n: number, mushroom: boolean, variation: number) {
  if (t < 0.14) {
    const charge = t / .14
    haze(c, 0, 0, 48 - 27 * charge, '#ff782d', charge * .65)
    for (let i=0; i<6; i++) {
      const a=i*2.4+variation, d=57*(1-charge)
      star(c, cos(a)*d, sin(a)*d, charge*4, '#ffd392')
    }
    star(c, 0, 0, charge ** 3 * 25, '#fff2b0')
    return
  }
  const u = (t - 0.14) / 0.86,
    r = out(u * 3.4),
    h = mushroom ? 111 * out(u * 2.35) : 26 * u
  // A fast pressure front peels off before the hot core rolls upward.
  wave(c, u * 1.88, 169, '#ffa237')
  if (u < .42) {
    c.save()
    c.globalAlpha *= (1-u/.42) ** 2
    const radius = 19 + 142 * out(u*3.1)
    for (let i=0; i<(n<=10 ? 9 : 16); i++) {
      const a=i*2.4+variation, len=radius*(.54+.53*rand(i+8))
      c.save()
      c.rotate(a)
      c.beginPath()
      c.moveTo(len*.18,-9)
      c.quadraticCurveTo(len*.51,-2,len,rand(i)*12)
      c.lineTo(len*.42,4)
      c.lineTo(len*.27,13)
      c.closePath()
      fill(c, ramp(c,0,0,len,0,'#fffbd5','#ffbd47','#fd522600'))
      c.restore()
    }
    haze(c,0,0,86,'#fff3b7',.96)
    c.restore()
  }
  c.save()
  c.globalAlpha *= fade(u, 0.44)
  if (mushroom) {
    for (let i = 0; i < 3; i++) {
      const w = (38 - 11 * i) * r
      c.beginPath()
      c.moveTo(-w * 1.7, 4)
      c.bezierCurveTo(w, -h * 0.19, -w, -h * 0.86, -w * 2, -h)
      c.lineTo(w * 2, -h)
      c.bezierCurveTo(w, -h * 0.86, -w, -h * 0.19, w * 1.7, 4)
      fill(c, ramp(c, 0, -h, 0, 9, '#73224a', '#ff6434', ['#e93632', '#ff9424', '#fff9bd'][i], '#ff6a1200'))
      if (i === 2) haze(c, 0, -h * 0.4, 48, '#ffb62e', 0.86)
    }
    wave(c, u * 1.18, 98, '#ff9944')
  }
  c.translate(0, -h)
  c.scale(r, mushroom ? r * 0.53 : r * 0.87)
  if (mushroom) wave(c, u * 1.22, 170, '#ffbd5e', 0.49)
  // Hot gas rolls over its outer rim. The cap broadens while the
  // underside cools, leaving separate curls rather than one fading disc.
  const lobes = (mushroom ? 12 : 9) - (n<=10 ? 2 : 0)
  for (let i=0;i<lobes;i++) {
    // Each detonation keeps the same flash frame, then rolls into a
    // different silhouette. Seed from the target and never from wall time.
    const seed = i + Math.round(variation*variation*137)
    const age = sat((u-(.09+.13*Math.abs(variation))*rand(seed))*1.21)
    if (!age) continue
    const a = i*tau/lobes + .42*rand(seed+20) + age*(.29+variation*.48)
    const reach = out(age*2.7)*(mushroom ? 94 : 44+rand(seed+8)*68)
    const x = cos(a)*reach + variation*age*22
    const y = sin(a)*reach - (mushroom ? 22 : 52+variation*19)*age
    const size = (43+rand(seed+33)*49)*out(age*4)*(1+variation*.16*sin(i*7))
    const spin = a+age*(i%2 ? 1 : -1)
    plume(c,'ash',age,x,y,size*1.16,size,spin,.8*sat(age*3)*fade(age,.53))
    plume(c,'flame',age,x*.87,y*.84,size,size*.94,spin,fade(age,.14)**2)
  }
  plume(c,'flame',u,0,0,114,106,-u*1.3,fade(u,.28))
  c.globalCompositeOperation = 'lighter'
  haze(c, 0, 0, 113, '#ff962a', fade(u, 0.25))
  star(c, 0, 0, 34 * fade(u, 0.28), '#fffce6')
  c.restore()
  // Dense chips retain momentum after the flash. Their narrow hot edges
  // turn away as they tumble and fall back onto the table.
  for (let i=0;i<min(n,14);i++) {
    const age=sat((u-.04*rand(i+7))*1.12)
    if (!age || age===1) continue
    const a=2.4*i+variation, d=out(age*1.25)*(64+rand(i+29)*112)
    c.save()
    c.translate(cos(a)*d, sin(a)*d*.55-192*age*(1-age)+66*age*age)
    c.rotate(a+age*(i%2 ? 11 : -14))
    c.scale(.48+rand(i+11), .4+.6*Math.abs(cos(age*12+i)))
    c.globalAlpha *= fade(age,.49)
    c.beginPath()
    c.moveTo(-8,0); c.lineTo(1,-4); c.lineTo(6,1); c.lineTo(-2,3); c.closePath()
    fill(c,ramp(c,0,-4,0,3,'#fff498','#f77726','#642336','#261724'))
    c.restore()
  }
  sparks(c, u, '#ffce60', n, 167)
}

function cut(c: Ctx, t: number, style: VisualEffect, n: number) {
  const claw = style === 'claw'
  const color = claw ? '#ff3857' : '#ff9226'
  c.save()
  c.rotate(-0.72)
  for (let i = 0; i < (claw ? 3 : 1); i++) {
    const u = sat((t - i * 0.045) * 1.5),
      head = out(u * 2),
      tail = out((u - 0.29) * 1.41)
    const bend = claw ? 28 : 51
    const y = (s: number) => bend * (s * s - 1) + (claw ? (i - 1) * 25 : 0)
    const w = (claw ? 8 : 22) * sin(PI * u)
    const a = tail * 2 - 1,
      b = head * 2 - 1
    for (const f of [1, 0.53, 0.17]) {
      c.beginPath()
      c.moveTo(a * 131, y(a))
      c.quadraticCurveTo((a + b) * 65.5, bend * (a * b - 1) + y(1) - w * f, b * 131, y(b))
      c.quadraticCurveTo((a + b) * 65.5, bend * (a * b - 1) + y(1) + w * f * 1.7, a * 131, y(a))
      fill(c, f === 1 ? color : '#fffbe4', f === 1 ? 0.83 : 0.96)
    }
    haze(c, b * 131, y(b), 29, color, 1 - u)
    star(c, b * 131, y(b), 15 * sin(PI * u), '#ffffff')
  }
  c.restore()
  sparks(c, (t - 0.14) / 0.86, color, n, 102, 40)
}

function crystal(c: Ctx, x: number, y: number, r: number, a: number, color: string) {
  if (r < 0.1) return
  c.save()
  c.translate(x, y)
  c.rotate(a)
  const g = c.createLinearGradient(-r, 0, r, 0)
  ;['#1b183c', color, '#f7ffff', color, '#27204b'].forEach((v, i) => g.addColorStop(i / 4, v))
  poly(c, g, 0, -r * 1.72, r, 0, 0, r * 1.3, -r, 0)
  poly(c, '#f8ffffb0', 0, -r * 1.72, -0.3 * r, 0.14 * r, -r, 0)
  poly(c, '#25134690', r, 0, -0.3 * r, 0.14 * r, 0, r * 1.3)
  line(c, color, 0.55)
  c.restore()
}

function sigil(c: Ctx, t: number, r: number, color: string) {
  c.save()
  c.rotate(t * 1.55)
  for (const k of [0.78, 0.86, 1]) {
    c.beginPath()
    c.arc(0, 0, r * k, 0, tau)
    line(c, color, k === 1 ? 1.6 : 0.6, 0.89)
  }
  for (let i = 0; i < 48; i++) {
    c.rotate(tau / 48)
    c.beginPath()
    c.moveTo(r * 0.88, 0)
    c.lineTo(r * (i % 4 ? 0.94 : 1.04), 0)
    line(c, '#fff6ce', i % 4 ? 0.65 : 1.45)
    if (i % 8 === 0) crystal(c, r, 0, r * 0.075, PI / 2, color)
  }
  c.rotate(-t * 3)
  for (let i = 0; i < 6; i++) {
    c.rotate(PI / 3)
    c.beginPath()
    c.moveTo(r * 0.15, -r * 0.55)
    c.quadraticCurveTo(r * 0.85, -r * 0.35, r * 0.77, 0)
    c.quadraticCurveTo(r * 0.52, r * 0.12, r * 0.26, 0)
    line(c, color, 1.1)
  }
  c.restore()
}

// Local X runs from the victim to the caster. Each shard and its fading
// trail sample the same helix at slightly different times.
function siphon(c: Ctx, t: number, x: number, y: number, n: number) {
  const length = Math.hypot(x, y),
    arc = min(95, length * 0.24)
  c.save()
  c.rotate(Math.atan2(y, x))
  const end = length < 36 ? 0 : length
  // Two twisting ribbons emerge from the draining seal and reunite
  // inside the receiving seal. The trailing edge follows the last shard.
  if (end && t > .06 && t < .96) {
    const head = sat((t-.06)/(siphonContact-.06)), tail = sat((t-.33)/.63)
    const dye = ramp(c,0,0,end,0,'#ff57bb','#ffcb88','#fcf7ed','#65f3ff')
    for (const dir of [-1,1]) {
      c.save()
      c.globalAlpha *= sin(PI*(t-.06)/.9)**.6
      c.beginPath()
      for (const edge of [-1,1]) for (let j=0;j<=36;j++) {
        const f = edge < 0 ? j/36 : 1-j/36
        const u = tail+(head-tail)*f
        const twist = 11*u-8*t
        const spread = dir*22*sin(twist)+edge*(2+5*cos(twist)**2)*sin(PI*f)
        c.lineTo(end*u,(spread-arc)*sin(PI*u))
      }
      c.closePath()
      fill(c,dye,.46)
      line(c,dye,1.3,.86)
      c.restore()
    }
  }
  for (const side of [0, 1]) {
    const u = sat((t - side * 0.36) / 0.64)
    c.save()
    c.translate(end * side, 0)
    c.scale(0.75, 1)
    c.globalAlpha *= sin(PI * u) ** 0.65
    haze(c, 0, 0, 83, side ? '#27e1ff' : '#bc1989', 0.85)
    sigil(c, u * (side ? -1 : 1), side ? 55 * out(u * 2) : 65 - 36 * out(u), '#ffdfaa')
    c.restore()
  }
  for (let i = 0; i < n; i++) {
    const u = (t - 0.23 * rand(i) - 0.045) / (0.53 + 0.16 * rand(i + 43))
    if (u < 0 || u > 1.3) continue
    const a = rand(i + 10) * tau
    const at = (v: number) => {
      const s = sat(v),
        p = s * s * (3 - 2 * s)
      const phase = a + 7 * s
      const radius = (19 + rand(i + 1) * 39) * sin(PI * sat(s + 0.23 * (1 - s)))
      return [end * p + radius * cos(phase) * 0.58, -arc * sin(PI * p) + radius * sin(phase)]
    }
    const [px, py] = at(u)
    c.save()
    c.globalAlpha *= sat(u * 9) * fade(u / 1.26, 0.68)
    const color = `hsl(${316 - 134 * sat((u - 0.38) * 2.8)},100%,76%)`
    c.beginPath()
    for (let j = 14; j >= 0; j--) {
      const [tx, ty] = at(u - j * 0.009)
      c.lineTo(tx, ty)
    }
    line(c, color, 4, 0.13)
    line(c, color, 0.88, 0.84)
    haze(c, px, py, 12, color, 0.73)
    crystal(c, px, py, 1.8 + rand(i) * 3.1, a + u * 5, color)
    c.restore()
  }
  c.translate(end, 0)
  const k = sat((t - 0.58) / 0.42)
  star(c, 0, 0, 28 * sin(PI * k), '#fffae1')
  sparks(c, k, '#80faff', n, 63, -29)
  c.restore()
}

function bolt(c: Ctx, t: number, x: number, y: number, name: VisualEffect, n: number) {
  const storm = name === 'execution-lightning',
    sky = name !== 'lightning'
  const color = storm ? '#b16aff' : sky ? '#478cff' : '#4cdeff'
  const len = Math.hypot(x, y)
  c.save()
  c.rotate(Math.atan2(y, x))
  // Return strokes reuse the same bends. A shorter pulse forks on the second strike.
  for (let pulse = 0; pulse < (storm ? 3 : 2); pulse++) {
    const u = (t - 0.035 - pulse * (storm ? 0.19 : 0.25)) / (pulse ? 0.48 : 0.63)
    if (u <= 0 || u >= 1) continue
    const front = sat(u * (pulse ? 6 : 3)),
      tail = sat((u - 0.39) / 0.61)
    const offset = (pulse === 0 ? 0 : pulse === 1 ? 1 : -1) * (storm ? 51 : 19)
    // Subdivide a fixed conductive path. A second strike branches off
    // the same trunk; short-lived leaders taper to a hairline.
    const steps=64
    const heights=new Float32Array(steps+1)
    for(let stride=steps;stride>=2;stride/=2){
      for(let j=stride/2;j<steps;j+=stride){
        const scale=(stride/steps)**.77
        heights[j]=(heights[j-stride/2]+heights[j+stride/2])*.5+
          scale*(min(115,len*.45)*(rand(j+37)-.5)+sin(u*9+j)*7)
      }
    }
    const bend=(f:number)=>{
      const k=min(steps-1,Math.floor(f*steps))
      return heights[k]+(heights[k+1]-heights[k])*(f*steps-k)+sin(f*PI)*offset
    }
    c.save()
    c.globalCompositeOperation='lighter'
    c.globalAlpha *= fade(u, 0.44) * (pulse ? 0.78 : 1)
    for(let i=1;i<=8;i++){
      const f=(i+.52*rand(i))/10
      const growth=out((front-f)*6)
      if(!growth || f<tail)continue
      const side=i%2?1:-1
      let ax=len*(1-f),ay=bend(f)
      for(let j=1;j<=7;j++){
        const bx=ax-growth*(rand(i*19+j)*19-3)
        const by=ay+side*growth*(rand(i*21+j)*17-3)
        c.beginPath();c.moveTo(ax,ay);c.lineTo(bx,by)
        line(c,color,3*(1-j/8),.49)
        line(c,'#eeffff',1-j/9,.86)
        if(j===3){
          c.beginPath();c.moveTo(bx,by)
          c.lineTo(bx-6,by-side*3);c.lineTo(bx-13,by+side*9)
          line(c,color,.87,.82)
        }
        ax=bx;ay=by
      }
    }
    const width=(sky?4.3:3.1)*(pulse?.64:1)*(1-.65*tail)
    for(const layer of [5,2.4,1,.43]){
      c.beginPath()
      for(const side of [-1,1]){
        for(let j=0;j<=steps;j++){
          const f=max(tail,min(front,side===1?j/steps:1-j/steps))
          const w=width*layer*(.37+.66*rand(Math.floor(f*steps)+16))*min(1,(f-tail)*13,(front-f)*24)
          c.lineTo(len*(1-f),bend(f)+side*w)
        }
      }
      fill(c,layer<1?'#e7ffff':color,layer>3?.064:layer>1?.21:.87)
    }
    if (front === 1) {
      haze(c, 0, 0, 77, color, fade(u, 0.38))
      star(c, 0, 0, 39 * fade(u, 0.35), '#f8ffff')
    }
    c.restore()
  }
  c.restore()
  sparks(c, (t - 0.24) / 0.76, color, n, 119, 63)
}

// Each stream has a leading edge and a closing tail, both anchored to the cast line.
function jet(c: Ctx, t: number, x: number, y: number, name: VisualEffect, n: number, variation: number) {
  const ice = name === 'ice',
    poison = name === 'poison'
  const colors = ice
    ? ['#366bea', '#70ddff', '#edffff']
    : poison
      ? ['#21624c', '#83d032', '#f4ff91']
      : ['#e93025', '#ff8b16', '#fff19d']
  const p = sat((t - projectileContact) / (1 - projectileContact)),
    len = Math.hypot(x, y)
  const tip = sat(t / projectileContact),
    tail = sat((t - 0.42) / projectileContact)
  c.save()
  c.rotate(Math.atan2(y, x))
  const path = (u: number, i: number) =>
    sin(PI * u) * (poison ? 28 * sin(u * 6 - t * 9 + i * 0.6) : ice ? i * 10 : 13 * sin(8 * u - 18 * t + i) + i * 11)
  if (tip > tail) {
    for (const i of [-1, 1, 0]) {
      const lead = max(tail, tip - Math.abs(i) * 0.08 * (1 - p))
      for (let k = 0; k < 3; k++) {
        const w = (i === 0 ? 1 : 0.53) * (ice ? 9 : poison ? 15 : 24) * (1 - 0.32 * k)
        c.beginPath()
        for (const side of [-1, 1]) {
          for (let j = 0; j <= 32; j++) {
            const f = side === -1 ? j / 32 : 1 - j / 32,
              u = tail + (lead - tail) * f
            const width = w * sin(PI * f) ** 0.65 * (0.45 + u) * sat((lead - tail) * 4)
            const ripple = ice ? 1 : 1 + 0.18 * sin(u * 19 - t * 20 + i + side)
            c.lineTo(len * (1 - u), path(u, i) + side * width * ripple)
          }
        }
        fill(c, ramp(c, len, 0, 0, 0, colors[k] + '22', colors[k], colors[k], colors[2]), i === 0 ? 0.96 : 0.67)
      }
    }
  }
  // Advect individual eddies along the jet. Ice sheds a short cold fog,
  // poison coils laterally, hot gas stretches along the direction of travel.
  for (let i=0;i<(n>10 ? 18 : 9);i++) {
    const u = (t-rand(i+31)*.42)/projectileContact
    if (u<=0 || u>=1) continue
    const radius = (ice?22:poison?38:33)*sin(PI*u)**.45
    const lateral = path(u,i%3-1)+radius*.6*sin(i+u*5)
    plume(c,ice?'frost':poison?'venom':'flame',u,len*(1-u),lateral,
      radius*(poison?1.12:1.9),radius,poison?u*2+i:.14*sin(i+u*6),ice?.44:.79)
  }
  for (let i = 0; i < n; i++) {
    const u = (t - rand(i) * 0.45) / projectileContact
    if (u <= 0 || u >= 1) continue
    const a = rand(i + 9) * tau
    const xx = len * (1 - u),
      yy = path(u, 0) + sin(PI * u) * sin(a) * (18 + rand(i + 7) * 32)
    const s = sin(PI * u) * (2 + rand(i + 30) * 5)
    if (ice) crystal(c, xx, yy, s * 1.6, PI * 0.5 + 0.2 * cos(a), '#91efff')
    else {
      c.beginPath()
      c.moveTo(xx + s * 4, yy - s)
      c.bezierCurveTo(xx - s * 2, yy + s * 3, xx - s * 3, yy - s * 2, xx + s * 4, yy - s)
      fill(c, colors[1 + (i % 2)])
    }
  }
  c.restore()
  if (p <= 0) return
  c.save()
  c.globalAlpha *= fade(p, 0.36)
  const reach = out(p * 3)
  for (let i = 0; i < (ice ? 9 : 12); i++) {
    const seed = i + Math.round(Math.abs(variation)*121)
    const a = i * 2.4 + variation*(rand(seed+55)-.5)*.51,
      r = (41 + rand(seed + 18) * 65) * reach
    c.save()
    c.rotate(a)
    c.translate(r * p * 0.76, 0)
    const h = r * (1 - p * 0.71),
      w = reach * (7 + rand(i) * 13) * (1 - p)
    if (ice) {
      poly(c, '#468bea', 0, 0, h * 0.42, -w, h, 0, h * 0.32, w)
      poly(c, '#a5faff', 0, 0, h * 0.42, -w, h, 0)
      poly(c, '#f9ffff', h * 0.42, -w, h, 0, h * 0.38, -w * 0.45)
    } else {
      c.beginPath()
      c.moveTo(0, -w)
      c.bezierCurveTo(h * 0.58, -w * 0.5, h * 0.78, w * 1.7, h, -w)
      c.bezierCurveTo(h * 0.86, w * 2.1, h * 0.54, w, 0, w)
      fill(c, ramp(c, 0, 0, h, 0, colors[2], colors[1], colors[0]))
    }
    c.restore()
  }
  haze(c, 0, 0, 70, colors[2], 0.83)
  c.restore()
  sparks(c, p, colors[2], n, 105, poison ? 85 : ice ? 24 : -95)
}

function blessing(c: Ctx, t: number, name: VisualEffect, n: number) {
  const down = name.startsWith('debuff'),
    heal = name.startsWith('heal'),
    wake = name === 'wake'
  const color = down
    ? name === 'debuff-black'
      ? '#a467ff'
      : '#ff5169'
    : name.endsWith('gold') || wake
      ? '#ffd267'
      : '#47ffb9'
  const p = out(t * 3) * fade(t, 0.58)
  c.save()
  if (down) c.scale(1, -1)
  for (let i = 0; i < 5; i++) {
    const a = 1.256 * i + t * 3
    c.beginPath()
    for (let j = 0; j <= 32; j++) {
      const s = j / 32
      c.lineTo(sin(a + s * 4.5) * (26 + 32 * s), 112 - 196 * t - s * 70 + 12 * cos(a + s * 4.5))
    }
    line(c, color, 6, 0.12 * p)
    line(c, color, 1, 0.9 * p)
  }
  haze(c, 0, 0, 92, color, p * 0.66)
  c.globalAlpha *= p
  if (wake) {
    for (const s of [-1, 1]) {
      c.save()
      c.scale(s, 1)
      for (let j = 0; j < 8; j++) {
        c.save()
        c.rotate(-out(t * 2.7) * 1.12 + 0.159 * j + 0.38 * t)
        const r = (113 - j * 6) * out(t * 4)
        const g = c.createLinearGradient(0, 0, r, 0)
        g.addColorStop(0, '#ffb43000')
        g.addColorStop(0.64, '#ffd77e')
        g.addColorStop(1, '#fffced')
        c.beginPath()
        c.moveTo(1, 20)
        c.quadraticCurveTo(r * 0.47, 1, r, -14)
        c.quadraticCurveTo(r * 0.77, 8, 1, 20)
        fill(c, g)
        c.restore()
      }
      c.restore()
    }
    star(c, 0, 2, 34, '#fffde4')
  } else if (heal) {
    c.save()
    c.scale(p, p)
    // Each petal unfolds from behind the glass cross, then peels upward.
    const bloom = out((t-.05)*3.1)
    for (let i=0;i<8;i++) {
      const phase = i*PI/4+PI/8+t*.65
      const drift = out((t-.51)*2.1)
      c.save()
      c.translate(cos(phase)*drift*22, -drift*(18+22*rand(i)))
      c.rotate(phase)
      c.scale(bloom*(1-drift*.6),bloom)
      const length = i%2 ? 65 : 53
      const leaf = ramp(c,0,9,0,length,color+'00',color,'#f3ffff')
      c.beginPath()
      c.moveTo(0,12)
      c.bezierCurveTo(-28,33,-7,length-4,0,length)
      c.quadraticCurveTo(16,35,0,12)
      fill(c,leaf,.68)
      line(c,'#eeffff',.76,.78)
      c.beginPath()
      c.moveTo(0,length)
      c.quadraticCurveTo(-7,40,0,20)
      line(c,'#ffffff',1,.84)
      c.restore()
    }
    const g = c.createLinearGradient(-34, -34, 36, 36)
    ;[color, '#ffffff', color, '#ffffff'].forEach((v, i) => g.addColorStop(i / 3, v))
    poly(
      c,
      g,
      -11,
      -35,
      11,
      -35,
      11,
      -11,
      35,
      -11,
      35,
      11,
      11,
      11,
      11,
      35,
      -11,
      35,
      -11,
      11,
      -35,
      11,
      -35,
      -11,
      -11,
      -11,
    )
    line(c, '#ffffff', 1)
    for(let i=0;i<4;i++){
      c.rotate(PI/2)
      poly(c,'#ffffffac',-11,-35,11,-35,7,-31,-7,-31)
      poly(c,'#0e333f6b',11,-35,11,-11,7,-7,7,-31)
    }
    star(c,-25+49*out(t*1.65),-8,8*sin(PI*t),'#ffffff')
    c.restore()
  } else {
    for (let i = 0; i < 3; i++) {
      const beat = sat((t-i*.075)*1.6)
      const y = 53 - 92 * out(beat) + i * 24
      c.save()
      c.globalAlpha *= sat(beat*9)
      c.scale(.72+.28*out(beat*3),1)
      const g = c.createLinearGradient(0, y, 0, y + 35)
      g.addColorStop(0, '#ffffff')
      g.addColorStop(0.25, color)
      g.addColorStop(1, color + '00')
      poly(c, g, 0, y - 18, -43, y + 13, -36, y + 27, 0, y + 2, 36, y + 27, 43, y + 13)
      poly(c,'#0d22364a',0,y-18,43,y+13,36,y+27,0,y+2)
      poly(c,'#ffffff80',0,y-18,-43,y+13,-41,y+17,0,y-12,41,y+17,43,y+13)
      c.restore()
    }
  }
  for (let i = 0; i < n; i++) {
    const u = (t + rand(i)) % 1
    star(c, 130 * (rand(i + 40) - 0.5), 96 - 207 * u, sin(PI * u) * 4, '#ffffee')
  }
  c.restore()
}
function seal(c: Ctx, t: number, n: number) {
  const p = out(t * 3)
  c.save()
  c.scale(1.7 - 0.7 * p, 1.7 - 0.7 * p)
  c.globalAlpha *= p * fade(t, 0.68)
  haze(c, 0, 0, 88, '#ca53fa', 0.75)
  sigil(c, t, 60, '#ffdfb5')
  const g = c.createRadialGradient(-7, -8, 1, 0, 0, 28)
  ;['#fff2ff', '#ff9ef5', '#c648ba', '#50236d', '#ffcd88'].forEach((v, i) => g.addColorStop(i / 4, v))
  c.beginPath()
  c.arc(0, 0, 28, 0, tau)
  fill(c, g)
  // Four chased gold claws close onto the mark on the contact beat.
  const lock=out((t-.06)/.22)
  for(let i=0;i<4;i++){
    c.save()
    c.rotate(i*PI/2 + PI/4 + (1-lock)*.73)
    c.translate(0,-29-(1-lock)*37)
    const metal=ramp(c,-9,0,9,0,'#975339','#fff4ba','#e3a459','#fff1b1','#994840')
    poly(c,metal,-11,-4,0,-13,11,-4,5,0,0,10,-5,0)
    poly(c,'#7c2964',-4,-4,0,-9,4,-4,0,1)
    line(c,'#ffe9b0',.7)
    c.restore()
  }
  star(c, -7, -9, 10, '#ffffff')
  star(c, 16, 16, 16*sat(1-Math.abs(t-.31)*6), '#ffefc3')
  c.restore()
  sparks(c, (t - 0.28) / 0.72, '#ffd684', n, 100, -36)
}
// Petal count, curl and angle carry the colour signature even on a
// desaturated board. All nine casts keep the same contact timing.
const rayProfile = {
  'skill-rays-red': [5, .18, -.4],
  'skill-rays-orange': [8, .48, .14],
  'skill-rays-yellow': [12, 0, 0],
  'skill-rays-green': [5, -.66, -.32],
  'skill-rays-blue': [6, -.08, 0],
  'skill-rays-indigo': [3, .81, .14],
  'skill-rays-violet': [7, -.42, .2],
  'skill-rays-black': [6, .7, .35],
  'skill-rays-white': [4, 0, 0],
} as const

function rays(c: Ctx, t: number, name: keyof typeof rayProfile, n: number) {
  const [count, curl, tilt] = rayProfile[name]
  const dark = name === 'skill-rays-black'
  const color = skillRayColors[name]
  const edge = dark ? '#ccaaff' : '#fffdf1'
  const charge = out(t * 4)
  const release = out((t - .12) / .88)
  const p = charge * fade(t, .35)
  const spin = tilt - PI / 2 + curl * (release - .4)
  const radius = 30 * charge + 46 * release
  c.save()
  c.rotate(spin)
  haze(c, 0, 0, 86 * charge, color, .86 * p)
  c.globalAlpha *= p
  // The aperture holds for a beat, then breaks into receding arcs.
  const step = tau / count
  const gap = step * (.04 + .45 * t * t)
  const ink = c.createLinearGradient(0, 0, 109, 0)
  ink.addColorStop(0, dark ? '#9867bd' : '#ffffff')
  ink.addColorStop(.38, color)
  ink.addColorStop(.83, color + 'c0')
  ink.addColorStop(1, color + '00')
  for (let i = 0; i < count; i++) {
    c.rotate(step)
    const length = (i % 2 && count >= 6 ? 83 : 110) * out(t * 2.8)
    const start = 6 * charge + 46 * t * t
    const belly = length * .56
    const bend = curl * 33 * release
    const w = (2 + 19 / count) * p * (.78 + .45 * rand(i + 11))
    c.beginPath()
    c.arc(0, 0, radius, gap, step - gap)
    line(c, dark ? edge : color, 1.65, .66)
    // Wide translucent penumbra, coloured filament and a short hot core.
    // Share the gradient across all arms without filtering the whole canvas.
    c.beginPath()
    c.moveTo(start, 0)
    c.quadraticCurveTo(belly, bend, length, 0)
    line(c, ink, w * 4.7, .12)
    line(c, ink, w * 2.4, .25)
    line(c, ink, w, .54)
    const tip = .68 + .23 * rand(i + 7)
    c.beginPath()
    c.moveTo(start, 0)
    c.quadraticCurveTo(start + (belly - start) * tip, bend * tip,
      start * (1 - tip) ** 2 + 2 * belly * tip * (1 - tip) + length * tip * tip,
      2 * bend * tip * (1 - tip))
    line(c, edge, 1.42 * p, .93)
    if (i % 2 === 0) {
      c.beginPath()
      c.moveTo(belly, bend * .5 + w)
      c.lineTo(length + 4, w * .6)
      line(c, ink, 1, .9)
    }
    const bead = (1.5 + rand(i) * 2) * p
    const r = radius + 8 + 30 * t * rand(i + 27)
    poly(c, edge, r - bead * 1.6, 0, r, -bead, r + bead * 1.6, 0, r, bead)
  }
  c.restore()
  c.save()
  c.rotate(spin + PI / 2)
  haze(c, 0, 0, 36, dark ? '#aa81d5' : '#fff9cd', p)
  star(c, 0, 0, (dark ? 33 : 25) * p, edge)
  if (dark) star(c, 0, 0, 25 * p, color)
  c.restore()
  sparks(c, t, dark ? edge : color, n, 121, -44)
}

export function paintCombat(c: Ctx, name: VisualEffect, t: number, x: number, y: number, n: number, variation=0) {
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.globalAlpha *= sat(t * 16) * fade(t, 0.8)
  const hit = sat((t - projectileContact) / (1 - projectileContact))
  if (name === 'hammer' || name === 'heavy' || name === 'quake-fissure') {
    const quake = name === 'quake-fissure',
      u = quake ? t : hit
    fracture(c, u, quake ? 12 : 7)
    if (u > 0) {
      wave(c, u * 1.35, quake ? 156 : 109, '#ffd168')
      if (quake) wave(c, (u - 0.16) * 1.5, 118, '#ffb745')
      for (let i = 0; i < n; i++) {
        const a = i * 2.4,
          r = out(u * 1.9) * (50 + rand(i) * 86)
        const xx = r * cos(a),
          yy = r * sin(a) * 0.37
        const z = 4 * u * (1 - u) * (19 + rand(i + 20) * 64)
        const s = (1 + rand(i + 70) * 5) * fade(u, 0.4)
        poly(c, '#372e2c', xx - s, yy - z, xx, yy - z - s * 2, xx + s, yy - z, xx, yy - z + s)
        poly(c, '#ffdb91', xx - s, yy - z, xx, yy - z - s * 2, xx + s * 0.3, yy - z)
        poly(c, '#b67841', xx + s * 0.3, yy - z, xx, yy - z - s * 2, xx + s, yy - z)
      }
      for (let i=0;i<10;i++) {
        const a=i*2.4
        const reach=out(u*1.84)*(quake?145:89)
        const s=(21+rand(i+2)*41)*out(u*4)
        plume(c,'dust',u,cos(a)*reach,sin(a)*reach*.36-u*32,s,s*.62,a*.19,.68*fade(u,.27))
      }
      sparks(c, u, '#ffca65', n, 146, 78)
      haze(c, 0, 0, 90, '#fff0b5', 1 - sat(u * 5))
    }
    if (name === 'hammer') hammer(c, t)
  } else if (name === 'block-break') brokenWard(c,t,n)
  else if (name.endsWith('blast')) {
    if (name === 'blast') c.scale(0.7, 0.7)
    detonate(c, t, n, name === 'mushroom-blast', variation)
  } else if (name === 'slash' || name === 'claw') cut(c, t, name, n)
  else if (name === 'steal') siphon(c, t, x, y, n)
  else if (name === 'mark') seal(c, t, n)
  else if (name.endsWith('lightning')) bolt(c, t, x, y, name, n)
  else if (name === 'fire' || name === 'ice' || name === 'poison') jet(c, t, x, y, name, n, variation)
  else if (isSkillRayEffect(name)) rays(c, t, name, n)
  else blessing(c, t, name, n)
}

// Synchronous hits share a single transient illustration in local coordinates.
// The map belongs to the battle layer and never holds any card or player data.
type Burst = {
  users: number
  time: number
  progress: number
  brush?: Ctx
}
const bursts = new WeakMap<Node,Map<string,Burst>>()
function joinBurst(layer: Node, name: VisualEffect, duration: number, area?: string) {
  const members = bursts.get(layer) ?? new Map<string,Burst>()
  bursts.set(layer,members)
  const key = [name,duration,area,document.timeline.currentTime].join(':')
  const batch: Burst = members.get(key) ?? {users:0,time:-1,progress:-1}
  members.set(key,batch)
  batch.users++
  return {
    batch,
    leave(){
      if (--batch.users) return
      members.delete(key)
      if(batch.brush) batch.brush.canvas.width = batch.brush.canvas.height = 0
    },
  }
}

function paintBurst(c:Ctx, batch:Burst, effect:VisualEffect, now:number, t:number, pad:number,
  pixels:number, compact:boolean) {
  if (!batch.brush) {
    const tile = document.createElement('canvas')
    tile.width=tile.height=Math.ceil(pixels)
    batch.brush=tile.getContext('2d',{willReadFrequently:true}) ?? undefined
  }
  const brush=batch.brush
  if(!brush) return false
  if(batch.time!==now || batch.progress!==t){
    batch.time=now
    batch.progress=t
    const px=brush.canvas.width
    brush.clearRect(0,0,px,px)
    brush.save()
    brush.translate(px/2,px/2)
    brush.scale(px/(2*pad),px/(2*pad))
    const fire=effect==='fire'
    paintCombat(brush,effect,t,fire?-74:0,fire?85:0,compact?10:24)
    brush.restore()
  }
  c.drawImage(brush.canvas,-pad,-pad,2*pad,2*pad)
  return true
}

function orientBurst(c:Ctx, effect:VisualEffect, variant:number, t:number) {
  // Keep the moment of contact fixed. Diverge during the approach and
  // follow-through so adjacent plumes part and the numbers remain readable.
  const jet=effect==='fire'||effect==='ice'||effect==='poison'
  const fireball=effect.endsWith('blast')
  const amplitude=jet ? .77:fireball ? .35:effect==='hammer' ? .17:.11
  const spread=jet||fireball ? .76+.072*variant : .9+.04*variant
  c.rotate((jet?-.72:0)+variant*amplitude*(.55+t*.9))
  c.scale(spread,spread)
}

// Keep the canvas local to the flight path and limit simultaneous area hits.
let active = 0
export function CombatArt({
  effect,
  at,
  from,
  duration,
  area,
}: {
  effect: VisualEffect
  at: Point & { size: number }
  from?: Point
  duration: number
  area?: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas || duration <= 0) return
    const budget = battleVisualBudget()
    const scale = at.size / 134
    if (!(scale > 0)) return
    const travel = ['fire', 'ice', 'poison', 'lightning', 'steal'].includes(effect)
    const source =
      travel && !area && from && Math.hypot(from.x - at.x, from.y - at.y) > 12
        ? from
        : effect.endsWith('lightning')
          ? { x: at.x + 19 * scale, y: at.y - 198 * scale }
          : travel && effect !== 'steal'
            ? { x: at.x - 74 * scale, y: at.y + 85 * scale }
            : at
    const reusable = !effect.endsWith('lightning') && effect !== 'steal' && (!travel || !!area)
    const pad = (effect === 'hammer' || effect === 'mushroom-blast' ? 270 : 210) * scale
    // Area jets originate inside the local impact radius. Only genuine
    // flights need a backing surface extending to the caster.
    const bound = area && travel && !effect.endsWith('lightning') ? at : source
    const left = max(0, min(at.x, bound.x) - pad),
      top = max(0, min(at.y, bound.y) - pad)
    const width = min(budget.width, max(at.x, bound.x) + pad) - left
    const height = min(budget.height, max(at.y, bound.y) + pad) - top
    if (width <= 0 || height <= 0) return
    const group = reusable && canvas.parentNode ? joinBurst(canvas.parentNode,effect,duration,area) : undefined
    const variant=sin(at.x*.023+at.y*.047)
    const simple = budget.compact || !!area || active >= 3
    const ratio = min(
      budget.dpr,
      budget.maxCanvasScale,
      Math.sqrt(budget.maxCanvasPixels / ((simple ? 3 : 1) * width * height)),
    )
    Object.assign(canvas.style, { left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px' })
    canvas.width = Math.ceil(width * ratio)
    canvas.height = Math.ceil(height * ratio)
    const clock = canvas.animate([{}, {}], { duration, fill: 'both' })
    const due = effectFrameClock()
    const spill = !simple && !matchMedia('(prefers-reduced-motion: reduce)').matches
    const contact = duration * (effect.endsWith('lightning') ? .035 + .63/3
      : effect === 'block-break' ? .21
      : effect.endsWith('blast') ? .14
      : effect === 'steal' ? .08
      : travel || effect === 'hammer' || effect === 'heavy' ? projectileContact : .12)
    let reflections: Animation[] | undefined
    let handle = 0
    active++
    let c: Ctx | null = null
    const draw = (now:number) => {
      const simultaneous=group && group.batch.users>1
      // Share CPU-backed metal and dense flame trails. GPU-backed paths
      // render directly to each composited canvas to avoid readback stalls.
      const shared=simultaneous && (effect==='hammer'||effect==='mark'||effect==='fire')
      // Small rotating metal facets and the wake feathers stall first use on ANGLE/D3D11.
      // Only the source drawing needs a CPU surface, never its copies.
      c ??= canvas.getContext('2d', !shared && (effect==='hammer'||effect==='mark'||effect==='slash'||effect==='sword'||effect==='wake') ? {willReadFrequently:true} : undefined)
      if(!c) return
      const elapsed = Number(clock.currentTime)
      if (elapsed >= duration) {
        c.clearRect(0, 0, canvas.width, canvas.height)
        return
      }
      if (due(elapsed)) {
        c.clearRect(0, 0, canvas.width, canvas.height)
        c.save()
        c.scale(canvas.width / width, canvas.height / height)
        c.translate(at.x - left, at.y - top)
        c.scale(scale, scale)
        if (spill && elapsed >= contact) {
          reflections ??= illuminate(canvas, effect, duration - elapsed, at)
          const p = (elapsed - contact) / (duration - contact)
          const tint = lightColor(effect)
          c.save()
          c.globalCompositeOperation = 'lighter'
          c.globalAlpha = min(1,p * 14) * (1 - p) ** 2 * .35
          c.scale(1,.68)
          const pool = c.createRadialGradient(0,0,0,0,0,198)
          pool.addColorStop(0,tint)
          pool.addColorStop(.52,tint+'86')
          pool.addColorStop(1,tint+'00')
          c.fillStyle = pool
          c.fillRect(-198,-198,396,396)
          c.restore()
        }
        if (simultaneous) orientBurst(c,effect,variant,elapsed/duration)
        if (!shared || !paintBurst(c,group.batch,effect,now,elapsed/duration,pad/scale,
          min(512,pad*2*ratio),budget.compact)) paintCombat(
          c,
          effect,
          elapsed / duration,
          (source.x - at.x) / scale,
          (source.y - at.y) / scale,
          simple ? 10 : 24,
          simultaneous ? variant : 0,
        )
        c.restore()
      }
      handle = requestAnimationFrame(draw)
    }
    handle = requestAnimationFrame(draw)
    return () => {
      group?.leave()
      active--
      reflections?.forEach(animation => animation.cancel())
      cancelAnimationFrame(handle)
      clock.cancel()
      canvas.width = canvas.height = 0
    }
  }, [effect, at.x, at.y, at.size, from?.x, from?.y, duration, area])
  return (
    <canvas
      aria-hidden="true"
      ref={ref}
      data-combat-art={effect}
      style={{ position: 'absolute', pointerEvents: 'none' }}
    />
  )
}

onRelease(releaseThermal)

// Prime the browser's first-use path, gradient and atlas pipelines while the
// lobby is idle. No live board, timing events or retained textures are needed.
if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function' && typeof window.createImageBitmap === 'function') {
  const casts: VisualEffect[] = ['slash','wake','fire','heavy','steal','ice','lightning','large-blast','heal-green','mark','quake-fissure','claw']
  const stop = onRelease(() => { casts.length = 0; stop() })
  const prime = () => {
    // A slow atlas download can finish after the match has started. Idle
    // callbacks can still run between attack frames and block the GPU queue.
    if (!policy().effects || document.hidden || document.querySelector('main.game')) return
    const effect = casts.shift()
    if (!effect || active || battleVisualBudget().compact || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 192
    const c = canvas.getContext('2d')
    if (!c) return
    c.translate(96,64)
    c.scale(.27,.27)
    // The approach and contact use distinct paths for the flame jet and its debris.
    if (effect === 'fire') {
      c.save()
      paintCombat(c,effect,.26,0,320,18)
      c.restore()
      // Exercise the same CPU-to-GPU transfer used for a shared area hit.
      const brush = document.createElement('canvas')
      brush.width = brush.height = 192
      const tile = brush.getContext('2d',{willReadFrequently:true})
      if (tile) {
        tile.translate(96,96)
        tile.scale(.45,.45)
        paintCombat(tile,effect,.54,-74,85,24)
        c.save()
        c.rotate(.31)
        c.drawImage(brush,-210,-210,420,420)
        c.restore()
      }
    }
    paintCombat(c,effect,effect === 'heavy' ? projectileContact + (1 - projectileContact) * .32 : .43,0,320,18)
    void createImageBitmap(canvas).then(image => image.close(), () => {}).finally(() => {
      canvas.width = canvas.height = 0
      if (casts.length) window.requestIdleCallback(prime)
    })
  }
  window.requestIdleCallback(() => {
    if (casts.length && policy().effects && !document.hidden && !document.querySelector('main.game')) void prepareThermal().then(() => window.requestIdleCallback(prime))
  })
}


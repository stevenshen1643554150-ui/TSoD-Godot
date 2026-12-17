import { useLayoutEffect, useRef } from 'react'
import { effectFrameClock } from './visualBudget'
import { paintCombat } from './CombatArt'
import { beamContact, burstContact, slashBreak, type DefeatStyle } from './defeat'

// Accelerating ash contracts onto the portrait, then escapes along curved streamlines.
function reaperAsh(c: CanvasRenderingContext2D, t: number, count: number) {
  const inward = t < .54
  const p = inward ? t / .54 : (t - .54) / .46
  c.save()
  for (let i=0; i<count; i++) {
    const age = Math.max(0, Math.min(1, (p - i%9 * .023) * 1.26))
    if (age <= 0 || age >= 1) continue
    const a = i * 2.39996 + (inward ? age*age : -age) * 1.25
    const d = inward ? 1-age*age : 1-(1-age)**2
    const r = 28 + (96 + i*37%116)*d
    c.save()
    c.globalAlpha = Math.sin(age*Math.PI)*.94
    c.translate(Math.cos(a)*r,Math.sin(a)*r*.85 - (inward ? 0 : age*age*42))
    c.rotate(a - .61)
    const length = (inward ? 6+age*18 : 32-26*age)*(1+i%3*.25)
    c.fillStyle = i%4 ? '#101010' : '#f8f8f8'
    c.beginPath()
    c.moveTo(-2,0)
    c.quadraticCurveTo(length*.5,-4,length,5)
    c.quadraticCurveTo(length*.4,0,-2,0)
    c.fill()
    c.fillStyle = '#fff'
    c.fillRect(-2,-.55,3,.95)
    c.restore()
  }
  c.restore()
}

// Align the fracture frame with the sound and the existing CSS portrait timeline.
export function DefeatAftermath({ style, duration, compact }: {
  style: DefeatStyle | undefined; duration: number; compact: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas?.animate || duration <= 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // Match the projected debris layer on small portraits and split screens.
    // Leave room for the 5.5% push-in; the CSS square sets layout independently.
    const limit = compact ? 400 : 800
    const width = canvas.clientWidth
    const pixels = width ? Math.min(limit, Math.ceil(width * (window.devicePixelRatio || 1) * 1.1)) : limit
    if (canvas.width !== pixels) canvas.width = pixels
    if (canvas.height !== pixels) canvas.height = pixels
    const c = canvas.getContext('2d')
    if (!c) return
    const cold = style === 'scythe'
    const arc = style === 'skill-beam'
    const split = style === 'slash'
    const explosion = style === 'burst'
    const impact = cold ? .54 : split ? slashBreak : explosion ? burstContact : beamContact
    const clock = canvas.animate([{}, {}], { duration, fill: 'both' })
    const size = canvas.width
    const count = compact ? 12 : 27
    const due = effectFrameClock()
    let frame = 0
    function draw(ctx: CanvasRenderingContext2D) {
      const t = Number(clock.currentTime) / duration
      if (t >= 1) { ctx.clearRect(0,0,size,size); return }
      frame = requestAnimationFrame(() => draw(ctx))
      if ((!cold && t < impact - .1) || !due(t*duration)) return
      ctx.clearRect(0,0,size,size)
      const u = (t-impact)/(1-impact)
      ctx.save()
      ctx.translate(size/2,size/2)
      ctx.scale(size/548,size/548)
      if (cold) reaperAsh(ctx,t,count*2)
      if (explosion) {
        ctx.save()
        paintCombat(ctx,'large-blast',Math.max(0,.14+.86*u),0,0,compact ? 8 : 16)
        ctx.restore()
      }
      for (let i=0;i<count;i++) {
        const a=i*2.39996
        const age=Math.min(1,(u-(i%5)*.021)*(1.08+i%4*.11))
        if (age <= 0 || age >= 1) continue
        const r=28+(1-(1-age)**3)*(62+i*71%118)
        const lift=cold ? -115*age*age : 169*age*age-83*age
        ctx.save()
        ctx.translate(Math.cos(a)*r,Math.sin(a)*r*.69+lift)
        ctx.rotate(a+(i%2 ? 1 : -1)*age*(3+i%7))
        ctx.scale(1-age*.6,.22+Math.abs(Math.cos(i+age*7)))
        ctx.globalAlpha=Math.min(1,age*18,(1-age)*2)
        const l=5+i*19%14
        ctx.fillStyle=cold ? '#262626' : arc ? '#345cc9' : '#9d4137'
        ctx.beginPath()
        ctx.moveTo(-l,0);ctx.lineTo(l*.43,-l*.37);ctx.lineTo(l,0);ctx.lineTo(-l*.3,l*.22)
        ctx.closePath();ctx.fill()
        ctx.fillStyle=cold ? '#eee' : arc ? '#90fcff' : '#fff3ac'
        ctx.beginPath()
        ctx.moveTo(-l,0);ctx.lineTo(l*.43,-l*.37);ctx.lineTo(l*.06,0);ctx.fill()
        ctx.restore()
      }
      ctx.restore()
    }
    draw(c)
    return () => { cancelAnimationFrame(frame); clock.cancel() }
  },[style,duration,compact])
  return <canvas aria-hidden="true" className="defeat-debris" ref={ref} />
}

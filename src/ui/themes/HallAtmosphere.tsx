import { policy, usePolicy } from '../performancePolicy'
import { moonBats } from './hallWildlife'
import { stationLights } from './hallTraffic'
import { coastalRail } from './coastalRail'
import { useEffect, useRef } from 'react'
import { currentGraphicsQuality } from '../../data/graphicsQuality'
import { readUiTheme, type UiThemeId } from './uiTheme'

// Positions are fractions of the uncropped painting. Keep light sources tied to
// their landmarks even when cover crops a landscape down to a portrait viewport.
type Scene = { ink: string; drift: number; wind: number; lights?: number[][] }
const scenes: Record<UiThemeId, Scene> = {
  'sci-fi': { ink: '#aeeaff', drift: -.014, wind: .009 },
  armored: { ink: '#ffc577', drift: -.051, wind: .013 },
  paper: { ink: '#9c7951', drift: .019, wind: .025 },
  pixel: { ink: '#ffe49a', drift: -.023, wind: .006 },
  cute: { ink: '#ffaac4', drift: .034, wind: .018 },
  'dark-magic': { ink: '#c19aff', drift: -.044, wind: -.004 },
  'chinese-classical': { ink: '#cc7245', drift: .024, wind: -.021 },
  'european-classical': { ink: '#ffe4a6', drift: -.007, wind: .009 },
  'summer-beach': { ink: '#fffdeb', drift: 0, wind: .003 },
  'winter-snow': { ink: '#ffffff', drift: .064, wind: .019 },
  christmas: { ink: '#ffe5ae', drift: .046, wind: -.009, lights: [[.53,.215],[.523,.39],[.539,.473],[.572,.574],[.505,.65],[.484,.49]] },
  halloween: { ink: '#ffac50', drift: -.034, wind: .008, lights: [[.13,.69],[.265,.761],[.11,.616],[.164,.628]] },
  valentines: { ink: '#ff7d9c', drift: .038, wind: -.02 },
  'rainy-courtyard': { ink: '#cbf7fa', drift: .47, wind: -.04 },
  'modern-city': { ink: '#fff1be', drift: -.009, wind: -.008 },
  cyberpunk: { ink: '#5ceaff', drift: .36, wind: -.028 },
}
const seeds = Array.from({length: 125}, (_,i) => ({
  x: (i * .618034) % 1, y: (i * .3817 + i * i * .039) % 1, z: .35 + (i * .414214) % 1,
}))
const fract = (x: number) => x - Math.floor(x)
const tau = Math.PI * 2

// Soft atmospheric layers are drawn below the UI and never sample or distort it.
function landscape(c: CanvasRenderingContext2D, theme: UiThemeId, time: number) {
  c.save()
  const mist = (u: number,v: number,w: number,h: number,color: string,alpha: number) => {
    c.save()
    c.translate(u,v)
    c.scale(w,h)
    const ink = c.createRadialGradient(0,0,0,0,0,1)
    ink.addColorStop(0,color)
    ink.addColorStop(1,color+'00')
    c.fillStyle = ink
    c.globalAlpha = alpha
    c.fillRect(-1,-1,2,2)
    c.restore()
  }
  const phase = tau*time/30
  if(theme==='sci-fi' || theme==='pixel' || theme==='chinese-classical'){
    c.save()
    for(let i=0;i<5;i++){
      const p=fract(time/30-i*.014)
      if (p>.55) continue
      const u=.98-p*1.72, v=.12+.21*p+.04*Math.sin(i+phase)
      c.globalAlpha=.76*Math.sin(Math.PI*p/.55)
      if(theme==='sci-fi'){
        const tail=c.createLinearGradient(u,v,u+.14,v-.062)
        tail.addColorStop(0,'#e2ffff');tail.addColorStop(1,'#52bbff00')
        c.lineWidth=.0016;c.strokeStyle=tail
        c.beginPath();c.moveTo(u,v);c.lineTo(u+.14,v-.062);c.stroke()
      }else{
        const wing=Math.cos(phase*34+i)*.009
        c.globalCompositeOperation='source-over'
        c.fillStyle=theme==='pixel'?'#fcfff5':'#26182c'
        c.beginPath();c.moveTo(u-.009,v+wing)
        c.quadraticCurveTo(u-.006,v-.005,u,v)
        c.quadraticCurveTo(u+.006,v-.005,u+.009,v+wing)
        c.quadraticCurveTo(u+.005,v-.001,u,v+.005)
        c.quadraticCurveTo(u-.005,v-.001,u-.009,v+wing);c.fill()
      }
    }
    c.restore()
  }
  if (theme === 'sci-fi') {
    c.scale(1/840,1672/(840*941))
    stationLights(c,time)
  } else if (theme === 'pixel') {
    coastalRail(c,time)
  } else if (theme === 'halloween') {
    mist(.66,.226,.114,.19,'#ffecdb',.08+.046*Math.cos(phase*3))
    moonBats(c,time)
  } else if (theme === 'cute') {
    // A soft satin sheen follows the original diagonal stripe pattern.
    const u=.5+.76*Math.sin(phase)
    const sheen=c.createLinearGradient(u-.37,.07,u+.13,.57)
    sheen.addColorStop(0,'#ffffff00')
    sheen.addColorStop(.52,'#fff4fa49')
    sheen.addColorStop(1,'#ffffff00')
    c.fillStyle=sheen
    c.fillRect(0,0,1,1)
  }
  c.restore()
}

export function HallAtmosphere({ map = false }: {map?: boolean}) {
  const { hall, resolution, quality: detail } = usePolicy()
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const host = canvas.parentElement!
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    let raf = 0, last = 0, w = 0, h = 0, ox = 0, oy = 0, artW = 0, artH = 0
    let x = 0, y = 0, tx = 0, ty = 0, theme = readUiTheme(), high = false
    // Keep ripples in map space, so the destination stays put while the
    // player walks or the window resizes. No new overlay hit targets.
    const trails: {u:number;v:number;start:number;gate:boolean}[] = []
    const ripple = (e: MouseEvent) => {
      if (!map || reduce.matches || !hall) return
      const rect = host.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      trails.push({u:(e.clientX-rect.x)/rect.width,v:(e.clientY-rect.y)/rect.height,
        start:performance.now(),gate:!!(e.target as Element).closest('.plaza-table-marker,.plaza-entrance,.plaza-edge-exit')})
      if (trails.length > 3) trails.shift()
    }
    const pointer = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      tx = e.clientX / innerWidth - .5
      ty = e.clientY / innerHeight - .5
    }
    let surface: ReturnType<typeof import('./planetRotation').createHallSurface> = null
    let layer: HTMLCanvasElement | null = null
    let activeTheme: UiThemeId | null = null
    let density = 1
    const releaseSurface = () => {
      surface?.dispose()
      surface = null
      layer?.remove()
      layer = null
    }
    function syncSurface() {
      if (theme !== activeTheme) releaseSurface()
      if (map || theme === 'cute' || reduce.matches || !hall) {
        releaseSurface()
        return
      }
      if (layer) {
        surface?.resize(w,h,ox,oy,artW,density)
        return
      }
      const source = getComputedStyle(host).backgroundImage.match(/url\(["']?([^"')]+)["']?\)/)?.[1]
      if (!source) return
      const selected = theme
      activeTheme = selected
      const node = document.createElement('canvas')
      layer = node
      node.className = 'hall-atmosphere ' + (selected === 'sci-fi' ? 'rotating-planet' : 'hall-surface')
      node.setAttribute('aria-hidden','true')
      if (selected === 'sci-fi') canvas.after(node)
      else canvas.before(node)
      void import('./planetRotation').then(({createHallSurface}) => {
        if (layer !== node) return
        surface = createHallSurface(node,selected,source)
        surface?.resize(w,h,ox,oy,artW,density)
      }).catch(() => { if (layer === node) releaseSurface() })
    }
    const reset = () => { tx = ty = 0 }
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      if (now - last < 1000 / hall - 1.5) return
      const ease = 1 - Math.exp(-Math.min(now - last, 80) / 200)
      last = now
      x += (tx - x) * ease
      y += (ty - y) * ease
      const t = (now % 30000) * .001
      surface?.draw(t)
      // City lighting is entirely in the surface pass. Refresh clears the overlay.
      if (!map && theme === 'modern-city') return
      const phase = tau*t/30
      ctx.clearRect(0,0,w,h)
      ctx.globalAlpha = 1
      const {ink, wind, drift, lights} = scenes[theme]
      const rain = theme === 'rainy-courtyard' || theme === 'cyberpunk'
      const petals = ['valentines','cute','chinese-classical','paper'].includes(theme)
      const snow = theme === 'winter-snow' || theme === 'christmas'
      const water = theme === 'summer-beach'
      ctx.globalCompositeOperation = petals ? 'source-over' : 'lighter'
      if (!map) {
        ctx.save()
        ctx.translate(ox,oy)
        ctx.scale(artW,artH)
        landscape(ctx,theme,t)
        ctx.restore()
      }
      if (map) {
        while (trails.length && now-trails[0].start>1050) trails.shift()
        ctx.save()
        ctx.globalCompositeOperation='source-over'
        for (const trail of trails) {
          const p=Math.max(0,(now-trail.start)/1050)
          const r=Math.max(22,Math.min(w,h)*.11)*(1-(1-p)**3)
          ctx.save()
          ctx.translate(trail.u*w,trail.v*h)
          ctx.scale(1,.54)
          for (let k=0;k<2;k++) {
            ctx.lineWidth=k?1:2.5
            ctx.strokeStyle=k?ink:'#fff5cc'
            ctx.globalAlpha=(1-p)**2
            ctx.beginPath();ctx.arc(0,0,r*(k?.76:1),0,tau);ctx.stroke()
          }
          if (trail.gate) {
            ctx.fillStyle=ink
            for(let k=0;k<12;k++) {
              ctx.rotate(tau/12)
              ctx.fillRect(r*1.12,-1,r*.14,2)
            }
          }
          ctx.restore()
        }
        ctx.restore()
      }
      if (!map) lights?.forEach(([u,v], i) => {
        const a = ox + u * artW, b = oy + v * artH, r = Math.min(w,h) * (i > 4 ? .029 : .064)
        const g = ctx.createRadialGradient(a,b,0,a,b,r)
        g.addColorStop(0,ink)
        g.addColorStop(.32,ink+'65')
        g.addColorStop(1,ink+'00')
        ctx.globalAlpha = .24 + .11 * Math.sin(phase * 14+i) + .065 * Math.sin(phase * 44+i*8)
        ctx.fillStyle = g
        ctx.fillRect(a-r,b-r,2*r,2*r)
      })
      if (!map && ['halloween','summer-beach','pixel','paper'].includes(theme)) return
      const n = Math.min(map ? 32 : high ? 125 : 100, Math.ceil(w*h / 12000) + 32)
      for (let i=0; i<(petals ? n*.27 : n); i++) {
        const s = seeds[i], z = s.z, wave = phase*Math.round(z*5) + i*31
        // Whole traversals plus a wind sway give identical endpoints at 30 s.
        const laps = Math.round(drift*30*z)
        const u = fract(s.x + wind*z*5*Math.sin(phase+i))
        const v = fract(s.y + laps*t/30 + (laps ? 0 : drift*z*5*Math.sin(phase+i)))

        const a = u*w + (rain ? 0 : Math.sin(wave)*z*9) - x*24*z
        const b = h*v - y*15*z
        const blink = .5 + .5*Math.sin(wave*2)
        ctx.globalAlpha = Math.min(1,u*22,(1-u)*22,v*10,(1-v)*10) * (.15+.48*blink) * Math.min(z,1)
        ctx.fillStyle = ctx.strokeStyle = theme === 'cyberpunk' && i%2 ? '#f54eca' : snow ? '#fffaff' : ink
        if (theme === 'cute' && !map) {
          ctx.save()
          ctx.translate(a,b)
          ctx.rotate(.24*Math.sin(wave))
          ctx.scale(z,z)
          ctx.fillStyle = '#fff6fb'
          ctx.beginPath()
          ctx.moveTo(0,7)
          ctx.bezierCurveTo(-15,-2,-5,-11,0,-5)
          ctx.bezierCurveTo(5,-11,15,-2,0,7)
          ctx.fill()
          ctx.restore()
        } else if (rain) {
          ctx.globalAlpha *= .41
          ctx.lineWidth = z
          ctx.beginPath(); ctx.moveTo(a,b); ctx.lineTo(a-1.6*z,b+14*z); ctx.stroke()
          if (map && v>.78 && i%3===0) {
            const p = fract(wave/tau)
            ctx.globalAlpha *= 1-p
            ctx.beginPath(); ctx.ellipse(s.x*w,b-(v-.78)*h,13*p,3*p,0,0,tau); ctx.stroke()
          }
        } else if (petals) {
          ctx.save(); ctx.translate(a,b); ctx.rotate(wave)
          ctx.scale(z, z*(.2+.8*Math.abs(Math.sin(wave))))
          ctx.beginPath(); ctx.moveTo(-6,0); ctx.quadraticCurveTo(2,-6,6,0); ctx.quadraticCurveTo(1,5,-6,0); ctx.fill()
          ctx.restore()
        } else if (theme === 'pixel') {
          ctx.fillRect(Math.floor(a/3)*3,Math.floor(b/3)*3,3,3)
        } else if (water || theme === 'modern-city' && v>.58) {
          ctx.globalAlpha *= blink*.68
          ctx.fillRect(a,b,12*z*blink,1.3*z)
        } else {
          const r = z*(snow ? 2 : 1.45)
          ctx.beginPath(); ctx.arc(a,b,r,0,tau); ctx.fill()
          if (!snow && blink>.65) {
            ctx.globalAlpha *= (blink-.65)*1.3
            ctx.fillRect(a-r*4,b-.5,r*8,1)
            ctx.fillRect(a-.5,b-r*3,1,r*6)
          }
        }
      }
    }
    const refresh = () => {
      cancelAnimationFrame(raf)
      const quality = currentGraphicsQuality()
      high = quality === 'high'
      theme = readUiTheme()
      w = canvas.clientWidth; h = canvas.clientHeight
      if (!w || !h || reduce.matches || !hall || document.hidden || !!document.querySelector('main.game')) {
        releaseSurface()
        canvas.width = canvas.height = 1
        return
      }
      const ratio = Math.min(devicePixelRatio, (policy().resolution === 'low' ? 850 : high ? 1920 : 1280) / Math.max(w,h))
      canvas.width = Math.ceil(w*ratio); canvas.height = Math.ceil(h*ratio)
      ctx.setTransform(ratio,0,0,ratio,0,0)
      const [fx,fy] = getComputedStyle(host).backgroundPosition.split(',')[0].split(' ').map(parseFloat)
      artW = Math.max(w,h*1672/941); artH = artW*941/1672
      ox = (w-artW)*fx/100; oy = (h-artH)*fy/100
      density = ratio
      syncSurface()
      raf = requestAnimationFrame(draw)
    }
    const observer = new MutationObserver(refresh)
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-ui-theme','data-graphics-quality']})
    const resize = new ResizeObserver(refresh)
    resize.observe(canvas)
    document.addEventListener('visibilitychange',refresh)
    reduce.addEventListener('change',refresh)
    if (map) host.addEventListener('click',ripple,true)
    host.addEventListener('pointermove',pointer)
    host.addEventListener('pointerleave',reset)
    refresh()
    return () => {
      cancelAnimationFrame(raf)
      releaseSurface()
      resize.disconnect(); observer.disconnect()
      document.removeEventListener('visibilitychange',refresh)
      reduce.removeEventListener('change',refresh)
      host.removeEventListener('click',ripple,true)
      host.removeEventListener('pointermove',pointer)
      host.removeEventListener('pointerleave',reset)
    }
  },[map, hall, resolution, detail])
  return <canvas className="hall-atmosphere" aria-hidden="true" ref={ref} />
}

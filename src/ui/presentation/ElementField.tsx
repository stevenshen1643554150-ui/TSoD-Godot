import { useLayoutEffect, useRef } from 'react'
import { plume, type Plume } from './thermal'
import { battleVisualBudget, effectFrameClock } from './visualBudget'
import type { AreaEffect } from './visualEffects'

function material(effect: AreaEffect): Plume {
  if (effect.endsWith('-ice')) return 'frost'
  if (effect.endsWith('-fire')) return 'flame'
  return effect.endsWith('-quake') ? 'dust' : 'venom'
}

// Staggered depth planes, with each ember train following its own trajectory.
function meteorRain(c:CanvasRenderingContext2D,time:number,width:number,height:number) {
  const count = Math.max(5,Math.min(14,Math.round(width/92)))
  for(let i=0;i<count;i++){
    const depth = .42 + (i*37%101)/165
    const age = (time*(.54+.52*depth)+i*.618034)%1
    const r = Math.min(15, height*.036)*depth
    const end = height*(.44+(i*19%29)/54)
    const p = Math.min(1,age/.8)
    const y = end*(.25*p+.75*p*p)
    const slope = .33+depth*.21
    const x = width*((i+.5)/count)+(end-y)*slope
    const hit = Math.max(0,(age-.8)*5)
    c.save()
    c.translate(x,y)
    c.globalAlpha = depth*Math.min(1,p*6)*(1-hit)
    if (hit>0) {
      plume(c,'flame',hit,0,-r*hit,r*(2+hit*2),r*(1+hit*2),0,.92)
      c.strokeStyle='#ffdb82'
      c.lineWidth=1.6
      c.beginPath()
      c.ellipse(0,0,r*(1+hit*4),r*(.3+hit),0,0,Math.PI*2)
      c.stroke()
    } else {
      c.rotate(Math.atan(slope))
      for(let j=4;j>=0;j--){
        const k=j/5
        plume(c,'flame',.15+k*.71,r*k*Math.sin(i+time*19-j),-r*j*2,
          r*(1.55-k),r*(3-k),0,.8-k*.6)
      }
      c.fillStyle='#ffdf8a'
      c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill()
      c.fillStyle='#662831'
      c.beginPath();c.moveTo(-r*.76,0);c.lineTo(-r*.32,-r*.52);c.lineTo(r*.5,-r*.34)
      c.lineTo(r*.79,r*.27);c.lineTo(-r*.2,r*.84);c.fill()
    }
    c.restore()
  }
}

// Long-running spells keep their clock between consecutive hits and choices.
// Restrict the dense plume to the table edge to preserve combat text.
export function ElementField({ effect, width, height, speed, paused }: {
  effect: AreaEffect; width: number; height: number; speed: number; paused: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const clock = useRef(0)
  useLayoutEffect(()=>{
    const canvas = ref.current
    if (!canvas || paused || !(width>0 && height>0)) return
    delete canvas.dataset.batchedDrift
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    if (motion.matches) return
    const c = canvas.getContext('2d')
    const budget = battleVisualBudget()
    if (!c || budget.compact) return
    const ratio = Math.min(1, Math.sqrt(420000/(width*height)))
    canvas.width = Math.ceil(width*ratio)
    canvas.height = Math.ceil(height*ratio)
    c.scale(canvas.width/width,canvas.height/height)
    const meteors = effect === 'meteor-shower' || effect === 'half-meteor'
    const kind = material(effect)
    const count = Math.max(12,Math.min(28, Math.ceil(width/51)))
    const size = Math.min(86,height*.23,width*.076)
    // All ice spires have the same silhouette. Rasterize the facets only once.
    const shard = kind === 'frost' ? document.createElement('canvas') : null
    if (shard) {
      shard.width=64
      shard.height=192
      const brush=shard.getContext('2d',{willReadFrequently:true})
      if (!brush) return
      const prism=brush.createLinearGradient(0,0,64,0)
      prism.addColorStop(0,'#427cd1')
      prism.addColorStop(.52,'#efffff')
      prism.addColorStop(.54,'#5ed1ff')
      prism.addColorStop(1,'#daffff')
      brush.fillStyle=prism
      brush.beginPath()
      brush.moveTo(0,192);brush.lineTo(36,0);brush.lineTo(64,115);brush.lineTo(62,192)
      brush.fill()
      brush.fillStyle='#243fb067'
      brush.beginPath()
      brush.moveTo(36,0);brush.lineTo(31,157);brush.lineTo(12,134)
      brush.fill()
    }
    if(shard || kind === 'flame') canvas.dataset.batchedDrift = ''
    // Taper the fire line before the attack and health strip. Blend its
    // reflected heat here, avoiding a separate full-table masked animation.
    const floor = height - Math.min(size*.68,height*.15)
    const ambientPool = kind==='flame' || shard ? c.createRadialGradient(width*.5,floor*.7,0,width*.5,floor*.7,width*.49) : null
    if(ambientPool){
      ambientPool.addColorStop(0,shard?'#bafaff55':'#ffb13c47')
      ambientPool.addColorStop(.64,shard?'#65bfff42':'#ff5b282b')
      ambientPool.addColorStop(1,shard?'#36cdff00':'#ff451200')
    }
    const due = effectFrameClock()
    let handle = 0, last = performance.now()
    const draw = (now:number) => {
      if (motion.matches) { c.clearRect(0,0,width,height); return }
      const time = clock.current += Math.max(0,Math.min(65,now-last)) / (1000*Math.max(.25,speed))
      last = now
      if (due(now)) {
        c.clearRect(0,0,width,height)
        if(ambientPool){
          c.save()
          c.translate(0,floor*.7)
          c.scale(1,floor*.59/width)
          c.translate(0,-floor*.7)
          c.fillStyle=ambientPool
          c.globalAlpha=.78+.18*Math.sin(time*5)
          c.fillRect(0,floor*.7-width*.5,width,width)
          c.restore()
        }
        if (meteors) meteorRain(c,time,width,height)
        else for(let i=0;i<count;i++){
          const base = (i+.5)*width/count
          const t = (time*(kind==='flame'?1.3:.66)*(1-.26*(i*7%11)/11)+i*.618)%1
          const force = Math.sin(t*Math.PI)
          const edge = Math.min(1, (i+.5)*7/count, (count-i-.5)*7/count)
          const r = size*(.58+(i*19%23)/51)
          const x = base+Math.sin(7*t+i)*r*.23
          const y = kind==='flame' ? floor-r*(.68+t*.74) : height-r*(.06+t*.98)
          if (kind==='flame') {
            plume(c,kind,t,x,y,r*.79,r*(.54+force*.48),.16*Math.sin(i+t*6),.76*force*edge)
            c.fillStyle='#ffde89'
            c.globalAlpha=force
            c.fillRect(x,y-r*t*1.6,2,4)
            // Let cinders lift off at different depths in the same pass as
            // the fire line. No individual masked compositor layers.
            const age=(time*(.45+.21*(i%4))+i*.381966)%1
            const heat=Math.sin(age*Math.PI)
            const radius=(1.4+(i%5)*.49)*heat
            const drift=base+r*.43*Math.sin(age*5+i)
            const rise=floor*(.94-age*(.42+.49*(i*13%23)/23))
            c.save()
            c.translate(drift,rise)
            c.rotate(age*4+i)
            c.globalAlpha=heat*edge
            c.fillStyle='#ff762754'
            c.fillRect(-radius*2,-radius*2,4*radius,4*radius)
            c.fillStyle='#fff4a8'
            c.fillRect(-radius*.58,-radius,1.16*radius,2*radius)
            c.restore()
          } else if (shard) {
            const h = r*(.55+force*.64)
            c.save()
            c.translate(base,floor)
            c.rotate(Math.sin(i*12)*.48)
            c.globalAlpha=force*.65*edge
            c.drawImage(shard,-h*.17,-h,h*.30,h)
            c.restore()
            // Batch airborne shards with the ice shelf instead of promoting
            // a separate clipped CSS layer for every crystal.
            const distance=.42+.58*(i*17%29)/29
            const sizePx=Math.min(32,h*.65)*distance
            c.save()
            c.translate(x+Math.sin(t*5+i)*r*.33,floor*t*t)
            c.rotate(.28+.33*Math.sin(i+time*2))
            c.globalAlpha=force*(.34+distance*.58)
            c.drawImage(shard,-sizePx*.16,-sizePx*.5,sizePx*.32,sizePx)
            c.restore()
          } else if (kind==='venom') {
            plume(c,kind,t,x+r*(t-.5),y,r*1.7,r*.83,0,.43*force)
            c.globalAlpha=force*.74
            c.strokeStyle='#c2fb6a'
            c.beginPath()
            c.arc(x,y-r*t*1.75,r*.085*force,0,Math.PI*2)
            c.stroke()
          } else {
            const angle=i*2.399
            plume(c,kind,t,width*(.5+.43*t*Math.cos(angle)),height*(.5+.43*t*Math.sin(angle)),r,r*.49,angle,.59*force)
          }
          c.globalAlpha=1
        }
      }
      handle = requestAnimationFrame(draw)
    }
    handle=requestAnimationFrame(draw)
    return ()=>cancelAnimationFrame(handle)
  },[effect,width,height,speed,paused])
  return <canvas ref={ref} style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none'}}/>
}

import * as T from 'three'

export function map(w, h, paint, scale = 1, contextOptions) {
  const el = document.createElement('canvas')
  el.width = Math.round(w * scale)
  el.height = Math.round(h * scale)
  const c = el.getContext('2d', contextOptions)
  c.scale(scale, scale)
  paint(c)
  return canvasMap(el)
}
function canvasMap(el) {
  const tex = new T.CanvasTexture(el)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}
function line(c, points, color, width = 1, fill = false) {
  c.beginPath()
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
  if (fill) {
    c.fillStyle = color
    c.fill()
  } else {
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  }
}
function ramp(c, x, y, xx, yy, colors) {
  const g = c.createLinearGradient(x, y, xx, yy)
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v))
  return g
}
function star(c, x, y, r, color) {
  const p = []
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      d = i % 2 ? r * 0.23 : r
    p.push(x + d * Math.cos(a), y + d * Math.sin(a))
  }
  line(c, p, color, 1, true)
}
function arc(c, x, y, r, color, width = 1, start = 0, end = Math.PI * 2) {
  c.beginPath()
  c.arc(x, y, r, start, end)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}
function badge(c, x, y, ink) {
  c.save()
  c.translate(x, y)
  for (const sign of [-1, 1]) {
    c.scale(sign, 1)
    line(c, [0, -85, 74, 43, 24, 43, 7, 13, 28, 13, 0, -36], ink, 7)
    line(c, [0, 88, 0, 45, -54, -49], ink, 7)
    c.scale(sign, 1)
  }
  star(c, 0, 0, 22, '#fff6d8')
  c.restore()
}
export function face(info, img, enemy, unit, back = false) {
  return map(480, 640, (c) => {
    const tint = back ? '#e7c68b' : enemy ? '#ffa681' : '#86f3ff'
    const metal = ramp(c, 0, 0, 480, 640, ['#243142', tint, '#39516b', '#131e2f', '#c4d7ec', '#566e84', '#142033'])
    c.fillStyle = metal
    c.fillRect(0, 0, 480, 640)
    c.fillStyle = '#061322'
    c.fillRect(6, 6, 468, 628)
    if (back) {
      c.fillStyle = ramp(c, 0, 0, 420, 610, ['#254663', '#14253f', '#07162b', '#223b58'])
      c.fillRect(15, 15, 450, 610)
      c.translate(240, 320)
      for (let i = 0; i < 32; i++) {
        c.rotate(Math.PI / 16)
        line(c, [0, 108, 32, 151, 0, 196, -32, 151, 0, 108], '#87a7be51', 2)
      }
      for (const r of [98, 107, 149, 169, 196]) arc(c, 0, 0, r, r === 107 ? tint : '#7597b5', r === 107 ? 4 : 1.6)
      for (const s of [-1, 1]) {
        star(c, 0, 251 * s, 24, tint)
        line(c, [-169, 250 * s, 0, 207 * s, 169, 250 * s], '#c4ab80', 3)
      }
      badge(c, 0, 0, tint)
      c.translate(-240, -320)
    } else {
      c.save()
      c.beginPath()
      c.roundRect(12, 12, 456, 616, 16)
      c.clip()
      const { x = 50, y = 40, zoom = 1 } = info.crop ?? {}
      const scale = Math.max(456 / img.width, 552 / img.height) * Math.max(1, zoom)
      const w = img.width * scale,
        h = img.height * scale
      c.drawImage(
        img,
        12 + Math.max(456 - w, Math.min(0, 228 - (w * x) / 100)),
        12 + Math.max(552 - h, Math.min(0, 276 - (h * y) / 100)),
        w,
        h,
      )
      c.fillStyle = ramp(c, 0, 380, 0, 568, ['#07101c00', '#07101c30', '#06111bfd'])
      c.fillRect(0, 380, 480, 192)
      c.fillStyle = '#fff'
      c.textAlign = 'center'
      c.shadowColor = '#030716'
      c.shadowBlur = 6
      c.font = 'bold 43px "Microsoft YaHei",sans-serif'
      c.fillText(info.name, 240, unit ? 537 : 588, 403)
      c.shadowBlur = 0
      if (unit) {
        c.fillStyle = ramp(c, 0, 552, 0, 638, ['#2a4057', '#0d1929', '#12253b'])
        c.fillRect(0, 551, 480, 86)
        line(c, [0, 550, 480, 550], tint, 3)
        line(c, [240, 558, 240, 620], '#7894a6', 2)
        c.font = 'bold 57px Arial'
        c.fillStyle = '#f9fcff'
        c.fillText(info.atk, 157, 610)
        c.fillText(info.hp, 369, 610)
        line(
          c,
          [
            61, 608, 75, 593, 67, 585, 71, 581, 78, 584, 98, 563, 110, 562, 108, 575, 88, 593, 93, 602, 88, 606, 80,
            599, 68, 613,
          ],
          '#ffd48a',
          1,
          true,
        )
        c.fillStyle = '#ff8490'
        c.beginPath()
        c.moveTo(299, 610)
        c.bezierCurveTo(248, 572, 291, 552, 299, 575)
        c.bezierCurveTo(313, 551, 348, 575, 299, 610)
        c.fill()
      }
      c.restore()
    }
    for (let i = 0; i < 4; i++) {
      c.save()
      if (i & 1) {
        c.translate(480, 0)
        c.scale(-1, 1)
      }
      if (i & 2) {
        c.translate(0, 640)
        c.scale(1, -1)
      }
      line(c, [9, 91, 9, 38, 38, 9, 106, 9], tint, 5)
      line(c, [16, 60, 16, 40, 40, 16, 60, 16, 35, 28], metal, 1, true)
      line(c, [70, 16, 114, 16, 129, 9], tint, 2)
      c.restore()
    }
    line(c, [173, 9, 209, 9, 222, 21, 258, 21, 271, 9, 307, 9], tint, 5)
  })
}
// The planetarium is engraved in the table texture. Its bevels, star field
// and calibration marks share the same projection and never cover live cards.
function planetarium(c, rand) {
  const tau = Math.PI * 2
  function pool(x, y, w, h, color) {
    c.save()
    c.translate(x, y)
    c.scale(w, h)
    const light = c.createRadialGradient(0, 0, 0, 0, 0, 1)
    light.addColorStop(0, color)
    light.addColorStop(1, color.slice(0, 7) + '00')
    c.fillStyle = light
    c.fillRect(-1, -1, 2, 2)
    c.restore()
  }
  c.fillStyle = ramp(c, 0, -864, 0, 864, ['#050d1c', '#162840', '#0a192d', '#122e49', '#050e1d'])
  c.fillRect(-1536, -864, 3072, 1728)
  pool(-780, -650, 1140, 720, '#9266594a')
  pool(980, 650, 990, 540, '#128ab640')
  // Fine satin finish. Paint a repeating grain swatch instead of submitting
  // a separate path per fibre over the entire 3K canvas.
  const swatch = document.createElement('canvas')
  swatch.width = swatch.height = 256
  const grain = swatch.getContext('2d')
  for (let i = 0; i < 1800; i++) {
    grain.fillStyle = i % 2 ? '#c1e6ff0b' : '#0307161c'
    grain.fillRect(rand()*256, rand()*256, 2+rand()*22, 1)
  }
  c.fillStyle = c.createPattern(swatch, 'repeat')
  c.fillRect(-1536, -864, 3072, 1728)
  c.save()
  c.scale(.81, 1)
  const steel = ramp(c, -680, -610, 700, 630, ['#314260','#90acbc','#1f3a55','#567795','#0f2034','#859ebe','#2c4966'])
  const brass = ramp(c, -450, -620, 550, 630, ['#7b6253','#e6ce9d','#735846','#b89867','#73685b'])
  const sky = c.createRadialGradient(-100,-60,12,0,0,675)
  ;['#09101f','#121f39','#19365a','#105074','#0a203b'].forEach((v,i)=>sky.addColorStop([0,.52,.86,.968,1][i],v))
  c.fillStyle = sky
  c.beginPath()
  c.arc(0,0,672,0,tau)
  c.fill()
  for (const [r,w,col] of [[733,2,'#587ca35c'],[714,18,'#050d1c'],[717,7,steel],[702,24,'#0a1424'],[687,2,brass],[679,9,steel],[670,5,'#030915'],[664,2,'#7fc5e1'],[631,1,'#83bcde8a'],[514,2,'#8dc2ee3a'],[356,2,'#bee9ff33'],[200,2,'#9cc9fa59'],[188,6,'#051526'],[184,2,brass]]) arc(c,0,0,r,col,w)
  for(let i=0;i<240;i++){
    const a=tau*i/240
    if(i%20===0) {
      arc(c,0,0,678,i<120?'#7ceaff':'#ffc69b',5,a+.04,a+.28)
      arc(c,0,0,646,brass,4,a+.32,a+.49)
    }
    c.save()
    c.rotate(a)
    line(c,[690,0,i%5?698:711,0],i%5?'#769cc1a3':'#eee0be',i%5?2:3)
    if(i%20===0) {
      line(c,[623,0,649,-9,660,0,649,9],brass,1,true)
      line(c,[328,0,611,0],'#73a4cd38',1.5)
      star(c,514,0,10,'#ecdbb9b0')
    }
    c.restore()
  }
  for(const a of [-.54,.54]) {
    c.save()
    c.rotate(a)
    c.scale(1,.38)
    arc(c,0,0,611,'#92c4ec49',2)
    c.restore()
  }
  c.restore()
  for (let i=0;i<1200;i++) {
    const x=rand()*3072-1536,y=rand()*1728-864
    if(i%47===0) {
      pool(x,y,24,17,'#7ddcff55')
      star(c,x,y,5+rand()*5,'#d7f0ffb3')
    } else {
      c.fillStyle=i%3?'#aaceff59':'#ffe3bd70'
      c.fillRect(x,y,rand()*2+1,2)
    }
  }
  for (const sign of [-1,1]) {
    c.save()
    c.scale(sign,1)
    // Milled equator with paired recessed copper and ice conductors.
    const edge=[72,0,691,0,742,51,1270,51,1370,151,1540,151]
    for(const side of [-1,1]){
      c.save()
      c.scale(1,side)
      c.translate(0,10)
      const tint=side>0?'#62dff7':'#ffaf88'
      for(const [color,width] of [[steel,17],['#020919',13],[tint+'88',4]])line(c,edge,color,width)
      for(let j=0;j<3;j++)line(c,[738+16*j,23,755+16*j,40],brass,6)
      const rail=[0,825,1248,825,1494,579,1494,0]
      for(const [color,width] of [['#020a16',89],[steel,64],['#14223a',54],['#050e20',31],[tint+'80',4]])line(c,rail,color,width)
      for(let k=0;k<12;k++)line(c,[985+k*20,813,975+k*20,837],k%4===0?tint:'#455878',9)
      line(c,[0,767,1225,767,1440,552,1440,173],brass,2)
      pool(850,779,650,110,tint+'28')
      c.restore()
    }
    c.restore()
  }
}

export function surface(scale = 1) {
  return map(
    3072,
    1728,
    (c) => {
      c.translate(1536, 864)
      let seed = 127
      const rand = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        return seed / 4294967296
      }
      planetarium(c, rand)
    },
    scale,
  )
}
// A soft silhouette shared across tables. Keep it separate from the printed
// face so the projection of the shadow stays on the felt during a lift.
let shadowUrl
export function cardShadow() {
  if (!shadowUrl) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const c = canvas.getContext('2d', { willReadFrequently: true })
    c.filter = 'blur(12px)'
    c.fillStyle = 'black'
    c.fillRect(30, 30, 196, 196)
    shadowUrl = 'url("' + canvas.toDataURL() + '")'
  }
  return shadowUrl
}

export function halo() {
  return map(256, 256, (c) => {
    const g = c.createRadialGradient(128, 128, 0, 128, 128, 128)
    for (const [a, b] of [
      [0, '#ffffff'],
      [0.16, '#ffffff8a'],
      [0.5, '#ffffff20'],
      [1, '#ffffff00'],
    ])
      g.addColorStop(a, b)
    c.fillStyle = g
    c.fillRect(0, 0, 256, 256)
  })
}

export function createStarMapSlot() {
  let spare, timer
  function take() {
    clearTimeout(timer)
    const texture = spare
    spare = undefined
    return texture
  }
  function clear() {
    take()?.dispose()
  }
  return {
    take, clear,
    keep(texture) {
      clear()
      spare = texture
      timer = setTimeout(clear, 12000)
    },
  }
}

// Per renderer, so texture scale and context never change under the cache.
// A pending or failed weave may share a theme id with the final image.
export function fabricKey(finish) {
  return finish?.image?.src ? JSON.stringify([finish.id, finish.cover, finish.image.src]) : null
}

export function createFabricCache() {
  const spare = new Map()
  function release(key) {
    const entry = spare.get(key)
    if (!entry) return
    clearTimeout(entry.timer)
    spare.delete(key)
    return entry.texture
  }
  function discard(key) {
    release(key)?.dispose()
  }
  return {
    take: release,
    keep(key, texture) {
      discard(key)
      if (spare.size >= 2) discard(spare.keys().next().value)
      spare.set(key, { texture, timer: setTimeout(() => discard(key), 12000) })
    },
    clear() {
      for (const key of spare.keys()) discard(key)
    },
  }
}

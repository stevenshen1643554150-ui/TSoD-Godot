// Only five grain patterns, independent of tint, scale and card artwork.
const grains = new Map()
function grain(metal, paper, pixel, satin) {
  const key = metal ? 'metal' : paper ? 'paper' : pixel ? 'pixel' : satin ? 'satin' : 'plain'
  if (grains.has(key)) return grains.get(key)
  const tile = document.createElement('canvas')
  tile.width = tile.height = 192
  const p = tile.getContext('2d')
  let seed = 559
  function noise(){
    seed = Math.imul(seed,1664525)+1013904223 >>> 0
    return seed / 4294967296
  }
  for(let i=0;i< (pixel?450:2600);i++){
    p.fillStyle = i%2?'#ffffff':'#130e20'
    p.globalAlpha = (.015+noise()*.058)*(paper?.78:1)
    const x = pixel?4*Math.floor(noise()*48):noise()*192
    const y = pixel?4*Math.floor(noise()*48):noise()*192
    const w = pixel?4:metal?2+noise()*62:paper?noise()*8:1.6
    const h = pixel?4:metal?.5:1.6
    p.fillRect(x,y,w,h)
    if(x+w>192)p.fillRect(x-192,y,w,h)
  }
  if(satin){
    p.globalAlpha=.048
    for(let i=-192;i<192;i+=4){
      p.beginPath()
      p.moveTo(i,0)
      p.lineTo(i+192,192)
      p.stroke()
    }
  }
  grains.set(key, tile)
  return tile
}

// Coordinates are in the 1600 x 856 print, before perspective projection.
// Bake the material once on theme load, never during the animation loop.
export function inlay(c,f) {
  const metal = ['armored','modern-city','cyberpunk'].includes(f.id)
  const paper = ['paper','chinese-classical','rainy-courtyard'].includes(f.id)
  const pixel = f.id === 'pixel'
  const satin = ['cute','valentines','christmas','european-classical'].includes(f.id)
  c.save()
  const tile = grain(metal, paper, pixel, satin)
  c.fillStyle=c.createPattern(tile,'repeat')
  c.fillRect(0,0,1600,856)
  if(!pixel){
    const sky=c.createLinearGradient(380,-100,1230,856)
    for(const [a,b] of [[0,'#00031a26'],[.2,'#fff6dc09'],[.32,metal?'#cafbff25':'#ffead811'],[.51,'#0004220c'],[.92,'#16072119']])sky.addColorStop(a,b)
    c.fillStyle=sky
    c.fillRect(0,0,1600,856)
  }
  // Mitred side binding with inset shadow and a narrow, interrupted thread.
  for (const dir of [-1,1]){
    c.save()
    c.translate(dir===1?0:1600,0)
    c.scale(dir,1)
    const cut = f.cut*67
    const seam = new Path2D()
    seam.moveTo(174,10)
    seam.lineTo(cut+12,10)
    seam.lineTo(10,cut+12)
    seam.lineTo(10,844-cut)
    seam.lineTo(12+cut,846)
    seam.lineTo(174,846)
    c.strokeStyle='#09091b66'
    c.lineWidth=15
    c.stroke(seam)
    c.strokeStyle=f.rim
    c.lineWidth=10
    c.stroke(seam)
    c.strokeStyle=f.gold
    c.lineWidth=2
    c.setLineDash(satin?[6,4]:metal?[67,3,7,3]:pixel?[4,4]:[])
    c.stroke(seam)
    c.restore()
  }
  c.restore()
}

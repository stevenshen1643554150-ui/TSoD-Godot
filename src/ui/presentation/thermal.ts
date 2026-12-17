import url from './thermal.webp'

// Keep one decoded source for GPU weather, CPU burst tiles and card burns.
// Image.decode alone still lets Skia decompress the same WebP twice on hit.
let atlas: ImageBitmap | HTMLImageElement | undefined
let epoch = 0
async function decodeAtlas(generation: number) {
  if (typeof Image === 'undefined' && typeof self === 'undefined') return
  if (typeof createImageBitmap === 'function' && typeof fetch === 'function') {
    try {
      const response = await fetch(url)
      const bitmap = await createImageBitmap(await response.blob())
      if (generation === epoch) atlas = bitmap
      else bitmap.close()
      return
    } catch { /* Local protocols may only allow an image element. */ }
  }
  if (typeof Image === 'undefined') return
  const image = new Image()
  await new Promise<void>(resolve => {
    image.onload = () => { if (generation === epoch) atlas = image; resolve() }
    image.onerror = () => resolve()
    image.src = url
  })
}

// Only the optional warm-up waits. Playback always has the gradient fallback.
let pending: Promise<void> | undefined
export function prepareThermal() {
  return pending ??= decodeAtlas(epoch)
}
export function releaseThermal() {
  epoch++
  if (atlas && 'close' in atlas) atlas.close()
  atlas = pending = undefined
}
export type Plume = 'flame' | 'ash' | 'venom' | 'frost' | 'dust'
const rows = {flame:0, ash:1, venom:2, frost:3, dust:4}

export function plume(c:CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, kind:Plume, age:number,
  x:number,y:number,rx:number,ry:number,rotation:number,alpha:number) {
  if (alpha <= .005 || rx <= 0 || ry <= 0) return
  const k = Math.max(0, Math.min(1, age))*11
  const frame = Math.floor(k)
  const base = c.globalAlpha * Math.min(1,alpha)
  c.save()
  c.translate(x,y)
  c.rotate(rotation)
  if (!pending) void prepareThermal()
  const source = atlas
  if (!source?.width) {
    // First cast on a cold connection or an unavailable WebP decoder.
    const tint = ['#ff812e','#655866','#96db22','#8adcff','#bc916a'][rows[kind]]
    c.scale(rx,ry)
    c.globalAlpha = base * .72
    const g = c.createRadialGradient(0,0,0,0,0,1)
    g.addColorStop(0,kind === 'flame' ? '#fffabf' : tint)
    g.addColorStop(.52,tint+'ac')
    g.addColorStop(1,tint+'00')
    c.fillStyle = g
    c.fillRect(-1,-1,2,2)
    c.restore()
    return
  }
  const draw = (i:number, weight:number) => {
    c.globalAlpha = base*weight
    c.drawImage(source,i*160,rows[kind]*160,160,160,-rx,-ry,2*rx,2*ry)
  }
  draw(frame,1-(k-frame))
  if (k>frame) draw(frame+1,k-frame)
  c.restore()
}


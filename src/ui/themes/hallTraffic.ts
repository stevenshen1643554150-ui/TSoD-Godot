type Context = CanvasRenderingContext2D
const tau = 2 * Math.PI
const clamp = (x: number) => Math.min(1, Math.max(0, x))
// All positions use the same cover projection as the background painting.
function glow(c: Context, x: number, y: number, w: number, h: number, color: string, strength: number) {
  c.save()
  c.translate(x, y)
  c.scale(w, h)
  c.globalAlpha *= clamp(strength)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  g.addColorStop(0, color)
  g.addColorStop(.33, color + '80')
  g.addColorStop(1, color + '00')
  c.fillStyle = g
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}

export function stationLights(c: Context, t: number) {
  const phase = tau * t / 30
  // Navigation lights along the inside of the ring.
  const stations = [[380,334],[389,294],[405,255],[422,222],[442,190],[462,161],
    [489,133],[519,107],[557,89],[593,77],[632,66],[672,61],[710,59]]
  stations.forEach(([x,y], i) => {
    const pulse = (.5 + .5 * Math.cos(phase * 6 - i * .48)) ** 8
    glow(c, x,y, 15,14, '#468cff', pulse * .85)
    glow(c, x,y, 4,3, '#affcff', pulse)
  })
  glow(c, 495,286, 91,53, '#47abff', .12 + .08 * Math.cos(phase * 2))
}


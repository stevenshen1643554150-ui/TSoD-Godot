// Near rail sampled every 100 pixels in a half-resolution 836 × 470.5 scene.
const heights = [395, 400, 404, 408, 412, 419, 430, 442, 452, 462]
function rail(x: number) {
  const i = Math.max(0, Math.min(heights.length - 2, Math.floor(x / 100)))
  return heights[i] + (x / 100 - i) * (heights[i + 1] - heights[i])
}

export function coastalRail(c: CanvasRenderingContext2D, time: number) {
  const lead = (time - 3) * 55 - 80
  if (lead < -80 || lead > 1070) return
  c.save()
  c.globalCompositeOperation = 'source-over'
  // Cut out the foreground shrub in the source artwork's 1672 × 941 coordinates.
  // This shares the background cover transform, including on ultrawide screens.
  c.scale(1 / 1672, 1 / 941)
  c.beginPath()
  c.moveTo(0, 0)
  c.lineTo(1672, 0)
  c.lineTo(1672, 872)
  c.lineTo(1665, 872)
  c.lineTo(1663, 879)
  c.lineTo(1659, 876)
  c.lineTo(1658, 872)
  c.lineTo(1654, 872)
  c.lineTo(1654, 869)
  c.lineTo(1648, 869)
  c.lineTo(1647, 872)
  c.lineTo(1640, 873)
  c.lineTo(1641, 878)
  c.lineTo(1634, 880)
  c.lineTo(1636, 889)
  c.lineTo(1632, 889)
  c.lineTo(1628, 886)
  c.lineTo(1625, 888)
  c.lineTo(1625, 893)
  c.lineTo(1622, 894)
  c.lineTo(1622, 898)
  c.lineTo(1628, 898)
  c.lineTo(1628, 902)
  c.lineTo(1620, 908)
  c.lineTo(1610, 911)
  c.lineTo(1604, 941)
  c.lineTo(0, 941)
  c.closePath()
  c.clip()
  c.scale(2, 2)
  const block = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  for (const front of [false, true]) {
    const center = lead - (front ? 0 : 146)
    const back = rail(center - 50), forward = rail(center + 50)
    c.save()
    c.translate(center, (back + forward) / 2)
    c.rotate(Math.atan2(forward - back, 100))
    const steel = '#33485b', teal = '#168782', ivory = '#fff2ce'
    block(-75, -3, 148, 6, '#2e344b66')
    block(-74, -12, 148, 5, steel)
    block(-58, -9, 116, 5, '#46596b')
    for (const x of [-50, 50]) {
      block(x - 11, -7, 22, 5, steel)
      for (const axle of [x - 6, x + 6]) {
        block(axle - 3, -6, 6, 6, '#243247')
        block(axle - 2, -5, 4, 3, '#839098')
      }
    }
    block(-71, -38, 142, 30, steel)
    block(-69, -40, 138, 3, '#778896')
    block(-67, -40, 134, 1, ivory)
    for (const x of [-44, 16]) {
      block(x, -43, 26, 4, '#93a5a9')
      block(x + 1, -43, 24, 1, ivory)
      for (let k = 3; k < 23; k += 3) block(x + k, -42, 1, 2, '#4e6474')
    }
    block(-70, -37, 140, 27, ivory)
    block(-70, -35, 140, 2, teal)
    block(-70, -18, 140, 7, teal)
    block(-70, -15, 140, 1, '#82dfc4')
    block(-70, -11, 140, 2, '#225365')
    for (let i = 0; i < 10; i++) {
      const x = -65 + i * 13
      const door = i === 1 || i === 8
      if (door) {
        block(x - 1, -33, 13, 23, '#819790')
        block(x, -32, 11, 21, '#e6deb9')
        block(x, -18, 11, 6, teal)
      }
      block(x, -32, 11, 12, steel)
      block(x + 1, -31, 9, 9, '#57889c')
      block(x + 1, -31, 9, 3, '#90c6ce')
      block(x + 1, -28, 4, 2, '#bde0dc')
      if ((i + Number(front)) % 3 === 0) {
        block(x + 5, -26, 3, 3, steel)
        block(x + 4, -23, 5, 2, steel)
      }
      if (door) block(x + 5, -32, 1, 21, steel)
      if (Math.floor(center / 16 + i) % 8 === 0) block(x + 2, -31, 3, 10, '#fffde24d')
    }
    if (!front) c.scale(-1, 1)
    block(63, -32, 7, 13, steel)
    block(64, -31, 6, 6, '#6dabad')
    block(66, -17, 4, 3, front ? '#fffab7' : '#f57653')
    block(67, -9, 4, 3, '#536976')
    c.restore()
  }
  c.restore()
}

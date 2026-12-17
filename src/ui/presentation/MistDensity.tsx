import { useLayoutEffect, useRef } from 'react'
import { battleVisualBudget } from './visualBudget'

const marginX = .14
const marginY = .18

function smooth(start: number, end: number, value: number) {
  const ratio = Math.max(0, Math.min(1, (value - start) / (end - start)))
  return ratio * ratio * (3 - 2 * ratio)
}

function lattice(x: number, y: number) {
  const point = Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
  const hash = Math.imul(point ^ (point >>> 13), 1274126177)
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967295
}

function noise(x: number, y: number) {
  const col = Math.floor(x), row = Math.floor(y)
  const u = smooth(0, 1, x - col), v = smooth(0, 1, y - row)
  const top = lattice(col, row) * (1 - u) + lattice(col + 1, row) * u
  const bottom = lattice(col, row + 1) * (1 - u) + lattice(col + 1, row + 1) * u
  return top * (1 - v) + bottom * v
}

export function MistDensity({ x, y, halfWidth, halfHeight }: {
  x: number; y: number; halfWidth: number; halfHeight: number
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const node = canvas.current
    const context = node?.getContext('2d')
    if (!node || !context) return
    const compact = battleVisualBudget().compact
    node.width = compact ? 184 : 304
    node.height = compact ? 88 : 144
    const image = context.createImageData(node.width, node.height)
    const columns = Array.from({ length: node.width }, (_, col) => {
      const u = col / (node.width - 1) * (1 + 2 * marginX) - marginX
      return { u, bend: (noise(u * 4.5 + 2, 19.3) - .5) * .22,
        side: smooth(-.12, .21, u) * (1 - smooth(.72, 1.12, u)),
        outer: smooth(-marginX, -.035, u) * (1 - smooth(1.035, 1 + marginX, u)) }
    })
    for (let row = 0; row < node.height; row++) {
      const v = row / (node.height - 1) * (1 + 2 * marginY) - marginY
      const outerY = smooth(-marginY, -.06, v) * (1 - smooth(1.06, 1 + marginY, v))
      for (let col = 0; col < node.width; col++) {
        const { u, bend, side, outer } = columns[col]
        const large = noise(u * 3.8 + 5, v * 3.2 + 9)
        const drift = noise(u * 6.1 + 13, v * 4.7 + 4)
        const detail = noise(u * 14 + 31, v * 10 + 7)
        const billow = large * .54 + drift * .31 + detail * .15
        const body = smooth(-.12, .32, v + bend) * (1 - smooth(.63, 1.12, v + bend))
        const flow = v + bend * .42 + drift * .16
        const fold = Math.sin(flow * 23 + large * 4 + detail * .6)
        const crest = smooth(.68, .99, fold)
        const base = side * body * (.12 + .45 * smooth(.14, .84, billow) + .21 * crest)

        const along = Math.abs(u - x)
        const edge = Math.abs(v - y - bend * smooth(halfWidth + .05, halfWidth + .21, along))
        const cover = (1 - smooth(halfWidth + .045, halfWidth + .49, along)) *
          (1 - smooth(halfHeight + .035 + detail * .035, halfHeight + .26 + drift * .11, edge))
        const density = (base + (1 - base) * cover) * outer * outerY
        const light = 135 + billow * 64 + (9 + 17 * drift) * crest + 7 * fold
        const pixel = (row * node.width + col) * 4
        image.data[pixel] = light
        image.data[pixel + 1] = light + 24
        image.data[pixel + 2] = light + 48
        image.data[pixel + 3] = density * 255
      }
    }
    context.putImageData(image, 0, 0)
  }, [x, y, halfWidth, halfHeight])
  return <canvas ref={canvas} className="replacement-mist-density" width={304} height={144}
    style={{ left: -marginX * 100 + '%', top: -marginY * 100 + '%', width: (1 + 2 * marginX) * 100 + '%',
      height: (1 + 2 * marginY) * 100 + '%' }} />
}

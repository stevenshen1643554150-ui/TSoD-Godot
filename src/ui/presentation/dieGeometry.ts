type V = [number, number, number]
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
]
const unit = (v: V): V => {
  const d = Math.hypot(...v)
  return [v[0] / d, v[1] / d, v[2] / d]
}
const axes: V[] = [], cube: V[] = [], ico: V[] = [], dodeca: V[] = []
const phi = (1 + Math.sqrt(5)) / 2
function cyclic(list: V[], a: number, b: number, c: number) {
  list.push([a, b, c], [b, c, a], [c, a, b])
}
for (const a of [-1, 1]) {
  cyclic(axes, a, 0, 0)
  for (const b of [-1, 1]) {
    cyclic(ico, 0, a, b * phi)
    cyclic(dodeca, 0, a * phi, b / phi)
    for (const c of [-1, 1]) cube.push([a, b, c])
  }
}
dodeca.push(...cube)
const tetra = cube.filter(([x, y, z]) => x * y * z > 0)
const opposite = cube.filter(([x, y, z]) => x * y * z < 0)

// The vertices of the dual solid are the normals of the numbered faces.
function solid(vertices: V[], dual: V[]) {
  const points = vertices.map(unit)
  const half = dual.map(unit).filter(n => n.find(v => v !== 0)! > 0)
  const normals = dual === opposite ? dual.map(unit) : [...half, ...half.slice().reverse().map(([x, y, z]): V => [-x, -y, -z])]
  return normals.map((n, i) => {
    const z = Math.max(...points.map(p => dot(n, p)))
    const corners = points.filter(p => Math.abs(dot(n, p) - z) < 1e-6)
    const up = unit(cross(n, cross(corners[0], n)))
    const right = unit(cross(up, n))
    const angle = (v: V) => Math.atan2(dot(v, up), dot(v, right))
    corners.sort((a, b) => angle(a) - angle(b))
    const r = Math.sqrt(1 - z * z)
    const offset = corners.length === 4 ? Math.PI / 4 : 0
    const x = unit(right.map((v, k) => v * Math.cos(offset) + up[k] * Math.sin(offset)) as V)
    return { n, x, y: cross(n, x), corners, number: i + 1, z, radius: r * Math.cos(Math.PI / corners.length) }
  })
}
const solids = new Map([[4, solid(tetra, opposite)], [6, solid(cube, axes)], [8, solid(axes, cube)], [12, solid(dodeca, ico)], [20, solid(ico, dodeca)]])
export const standardDice = [...solids.keys()]

export function dieMotion(size: number, result: number) {
  const standard = solids.get(size)
  const faces = standard ?? solids.get(12)!
  const index = (result - 1) % faces.length
  const stop = faces[index] ?? faces[0]
  const phase = result * 2.39996323 + size * .37
  const side = Math.cos(phase) > 0 ? 1 : -1
  const loft = .38 + .18 * Math.sin(phase)
  const spin = side * (5.6 + size % 7 * .25 + Math.cos(phase) * 1.8)
  const drift = Math.sin(phase * .72)
  return { faces, stop, standard: !!standard, side, loft, spin, drift }
}

export const dieLanding = .65

export function resultReveal(progress: number) {
  const phase = Math.max(0, Math.min(1, (progress - .53) / (dieLanding - .53)))
  return phase * phase * (3 - 2 * phase)
}

export function diePose(m: ReturnType<typeof dieMotion>, progress: number) {
  const t = Math.min(1, Math.max(0, progress / dieLanding))
  const remain = (1 - t) ** 1.48
  const arc = (a: number, b: number) => {
    const u = Math.max(0, Math.min(1, (t - a) / (b - a)))
    return 4 * u * (1 - u)
  }
  const bounce = arc(0, .57) * m.loft + arc(.57, .84) * .126 + arc(.84, 1) * .033
  const pitch = (6.6 + m.drift * 2.4) * remain + .112 + bounce * .6
  const yaw = m.spin * remain - (m.faces.length === 4 ? .49 : .145) + .13 * arc(.57, .84) * m.side
  const roll = m.drift * 4 * remain
  const c = Math.cos(pitch), s = Math.sin(pitch), a = Math.cos(yaw), b = Math.sin(yaw), u = Math.cos(roll), v = Math.sin(roll)
  const project = (point: V): V => {
    const x = dot(point, m.stop.x), y = dot(point, m.stop.y), z = dot(point, m.stop.n)
    const h = y * c - z * s, k = y * s + z * c, w = x * a + k * b
    return [w * u - h * v, -(w * v + h * u), k * a - x * b]
  }
  const scale = 1 - .26 * remain + bounce * .12
  // Ground the lowest vertex at each contact, including the final rest.
  let bottom = 0
  for (const face of m.faces) {
    for (const point of face.corners) bottom = Math.max(bottom, project(point)[1])
  }
  const altitude = bottom * scale + bounce * .9
  return { project, bounce, shift: m.side * remain * .77, scale, altitude }
}


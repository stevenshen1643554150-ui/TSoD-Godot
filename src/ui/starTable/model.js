import { fabric, emblem } from './finishes.js'
import * as T from 'three'
import { surface, halo } from './maps.js'

const flat = (color, extra = {}) => new T.MeshBasicMaterial({ color, ...extra })
const alloy = (color, shine = 45) => new T.MeshPhongMaterial({ color, specular: 0x465366, shininess: shine })
const geometries = new Map()
function slab(w, h, d, cut, bevel, top = false) {
  const key = [w, h, d, cut, bevel, top].join(':')
  if (geometries.has(key)) return geometries.get(key)
  const a = w / 2,
    b = h / 2
  const shape = new T.Shape()
  shape.moveTo(-a + cut, -b)
  for (const [x, y] of [
    [a - cut, -b],
    [a, -b + cut],
    [a, b - cut],
    [a - cut, b],
    [-a + cut, b],
    [-a, b - cut],
    [-a, -b + cut],
  ])
    shape.lineTo(x, y)
  shape.closePath()
  const geo = top
    ? new T.ShapeGeometry(shape)
    : new T.ExtrudeGeometry(shape, {
        depth: d,
        bevelEnabled: bevel > 0,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: 2,
      })
  if (top) {
    const { position, uv } = geo.attributes
    for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / w + 0.5, position.getY(i) / h + 0.5)
  }
  geo.rotateX(-Math.PI / 2)
  geometries.set(key, geo)
  return geo
}
function add(parent, geo, mat, x, y, z) {
  const m = new T.Mesh(geo, mat)
  parent.add(m)
  m.position.set(x, y, z)
  return m
}
function group(parent, x, y, z) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  return g
}
function panel(p, w, h, d, c, b, m, x, y, z) {
  return add(p, slab(w, h, d, c, b), m, x, y, z)
}
function plate(p, w, h, c, m, x, y, z) {
  return add(p, slab(w, h, 0, c, 0, true), m, x, y, z)
}
// Each theme uses three fixed seal sizes with one of three silhouettes.
function sealGeometry(size, corners) {
  const key = 'seal:' + size + ':' + corners
  if (!geometries.has(key)) geometries.set(key, new T.CylinderGeometry(size, size * 1.08, 0.12, corners))
  return geometries.get(key)
}
function ring(p, r, width, col, y) {
  const m = add(p, new T.RingGeometry(r - width, r, 96), col, 0, y, 0)
  m.rotation.x = -Math.PI / 2
  return m
}
export { T, flat, alloy, add, panel, plate, group }
export function buildTable(scene, scale = 1, finish, cachedFelt) {
  const sky = new T.HemisphereLight(0xcfe8ff, 0x35405d, 1.52)
  const key = new T.DirectionalLight(0xffefd9, 2.1)
  key.position.set(-5, 9, -4)
  const rim = new T.DirectionalLight(0x67baff, 1.55)
  rim.position.set(5, 3, -7)
  const flare = new T.PointLight(0xff7726, 0, 6, 1.7)
  scene.add(sky, key, rim, flare)
  const steel = alloy(finish ? new T.Color(finish.rim).multiplyScalar(1) : 0x435268),
    navy = alloy(finish ? new T.Color(finish.rim).multiplyScalar(0.51) : 0x132036),
    dark = alloy(finish ? new T.Color(finish.rim).multiplyScalar(0.21) : 0x080f1c),
    gold = alloy(finish ? new T.Color(finish.gold).multiplyScalar(1) : 0xb2894d)
  const ink = finish ? [finish.home, finish.away] : [0x4fe4ff, 0xff895d],
    bright = ink.map((c) => flat(c)),
    white = flat(0xffedb5)
  const glowMap = finish ? null : halo()
  function glow(parent, x, y, z, w, h, color, opacity) {
    const glow = add(
      parent,
      new T.PlaneGeometry(w, h),
      flat(color, { map: glowMap, blending: T.AdditiveBlending, transparent: true, opacity, depthWrite: false }),
      x,
      y,
      z,
    )
    glow.rotation.x = -Math.PI / 2
    return glow
  }
  const desk = group(scene, 0, 0, 0)
  panel(desk, 18, 10, 0.48, finish ? finish.cut * 1 : 1.9, 0.12, dark, 0, -0.85, 0)
  panel(desk, 17.92, 9.92, 0.1, finish ? finish.cut * 0.98 : 1.86, 0.04, steel, 0, -0.38, 0)
  panel(desk, 17.73, 9.79, 0.16, finish ? finish.cut * 0.94 : 1.79, 0.06, navy, 0, -0.27, 0)
  panel(desk, 16.98, 9.12, 0.025, finish ? finish.cut * 0.78 : 1.47, 0.025, gold, 0, -0.13, 0)
  panel(desk, 16.89, 9.04, 0.08, finish ? finish.cut * 0.76 : 1.44, 0.015, dark, 0, -0.125, 0)
  const felt = plate(
    desk,
    16.68,
    8.885,
    finish ? finish.cut * 0.7 : 1.37,
    finish
      ? flat(0xffffff, { map: cachedFelt ?? fabric(finish, scale) })
      : new T.MeshPhongMaterial({ map: cachedFelt ?? surface(scale), specular: 0x122336, shininess: 23 }),
    0,
    0,
    0,
  )
  const medallion = group(desk, 0, 0, 0)
  if (finish) {
    const seal = finish.id === 'halloween' ? null : flat(0xffffff, { map: emblem(finish) })
    const cores = []
    function boss(parent, size) {
      if (!seal) return
      const corners = finish.id === 'pixel' ? 4 : finish.id === 'winter-snow' ? 6 : 32
      add(parent, sealGeometry(size, corners), gold, 0, 0.03, 0).rotation.y = Math.PI / 4
      plate(parent, size * 1.37, size * 1.37, finish.slot * size, seal, 0, 0.1, 0)
    }
    boss(medallion, 0.79)
    for (const sign of [-1, 1]) {
      const core = group(desk, sign * 8.46, 0, 0)
      cores.push(core)
      boss(core, 0.41)
      for (const side of [-1, 1]) {
        const rail = group(desk, sign * (8.66 - finish.cut * 0.46), 0, side * (4.67 - finish.cut * 0.46))
        rail.rotation.y = (sign * side * Math.PI) / 4
        const length = 0.68 + finish.cut * 0.85
        panel(rail, length, 0.49, 0.11, finish.slot, 0.03, steel, 0, -0.12, 0)
        plate(rail, length * 0.95, 0.38, finish.slot, gold, 0, 0.01, 0)
        plate(rail, length * 0.88, 0.31, finish.slot, bright[side === 1 ? 0 : 1], 0, 0.02, 0)
        boss(rail, 0.265)
        panel(desk, 5.45, 0.052, 0.04, 0.01, 0.01, gold, sign * 3.94, -0.07, side * 4.68)
      }
    }
    return { sky, key, rim, steel, bright, desk, medallion, cores, felt }
  }
  add(medallion, new T.CylinderGeometry(0.63, 0.68, 0.064, 64), navy, 0, 0.033, 0)
  ring(medallion, 0.62, 0.022, gold, 0.07)
  ring(medallion, 0.545, 0.012, white, 0.071)
  ring(medallion, 0.46, 0.033, steel, 0.072)
  panel(medallion, 0.43, 0.43, 0.023, 0.02, 0.018, gold, 0, 0.08, 0).rotation.y = Math.PI / 4
  add(medallion, new T.OctahedronGeometry(0.22), alloy(0x58cde8), 0, 0.136, 0)
  glow(medallion, 0, 0.19, 0, 1.7, 1.7, 0x55ceff, 0.61)
  for (const side of [-1, 1]) {
    const team = side === 1 ? 0 : 1
    for (const sign of [-1, 1]) {
      const rail = group(desk, sign * 7.9, 0, side * 3.86)
      rail.rotation.y = sign * side * 0.78
      panel(rail, 2.35, 0.61, 0.21, 0.17, 0.052, steel, 0, -0.19, 0)
      for (const x of [-0.97, 0.97]) add(rail, new T.CylinderGeometry(0.052, 0.06, 0.02, 6), gold, x, 0.155, 0)
      panel(rail, 2.16, 0.47, 0.12, 0.12, 0.026, navy, 0, 0.026, 0)
      panel(rail, 1.85, 0.085, 0.014, 0.025, 0, bright[team], 0, 0.171, 0)
      glow(rail, 0, 0.19, 0, 2.9, 0.72, ink[team], 0.58)
      for (const end of [-1, 1]) panel(rail, 0.11, 0.44, 0.095, 0.025, 0.02, gold, end * 0.78, 0.11, 0)
      panel(desk, 4.3, 0.14, 0.08, 0.054, 0.03, steel, sign * 4.34, -0.065, side * 4.699)
      panel(desk, 3.8, 0.032, 0.01, 0.01, 0, bright[team], sign * 4.34, 0.049, side * 4.699)
      const edge = group(desk, sign * 8.46, 0, side * 1.76)
      panel(edge, 0.68, 2.54, 0.18, 0.19, 0.055, steel, 0, -0.18, 0)
      panel(edge, 0.47, 2.28, 0.13, 0.14, 0.02, navy, 0, 0, 0)
      for (let i = 0; i < 7; i++)
        panel(
          edge,
          0.32,
          0.11,
          0.025,
          0.02,
          0.01,
          i === 0 || i === 6 ? bright[team] : dark,
          0,
          0.14,
          (i - 3) * 0.267,
        ).rotation.y = sign * side * 0.32
      panel(desk, 1.95, 0.024, 0.01, 0.01, 0, bright[team], sign * 2.35, 0.011, side * 0.075)
    }
  }
  const cores = []
  for (const sign of [-1, 1]) {
    const core = group(desk, sign * 7.86, 0, 0)
    cores.push(core)
    add(core, new T.CylinderGeometry(0.73, 0.86, 0.27, 12), steel, 0, 0.05, 0)
    add(core, new T.CylinderGeometry(0.61, 0.67, 0.15, 12), dark, 0, 0.2, 0)
    ring(core, 0.56, 0.035, gold, 0.29)
    ring(core, 0.456, 0.014, bright[0], 0.3)
    add(core, new T.OctahedronGeometry(0.38), alloy(0x19acd2), 0, 0.45, 0)
    glow(core, 0, 0.67, 0, 1.9, 1.9, 0x2beaff, 0.9)
  }
  return { sky, key, rim, flare, steel, navy, dark, ink, bright, glow, desk, medallion, cores, felt }
}

import { expect, it } from 'vitest'
import * as T from 'three'
import { plate } from './model.js'
import { createTableWidth, feltSpan, teamLens, trayFootprint } from './tableWidth.js'

it.each([6, 22, 34])('covers near and far carriers without cropping their rails at %i degrees', angle => {
  const tilt = angle * Math.PI / 180
  const camera = new T.PerspectiveCamera(16, 1.8, 0.1, 100)
  camera.position.set(0, 38.6 * Math.cos(tilt), 38.6 * Math.sin(tilt))
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const desk = new T.Group()
  const furniture = new T.Group()
  desk.add(furniture)
  const shared = new T.BoxGeometry(18.24, 0.1, 10.24)
  const rim = new T.Mesh(shared)
  const felt = new T.Mesh(new T.BoxGeometry(16.68, 0.01, 8.885))
  furniture.add(rim, felt)
  const fit = createTableWidth(furniture, felt)
  const ray = new T.Raycaster()
  const plane = new T.Plane(new T.Vector3(0, 1, 0))
  const box = { width: 1510, height: 788, left: 0, top: 0 }
  const project = (x, y, height) => {
    plane.constant = -height
    ray.setFromCamera({ x: 2 * x / box.width - 1, y: 1 - 2 * y / box.height }, camera)
    return ray.ray.intersectPlane(plane, new T.Vector3())
  }
  const trays = [150, 610].map(y => {
    const tray = new T.Group()
    tray.position.copy(project(1440, y, 0))
    tray.scale.set(1, 1, 1.4)
    return tray
  })
  const bounds = trayFootprint(trays, desk, camera, box)
  fit(bounds, box, camera)
  expect(rim.geometry).not.toBe(shared)
  expect(furniture.children).toHaveLength(2)
  const vanishing = []
  for (const mesh of [rim, felt]) {
    const vertices = mesh.geometry.attributes.position
    const side = []
    for (let i = 0; i < vertices.count; i++) {
      const point = new T.Vector3().fromBufferAttribute(vertices, i).project(camera)
      expect(Math.abs(point.x)).toBeLessThan(1)
      expect(Math.abs(point.x) * box.width / 2).toBeGreaterThan(bounds.max.x)
      if (point.x > 0 && vertices.getY(i) > 0) side.push(point)
    }
    side.sort((a, b) => a.y - b.y)
    const near = side[0], far = side.at(-1)
    expect(near.x).toBeGreaterThan(far.x)
    vanishing.push(near.y + near.x * (far.y - near.y) / (near.x - far.x))
  }
  // Near-parallel edges meet far outside the viewport. Compare relative error.
  expect(vanishing[0] / vanishing[1]).toBeCloseTo(1, 4)
  const original = felt.geometry.attributes.position.array.slice()
  fit(new T.Box2(), box, camera)
  fit(bounds, box, camera)
  expect(felt.geometry.attributes.position.array).toEqual(original)
})

it.each([6, 22, 34])('uses the slot camera for both team rails at %i degrees', angle => {
  const tilt = angle * Math.PI / 180
  const box = { width: 1510, height: 788, left: 0, right: 1510 }
  const lens = teamLens
  const camera = new T.PerspectiveCamera(16, 1.8, 1, 38.6 * lens + 60)
  camera.zoom = lens
  camera.updateProjectionMatrix()
  camera.position.set(0, 38.6 * Math.cos(tilt), 38.6 * Math.sin(tilt)).multiplyScalar(lens)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const furniture = new T.Group()
  const felt = plate(furniture, 16.68, 8.885, 1.37, new T.MeshBasicMaterial(), 0, 0, 0)
  const fit = createTableWidth(furniture, felt, true)
  fit(new T.Box2(new T.Vector2(0, 141), new T.Vector2(737, 657)), box, camera)
  const vertices = felt.geometry.attributes.position
  // Parallel world-space edges share the same vanishing point at any tilt.
  for (const sign of [-1, 1]) {
    const side = Array.from({ length: vertices.count }, (_, i) => new T.Vector3().fromBufferAttribute(vertices, i))
      .sort((a, b) => sign * (b.x - a.x))
    expect(side[0].x).toBeCloseTo(side[1].x, 5)
    expect(Math.abs(side[0].z - side[1].z)).toBeGreaterThan(5)
  }
  const scale = new T.Vector3(1, 0, 0).project(camera).x
  expect(scale).toBeCloseTo(1 / (38.6 * 1.8 * Math.tan(8 * Math.PI / 180)), 6)
})

it('keeps the portrait image and bottom cipher strip inside the diagonal corners', () => {
  const camera = new T.PerspectiveCamera(16, 1.8, 0.1, 100)
  camera.position.set(0, 36, 14)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const furniture = new T.Group()
  const felt = plate(furniture, 16.68, 8.885, 1.37, new T.MeshBasicMaterial(), 0, 0, 0)
  const fit = createTableWidth(furniture)
  const bounds = new T.Box2(new T.Vector2(0, 84), new T.Vector2(176, 791))
  fit(bounds, { width: 390, height: 798 }, camera)
  const vertices = felt.geometry.attributes.position
  const polygon = Array.from({ length: vertices.count }, (_, i) => {
    const p = new T.Vector3().fromBufferAttribute(vertices, i).project(camera)
    return new T.Vector2((1 + p.x) * 195, (1 - p.y) * 399)
  })
  const winding = Math.sign(T.ShapeUtils.area(polygon))
  polygon.forEach((start, i) => {
    const edge = polygon[(i + 1) % polygon.length].clone().sub(start)
    for (const point of [new T.Vector2(370, 84), new T.Vector2(19, 791)]) {
      expect(edge.cross(point.sub(start)) * winding).toBeGreaterThan(0)
    }
  })
})

it('fits the divider to both bevels after scaling and translating the table', () => {
  const furniture = new T.Group()
  furniture.position.z = 1
  furniture.scale.z = 2
  const felt = plate(furniture, 16, 8, 1, new T.MeshBasicMaterial(), 0, 0, 0)
  expect(feltSpan(felt, furniture, 1)).toBeCloseTo(16)
  for (const sign of [-1, 1]) {
    expect(feltSpan(felt, furniture, 1 + sign * 7)).toBeCloseTo(15)
    expect(feltSpan(felt, furniture, 1 + sign * 9)).toBe(0)
  }
})

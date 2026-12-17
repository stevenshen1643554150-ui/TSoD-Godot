import { expect, it } from 'vitest'
import * as T from 'three'
import { attachmentMatrix, tableProjection } from './projection.js'

it.each([6, 22, 34])('keeps projected face corners on their sockets at %i degrees', (angle) => {
  const tilt = (angle * Math.PI) / 180
  const camera = new T.PerspectiveCamera(16, 1.8, 0.1, 100)
  camera.position.set(0, 38.6 * Math.cos(tilt), 38.6 * Math.sin(tilt))
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const desk = new T.Group()
  desk.scale.z = 1.1
  desk.updateMatrixWorld()
  const box = { left: 85, top: -43, width: 1500, height: 950 }
  const project = tableProjection(camera, desk, box)
  for (const x of [-7, 0, 7])
    for (const z of [-2, 2])
      for (const rise of [0, 0.16]) {
        const center = new T.Vector3(x, 0.04, z)
        const rect = {
          left: box.left + box.width / 2 + x * 76 - 80,
          top: box.top + box.height / 2 + z * 85 - 105,
          width: 160,
          height: 210,
        }
        let matrix
        const node = {
          style: {
            setProperty: (_, s) => {
              matrix = new T.Matrix4().fromArray(s.slice(9, -1).split(',').map(Number))
            },
          },
        }
        project(node, rect, center, 1.9, 2.4, rise)
        for (const i of [-0.5, 0.5])
          for (const j of [-0.5, 0.5]) {
            const point = new T.Vector3(i * rect.width, j * rect.height, 0).applyMatrix4(matrix)
            const world = desk.localToWorld(center.clone().add(new T.Vector3(i * 1.9, rise, j * 2.4))).project(camera)
            expect(rect.left + rect.width / 2 + point.x).toBeCloseTo(box.left + (box.width * (1 + world.x)) / 2, 6)
            expect(rect.top + rect.height / 2 + point.y).toBeCloseTo(box.top + (box.height * (1 - world.y)) / 2, 6)
          }
      }
})

it.each([6, 22, 34])('keeps plugin corners on a lifted card at %i degrees', (angle) => {
  const tilt = (angle * Math.PI) / 180
  const camera = new T.OrthographicCamera(-0.72, 0.72, 0.96, -0.96, 0.1, 30)
  camera.position.set(0, 10 * Math.cos(tilt), 10 * Math.sin(tilt))
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const body = new T.Group()
  for (const direction of [-1, 1]) {
    for (const lift of [0, 0.49, 0.68]) {
      body.position.y = lift * 0.265
      body.rotation.set(direction * lift * 0.21, 0, direction * lift * 0.126)
      body.scale.set(1 + 0.035 * lift, 1, 1 / Math.cos(tilt))
      body.updateMatrixWorld()
      const [a, b, c, d, tx, ty] = attachmentMatrix(camera, body, 288, 384)
      for (const x of [-114, -74]) for (const y of [-26, 26]) {
        const point = body.localToWorld(new T.Vector3(x / 200, 0, y / 200)).project(camera)
        expect(a * x + c * y + tx).toBeCloseTo(point.x * 144, 6)
        expect(b * x + d * y + ty).toBeCloseTo(-point.y * 192, 6)
      }
    }
  }
})

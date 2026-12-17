import { T } from './model.js'

// Map a local rectangle, including its captions and controls, through the
// very same homogeneous camera transform as the metal socket below it.
// CSS applies the matrix around the element centre, before perspective divide.
export function tableProjection(camera, desk, box) {
  const projection = new T.Matrix4()
    .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    .multiply(desk.matrixWorld)
  const clip = (x, y, z, w) => new T.Vector4(x, y, z, w).applyMatrix4(projection)
  return (node, rect, center, width, depth, rise) => {
    const origin = clip(center.x, center.y + rise, center.z, 1)
    const dx = clip(width / rect.width, 0, 0, 0)
    const dy = clip(0, 0, depth / rect.height, 0)
    const midX = rect.left + rect.width / 2 - box.left - box.width / 2
    const midY = rect.top + rect.height / 2 - box.top - box.height / 2
    const x = (v) => (box.width * 0.5 * v.x - midX * v.w) / origin.w
    const y = (v) => (-box.height * 0.5 * v.y - midY * v.w) / origin.w
    const values = [
      x(dx),
      y(dx),
      0,
      dx.w / origin.w,
      x(dy),
      y(dy),
      0,
      dy.w / origin.w,
      0,
      0,
      1,
      0,
      x(origin),
      y(origin),
      0,
      1,
    ]
    node.style.setProperty('--table-plane', 'matrix3d(' + values.join(',') + ')')
    if (node.matches?.('.unit-card')) {
      // The slot already translates the centre. Reproject the basis around
      // that moving centre, keeping the camera's vanishing point stationary.
      const d = values[7]
      const scale = '(1 - var(--swap-y) * ' + d / (values[5] - values[13] * d) + ')'
      const moving = values.slice()
      moving[0] = 'calc(' + values[0] + ' * ' + scale + ')'
      moving[4] = 'calc((' + values[4] + ' - var(--swap-x) * ' + d + ') * ' + scale + ')'
      moving[5] = 'calc((' + values[5] + ' - var(--swap-y) * ' + d + ') * ' + scale + ')'
      moving[7] = 'calc(' + d + ' * ' + scale + ')'
      node.style.setProperty('--table-swap-plane', 'matrix3d(' + moving.join(',') + ')')
    }
  }
}

// In-plane CSS points are measured relative to the centre of the piece.
// Its orthographic camera looks down the Y axis, so screen Y comes from local Z.
export function attachmentMatrix(camera, body, w, h) {
  const m = new T.Matrix4()
    .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    .multiply(body.matrixWorld).elements
  const dx = camera.right - camera.left
  const dz = camera.top - camera.bottom
  return [
    (m[0] * dx) / 2,
    (-m[1] * dx * h) / (2 * w),
    (m[8] * dz * w) / (2 * h),
    (-m[9] * dz) / 2,
    (m[12] * w) / 2,
    (-m[13] * h) / 2,
  ]
}

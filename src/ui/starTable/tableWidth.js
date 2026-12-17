import * as T from 'three'

// A fixed focal length lets the viewing angle change convergence.
export const teamLens = 2.4

export function trayFootprint(trays, desk, camera, box) {
  const projection = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    .multiply(desk.matrixWorld)
  const footprint = new T.Box2()
  for (const tray of trays) {
    if (!tray.visible) continue
    // Include the carrier bevel and the raised image and cipher faces.
    for (const x of [-0.512, 0.512]) for (const z of [-0.512, 0.512]) for (const y of [0, 0.28]) {
      const p = new T.Vector3(x * tray.scale.x + tray.position.x, y, z * tray.scale.z + tray.position.z)
        .applyMatrix4(projection)
      footprint.expandByPoint(new T.Vector2(Math.abs(p.x) * box.width / 2, (1 - p.y) * box.height / 2))
    }
  }
  return footprint
}

// Intersect the actual bevelled felt with the line between the two rows.
// Geometry is already fitted to the viewport, while z is in desk space.
export function feltSpan(felt, furniture, z) {
  const localZ = (z - furniture.position.z) / furniture.scale.z - felt.position.z
  const p = felt.geometry.attributes.position
  let half = 0
  for (let i = 0; i < p.count; i++) {
    const j = (i + 1) % p.count
    const a = p.getZ(i), b = p.getZ(j)
    if (a === b || localZ < Math.min(a, b) || localZ > Math.max(a, b)) continue
    const x = T.MathUtils.lerp(p.getX(i), p.getX(j), (localZ - a) / (b - a))
    half = Math.max(half, Math.abs(x))
  }
  return 2 * half
}

// Stretch the original table as one piece. Leave the camera, slots and
// carriers alone. The narrowest (rear) edge must still support both trays.
export function createTableWidth(furniture, felt, sharedLens = false) {
  const parts = []
  furniture.updateWorldMatrix(true, true)
  const local = furniture.matrixWorld.clone().invert()
  furniture.traverse(mesh => {
    if (!mesh.isMesh) return
    // Slabs are shared between tables. Always resize from the original vertices.
    const transform = local.clone().multiply(mesh.matrixWorld)
    const source = mesh.geometry.attributes.position.clone().applyMatrix4(transform)
    mesh.geometry = mesh.geometry.clone()
    parts.push({ source, geometry: mesh.geometry, inverse: transform.invert(), surface: mesh === felt })
  })
  const point = new T.Vector3()
  let previous
  return (bounds, box, camera) => {
    furniture.updateWorldMatrix(true, false)
    const m = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(furniture.matrixWorld).elements
    const half = box.width / 2
    const room = T.MathUtils.clamp(half - bounds.max.x, 0, half * 0.13)
    const portrait = bounds.max.y > box.height * 0.94
    const key = [half, room, portrait, bounds.min.y, bounds.max.y, box.height, ...m].join(',')
    if (previous === key) return
    previous = key

    const edge = half - Math.min(6, room * 0.12)
    const rail = room * 0.24
    // Keep the diagonal cuts clear of the trays. On phones the vertical
    // cipher strip reaches the bottom gutter and the far image sits higher.
    const center = 0.5 - 0.5 * m[13] / m[15]
    const screenY = z => 0.5 - 0.5 * (m[9] * z + m[13]) / (m[11] * z + m[15])
    const rear = portrait ? 0.085 : screenY(-4.4425)
    const front = portrait ? 0.995 : screenY(4.4425)
    const clearance = Math.min(bounds.min.y / box.height - rear, front - bounds.max.y / box.height)
    const cut = T.MathUtils.clamp(clearance * 5, 0.015, 1)
    // Project every longitudinal line towards the camera's vanishing point.
    // Limit convergence together only when a tray would cross the far rail.
    const nearY = portrait ? 1 : Math.max(1, screenY(5.12))
    const farY = bounds.isEmpty() ? 0 : bounds.min.y / box.height
    const cameraSlope = 2 * m[11] / (m[9] + (2 * nearY - 1) * m[11])
    const available = (room - (half - edge) - rail) * 0.9
    const slope = sharedLens ? cameraSlope : Math.min(cameraSlope, available / ((edge - rail) * (nearY - farY)))
    const centerWidth = (edge - rail) * (1 - slope * (nearY - center))
    for (const { source, geometry, inverse, surface } of parts) {
      const position = geometry.attributes.position
      for (let i = 0; i < source.count; i++) {
        const x = source.getX(i), y = source.getY(i), z = source.getZ(i)
        const u = Math.abs(x)
        const width = u <= 8.34 ? u / 8.34 * (edge - rail) : edge - rail * (9.12 - u) / 0.78
        let depth = z
        if (Math.abs(z) < 4.4425 && u > 6.7) {
          depth += Math.sign(z) * (4.4425 - Math.abs(z)) * (1 - cut) * T.MathUtils.smoothstep(Math.abs(z), 1, 3)
        }
        if (portrait) {
          const end = z > 0 ? front : rear
          const lip = z > 0 ? 0.998 : 0.06
          const t = Math.abs(depth) / 4.4425
          const v = t < 1 ? center + (end - center) * t : end + (lip - end) * (Math.abs(depth) - 4.4425) / 0.6775
          const ndc = 1 - 2 * v
          depth = (ndc * (m[7] * y + m[15]) - m[5] * y - m[13]) / (m[9] - ndc * m[11])
        }
        const w = m[7] * y + m[11] * depth + m[15]
        const v = 0.5 - 0.5 * (m[5] * y + m[9] * depth + m[13]) / w
        const px = Math.sign(x) * width * (1 - slope * (nearY - v))
        point.set(px * w / (half * m[0]), y, depth)
        // Use planar UVs after resizing so the centre stripe cannot kink
        // where the two large triangles of the felt meet.
        if (surface) geometry.attributes.uv.setXY(i, 0.5 + px * w / (2 * centerWidth * m[15]), 0.5 - depth / 8.885)
        point.applyMatrix4(inverse)
        position.setXYZ(i, point.x, point.y, point.z)
      }
      position.needsUpdate = true
      if (surface) geometry.attributes.uv.needsUpdate = true
      geometry.computeBoundingSphere()
    }
  }
}

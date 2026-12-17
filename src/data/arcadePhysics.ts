export const gestures = ['rock', 'paper', 'scissors'] as const
export type Gesture = typeof gestures[number]
export const handRadius = .034
const tickMs = 1000 / 120
const maxTicks = 120 * 24
type Body = { x: number; y: number; vx: number; vy: number; hand: number }
type Frame = { x: number; y: number; hand: Gesture }[]

export function simulateHandRace(seed: number, rotation: number, recordFrames = true) {
  let state = seed >>> 0
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x100000000
  }
  const order = Array.from({ length: 9 }, (_, index) => index)
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const previous = order[i]
    order[i] = order[j]
    order[j] = previous
  }
  const bodies: Body[] = order.map((index, handIndex) => {
    let dx = 0, dy = 0, square = 0
    do {
      dx = random() * 2 - 1
      dy = random() * 2 - 1
      square = dx * dx + dy * dy
    } while (square === 0 || square > 1)
    const speed = .65 / Math.sqrt(square)
    return {
      x: (index % 3 + .26 + random() * .48) / 3,
      y: (Math.floor(index / 3) + .26 + random() * .48) / 3,
      vx: dx * speed, vy: dy * speed,
      hand: (Math.floor(handIndex / 3) + rotation) % 3,
    }
  })
  const frame = (): Frame => bodies.map(({ x, y, hand }) => ({ x, y, hand: gestures[hand] }))
  const frames = recordFrames ? [frame()] : []
  const diameter = handRadius * 2
  const wall = (position: number, velocity: number) => position < handRadius
    ? [2 * handRadius - position, Math.abs(velocity)]
    : position > 1 - handRadius ? [2 * (1 - handRadius) - position, -Math.abs(velocity)] : [position, velocity]
  let winner: Gesture | null = null
  let tick = 0
  for (; tick < maxTicks;) {
    tick++
    for (const body of bodies) {
      const [x, vx] = wall(body.x + body.vx / 120, body.vx)
      const [y, vy] = wall(body.y + body.vy / 120, body.vy)
      Object.assign(body, { x, y, vx, vy })
    }
    for (let a = 0; a < bodies.length; a++) for (let b = a + 1; b < bodies.length; b++) {
      const first = bodies[a], second = bodies[b]
      const dx = second.x - first.x, dy = second.y - first.y
      const square = dx * dx + dy * dy
      if (square >= diameter * diameter) continue
      const distance = Math.sqrt(square)
      const nx = distance ? dx / distance : 1, ny = distance ? dy / distance : 0
      const separation = (diameter - distance) / 2
      first.x -= nx * separation
      first.y -= ny * separation
      second.x += nx * separation
      second.y += ny * separation
      const normalSpeed = (second.vx - first.vx) * nx + (second.vy - first.vy) * ny
      if (normalSpeed >= 0) continue
      first.vx += normalSpeed * nx
      first.vy += normalSpeed * ny
      second.vx -= normalSpeed * nx
      second.vy -= normalSpeed * ny
      if ((first.hand - second.hand + 3) % 3 === 1) second.hand = first.hand
      else if (first.hand !== second.hand) first.hand = second.hand
    }
    for (const body of bodies) {
      body.x = Math.max(handRadius, Math.min(1 - handRadius, body.x))
      body.y = Math.max(handRadius, Math.min(1 - handRadius, body.y))
    }
    if (bodies.every(body => body.hand === bodies[0].hand)) winner = gestures[bodies[0].hand]
    if (recordFrames && (tick % 4 === 0 || winner)) frames.push(frame())
    if (winner) break
  }
  return { winner, duration: Math.ceil(tick * tickMs), frameMs: tickMs * 4, frames }
}

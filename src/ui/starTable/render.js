import { onRelease, policy } from '../performancePolicy'
import { firstPrint } from './firstPrint'
import { createStarMapSlot, createFabricCache, fabricKey } from './maps.js'
import { cardHandling } from './cardHandling.js'
import { createImpactPass } from './impactPass.js'
import { fabric } from './finishes.js'
export { loadFinish, readyFinish, switchFinish } from './finishes.js'
import { T, buildTable, group, panel, plate, flat } from './model.js'
import { createPieces } from './pieces.js'
import { tableProjection } from './projection.js'
import { createTableWidth, feltSpan, teamLens, trayFootprint } from './tableWidth.js'

// All hit testing and game text stay in the battle components. Project their
// anchors onto the desk so swapping seats, resizing or revealing a unit can't
// leave an independent copy of the game state in the renderer.
export function attach(canvas, quality, preferences, failed, finish) {
  const aa = preferences.antialias
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: aa ?? (quality === 'high'), powerPreference: 'low-power' })
  if (!gl) return
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true })
  // This pool belongs to one WebGL context and only follows mounted prints.
  const prints = new Map()
  // The host and its CSS projection survive a finish swap. Clearing these
  // inherited values between scenes needlessly lays out both teams twice.
  const projected = new Set()
  const host = canvas.parentElement.parentElement
  const game = host.closest('.game')
  // The procedural star map is immutable for this renderer's quality.
  // Keep one spare only during a quick theme comparison.
  const starMap = createStarMapSlot()
  // Finishes replace the furniture, not the clock or the four active hits.
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(16, 1.8, 0.1, 100)
  const impacts = createImpactPass(renderer, scene, camera, canvas.parentElement, quality)
  const fabrics = createFabricCache()
  const unsubscribe = onRelease(() => fabrics.clear())
  let cardRenderer, active
  // Each new ResizeObserver posts an initial notification for every seat.
  // Keep the subscriptions on the physical table and route size changes
  // to the current finish, which still measures synchronously on mount.
  const measuredOnSwap = new WeakMap()
  const resize = new ResizeObserver(entries => {
    let changed = false
    // Update plugin and caption pivots before paint. The GPU refresh is scheduled
    // for the next frame and the print may still be cached at its old size.
    for (const { target, contentRect, borderBoxSize } of entries) {
      const expected = measuredOnSwap.get(target)
      measuredOnSwap.delete(target)
      const box = borderBoxSize?.[0]
      if (!expected || !box || expected[0] !== Math.round(box.inlineSize) || expected[1] !== Math.round(box.blockSize)) changed = true
      if (target.classList.contains('unit-card')) {
        target.style.setProperty('--piece-center', contentRect.x + contentRect.width / 2 + 'px')
        target.style.setProperty('--piece-half-height', contentRect.height / 2 + 'px')
      }
    }
    if (changed) active?.queue()
  })
  const observed = new Set()
  resize.observe(canvas.parentElement)
  resize.observe(canvas)
  const stage = { fabrics, scene, camera, impacts, prints, projected, starMap, resize, observed, measuredOnSwap }
  function dispose() {
    resize.disconnect()
    for (const node of observed) {
      node.style.removeProperty('--piece-center')
      node.style.removeProperty('--piece-half-height')
    }
    observed.clear()
    active?.dispose()
    impacts.dispose()
    starMap.clear()
    unsubscribe()
    fabrics.clear()
    active = undefined
    // A failed remount can leave no active scene to clean its predecessor.
    delete host.dataset.starTable
    for (const node of projected) {
      for (const prop of ['--table-plane', '--table-swap-plane', '--facet-x', '--cast-x']) node.style.removeProperty(prop)
    }
    projected.clear()
    for (const panel of host.querySelectorAll('.team-commander')) panel.style.removeProperty('--tray-clearance')
    for (const prop of ['--stock-rim', '--piece-rim-home', '--piece-rim-away', '--piece-notch']) game?.style.removeProperty(prop)
    for (const [seat, { texture }] of prints) {
      texture.dispose()
      if (seat.hasAttribute('data-rendered')) {
        delete seat.dataset.rendered
        seat.width = seat.height = 1
      }
    }
    prints.clear()
    for (const context of [cardRenderer, renderer]) {
      context?.dispose()
      context?.forceContextLoss()
    }
  }
  function show(nextFinish, options) {
    // Replace the scene in one commit without shrinking and reallocating
    // every mounted 2D surface. The next sync clears any seats that vanished.
    // Keep shader programs and shared buffers alive until both new scenes
    // have claimed their geometry. Release everything else even on failure.
    const retired = new Set()
    try {
      active?.dispose(retired)
      active = undefined
      // The context's AA setting is fixed at creation. Themes only replace
      // scene assets, so retain both drawing surfaces until quality changes.
      cardRenderer ??= new T.WebGLRenderer({ alpha: true, antialias: aa ?? (quality !== 'smooth'), powerPreference: 'low-power' })
      active = mount(renderer, cardRenderer, quality, options, failed, nextFinish, stage, retired)
    } catch (error) {
      console.warn('Table renderer', error)
      failed()
    } finally {
      for (const resource of retired) resource.dispose()
      retired.clear()
    }
  }
  show(finish, preferences)
  return {
    show, dispose,
    update(next) { active?.update(next) },
    reactToBattle(side, face, target) { active?.reactToBattle(side, face, target) },
  }
}

function mount(renderer, cardRenderer, quality, preferences, failed, finish, stage, retired) {
  const { scene, camera, impacts, prints, projected, starMap, fabrics } = stage
  const canvas = renderer.domElement
  const gl = renderer.getContext()
  const host = canvas.parentElement.parentElement
  const aa = preferences.antialias
  const scale = quality === 'high' ? 1 : quality === 'smooth' ? 0.375 : 0.625
  const { desk, medallion, sky, key, rim, steel, bright, cores, felt } = buildTable(scene, scale, finish, finish ? fabrics.take(fabricKey(finish)) : starMap.take())
  // Queue the desk programs while we measure seats and prepare card frames.
  // The first real draw still publishes the complete desk in one frame.
  if (!renderer.info.render.frame && !gl.isContextLost()) renderer.compile(scene, camera)
  const releaseHandling = quality !== 'smooth' ? cardHandling(host.closest('.game') ?? host) : null
  const reactions = {}
  // Scale only the physical furniture. Seats are projected in unscaled desk coordinates.
  const furniture = group(desk, 0, 0, 0)
  for (const item of [...desk.children])
    if (item !== furniture && item !== medallion && !cores.includes(item)) furniture.add(item)
  const divider = finish && group(desk, 0, felt.position.y + 0.008, 0)
  if (divider) {
    for (const sign of [-1, 1]) {
      const thread = flat(sign > 0 ? finish.home : finish.away, { transparent: true, opacity: 0.47, depthWrite: false })
      plate(divider, 1, 0.016, 0, thread, 0, 0, sign * 0.039)
    }
  }
  const cut = finish?.slot ?? 0.065
  const liner = flat(finish ? new T.Color(finish.rim).multiplyScalar(0.28) : 0x0b1628)
  const paper = flat(finish?.gold ?? 0x88a6bf)
  const seam = flat(finish?.rim ?? 0x22334b)
  const shadow = flat(0x030916)
  const team = host.classList.contains('team-battlefield')
  const guardians = canvas.parentElement.querySelectorAll('.guardian')
  for (const core of cores) {
    core.position.x = Math.sign(core.position.x) * 8.2
    core.scale.setScalar(team ? 0.73 : 0.48)
  }
  const ray = new T.Raycaster()
  const surface = new T.Plane(new T.Vector3(0, 1, 0), -0.032)
  const mounts = []
  const trays = []
  const fitWidth = createTableWidth(furniture, felt, team)
  function fitTray(index, bounds, vertical) {
    if (!trays[index]) {
      const tray = group(desk, 0, 0, 0)
      panel(tray, 1, 1, 0.115, cut, 0.012, steel, 0, 0.005, 0)
      plate(tray, 0.974, 0.978, cut * 0.87, seam, 0, 0.135, 0)
      plate(tray, 0.944, 0.956, cut * 0.77, liner, 0, 0.142, 0)
      for (const side of [-1, 1]) {
        plate(tray, 0.012, 0.2, 0.004, cipherLight, side * 0.482, 0.143, 0.26)
        plate(tray, 0.011, 0.39, 0.004, paper, side * 0.48, 0.147, -0.12)
        plate(tray, 0.029, 0.029, 0.002, projectorLight, side * 0.48, 0.148, -0.35).rotation.y = Math.PI / 4
      }
      trays.push(tray)
    }
    const tray = trays[index]
    tray.visible = true
    tray.position.set((bounds.min.x + bounds.max.x) / 2, 0, (bounds.min.z + bounds.max.z) / 2)
    tray.scale.set((bounds.max.x - bounds.min.x) * 1.085, 1, (bounds.max.z - bounds.min.z) * (vertical ? 1 : 1.055))
  }
  // The trays recede toward the vanishing point, while the player panels
  // stay square to the screen. Reserve the actual projected lip at both heights.
  function clearTray(tray, hud, box) {
    if (!hud) return
    const { board, panel, left, style } = hud
    let inset = 0
    const x = tray.position.x + (left ? .5 : -.5) * tray.scale.x
    const point = new T.Vector3()
    let top = Infinity, bottom = -Infinity
    for (const end of [-.5, .5]) for (const y of [0, .275]) {
      point.set(x, y, tray.position.z + end * tray.scale.z).applyMatrix4(desk.matrixWorld).project(camera)
      const sx = box.left + (1 + point.x) * box.width * .5
      const sy = box.top + (1 - point.y) * box.height * .5
      top = Math.min(top, sy)
      bottom = Math.max(bottom, sy)
      inset = Math.max(inset, (left ? sx - board.left : board.right - sx) + 3)
    }
    const gap = bottom < panel.top - 3 || top > panel.bottom + 3 ? 0 : Math.ceil(inset)
    style.setProperty('--tray-clearance', gap + 'px')
  }
  const pieces = createPieces(host, quality, [sky, key, rim], failed, finish, aa, cardRenderer, prints, retired)
  const cipherLight = bright[0].clone()
  cipherLight.color.set(finish?.home ?? 0xbe92ff)
  const projectorLight = bright[0].clone()
  projectorLight.color.set(finish?.gold ?? 0xffcc79)
  let raf = 0,
    stopped = false,
    options = preferences
  function mount(index, light) {
    if (!mounts[index]) {
      const base = group(desk, 0, 0, 0)
      panel(base, 1, 1, 0.021, cut, 0.006, steel, 0, 0, 0)
      plate(base, 0.975, 0.98, cut * 0.9, liner, 0, 0.03, 0)
      for (const side of [-1, 1]) plate(base, 0.014, 0.39, 0.005, bright[0], side * 0.49, 0.037, 0)
      if (finish)
        for (const side of [-1, 1]) {
          plate(base, 0.58, 0.012, 0.002, paper, 0, 0.036, side * 0.488)
          for (const x of [-1, 1])
            plate(base, 0.022, 0.022, cut * 0.08, paper, x * 0.37, 0.037, side * 0.486).rotation.y = Math.PI / 4
        }
      const stack = group(base, 0, 0.03, 0)
      const foot = plate(base, 1.036, 1.044, cut * 1.08, shadow, 0.009, -0.002, 0.021)
      mounts.push({ base, stack, foot })
    }
    const { base } = mounts[index]
    for (const led of base.children.slice(2, 4)) led.material = light
    base.visible = true
    return mounts[index]
  }
  function stackCards(stack, layers, rise, edge, length, discard) {
    // One beveled dark edge and one fine paper line per visible layer.
    while (stack.children.length < layers) {
      const sheet = group(stack, 0, stack.children.length, 0)
      panel(sheet, 0.99, 0.99, 0.78, 0.06, 0, seam, 0, 0, 0)
      plate(sheet, 0.99, 0.99, 0.06, paper, 0, 0.8, 0.008)
    }
    stack.visible = layers > 0
    if (!layers) return
    stack.scale.set(1 / edge, rise / layers, 1 / length)
    stack.children.forEach((sheet, i) => {
      sheet.visible = i < layers
      sheet.rotation.y = discard && i < layers - 1 ? (i % 2 ? 0.085 : -0.085) : 0
    })
  }
  // Fit the reliefs in the two free pockets, independent of animated card poses.
  function placeGuardians(frame, bounds) {
    const rail = host.querySelector('.battle-event-rail')?.getBoundingClientRect()
    const boards = team ? [...host.querySelectorAll('.team-half-board')].map(e => e.getBoundingClientRect()) : [bounds]
    const obstacles = [...host.querySelectorAll(team ? '.team-image,.cipher-slots' : '.hero-heading,.resources,.image-zone,.cipher-slots')]
      .map(e => e.getBoundingClientRect()).filter(b => b.width && b.height)
    for (const node of guardians) {
      const onLeft = node.classList.contains('guardian-home')
      const left = onLeft ? Math.max(frame.left, rail ? rail.right + 5 : frame.left) : Math.max(...boards.map(b => b.right))
      const right = onLeft ? Math.min(...boards.map(b => b.left)) : frame.right
      let top = frame.top, bottom = frame.bottom
      for (const b of obstacles) {
        if (b.right <= left || b.left >= right) continue
        if (onLeft) top = Math.max(top, b.bottom)
        else bottom = Math.min(bottom, b.top)
      }
      const height = Math.min(bounds.height * .36, (bottom - top - 4) * .81, (right - left) * .78)
      const width = Math.min(right - left, height * 1.46)
      node.style.display = height < 12 ? 'none' : ''
      if (height < 12) continue
      node.style.width = width + 'px'
      node.style.height = height + 'px'
      node.style.left = (left + right) / 2 - frame.left + 'px'
      node.style.top = (top + bottom) / 2 - frame.top + 'px'
    }
  }
  let cachedLayout
  // The slot wrapper stays in the grid during a lunge or a lane change.
  // Its bounds plus the card's untransformed offsets identify a fixed socket.
  function socketKey(node) {
    const r = node.closest('.slot-wrap').getBoundingClientRect()
    return [r.x, r.y, r.width, r.height, node.offsetLeft, node.offsetTop, node.offsetWidth, node.offsetHeight,
      !!node.closest('.enemy-row')].join('|')
  }
  function draw() {
    cachedLayout = undefined
    pilesDirty = printsDirty = feltDirty = false
    raf = 0
    if (stopped || gl.isContextLost()) return
    // Flatten the projection before the first layout read. Switching themes
    // can otherwise force a second full pass through all four player grids.
    host.setAttribute('data-table-measure', '')
    try {
      drawMeasured()
    } finally {
      host.removeAttribute('data-table-measure')
    }
  }
  function drawMeasured() {
    const mode = options.light
    key.color.set([0xffefd9, 0xffb166, 0x939aff][mode])
    key.intensity = [2.1, 2.7, 0.76][mode]
    rim.color.set([0x67baff, 0xff8963, 0x45b7ff][mode])
    sky.intensity = [1.52, 1.25, 0.84][mode]
    // Publish the frame textures together with the theme. Updating inherited
    // CSS variables after measuring would dirty both teams a second time.
    pieces.prepare(options)
    // Extend the lens into unused margins without changing its pixel scale or centre.
    const frame = canvas.parentElement.getBoundingClientRect()
    if (!frame.width || !frame.height) return
    const shell = host.parentElement.getBoundingClientRect()
    const margin = team ? 0 : parseFloat(getComputedStyle(host.parentElement).overflowClipMargin) || 0
    const bleed = Math.max(0, Math.min(
      frame.left - Math.max(0, shell.left - margin),
      Math.min(document.documentElement.clientWidth, shell.right + margin) - frame.right,
      frame.width * 0.045,
    ))
    canvas.style.setProperty('--rail-bleed', bleed + 'px')
    const box = canvas.getBoundingClientRect()
    if (!box.width || !box.height) return
    // Keep the original framing while drawing into the bottom phone gutter.
    const extra = Math.max(0, box.bottom - frame.bottom)
    const tilt = (options.angle * Math.PI) / 180
    const lens = team ? teamLens : 1
    const distance = 38.6 * lens
    const framing = team ? 1 : (box.height - 2 * extra) / box.height
    camera.zoom = framing * lens
    camera.aspect = 1.8 * box.width / frame.width * framing
    camera.near = Math.max(0.1, distance - 25)
    camera.far = distance + 60
    camera.updateProjectionMatrix()
    // Keep an explicit AA override useful even on GPUs without default-buffer
    // MSAA. Bound the supersampled surface on high-DPI and low-memory devices.
    const budget = quality === 'high' ? 3500000 : quality === 'smooth' ? 720000 : 1950000
    const level = document.documentElement.dataset.resolution
    const maxPixels = level === 'low' ? 720000 : level === 'high' ? 4200000 : aa ? Math.min(4200000, budget * 2) : budget
    const ratio = Math.min(Math.max(aa ? 1.25 : 1, devicePixelRatio), Math.sqrt(maxPixels / (box.width * box.height)))
    const w = Math.round(box.width * ratio),
      h = Math.round(box.height * ratio)
    if (w !== canvas.width || h !== canvas.height) renderer.setSize(w, h, false)
    camera.position.set(0, distance * Math.cos(tilt), distance * Math.sin(tilt))
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    // Compensate for foreshortening while preserving the UI's original hit boxes.
    desk.scale.set(1, 1, 1 / (Math.cos(tilt) + 0.12 * Math.sin(tilt)))
    desk.updateMatrixWorld()
    const applyProjection = tableProjection(camera, desk, box)
    for (const node of projected) if (!host.contains(node)) projected.delete(node)
    const project = (x, y, height = 0.032) => {
      surface.constant = -height
      ray.setFromCamera({ x: (2 * (x - box.left)) / box.width - 1, y: 1 - (2 * (y - box.top)) / box.height }, camera)
      return desk.worldToLocal(ray.ray.intersectPlane(surface, new T.Vector3()))
    }
    const arena = host.querySelector('.arena') ?? host
    const bounds = arena.getBoundingClientRect()
    const lane = host.querySelector('.friendly-row [data-battle-lane="middle"] .unit-card')?.getBoundingClientRect()
    const mid = project(
      !team && lane?.width ? lane.left + lane.width / 2 : bounds.left + bounds.width / 2,
      bounds.top + bounds.height / 2,
    )
    for (const core of cores) {
      // The portrait layout uses the centre seam for unit names and commands.
      core.visible = !guardians.length && frame.width >= box.height
      core.scale.z = core.scale.x * Math.min(1.25, box.width / box.height / camera.aspect)
    }
    const nodes = host.querySelectorAll(
      '.slot-wrap .unit-card, .battle-pile-faces, .battle-support .image-zone-card,.team-attachments .team-image,.battle-support .cipher-slots > li,.team-attachments .cipher-slots > li',
    )
    const layout = Array.from(nodes, (node) => {
      // The socket stays at home even while a card is lunging or recoiling.
      if (node.matches('.unit-card') && node.offsetParent && !node.closest('[data-table-swap]') && (node.dataset.attackPose || node.getAnimations().length)) {
        const parent = node.offsetParent.getBoundingClientRect()
        return [
          node,
          new DOMRect(parent.left + node.offsetLeft, parent.top + node.offsetTop, node.offsetWidth, node.offsetHeight),
        ]
      }
      const rect = node.getBoundingClientRect()
      // The vertical phone rail uses 44px touch targets around smaller faces.
      // Only the socket follows the painted card, not the invisible hit area.
      if (node.matches('.portrait-cipher-rail .cipher-slots > li')) {
        const height = Math.min(rect.height, Math.max(21, Math.min(26, innerWidth * 0.058)) / 0.75)
        return [node, new DOMRect(rect.x, rect.y + (rect.height - height) / 2, rect.width, height)]
      }
      return [node, rect]
    })
    // Measure one physical width per kind at the far row. Reconstructing it
    // separately for each row would cancel perspective at the card centres.
    // Measure the fixed grid cell, never the already inset panel.
    const panels = new Map()
    if (team) for (const owner of host.querySelectorAll('.team-attachments')) {
      const board = owner.parentElement.querySelector('.team-half-board')
      const panel = board?.querySelector('.team-commander')
      if (panel) panels.set(owner, {
        board: board.getBoundingClientRect(), panel: panel.getBoundingClientRect(),
        left: owner.parentElement.classList.contains('left'), style: panel.style,
      })
    }
    // Read crops and socket bounds together before writing the new poses.
    const sockets = layout.filter(([node]) => node.matches('.unit-card'))
      .map(row => ({ row, key: socketKey(row[0]) }))
    const cardMeasurements = pieces.measure()
    if (guardians.length) placeGuardians(frame, bounds)
    cachedLayout = { layout, panels, frame, box, mid, project, applyProjection, sockets }
    projectLayout(cachedLayout)
    pieces.sync(cardMeasurements)
    if (!initialPrint) host.dataset.starTable = 'ready'
  }
  function projectLayout({ layout, panels, frame, box, mid, project, applyProjection }) {
    // The HUD can shift the seam away from the arena midpoint. Fit the
    // raised seal between the actual bevels in table space.
    let rearLip = -Infinity, frontLip = Infinity
    let count = 0
    let far = 4.45
    const supports = new Map()
    const widths = new Map()
    const cipherRows = new Map()
    const placements = []
    for (const [node, r] of layout) {
      if (!r.width || !r.height) continue
      const pile = node.classList.contains('battle-pile-faces')
      const cipher = node.matches('li')
      const image = node.matches('.image-zone-card,.team-image')
      // The side trays now sit inside the rim. Project the slots at
      // their actual height to keep the printed marks under the controls.
      const elevation = cipher || image ? 0.17 : 0.012
      const cards = Number(node.dataset.stackCount) || 0
      const layers = pile
        ? Math.min(7, Math.ceil(Math.sqrt(cards * 2)))
        : (cipher && node.classList.contains('occupied')) || (image && node.firstElementChild)
          ? 1
          : 0
      const rise = pile ? Math.min(0.18, 0.0065 * cards + 0.006 * layers) : layers ? (image ? 0.075 : 0.042) : 0
      const plane = elevation + 0.03 + rise
      const a = project(r.left, r.top, plane),
        b = project(r.right, r.bottom, plane)
      const center = project(r.left + r.width / 2, r.top + r.height / 2, plane)
      // The action controls can leave one side with a narrower support rail.
      // Pair that rail with its opposite number, not with the other column.
      const side = center.x < 0 ? 'Left' : 'Right'
      const kind = pile ? 'pile' : cipher ? 'cipher' + side : image ? 'image' + side : 'unit'
      const measured = 2 * (project(r.right, r.top + r.height / 2, plane).x - center.x)
      if (team) {
        widths.set(kind, Math.max(widths.get(kind) ?? 0, measured))
        // Anchor columns near the front rail. Rear supports now recede
        // alongside the table instead of pinning themselves to the viewport.
        if (!pile) center.x = project(r.left + r.width / 2, box.top + box.height * 0.96, elevation).x
      }
      if (cipher || image) {
        const owner = node.closest('.battle-support,.team-attachments')
        const row = cipherRows.get(owner) ?? { centers: [] }
        if (image) row.image = center
        else if (!owner.matches('.portrait-cipher-rail')) {
          row.kind = kind
          row.centers.push(center)
        }
        cipherRows.set(owner, row)
      }
      const depth = Math.abs(b.z - a.z)
      placements.push({ node, r, kind, measured, center, depth, pile, cipher, image, elevation, layers, rise })
    }
    // Reserve room for each cipher's raised border even at the lowest angle.
    for (const { kind, centers, image } of cipherRows.values()) {
      if (centers.length < 2) continue
      centers.sort((a, b) => a.x - b.x)
      // One physical centreline for both tiers, even when the image is raised.
      const rowX = (centers[0].x + centers.at(-1).x) / 2
      const mid = image && !team ? (image.x + rowX) / 2 : rowX
      if (image) image.x = mid
      const pitch = Math.max((widths.get(kind) ?? 0) * 1.15, (centers.at(-1).x - centers[0].x) / (centers.length - 1))
      centers.forEach((p, i) => { p.x = mid + (i - (centers.length - 1) / 2) * pitch })
    }
    for (const { node, r, kind, measured, center, depth, pile, cipher, image, elevation, layers, rise } of placements) {
      const width = widths.get(kind) ?? measured
      const { base, stack, foot } = mount(
        count++,
        cipher ? cipherLight : image ? projectorLight : bright[node.closest('.enemy-row,.enemy-hud') ? 1 : 0],
      )
      center.y = elevation + 0.03
      base.position.set(center.x, elevation, center.z)
      const edge = pile ? 1.14 : cipher ? 1.08 : image ? 1.054 : 1.062
      const length = pile ? 1.09 : image ? 1.035 : 1.046
      base.scale.set(width * edge, 1, depth * length)
      if (kind === 'unit') {
        const halfDepth = base.scale.z * 0.51
        if (node.closest('.enemy-row')) rearLip = Math.max(rearLip, center.z + halfDepth)
        else frontLip = Math.min(frontLip, center.z - halfDepth)
      }
      // Allow for the carrier lip, the clipped corners and the depth of the deck.
      const outerZ = Math.abs(center.z) + depth * length * 0.55
      far = Math.max(far, outerZ + 0.09)
      foot.visible = pile || cipher || image
      if (cipher || image) {
        const owner = node.closest('.battle-support,.team-attachments')
        const bounds = supports.get(owner) ?? new T.Box3()
        bounds.expandByPoint(new T.Vector3(center.x - (width * edge) / 2, 0, center.z - (depth * length) / 2))
        bounds.expandByPoint(new T.Vector3(center.x + (width * edge) / 2, 0, center.z + (depth * length) / 2))
        supports.set(owner, bounds)
      }
      stackCards(stack, layers, rise, edge, length, !!node.querySelector('.battle-discard-face'))
      if (node.matches('.unit-card')) {
        // Softbox reflection and contact shade fan away from the table centre.
        const lateral = (r.left + r.width / 2 - box.left) / box.width - .5
        node.style.setProperty('--facet-x', (50 - lateral * 92).toFixed(1) + '%')
        node.style.setProperty('--cast-x', (lateral * 9).toFixed(2) + 'px')
      }
      applyProjection(node, r, center, width, depth, rise)
      projected.add(node)
    }
    const seamDepth = frontLip - rearLip
    const radius = finish ? 0.86 : 0.68
    const sealScale = Math.min(team ? 0.32 : 0.29, seamDepth * 0.42 / radius)
    medallion.visible = frame.width >= box.height && Number.isFinite(seamDepth) && sealScale >= 0.085
    const seamZ = Number.isFinite(seamDepth) ? (frontLip + rearLip) / 2 : mid.z
    for (const core of cores) core.position.z = seamZ
    if (medallion.visible) {
      medallion.scale.setScalar(sealScale)
      medallion.position.set(mid.x, 0, seamZ)
    }
    // The front lip sits below the felt. Fit its lowest edge and the raised
    // rear corner caps separately, leaving the sockets in world coordinates.
    const gap = Math.min(12, box.height * 0.012)
    const rear = project(box.left, frame.top + gap, 0.2).z
    const front = project(box.left, (team ? box.bottom : frame.bottom) - gap, -0.97).z
    const depth = Math.min(far / 4.44, (front - rear) / 10.24)
    furniture.position.z = T.MathUtils.clamp(0, rear + depth * 5.12, front - depth * 5.12)
    furniture.scale.z = depth
    let used = 0
    for (const [owner, bounds] of supports) {
      fitTray(used, bounds, owner.matches('.portrait-cipher-rail'))
      if (team) clearTray(trays[used], panels.get(owner), box)
      used++
    }
    for (let i = used; i < trays.length; i++) trays[i].visible = false
    fitWidth(trayFootprint(trays, desk, camera, box), box, camera)
    if (divider) {
      // Project down to the cloth along the view ray of the raised seal.
      const centre = desk.localToWorld(new T.Vector3(mid.x, medallion.visible ? sealScale * 0.1 : 0, seamZ)).project(camera)
      divider.position.z = project(box.left, box.top + (1 - centre.y) * box.height / 2, divider.position.y).z
      divider.scale.x = feltSpan(felt, furniture, divider.position.z) * 0.985
    }
    for (let i = count; i < mounts.length; i++) mounts[i].base.visible = false
    impacts.render()
  }
  // A new print only needs the image crop (offsets ignore the CSS projection).
  // Coalesce it with stack and felt updates. Resize events and structural
  // changes always invalidate the grid, even if a partial refresh is pending.
  let pilesDirty = false, printsDirty = false, feltDirty = false
  function queue(change) {
    if (change === 'piles') pilesDirty = true
    else if (change === 'prints') printsDirty = true
    else if (change === 'felt') feltDirty = true
    else cachedLayout = undefined
    if (!stopped && !raf)
      raf = requestAnimationFrame(() => {
        try {
          raf = 0
          if (stopped) return
          if (!cachedLayout || gl.isContextLost()) return draw()
          const cards = printsDirty ? pieces.measure() : null
          if (pilesDirty) projectLayout(cachedLayout)
          else if (feltDirty) impacts.render()
          pilesDirty = printsDirty = feltDirty = false
          if (cards) pieces.sync(cards)
        } catch (error) {
          console.warn('Table renderer', error)
          failed()
        }
      })
  }
  const { resize, observed } = stage
  const observe = (repaint = true) => {
    const stale = new Set(observed)
    for (const node of host.querySelectorAll(
      '.battle-event-rail,.arena,.unit-card,.hero-pile,.battle-row,.battle-support,.team-attachments,.unit-art-window img',
    )) {
      stale.delete(node)
      if (!observed.has(node)) {
        observed.add(node)
        resize.observe(node)
      }
    }
    for (const node of stale) {
      resize.unobserve(node)
      node.style.removeProperty('--piece-center')
      node.style.removeProperty('--piece-half-height')
      observed.delete(node)
    }
    if (repaint) queue()
  }
  const changes = new MutationObserver((records) => {
    let refresh = false
    for (const record of records) {
      if (record.attributeName === 'data-attack-pose') {
        pieces.pose(record.target)
        continue
      }
      if (record.type === 'attributes') {
        if (record.attributeName === 'data-battle-lane' || record.attributeName === 'data-battle-anchor') queue()
        if (record.attributeName === 'data-stack-count') queue('piles')
        else if (record.target.closest('.unit-art-window')) queue('prints')
        continue
      }
      for (const nodes of [record.addedNodes, record.removedNodes]) {
        for (const n of nodes)
          if (
            n instanceof Element &&
            (n.matches(
              '.slot-wrap,.unit-card,.hero-pile,.player-panel,.unit-art-window,.table-piece,.battle-support,.team-attachments',
            ) ||
              n.querySelector('.unit-card,.hero-pile') ||
              record.target.closest?.('.unit-art-window,.image-zone-card,.team-image,.cipher-slots'))
          ) {
            refresh = true
          }
      }
    }
    if (refresh) observe()
  })
  const loaded = (event) => {
    if (event.target.closest?.('.unit-art-window')) queue('prints')
  }
  function reuseSwapSockets() {
    if (!cachedLayout || raf || stopped || gl.isContextLost()) return false
    const { sockets, layout } = cachedLayout
    const cards = host.querySelectorAll('.slot-wrap .unit-card')
    if (cards.length !== sockets.length || layout.some(([node]) => !node.matches('.unit-card') && !host.contains(node))) return false
    const properties = ['--table-plane', '--table-swap-plane', '--facet-x', '--cast-x']
    const transfers = []
    for (const [i, card] of cards.entries()) {
      const { row, key } = sockets[i]
      if (key !== socketKey(card)) return false
      if (row[0] === card) continue
      const values = properties.map(name => row[0].style.getPropertyValue(name))
      if (values.some(value => !value)) return false
      transfers.push({ row, card, values })
    }
    // Read both projections before changing either end of the swap. React
    // remounts cards crossing a team boundary, so sync their prints as well.
    const measured = pieces.measure()
    // Moving between React parents creates new observers. Their initial
    // notification still sets attachment pivots but needn't rebuild the desk.
    for (const { card } of transfers) {
      if (projected.has(card)) continue
      for (const node of [card, ...card.querySelectorAll('.unit-art-window img')]) {
        stage.measuredOnSwap.set(node, [node.offsetWidth, node.offsetHeight])
      }
    }
    for (const { row, card, values } of transfers) {
      if (!host.contains(row[0])) projected.delete(row[0])
      row[0] = card
      projected.add(card)
      properties.forEach((name, i) => card.style.setProperty(name, values[i]))
    }
    pieces.sync(measured, true)
    return true
  }
  const drawImmediately = (event) => {
    try {
      // The committed lane changes are already covered by this synchronous draw.
      // Keep attack pose notifications, and stop a queued draw stealing frame one.
      const records = changes.takeRecords()
      for (const record of records) {
        if (record.attributeName === 'data-attack-pose') pieces.pose(record.target)
      }
      observe(false)
      if (event?.type === 'table-swap-start' && !records.some(record =>
        record.attributeName === 'data-stack-count' || record.target.closest?.('.battle-support,.team-attachments,.hero-pile')
      ) && reuseSwapSockets()) return
      if (raf) cancelAnimationFrame(raf)
      draw()
    } catch (error) {
      console.warn('Table renderer', error)
      failed()
    }
  }
  host.addEventListener('table-swap-start', drawImmediately)
  host.addEventListener('load', loaded, true)
  changes.observe(host, {
    childList: true,
    subtree: true,
    attributeFilter: ['src', 'data-attack-pose', 'data-stack-count', 'data-battle-lane', 'data-battle-anchor'],
  })
  window.addEventListener('resize', queue)
  canvas.addEventListener('webglcontextlost', failed)
  // Paint before the layout commit is visible, including on theme or AA changes.
  // Build the scene while the browser fetches visible portraits. Subsequent
  // redraws may occur while decoding, so only the first print publishes it.
  let initialPrint = !host.hasAttribute('data-star-table')
  drawImmediately()
  const cancelPrint = initialPrint && cachedLayout ? firstPrint(host, () => {
    if (stopped) return
    initialPrint = false
    if (!cachedLayout) return
    try {
      if (host.querySelector('.slot-wrap .table-piece:not([data-rendered])')) pieces.sync(pieces.measure())
      host.dataset.starTable = 'ready'
    } catch (error) {
      console.warn('Table print', error)
      failed()
    }
  }) : undefined
  if (!cachedLayout) initialPrint = false
  // Slabs are immutable and shared across finishes. Keep only the meshes
  // used again by the new desk, including sockets created by the first draw.
  if (retired.size) scene.traverse(obj => {
    if (obj.isMesh) retired.delete(obj.geometry)
  })
  // Keep the installed camera, hand poses and printed cards when the
  // optional fabric arrives. Unsubscribe on theme/quality changes.
  if (finish && !finish.image) {
    finish.onWeave = () => {
      const previous = felt.material.map
      felt.material.map = fabrics.take(fabricKey(finish)) ?? fabric(finish, scale)
      previous.dispose()
      queue('felt')
    }
  }
  return {
    queue,
    reactToBattle(side, face, target) {
      if (!guardians.length || stopped) return
      const guardian = canvas.parentElement.querySelector('.guardian-' + side)
      if (target && guardian && !finish) {
        const to = host.querySelector('[data-battle-anchor="' + CSS.escape(target) + '"]')?.getBoundingClientRect()
        const from = guardian.getBoundingClientRect()
        const angle = to ? Math.atan2(to.y + to.height / 2 - from.y - from.height / 2,
          to.x + to.width / 2 - from.x - from.width / 2) : 0
        guardian.style.setProperty('--look-x', (side === 'away' ? -1 : 1) * 5 * Math.cos(angle) + '%')
        guardian.style.setProperty('--look-y', (900 / 140) * Math.sin(angle) + '%')
      }
      const set = mood => {
        if (guardian) guardian.dataset.mood = mood
      }
      clearTimeout(reactions[side])
      set(face)
      reactions[side] = setTimeout(() => set(''), face === 'attack' ? 460 : 880)
    },
    update(next) {
      options = next
      queue()
    },
    dispose(retired) {
      if (stopped) return
      stopped = true
      cancelPrint?.()
      if (finish) delete finish.onWeave
      // React may keep the same SVG nodes when a finish is replaced.
      for (const guardian of guardians) guardian.removeAttribute('data-mood')
      for (const side of ['home', 'away']) {
        clearTimeout(reactions[side])
      }
      if (!retired) delete host.dataset.starTable
      host.removeAttribute('data-table-measure')
      host.removeEventListener('table-swap-start', drawImmediately)
      host.removeEventListener('load', loaded, true)
      releaseHandling?.()
      pieces.dispose(retired)
      cipherLight.dispose()
      projectorLight.dispose()
      changes.disconnect()
      window.removeEventListener('resize', queue)
      canvas.removeEventListener('webglcontextlost', failed)
      cancelAnimationFrame(raf)
      const resources = new Set(scene.background?.isTexture ? [scene.background] : [])
      scene.traverse((obj) => {
        if (!obj.isMesh) return
        const release = retired ?? resources
        release.add(obj.geometry)
        release.add(obj.material)
        if (obj.material.map) resources.add(obj.material.map)
      })
      if (retired && !finish && resources.delete(felt.material.map)) starMap.keep(felt.material.map)
      const key = fabricKey(finish)
      if (!policy().cleanup && retired && key && resources.delete(felt.material.map)) fabrics.keep(key, felt.material.map)
      resources.forEach((r) => r.dispose())
      scene.clear()
      renderer.renderLists.dispose()
    },
  }
}

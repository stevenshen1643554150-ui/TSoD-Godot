import { readyRims } from './rimPresets'
import { createCardStock } from './cardStock.js'
import { T, alloy, flat, group, panel, plate } from './model.js'
import { cardShadow } from './maps.js'
import { attachmentMatrix } from './projection.js'
import { attackWindupTravelMs } from '../presentation/presentationTiming'

// Only transparent mouldings enter this cache. Its lifetime and antialias
// mode are bound to one renderer. Never retain a print or seat here.
const rimCaches = new WeakMap()

// One transparent render surface for every seat. Keep the rendered pixels in
// each card's layer so combat animations, occlusion and hit testing agree.
export function createPieces(host, quality, lights, failed, finish, aa, renderer, prints, retired) {
  renderer.domElement.addEventListener('webglcontextlost', failed)
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-0.72, 0.72, 0.96, -0.96, 0.1, 30)
  let stock
  const lamps = lights.map((light) => light.clone())
  scene.add(...lamps)
  const body = group(scene, 0, 0, 0)
  const metal = alloy(0x5b738f, 48)
  const cut = finish?.slot ?? 0.066
  const edge = alloy(finish?.rim ?? 0x162336)
  const trim = alloy(finish?.gold ?? 0x96a6b8)
  trim.specular.set(0xffecc9)
  metal.specular.set(0x96a6bc)
  const neon = flat(0x62eaff)
  const lining = alloy(0x1e435a)
  panel(body, 0.964, 1.297, 0.055, cut, 0.016, edge, 0, -0.099, 0)
  panel(body, 0.976, 1.309, 0.008, cut, 0.005, trim, 0, -0.075, 0)
  panel(body, 0.974, 1.307, 0.028, cut, 0.009, metal, 0, -0.045, 0)
  plate(body, 0.972, 1.305, cut * 0.95, lining, 0, -0.005, 0)
  const print = new T.MeshPhongMaterial({
    specular: 0x0b0f16,
    shininess: 45,
    emissive: 0xffffff,
    emissiveIntensity: 0.23,
  })
  const face = plate(body, 0.944, 1.277, cut * 0.8, print, 0, 0, 0)
  if (finish) {
    for (const sign of [-1, 1]) {
      plate(body, 0.73, 0.011, 0.002, trim, 0, 0.003, sign * 0.644)
      for (const side of [-1, 1]) plate(body, 0.014, 0.33, 0.003, neon, side * 0.48, 0.004, sign * 0.296)
    }
  } else
    for (const sign of [-1, 1]) {
      for (const side of [-1, 1]) {
        const corner = group(body, side * 0.454, 0.002, sign * 0.621)
        corner.rotation.y = (sign * side * Math.PI) / 4
        panel(corner, 0.035, 0.127, 0.006, 0.008, 0.002, metal, 0, 0, 0)
        plate(corner, 0.009, 0.088, 0.004, neon, 0, 0.01, 0)
        plate(body, 0.014, 0.135, 0.006, neon, side * 0.48, 0.002, sign * 0.427)
      }
      plate(body, 0.32, 0.009, 0.003, neon, 0, 0.002, sign * 0.646)
    }
  // Bake only the moulding. A transparent, non-blended print writes a hole
  // through the solid backing without ever sampling a player's art.
  const game = host.closest('.game')
  const aperture = flat(0, { transparent:true, opacity:0, blending:T.NoBlending })
  let rimKey
  function tint(enemy) {
    metal.color.set(finish ? finish.rim : enemy ? 0x936674 : 0x507995)
    lining.color.set(finish ? finish.gold : enemy ? 0x582e42 : 0x163346)
    neon.color.set(finish ? (enemy ? finish.away : finish.home) : enemy ? 0xff9274 : 0x6eedff)
  }
  function bakeRims() {
    const key = (finish?.id ?? 'sci-fi') + '|' + view.angle + '|' + view.light
    if (!game || rimKey === key || quality === 'smooth') return
    let cache = rimCaches.get(renderer)
    if (!cache) rimCaches.set(renderer, cache = new Map())
    if (!cache.has(key)) {
      cache.set(key, readyRims(finish?.id ?? 'sci-fi', view) ?? drawRims())
      if (cache.size > 16) cache.delete(cache.keys().next().value)
    }
    const [hand, home, away] = cache.get(key)
    game.style.setProperty('--stock-rim', hand)
    game.style.setProperty('--piece-rim-home', home)
    game.style.setProperty('--piece-rim-away', away)
    game.style.setProperty('--piece-notch', (cut * 80 + 1) + '%')
    rimKey = key
  }
  function drawRims() {
    const tilt = view.angle * Math.PI / 180
    camera.position.set(0,10*Math.cos(tilt),10*Math.sin(tilt))
    camera.lookAt(0,0,0)
    body.scale.set(1,1,1/Math.cos(tilt))
    body.rotation.set(0,0,0)
    body.position.y = 0
    face.material = aperture
    face.renderOrder = 10
    try {
      // Draw the three silhouettes before a single GPU readback. The hand
      // uses a smaller orthographic camera, with the same 3:4 aspect.
      stock ??= createCardStock(renderer, finish)
      renderer.setSize(1152, 576, false)
      renderer.setScissorTest(true)
      function tile(x, w, h) {
        renderer.setScissor(x, 576 - h, w, h)
        renderer.setViewport(x, 576 - h, w, h)
      }
      tile(0, 288, 384)
      stock.draw(view)
      for (const enemy of [false, true]) {
        tile(enemy ? 720 : 288, 432, 576)
        tint(enemy)
        renderer.render(scene, camera)
      }
      const sheet = document.createElement('canvas')
      sheet.width = 1152
      sheet.height = 576
      sheet.getContext('2d', { willReadFrequently: true }).drawImage(renderer.domElement, 0, 0)
      function extract(x, w, h) {
        const image = document.createElement('canvas')
        image.width = w
        image.height = h
        image.getContext('2d', { willReadFrequently: true }).drawImage(sheet, x, 0, w, h, 0, 0, w, h)
        return 'url("' + image.toDataURL() + '")'
      }
      return [extract(0, 288, 384), extract(288, 432, 576), extract(720, 432, 576)]
    } finally {
      renderer.setScissorTest(false)
      renderer.setViewport(0, 0, 1152, 576)
      face.material = print
      face.renderOrder = 0
    }
  }
  const entries = new Map()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let raf = 0,
    stopped = false,
    view
  // A single light probe for the hovered coating. No WebGL redraw or
  // material allocation is needed when the pointer moves between frames.
  let probe = null, probeFrame = 0, pointerX = 0, pointerY = 0
  function leave() {
    cancelAnimationFrame(probeFrame)
    probeFrame = 0
    probe?.style.removeProperty('--probe-position')
    probe = null
  }
  function follow(event) {
    const foil = event.pointerType === 'mouse' && !event.buttons && !reduced.matches
      ? event.target.closest?.('.unit-card:not([data-attack-pose])')?.querySelector(':scope > .table-piece[data-rendered] + .piece-foil')
      : null
    if (foil !== probe) leave()
    if (!foil) return
    probe = foil
    pointerX = event.clientX
    pointerY = event.clientY
    if (probeFrame) return
    probeFrame = requestAnimationFrame(() => {
      probeFrame = 0
      const box = probe.getBoundingClientRect()
      if (!box.width || !box.height) return leave()
      const x = Math.round(100 * (pointerX - box.left) / box.width)
      const y = Math.round(100 * (pointerY - box.top) / box.height)
      probe.style.setProperty('--probe-position', `${x}% ${y}%`)
    })
  }
  if (quality !== 'smooth') {
    host.addEventListener('pointermove', follow, { passive:true })
    host.addEventListener('pointerleave', leave)
  }
  function release(canvas) {
    canvas.parentElement?.style.removeProperty('--piece-motion')
    canvas.parentElement?.style.removeProperty('--piece-lift')
    entries.delete(canvas)
    delete canvas.dataset.rendered
    canvas.width = canvas.height = 1
  }
  function paint(entry, lift, redraw = false) {
    const { canvas, texture, enemy } = entry
    const direction = enemy ? -1 : 1
    const tilt = (view.angle * Math.PI) / 180
    camera.position.set(0, 10 * Math.cos(tilt), 10 * Math.sin(tilt))
    camera.lookAt(0, 0, 0)
    const stretch = 1 / Math.cos(tilt)
    body.scale.z = stretch
    body.position.y = lift * 0.265
    body.rotation.set(direction * lift * 0.21, 0, direction * lift * 0.126)
    body.scale.x = 1 + 0.035 * lift
    // The piece camera is orthographic. Reuse its at-rest rendering during
    // flight, applying the same projected pose as the rim and attachments.
    // Never synchronously copy a WebGL surface into a 2D canvas per frame.
    body.updateMatrixWorld()
    const hostCard = canvas.parentElement
    if (lift) {
      const { cssWidth: w, cssHeight: h } = entry
      hostCard.style.setProperty('--piece-motion', 'matrix(' + attachmentMatrix(camera, body, w, h).join(',') + ')')
    } else hostCard.style.removeProperty('--piece-motion')
    if (lift) hostCard.style.setProperty('--piece-lift', lift.toFixed(3))
    else hostCard.style.removeProperty('--piece-lift')
    entry.lift = lift
    if (!redraw) return
    tint(enemy)
    print.map = print.emissiveMap = texture
    print.color.setScalar([0.56, 0.54, 0.79][view.light])
    print.emissiveIntensity = [0.23, 0.29, 0.34][view.light]
    renderer.render(scene, camera)
  }
  function advancePose(entry, now) {
    const { phase, start, duration, from } = entry.motion
    const p = Math.min(1, Math.max(0, now - start) / duration)
    const goal = phase === 'windup' ? 0.68 : 0
    const lift = phase === 'contact'
      ? from * (1 - p) + 0.38 * Math.sin(p * Math.PI)
      : from + (goal - from) * (p * (2 - p)) + (!phase ? 0.26 * Math.sin(Math.PI * p) : 0)
    paint(entry, p === 1 ? goal : lift)
    entry.moving = p < 1
    if (!phase && !entry.moving) delete prints.get(entry.canvas).motion
  }
  function tick(now) {
    raf = 0
    if (stopped) return
    try {
      let pending = false
      for (const entry of entries.values()) {
        if (!entry.moving) continue
        advancePose(entry, now)
        pending ||= entry.moving
      }
      if (pending) raf = requestAnimationFrame(tick)
    } catch {
      failed()
    }
  }
  function pose(node) {
    const entry = entries.get(node.querySelector(':scope > .table-piece'))
    if (!entry || reduced.matches) return
    const phase = node.dataset.attackPose
    const speed = parseFloat(game?.style.getPropertyValue('--battle-motion-factor')) || 1
    const duration = phase === 'contact' ? Number(node.dataset.contactMs) : attackWindupTravelMs * speed
    const print = prints.get(entry.canvas)
    if (!duration) {
      entry.moving = false
      delete print.motion
      paint(entry, 0)
      return
    }
    entry.motion = print.motion = { phase, start: performance.now(), from: entry.lift, duration }
    entry.moving = true
    if (!raf) raf = requestAnimationFrame(tick)
  }
  // Render all dirty seats in bounded groups before copying any of them.
  // Interleaving WebGL draws and 2D copies forces one GPU wait per seat.
  function paintBatch(dirty) {
    if (!dirty.length) return
    const w = Math.max(...dirty.map(entry => entry.width))
    const h = Math.max(...dirty.map(entry => entry.height))
    const limit = Math.min(4096, renderer.capabilities.maxTextureSize)
    const capacity = Math.max(1, Math.min(dirty.length, Math.floor(3200000 / (w * h))))
    const cols = Math.max(1, Math.min(Math.ceil(Math.sqrt(capacity * h / w)), capacity, Math.floor(limit / w)))
    const rows = Math.max(1, Math.min(Math.floor(capacity / cols), Math.floor(limit / h)))
    const count = cols * rows
    if (renderer.domElement.width !== cols * w || renderer.domElement.height !== rows * h)
      renderer.setSize(cols * w, rows * h, false)
    renderer.setScissorTest(true)
    try {
      for (let start = 0; start < dirty.length; start += count) {
        const batch = dirty.slice(start, start + count)
        batch.forEach((entry, i) => {
          const x = i % cols * w
          const y = Math.floor(i / cols) * h
          renderer.setScissor(x, y, entry.width, entry.height)
          renderer.setViewport(x, y, entry.width, entry.height)
          paint(entry, 0, true)
        })
        batch.forEach(({canvas, width, height}, i) => {
          const x = i % cols * w
          const y = rows * h - Math.floor(i / cols) * h - height
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width
            canvas.height = height
          }
          const ctx = canvas.getContext('2d')
          ctx.clearRect(0, 0, width, height)
          ctx.drawImage(renderer.domElement, x, y, width, height, 0, 0, width, height)
          canvas.dataset.rendered = ''
        })
      }
    } finally {
      renderer.setScissorTest(false)
      renderer.setViewport(0, 0, cols * w, rows * h)
    }
  }
  function prepare(options) {
    if (!view) host.style.setProperty('--piece-cast-shadow', cardShadow())
    if (view?.angle !== options.angle) {
      // Original resting contact plane at y=-.13, z=.01 in a 1.78 tall quad.
      const tilt = options.angle * Math.PI / 180
      host.style.setProperty('--piece-cast-shadow-y', (0.13 * Math.sin(tilt) + 0.01 * Math.cos(tilt)) / 1.78 * 100 + '%')
    }
    view = options
    lamps.forEach((lamp, i) => lamp.copy(lights[i]))
    bakeRims()
  }
  function measure() {
    const dirty = []
    const stale = new Set(prints.keys())
    for (const canvas of host.querySelectorAll('.slot-wrap .unit-card > .table-piece')) {
      const node = canvas.parentElement
      const img = node.querySelector('.unit-art-window img')
      if (!img?.complete || !img.naturalWidth || !img.offsetWidth || !img.offsetHeight || !node.clientWidth) {
        continue
      }
      stale.delete(canvas)
      const frame = img.parentElement
      const ratio = document.documentElement.dataset.resolution === 'low' ? 1 : aa ? Math.min(2, Math.max(1.5, devicePixelRatio))
        : Math.min(quality === 'smooth' ? 1 : 2, Math.max(aa === false ? 1 : 1.25, devicePixelRatio))
      const width = Math.min(quality === 'smooth' ? (aa ? 420 : 300) : 768, Math.round(node.clientWidth * 1.44 * ratio))
      const height = Math.round((width * node.clientHeight) / node.clientWidth)
      const enemy = !!node.closest('.enemy-row')
      const signature = [
        img.currentSrc,
        img.offsetLeft,
        img.offsetTop,
        img.offsetWidth,
        img.offsetHeight,
        frame.clientWidth,
        frame.clientHeight,
        width,
        height,
        enemy,
        view.angle,
        view.light,
      ].join('|')
      const previous = entries.get(canvas)
      if (previous?.signature === signature && previous.texture.image === img) continue
      // Only reuse the identical, still-visible image. A recycled seat or a
      // new artwork URL must never inherit the previous character's pixels.
      const prior = prints.get(canvas)
      let texture = prior?.texture
      if (!texture || texture.image !== img || prior.src !== img.currentSrc) {
        texture?.dispose()
        texture = new T.Texture(img)
        texture.colorSpace = T.SRGBColorSpace
        texture.anisotropy = quality === 'high' ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : 1
        texture.needsUpdate = true
        prints.set(canvas, { src: img.currentSrc, texture })
      }
      // Framing can change even when the underlying print stays the same.
      texture.repeat.set(frame.clientWidth / img.offsetWidth, frame.clientHeight / img.offsetHeight)
      texture.offset.set(-img.offsetLeft / img.offsetWidth, 1 + (img.offsetTop - frame.clientHeight) / img.offsetHeight)
      const entry = {
        anchor: node.dataset.battleAnchor,
        texture,
        canvas,
        width,
        height,
        enemy,
        signature,
        cssWidth: node.clientWidth * 1.44,
        cssHeight: node.clientHeight * 1.44,
      }
      dirty.push(entry)
    }
    return { dirty, stale }
  }
  function sync({ dirty, stale }, swapping = false) {
    // Complete all geometry reads before writing styles or resizing a canvas.
    if (swapping && stale.size && dirty.length) {
      // Across halves React remounts the card. Its resting canvas is already
      // projected for this camera. Copy only the same unit's identical print
      // before releasing the detached canvas, retaining the new DOM texture.
      const previous = new Map()
      for (const canvas of stale) {
        const old = entries.get(canvas)
        if (old?.anchor && !canvas.isConnected && canvas.hasAttribute('data-rendered')) previous.set(old.anchor, old)
      }
      dirty = dirty.filter(entry => {
        const old = previous.get(entry.anchor)
        if (!old || old.signature !== entry.signature || old.moving || entry.canvas.parentElement.dataset.attackPose) return true
        const { canvas, width, height } = entry
        canvas.width = width
        canvas.height = height
        canvas.getContext('2d').drawImage(old.canvas, 0, 0)
        canvas.dataset.rendered = ''
        entries.set(canvas, entry)
        return false
      })
    }
    for (const canvas of stale) {
      prints.get(canvas).texture.dispose()
      prints.delete(canvas)
      release(canvas)
    }
    for (const entry of dirty) entries.set(entry.canvas, entry)
    paintBatch(dirty)
    // The print survives a theme or size change only for the same visible
    // image. Reproject its current pose without replaying the windup.
    const now = performance.now()
    for (const entry of dirty) {
      const node = entry.canvas.parentElement
      const motion = prints.get(entry.canvas).motion
      if (motion && motion.phase === node.dataset.attackPose && !reduced.matches) {
        entry.motion = motion
        advancePose(entry, now)
        if (entry.moving && !raf) raf = requestAnimationFrame(tick)
      } else {
        if (motion) delete prints.get(entry.canvas).motion
        if (node.dataset.attackPose) pose(node)
      }
    }
  }
  if (retired.size) scene.traverse(obj => {
    if (obj.isMesh) retired.delete(obj.geometry)
  })
  return {
    prepare,
    measure,
    sync,
    pose,
    dispose(retired) {
      stopped = true
      stock?.dispose()
      host.removeEventListener('pointermove', follow)
      host.removeEventListener('pointerleave', leave)
      leave()
      cancelAnimationFrame(raf)
      renderer.domElement.removeEventListener('webglcontextlost', failed)
      if (!retired) {
        host.style.removeProperty('--piece-cast-shadow')
        host.style.removeProperty('--piece-cast-shadow-y')
        for (const canvas of entries.keys()) release(canvas)
      }
      scene.traverse((obj) => {
        if (!obj.isMesh) return
        if (retired) retired.add(obj.geometry)
        else obj.geometry.dispose()
      })
      for (const material of [metal, edge, trim, neon, lining, print, aperture]) {
        if (retired) retired.add(material)
        else material.dispose()
      }
      renderer.renderLists.dispose()
    },
  }
}

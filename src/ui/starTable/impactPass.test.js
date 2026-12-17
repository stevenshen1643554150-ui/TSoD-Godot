import { afterEach, expect, it, vi } from 'vitest'
import { PerspectiveCamera, Scene } from 'three'
import { createImpactPass } from './impactPass.js'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('recaptures the current desk without replaying or extending a hit', () => {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const scene = new Scene()
  const camera = new PerspectiveCamera(16, 1.8, .1, 100)
  camera.position.set(0, 30, 15)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const desk = new EventTarget()
  const progress = []
  const renderer = {
    domElement: { width: 900, height: 500, getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 500 }) },
    compile: vi.fn(),
    getContext: () => ({ isContextLost: () => false }),
    copyFramebufferToTexture: vi.fn(),
    render(layer) {
      if (layer === scene) return
      const points = layer.children.filter(node => node.isPoints && node.visible)
      expect(points).toHaveLength(1)
      progress.push(points[0].material.uniforms.progress.value)
    },
  }
  const pass = createImpactPass(renderer, scene, camera, desk, 'high')
  const hit = () => desk.dispatchEvent(new CustomEvent('table-impact', {
    cancelable: true, detail: { cx: 300, cy: 200, radius: 150, color: '#ffc977', effect: 'hammer', remaining: 900 },
  }))
  expect(hit()).toBe(false)
  vi.advanceTimersByTime(370)
  scene.clear()
  pass.render()
  expect(progress).toEqual([0, .5])
  expect(renderer.copyFramebufferToTexture).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(380)
  pass.render()
  expect(progress).toHaveLength(2)
  pass.dispose()
  expect(hit()).toBe(true)
})

it('restores the original texture and invalidates it on redraw or idle eviction', () => {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('window', globalThis)
  let next
  vi.stubGlobal('requestAnimationFrame', callback => { next = callback; return 1 })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const scene = new Scene()
  const desk = new EventTarget()
  const camera = new PerspectiveCamera(16, 1.8, .1, 100)
  camera.position.set(0, 30, 15)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const renderer = {
    domElement: { width: 900, height: 500, getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 500 }) },
    compile: vi.fn(),
    getContext: () => ({ isContextLost: () => false }),
    copyFramebufferToTexture: vi.fn(),
    render: vi.fn(),
  }
  const pass = createImpactPass(renderer, scene, camera, desk, 'high')
  function strike() {
    desk.dispatchEvent(new CustomEvent('table-impact', {
      cancelable: true, detail: { cx: 300, cy: 200, radius: 150, color: '#ffc977', effect: 'hammer', remaining: 100 },
    }))
    vi.advanceTimersByTime(110)
    next()
    const layer = renderer.render.mock.lastCall[0]
    expect(layer).not.toBe(scene)
    expect(layer.children.some(n => n.isPoints && n.visible)).toBe(false)
    const uniforms = layer.children.find(n => n.isMesh).material.uniforms
    expect(uniforms.hits.value.every(hit => hit.w === 0)).toBe(true)
    expect(uniforms.desk.value).toBe(renderer.copyFramebufferToTexture.mock.lastCall[0])
  }
  strike()
  strike()
  expect(renderer.copyFramebufferToTexture).toHaveBeenCalledTimes(1)
  pass.render()
  expect(renderer.copyFramebufferToTexture).toHaveBeenCalledTimes(2)
  renderer.render.mockClear()
  strike()
  expect(renderer.render.mock.calls.every(([layer]) => layer !== scene)).toBe(true)
  expect(renderer.copyFramebufferToTexture).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(3100)
  strike()
  expect(renderer.copyFramebufferToTexture).toHaveBeenCalledTimes(3)
  pass.dispose()
})

it('bounds speculative desk storage and releases it after inactivity', () => {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const renderer = {
    getScissor: rect => rect.set(6,7,8,9), getScissorTest: () => false, setScissor: vi.fn(), setScissorTest: vi.fn(),
    domElement: { width: 2560, height: 1440 },
    compile: vi.fn(), render: vi.fn(), copyFramebufferToTexture: vi.fn(),
    getContext: () => ({ isContextLost: () => false }),
  }
  const pass = createImpactPass(renderer, new Scene(), new PerspectiveCamera(), new EventTarget(), 'high')
  pass.render()
  expect(renderer.copyFramebufferToTexture).not.toHaveBeenCalled()
  expect(renderer.setScissor).toHaveBeenNthCalledWith(1,0,0,1,1)
  expect(renderer.setScissor.mock.calls[1][0].toArray()).toEqual([6,7,8,9])
  expect(renderer.setScissorTest.mock.calls).toEqual([[true],[false]])
  const layer = renderer.render.mock.calls[0][0]
  expect(layer.children.filter(n => n.isPoints && n.visible)).toHaveLength(0)
  expect(renderer.render.mock.calls[1][0]).not.toBe(layer)
  Object.assign(renderer.domElement, { width: 1920, height: 1080 })
  pass.render()
  expect(renderer.setScissorTest).toHaveBeenCalledTimes(2)
  const release = vi.fn()
  renderer.copyFramebufferToTexture.mock.lastCall[0].addEventListener('dispose', release)
  vi.advanceTimersByTime(3100)
  expect(release).toHaveBeenCalledTimes(1)
  pass.dispose()
  expect(release).toHaveBeenCalledTimes(1)
})


it.each([['smooth',false],['high',true]])('does not warm an unused impact layer for %s / reduced=%s', (quality,reduced) => {
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const renderer = {
    domElement: { width: 900, height: 500 },
    compile: vi.fn(), render: vi.fn(), copyFramebufferToTexture: vi.fn(),
  }
  const pass = createImpactPass(renderer, scene, camera, new EventTarget(), quality)
  pass.render()
  expect(renderer.compile).not.toHaveBeenCalled()
  expect(renderer.render.mock.calls).toEqual([[scene,camera]])
  expect(renderer.copyFramebufferToTexture).not.toHaveBeenCalled()
  pass.dispose()
})


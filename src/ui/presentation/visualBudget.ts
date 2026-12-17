import { policy } from '../performancePolicy'
import { currentGraphicsQuality, type GraphicsQuality } from '../../data/graphicsQuality'

// Keep the fractional remainder on fast displays. Comparing against only the
// previous draw would round 60 Hz down to 48 Hz on a 144 Hz display.
export function effectFrameClock() {
  let next = -Infinity
  let last = -Infinity
  return (time: number) => {
    const step = 1000 / policy().fps
    if (time >= last && time + 1 < next) return false
    next = time < last || time - next >= step ? time + step : next + step
    last = time
    return true
  }
}

export function visualBudgetFor(quality: GraphicsQuality, limitedDevice: boolean, viewportPixels: number) {
  const smooth = quality === 'smooth'
  const high = quality === 'high'
  const compact = smooth || !high && limitedDevice
  return {
    smooth,
    compact,
    maxCanvasPixels: smooth ? 220_000 : compact ? 520_000 : high ? 1_600_000 : 940_000,
    maxCanvasScale: smooth ? .75 : compact ? 1 : high ? 1.75 : 1.3,
    jetSamples: smooth ? 0 : compact ? 30 : high ? 62 : 46,
    effectLayers: smooth ? 1 : high ? Infinity : 2,
    recentImpacts: smooth ? 0 : compact ? 6 : high ? 16 : 10,
    useDisplacement: !compact && viewportPixels <= 2_500_000,
  }
}

export function battleVisualBudget() {
  // Effects use viewport coordinates. Reading the root box here would
  // force a full battlefield layout during React commits.
  const width = window.innerWidth
  const height = window.innerHeight
  const dpr = window.devicePixelRatio || 1
  const limitedDevice = window.matchMedia('(any-pointer: coarse)').matches ||
    (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4)
  const { particles, lighting, resolution } = policy()
  const base = visualBudgetFor(currentGraphicsQuality(), limitedDevice, width * height * dpr ** 2)
  return {
    width, height, dpr, ...base,
    maxCanvasPixels: resolution === 'low' ? Math.min(320000, base.maxCanvasPixels) : base.maxCanvasPixels,
    jetSamples: particles ? base.jetSamples : Math.min(base.jetSamples, 18),
    useDisplacement: lighting && base.useDisplacement,
    recentImpacts: particles ? base.recentImpacts : 0,
  }
}

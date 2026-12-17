export const animationSpeedFactors = { normal: 1, quick: .69, fast: .38, off: 0 } as const
export type AnimationSpeed = keyof typeof animationSpeedFactors

export const animationStorageKey = 'dimension-summon.animation-speed'

export function isAnimationSpeed(value: unknown): value is AnimationSpeed {
  return typeof value === 'string' && Object.hasOwn(animationSpeedFactors, value)
}

export function storedAnimationSpeed(): AnimationSpeed {
  try {
    const value = localStorage.getItem(animationStorageKey)
    if (isAnimationSpeed(value)) return value
  } catch { /* The preference is optional. */ }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'fast' : 'normal'
}

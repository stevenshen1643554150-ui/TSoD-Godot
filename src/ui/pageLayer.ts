import { useInsertionEffect } from 'react'

type Layer = 'game' | 'duel' | 'choice' | 'defeat' | 'spotlight' | 'rotate' | 'minigame'

// Portals live outside the game root. Avoid document-wide :has() invalidation
// on every transient sprite. Publish the layout state before geometry is read.
// A preview and a battle (or multiple spotlights) can share the same flag.
const mounts = new Map<Layer, number>()
export function usePageLayer(layer: Layer, active = true) {
  useInsertionEffect(() => {
    if (!active) return
    const root = document.documentElement
    const attribute = 'data-layer-' + layer
    const count = mounts.get(layer) ?? 0
    mounts.set(layer, count + 1)
    if (!count) root.setAttribute(attribute, '')
    return () => {
      const remaining = (mounts.get(layer) ?? 1) - 1
      if (remaining) mounts.set(layer, remaining)
      else {
        mounts.delete(layer)
        root.removeAttribute(attribute)
      }
    }
  }, [layer, active])
}

export function PageLayer({ name }: { name: Layer }) {
  usePageLayer(name)
  return null
}

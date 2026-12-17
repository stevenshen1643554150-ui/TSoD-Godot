// Keep ambient elemental bands off resource controls. Measure the stable
// slots, never an attacking card's moving face. The hero hit has its own layer.
export function fieldBounds(container: Element, board: DOMRect) {
  let top = Infinity, bottom = -Infinity
  for (const slot of container.querySelectorAll('.slot-wrap[data-battle-lane]')) {
    const rect = slot.getBoundingClientRect()
    if (!rect.width || !rect.height) continue
    top = Math.min(top, rect.top)
    bottom = Math.max(bottom, rect.bottom)
  }
  top = Math.max(board.top, top)
  bottom = Math.min(board.bottom, bottom)
  return bottom > top ? new DOMRect(board.left, top, board.width, bottom - top) : board
}


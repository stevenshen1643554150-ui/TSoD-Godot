type LabelBox = { x: number; y: number; width: number; height: number }
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(x, max))

// Coordinates describe the centre of each label at rest. Reserve its peak
// scale and choose the closest free row, keeping the hit point on its card.
export function arrangeLabels(labels: LabelBox[], width: number, height: number) {
  const occupied: LabelBox[] = []
  return labels.map(label => {
    const w = Math.ceil(label.width * 1.15) + 4
    const h = Math.ceil(label.height * 1.15) + 4
    const columns = [label.x]
    // Short screens often have less than one label of space above a unit.
    // Fan out simultaneous changes on that unit before using a different row.
    if (height < 550) {
      occupied.forEach((other, i) => {
        if (Math.abs(labels[i].x - label.x) > 2 || Math.abs(labels[i].y - label.y) > 45) return
        const gap = (w + other.width) / 2
        if (gap < 95) columns.push(other.x + gap, other.x - gap)
      })
    }
    let x = label.x, y = label.y
    let best = Infinity
    for (const column of columns) {
      const cx = clamp(column, w / 2, width - w / 2)
      if (column !== label.x && Math.abs(cx - label.x) > 95) continue
      const neighbours = occupied.filter(other => Math.abs(other.x - cx) < (w + other.width) / 2)
      const rows = [label.y, ...neighbours.flatMap(other => {
        const gap = (other.height + h) / 2
        return [other.y - gap, other.y + gap]
      })]
      for (const row of rows) {
        const cy = clamp(row, h / 2 + 34, height - h / 2 - 7)
        const overlap = neighbours.reduce((total, other) =>
          total + Math.max(0, (other.height + h) / 2 - Math.abs(other.y - cy)), 0)
        const score = overlap * height + Math.abs(cy - label.y) + Math.abs(cx - label.x) * .35
        if (score < best) { x = cx; y = cy; best = score }
      }
    }
    occupied.push({ x, y, width: w, height: h })
    return { x: x - label.x, y: y - label.y }
  })
}


// A 205px label at peak scale fits within 121px either side. Reserve extra
// vertical space for the different energy and hit baselines. Only use inline
// pixel coordinates here, so no layout read is needed during the React commit.
function clearAtRest(elements: HTMLElement[]) {
  if (elements.length > 2) return false
  let firstX = 0, firstY = 0
  for (const [i, label] of elements.entries()) {
    const parent = label.parentElement!
    const text = label.textContent ?? ''
    if (!(parent.matches('.fx-damage, .fx-heal') && /^[+−-]?[0-9]{1,3}$/.test(text)) &&
        !(parent.matches('.fx-energy') && /^[+−-][0-9]{1,3} (能量|Energy)$/.test(text))) return false
    const { left, top } = parent.style
    if (!left.endsWith('px') || !top.endsWith('px')) return false
    const x = parseFloat(left), y = parseFloat(top)
    if (!(x >= 121 && x <= window.innerWidth - 121 && y >= 96 && y <= window.innerHeight - 80)) return false
    if (i && Math.abs(firstX - x) < 242 && Math.abs(firstY - y) < 100) return false
    firstX = x
    firstY = y
  }
  return true
}

export function positionBattleLabels(layer: HTMLElement) {
  const elements = [...layer.querySelectorAll<HTMLElement>('.fx-label')]
  if (!elements.length) return
  if (clearAtRest(elements)) {
    for (const label of elements) label.style.translate = ''
    return
  }
  // Numeric health feedback must stay on the affected character. Let
  // secondary state changes find space around it, independent of cue order.
  const rank = (el: HTMLElement) => el.parentElement!.matches('.fx-damage, .fx-heal') ? 0 : 1
  elements.sort((a, b) => rank(a) - rank(b))
  const boxes = elements.map(element => {
    const parent = element.parentElement!
    return {
      x: parseFloat(parent.style.left) + element.offsetLeft,
      y: parseFloat(parent.style.top) + element.offsetTop + element.offsetHeight / 2,
      width: element.offsetWidth,
      height: element.offsetHeight,
    }
  })
  const offsets = arrangeLabels(boxes, window.innerWidth, window.innerHeight)
  offsets.forEach(({ x, y }, i) => {
    elements[i].style.translate = x || y ? `${x}px ${y}px` : ''
  })
}

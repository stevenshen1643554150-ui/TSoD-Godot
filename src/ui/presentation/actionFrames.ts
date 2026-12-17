export function swapFrames(x: number, y: number): Keyframe[] {
  return [{ transform: `translate(${x}px,${y}px)` },
    { transform: `translate(${x * .45}px,${y * .45 + (x > 0 ? -18 : 18)}px)`, offset: .5 },
    { transform: 'none' }]
}

export function entryFrames(enter: boolean): Keyframe[] {
  return [
    { opacity: enter ? .26 : .7, scale: '.84', filter: 'brightness(1.9)' },
    { opacity: 1, scale: '1.05', filter: 'brightness(1.45)', offset: .65 },
    { opacity: 1, scale: '1', filter: 'none' },
  ]
}

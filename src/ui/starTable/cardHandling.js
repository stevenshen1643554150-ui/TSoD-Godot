// The fan owns layout, focus and hit testing. Only move the highlight and
// the lifted card's orientation. Keep drag displacement on the pointer.
export function cardHandling(game) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let face, drag, frame = 0, last, x, y, target, pressed
  function release() {
    cancelAnimationFrame(frame)
    frame = 0
    face?.style.removeProperty('--foil-u')
    face?.style.removeProperty('--foil-v')
    face?.style.removeProperty('--foil-angle')
    // The preview owns its final angles until the return flight ends.
    // React removes the preview when it lands or the play is committed.
    face = drag = last = target = null
  }
  function update(now) {
    frame = 0
    if (reduced.matches) return release()
    const preview = pressed && game.querySelector('.hand-drag-preview:not([data-returning])')
    if (preview) {
      const dt = last ? Math.max(8, now-last.time) : 16
      const vx = last ? (x-last.x)/dt : 0
      const vy = last ? (y-last.y)/dt : 0
      const ease = 1-Math.exp(-dt/57)
      const bank = (last?.bank || 0)*(1-ease)+Math.tanh(vx*.43)*ease*8
      const pitch = (last?.pitch || 0)*(1-ease)-Math.tanh(vy*.5)*ease*10
      drag = preview
      drag.style.setProperty('--bank',bank.toFixed(2)+'deg')
      drag.style.setProperty('--pitch',pitch.toFixed(2)+'deg')
      last = {x,y,time:now,bank,pitch}
      if (Math.abs(bank)+Math.abs(pitch)>.09) frame = requestAnimationFrame(update)
      return
    }
    const card = target?.closest?.('[data-hand-hovered]')
    if (face !== card) release()
    if (!card) return
    face = card
    const box = face.getBoundingClientRect()
    if (!box.width || !box.height) return
    const u = Math.max(0,Math.min(1,(x-box.left)/box.width))
    const v = Math.max(0,Math.min(1,(y-box.top)/box.height))
    face.style.setProperty('--foil-u',u*100+'%')
    face.style.setProperty('--foil-v',v*100+'%')
    face.style.setProperty('--foil-angle',((u-.5)*8).toFixed(2)+'deg')
  }
  function pointer(event) {
    pressed = event.buttons !== 0
    if (!pressed && event.pointerType !== 'mouse') return
    target = event.target
    x = event.clientX
    y = event.clientY
    if (!frame) frame = requestAnimationFrame(update)
  }
  const ends = ['pointerleave','pointerup','pointercancel']
  game.addEventListener('pointermove',pointer,{passive:true})
  for(const name of ends) game.addEventListener(name,release)
  return () => {
    game.removeEventListener('pointermove',pointer)
    for(const name of ends) game.removeEventListener(name,release)
    release()
  }
}

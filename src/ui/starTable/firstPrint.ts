// UnitArt keys each image by URL. Share its decode with the initial desk
// rather than decoding the same portrait twice in the first React commit.
const decodes = new WeakMap<HTMLImageElement, Promise<void>>()

export function decodePortrait(image: HTMLImageElement) {
  const pending = decodes.get(image)
  if (pending) return pending
  // React can still assign src on sibling images later in the same commit.
  // A decode started before that assignment is cancelled by Chromium.
  const result = Promise.resolve().then(() => image.decode()).finally(() => decodes.delete(image))
  decodes.set(image, result)
  return result
}

export function firstPrint(host: HTMLElement, show: () => void) {
  const pending: Promise<void>[] = []
  for (const image of host.querySelectorAll<HTMLImageElement>('.slot-wrap .unit-art-window img')) {
    if (image.complete || typeof image.decode !== 'function') continue
    pending.push(decodePortrait(image))
  }
  if (!pending.length) {
    show()
    return
  }

  // One deadline for the entire table. Late images still use the table's
  // normal load listener, and leaving the match cancels the pending reveal.
  let waiting = true
  const cancel = () => {
    waiting = false
    clearTimeout(deadline)
  }
  const reveal = () => {
    if (!waiting) return
    cancel()
    show()
  }
  const deadline = setTimeout(reveal, 240)
  void Promise.allSettled(pending).then(reveal)
  return cancel
}

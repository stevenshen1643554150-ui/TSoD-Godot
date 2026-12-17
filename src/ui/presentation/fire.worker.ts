import { paintFireFrame, type FireFrame } from './streamPaint'
import { prepareThermal } from './thermal'

export type FireJob = {
  frame: FireFrame
  width: number
  height: number
  transform: DOMMatrix
}

const surface = new OffscreenCanvas(1, 1)
const ctx = surface.getContext('2d', { willReadFrequently: true })
if (!ctx) throw new Error('No offscreen 2D context')
const port = self as unknown as { postMessage: (data: ImageBitmap | null, transfer: Transferable[]) => void }
prepareThermal().then(() => port.postMessage(null, []))
self.onmessage = ({ data }: MessageEvent<FireJob>) => {
  const { width, height, transform, frame } = data
  if (surface.width !== width) surface.width = width
  if (surface.height !== height) surface.height = height
  ctx.setTransform(transform)
  paintFireFrame(ctx, frame)
  // Transfer leaves a transparent backing store ready for the next shot.
  const bitmap = surface.transferToImageBitmap()
  port.postMessage(bitmap, [bitmap])
}

export function createHallSurface(canvas: HTMLCanvasElement, theme: string, source: string): {
  resize(w:number,h:number,ox:number,oy:number,artW:number,ratio:number): void
  draw(seconds:number): void
  dispose(): void
} | null

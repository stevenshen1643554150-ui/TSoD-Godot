export type TableOptions = { angle: number; light: number; antialias?: boolean }
export function loadFinish(theme: import('../themes/uiTheme').UiThemeId): Promise<unknown>
export function readyFinish(theme: import('../themes/uiTheme').UiThemeId): unknown
export function switchFinish(theme: import('../themes/uiTheme').UiThemeId): unknown
export function attach(
  canvas: HTMLCanvasElement,
  quality: string,
  preferences: TableOptions,
  failed: () => void,
  finish: unknown,
): { show(finish: unknown, options: TableOptions): void; update(next: TableOptions): void; reactToBattle(side: 'home' | 'away', face: string, target?: string): void; dispose(): void } | undefined

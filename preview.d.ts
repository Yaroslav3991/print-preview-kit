import type { PageOptions } from './index.js'

export type Zoom = 'fit' | 'width' | number

export interface PreviewOptions extends PageOptions {
  /** Fit one page, fill the width, or use a positive scale (1 = 100%). */
  zoom?: Zoom
  /** Accessible frame title and suggested print title. */
  title?: string
}

export interface Preview {
  readonly pageCount: number
  /** Applied screen scale, including fit and width modes (1 = 100%). */
  readonly scale: number
  /** Zero-based indices of blocks which cannot fit. Printing is blocked until resolved. */
  readonly overflow: readonly number[]
  /** Read the current DOM and optionally change page settings. A newer update supersedes this one. */
  update(options?: PreviewOptions): Promise<void>
  setZoom(zoom: Zoom): void
  /** Open the browser print dialog. Throws while updating, when empty or on overflow. */
  print(): void
  destroy(): void
}

/** Preview a trusted block container without modifying the source. */
export function mountPreview(target: HTMLElement, source: HTMLElement, options?: PreviewOptions): Promise<Preview>

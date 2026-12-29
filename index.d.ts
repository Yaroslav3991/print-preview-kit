export interface PageOptions {
  /** Defaults to A4. */
  size?: 'A4' | 'A5' | 'Letter' | 'Legal'
  /** Defaults to portrait. */
  orientation?: 'portrait' | 'landscape'
  /** Uniform margin in millimetres. Defaults to 12. */
  margin?: number
}

/** All measurements are in millimetres. */
export interface PageLayout {
  width: number
  height: number
  margin: number
  contentWidth: number
  contentHeight: number
}

export interface Block {
  /** Includes all spacing. Use the same units as capacity. */
  height: number
  /** Start a new page. Takes precedence over keepWithNext. */
  breakBefore?: boolean
  /** Keep this block with its successor if they fit on a fresh page. */
  keepWithNext?: boolean
}

export interface Pagination {
  /** Each page contains zero-based indices into the original blocks. */
  pages: number[][]
  /** Original indices of oversized blocks, each on its own page. */
  overflow: number[]
}

export function pageLayout(options?: PageOptions): PageLayout

/** Split a long keepWithNext chain into the largest consecutive groups that fit, left to right. */
export function paginate(blocks: readonly Block[], capacity: number): Pagination

const paper = {
  A4: [210, 297],
  A5: [148, 210],
  Letter: [215.9, 279.4],
  Legal: [215.9, 355.6],
}

/** Paper and content sizes in millimetres. */
export function pageLayout(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('Expected page options')
  }
  const { size = 'A4', orientation = 'portrait', margin = 12 } = options
  if (typeof size !== 'string' || !Object.hasOwn(paper, size)) {
    throw new RangeError('size must be A4, A5, Letter or Legal')
  }
  if (orientation !== 'portrait' && orientation !== 'landscape') {
    throw new RangeError('orientation must be portrait or landscape')
  }
  const [short, long] = paper[size]
  if (!Number.isFinite(margin) || margin < 0 || margin * 2 >= short) {
    throw new RangeError('margin must be non-negative and leave printable space')
  }
  const width = orientation === 'portrait' ? short : long
  const height = orientation === 'portrait' ? long : short
  // All paper sizes fit in safe integers at this scale. Preserve finer margins directly.
  const scale = 1e13
  const inset = Math.round(margin * scale)
  const content = side => inset / scale === margin
    ? (side * scale - 2 * inset) / scale
    : side - 2 * margin
  return { width, height, margin, contentWidth: content(width), contentHeight: content(height) }
}

// Kahan summation keeps long runs of fractional heights from drifting across a page break.
function addHeight(total, height) {
  const adjusted = height - total.error
  const sum = total.height + adjusted
  total.error = (sum - total.height) - adjusted
  total.height = sum
}

/** Pack ordered, indivisible blocks, returning their original zero-based indices. */
export function paginate(blocks, capacity) {
  if (!Array.isArray(blocks)) throw new TypeError('blocks must be an array')
  if (!Number.isFinite(capacity) || capacity <= 0) {
    throw new RangeError('capacity must be finite and positive')
  }
  const pages = []
  const overflow = []
  const exceeds = height => height - capacity > Number.EPSILON * capacity
  const used = { height: 0, error: 0 }
  const group = { height: 0, error: 0 }
  let first = 0
  for (const [i, block] of blocks.entries()) {
    if (!block || typeof block !== 'object') throw new TypeError('Expected a block at index ' + i)
    const { height, breakBefore = false, keepWithNext = false } = block
    if (!Number.isFinite(height) || height < 0) {
      throw new RangeError('Block height must be finite and non-negative at index ' + i)
    }
    if (typeof breakBefore !== 'boolean' || typeof keepWithNext !== 'boolean') {
      throw new TypeError('breakBefore and keepWithNext must be boolean at index ' + i)
    }
    if (exceeds(height)) overflow.push(i)

    // Grow the group only while it could fit on a fresh page.
    addHeight(group, height)
    const next = blocks[i + 1]
    if (keepWithNext && next && !next.breakBefore && !exceeds(group.height + next.height)) continue

    if (!pages.length || blocks[first].breakBefore || exceeds(used.height + group.height)) {
      pages.push([])
      used.height = used.error = 0
    }
    const page = pages.at(-1)
    while (first <= i) page.push(first++)
    addHeight(used, group.height)
    group.height = group.error = 0
  }
  return { pages, overflow }
}

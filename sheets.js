import { paginate } from './index.js'
import { waitFor } from './source.js'

function styles({ width, height, margin }) {
  return `
    @page { size: ${width}mm ${height}mm; margin: 0 }
    html:root, body.ppk-stage {
      display: block; margin: 0; padding: 0; width: auto; height: auto;
      min-height: 0; background: transparent; color-scheme: light; overflow: visible
    }
    .ppk-page {
      display: flow-root; position: relative; box-sizing: border-box; overflow: hidden;
      width: ${width}mm; height: ${height}mm; padding: ${margin}mm;
      background: var(--ppk-paper, white); print-color-adjust: exact; -webkit-print-color-adjust: exact
    }
    .ppk-page > .ppk-stack {
      display: grid !important; grid-template-columns: minmax(0, 1fr); grid-auto-rows: max-content;
      width: auto; margin: 0; padding: 0; border: 0; gap: 0; height: auto; min-height: 0
    }
    @media screen {
      body.ppk-stage { padding: var(--ppk-gap, 16px); width: max-content; min-width: 100%; box-sizing: border-box }
      .ppk-slot { margin: auto; overflow: hidden; width: var(--ppk-width); height: var(--ppk-height);
        box-shadow: var(--ppk-shadow, 0 2px 12px #14233a20); direction: ltr }
      .ppk-slot + .ppk-slot { margin-top: var(--ppk-gap, 16px) }
      .ppk-page { transform-origin: top left; transform: scale(var(--ppk-scale, 1)) }
      .ppk-page::after { content: ''; position: absolute; inset: ${margin}mm;
        outline: 1px dashed var(--ppk-guide, transparent); pointer-events: none }
    }
    @media print {
      .ppk-slot + .ppk-slot { break-before: page }
    }`
}

function measure(children) {
  const blocks = []
  for (const [index, child] of children.entries()) {
    const css = getComputedStyle(child)
    if (css.display === 'none') continue
    const margins = parseFloat(css.marginTop) + parseFloat(css.marginBottom)
    blocks.push({
      index, child,
      height: Math.max(0, child.getBoundingClientRect().height + margins),
      breakBefore: child.hasAttribute('data-page-break'),
      keepWithNext: child.hasAttribute('data-keep-next'),
    })
  }
  return blocks
}

// The browser rounds CSS lengths separately. Allow a fraction of a CSS pixel
// when comparing a measured block with the paper size minus two rounded insets.
const rounding = 0.05

function split(sheet, root, children, size) {
  const doc = sheet.ownerDocument
  const inset = parseFloat(getComputedStyle(sheet).paddingTop)
  const blocks = measure(children)
  const { pages, overflow } = paginate(blocks, size.height - 2 * inset + rounding)
  const clipped = new Set(overflow.map(i => blocks[i].index))
  const fragment = doc.createDocumentFragment()
  const sheets = []
  let cursor = 0
  for (const indices of pages) {
    const slot = doc.createElement('div')
    slot.className = 'ppk-slot'
    const page = sheet.cloneNode(false)
    const stack = root.cloneNode(false)
    // Keep hidden siblings (styles, SVG symbols) in order without allocating paper.
    const last = indices.at(-1)
    const end = last === blocks.length - 1 ? children.length : blocks[last].index + 1
    while (cursor < end) stack.append(children[cursor++])
    page.append(stack)
    slot.append(page)
    fragment.append(slot)
    sheets.push(page)
  }
  doc.body.replaceChildren(fragment)

  // A new :first-child or a fixed width can change the fit after splitting.
  for (const [n, indices] of pages.entries()) {
    const page = sheets[n].getBoundingClientRect()
    for (const i of indices) {
      const { child, index } = blocks[i]
      const box = child.getBoundingClientRect()
      if (!child.getClientRects().length ||
          box.left < page.left + inset - 1 || box.top < page.top + inset - 1 ||
          box.left + Math.max(box.width, child.scrollWidth) > page.right - inset + 1 ||
          box.top + Math.max(box.height, child.scrollHeight) > page.bottom - inset + 1) {
        clipped.add(index)
      }
    }
  }
  return { pageCount: pages.length, overflow: Object.freeze([...clipped].sort((a, b) => a - b)) }
}

export async function createSheets(root, target, paper, signal) {
  const doc = root.ownerDocument
  const view = doc.defaultView
  const style = doc.createElement('style')
  style.textContent = styles(paper)
  doc.head.append(style)
  doc.body.classList.add('ppk-stage')
  const theme = getComputedStyle(target)
  const screen = doc.body.style
  for (const prop of ['--ppk-gap', '--ppk-paper', '--ppk-shadow', '--ppk-guide']) {
    screen.setProperty(prop, theme.getPropertyValue(prop))
  }

  const sheet = doc.createElement('div')
  sheet.className = 'ppk-page'
  sheet.dir = getComputedStyle(doc.body).direction
  root.classList.add('ppk-stack')
  doc.body.append(sheet)
  sheet.append(root)
  const children = Array.from(root.children)
  const size = sheet.getBoundingClientRect()
  await waitFor(doc.fonts.ready, signal)
  let width = view.innerWidth
  let height = view.innerHeight
  const state = split(sheet, root, children, size)

  function resize(zoom) {
    // A host resize can change media queries. Reuse the captured nodes at print scale.
    if (width !== view.innerWidth || height !== view.innerHeight) {
      width = view.innerWidth
      height = view.innerHeight
      screen.removeProperty('--ppk-scale')
      for (const child of children) root.append(child)
      doc.body.replaceChildren(sheet)
      Object.assign(state, split(sheet, root, children, size))
    }
    const gap = parseFloat(getComputedStyle(doc.body).paddingTop)
    const fitWidth = (width - 2 * gap) / size.width
    const fitHeight = (height - 2 * gap) / size.height
    const scale = zoom === 'fit' ? Math.min(fitWidth, fitHeight) : zoom === 'width' ? fitWidth : zoom
    const factor = Math.max(0, scale)
    state.scale = factor
    screen.setProperty('--ppk-scale', factor)
    screen.setProperty('--ppk-width', size.width * factor + 'px')
    screen.setProperty('--ppk-height', size.height * factor + 'px')
  }
  return { state, resize }
}

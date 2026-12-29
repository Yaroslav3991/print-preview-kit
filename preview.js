import { pageLayout, paginate } from './index.js'
import { copySource } from './source.js'

function checkZoom(value) {
  if (value !== 'fit' && value !== 'width' && !(Number.isFinite(value) && value > 0)) {
    throw new RangeError('zoom must be fit, width or a positive scale')
  }
}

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
      .ppk-slot { margin: auto; overflow: hidden; width: var(--w); height: var(--h);
        box-shadow: var(--ppk-shadow, 0 2px 12px #14233a20); direction: ltr }
      .ppk-slot + .ppk-slot { margin-top: var(--ppk-gap, 16px) }
      .ppk-page { transform-origin: top left; transform: scale(var(--scale, 1)) }
      .ppk-page::after { content: ''; position: absolute; inset: ${margin}mm;
        outline: 1px dashed var(--ppk-guide, transparent); pointer-events: none }
    }
    @media print {
      .ppk-slot + .ppk-slot { break-before: page }
    }`
}

async function layout(doc, source, target, paper) {
  if (Array.from(source.childNodes).some(node => node.nodeType === 3 && node.data.trim())) {
    throw new TypeError('Wrap direct text in a block element before previewing')
  }
  const root = await copySource(source, doc)
  const style = doc.createElement('style')
  style.textContent = styles(paper)
  doc.head.append(style)
  doc.body.className = 'ppk-stage'
  const theme = getComputedStyle(target)
  for (const prop of ['--ppk-gap', '--ppk-paper', '--ppk-shadow', '--ppk-guide']) {
    doc.body.style.setProperty(prop, theme.getPropertyValue(prop))
  }

  // Measure at print width, before applying any screen zoom.
  const sheet = doc.createElement('div')
  sheet.className = 'ppk-page'
  sheet.dir = doc.documentElement.dir || 'ltr'
  root.classList.add('ppk-stack')
  doc.body.append(sheet)
  sheet.append(root)
  const size = sheet.getBoundingClientRect()
  await doc.fonts.ready
  const inset = parseFloat(getComputedStyle(sheet).paddingTop)
  const capacity = size.height - 2 * inset
  const children = Array.from(root.children)
  const blocks = children.map(child => {
    const css = getComputedStyle(child)
    const margins = parseFloat(css.marginTop) + parseFloat(css.marginBottom)
    return {
      height: css.display === 'none' ? 0 : Math.max(0, child.getBoundingClientRect().height + margins),
      breakBefore: child.hasAttribute('data-page-break'),
      keepWithNext: child.hasAttribute('data-keep-next'),
    }
  })
  const { pages, overflow } = paginate(blocks, capacity)
  sheet.remove()
  for (const indices of pages) {
    const slot = doc.createElement('div')
    slot.className = 'ppk-slot'
    const page = sheet.cloneNode(false)
    const stack = root.cloneNode(false)
    for (const index of indices) stack.append(children[index])
    page.append(stack)
    slot.append(page)
    doc.body.append(slot)
  }

  // Selectors such as :first-child may change geometry after the split.
  const clipped = new Set(overflow)
  for (const indices of pages) {
    const page = children[indices[0]].parentElement.parentElement.getBoundingClientRect()
    for (const index of indices) {
      const child = children[index]
      if (!child.getClientRects().length) continue
      const box = child.getBoundingClientRect()
      if (box.left < page.left + inset - 1 || box.top < page.top + inset - 1 ||
          box.left + Math.max(box.width, child.scrollWidth) > page.right - inset + 1 ||
          box.top + Math.max(box.height, child.scrollHeight) > page.bottom - inset + 1) {
        clipped.add(index)
      }
    }
  }

  function resize(zoom) {
    const gap = parseFloat(getComputedStyle(doc.body).paddingTop)
    const width = (doc.defaultView.innerWidth - 2 * gap) / size.width
    const height = (doc.defaultView.innerHeight - 2 * gap) / size.height
    const scale = zoom === 'fit' ? Math.min(width, height) : zoom === 'width' ? width : zoom
    const factor = Math.max(0, scale)
    doc.body.style.setProperty('--scale', factor)
    doc.body.style.setProperty('--w', size.width * factor + 'px')
    doc.body.style.setProperty('--h', size.height * factor + 'px')
  }
  return { count: pages.length, overflow: Object.freeze([...clipped].sort((a, b) => a - b)), resize }
}

/** Mount a snapshot of a trusted HTML element. No scripts run in the preview. */
export async function mountPreview(target, source, options = {}) {
  if (target?.nodeType !== 1 || source?.nodeType !== 1 || source.contains(target) || target.contains(source)) {
    throw new TypeError('Provide separate target and source elements')
  }
  let current
  let settings = { zoom: 'fit', title: 'Print preview' }
  let revision = 0
  let destroyed = false

  function active() {
    if (destroyed) throw new Error('Preview has been destroyed')
  }

  async function update(changes = {}) {
    active()
    const next = { ...settings, ...changes }
    const paper = pageLayout(next)
    checkZoom(next.zoom)
    const id = ++revision
    const frame = target.ownerDocument.createElement('iframe')
    frame.className = 'ppk-frame'
    frame.title = next.title
    frame.setAttribute('sandbox', 'allow-same-origin allow-modals')
    frame.style.cssText = 'width:100%;height:100%;border:0;display:block;position:absolute;visibility:hidden'
    target.append(frame)
    try {
      const doc = frame.contentDocument
      if (!doc) throw new Error('Mount the target in a document before previewing')
      doc.title = next.title
      const result = await layout(doc, source, target, paper)
      // An older load must not replace a newer document or revive a destroyed preview.
      if (id !== revision) return
      current?.frame.remove()
      settings = next
      current = { frame, ...result }
      frame.style.position = frame.style.visibility = ''
      const fit = () => result.resize(settings.zoom)
      frame.contentWindow.addEventListener('resize', fit)
      fit()
    } finally {
      if (current?.frame !== frame) frame.remove()
    }
  }

  await update(options)
  return {
    get pageCount() { return current.count },
    get overflow() { return current.overflow },
    update,
    setZoom(zoom) {
      active()
      checkZoom(zoom)
      settings.zoom = zoom
      current.resize(zoom)
    },
    print() {
      active()
      if (!current.count || current.overflow.length) throw new RangeError('No printable pages or oversized blocks')
      current.frame.contentWindow.print()
    },
    destroy() {
      destroyed = true
      revision++
      current.frame.remove()
    },
  }
}

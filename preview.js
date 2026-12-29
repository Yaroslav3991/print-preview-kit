import { pageLayout } from './index.js'
import { copySource } from './source.js'
import { createSheets } from './sheets.js'

function checkZoom(value) {
  if (value !== 'fit' && value !== 'width' && !(Number.isFinite(value) && value > 0)) {
    throw new RangeError('zoom must be fit, width or a positive scale')
  }
}

/** Mount a snapshot of a trusted HTML element. No scripts run in the preview. */
export async function mountPreview(target, source, options = {}) {
  if (target?.nodeType !== 1 || source?.nodeType !== 1 || source.contains(target) || target.contains(source)) {
    throw new TypeError('Provide separate target and source elements')
  }
  const doc = target.ownerDocument
  // Both the visible and the incoming frame must have the final viewport size.
  const viewport = doc.createElement('div')
  viewport.style.cssText = 'display:grid;grid-template:100% / 100%;width:100%;height:100%'
  let current
  let pending
  let settings = { zoom: 'fit', title: 'Print preview' }
  let destroyed = false

  function active() {
    if (destroyed) throw new Error('Preview has been destroyed')
  }

  async function update(changes = {}) {
    active()
    if (Array.from(source.childNodes).some(node => node.nodeType === 3 && node.data.trim())) {
      throw new TypeError('Wrap direct text in a block element before previewing')
    }
    const next = { ...(pending?.options ?? settings), ...changes }
    const paper = pageLayout(next)
    checkZoom(next.zoom)
    pending?.controller.abort()
    const controller = new AbortController()
    const frame = doc.createElement('iframe')
    frame.className = 'ppk-frame'
    frame.title = next.title
    frame.setAttribute('sandbox', 'allow-same-origin allow-modals')
    frame.style.cssText = 'grid-area:1/1;width:100%;height:100%;border:0;display:block;visibility:hidden'
    pending = { controller, options: next }
    viewport.append(frame)
    const timeout = setTimeout(() => controller.abort(new Error('Preview resources timed out')), 10_000)
    try {
      if (!frame.contentDocument) throw new Error('Mount the target in a document before previewing')
      frame.contentDocument.title = next.title
      const root = await copySource(source, frame.contentDocument, controller.signal)
      const sheets = await createSheets(root, target, paper, controller.signal)
      controller.signal.throwIfAborted()
      const fit = () => sheets.resize(next.zoom)
      fit()
      frame.contentWindow.addEventListener('resize', fit)
      current?.frame.remove()
      settings = next
      current = { frame, ...sheets }
      frame.style.visibility = ''
    } catch (error) {
      frame.remove()
      if (!destroyed && pending?.controller === controller) throw error
    } finally {
      clearTimeout(timeout)
      if (pending?.controller === controller) pending = undefined
    }
  }

  target.append(viewport)
  try {
    await update(options)
  } catch (error) {
    viewport.remove()
    throw error
  }
  return {
    get pageCount() { return current.state.pageCount },
    get scale() { return current.state.scale },
    get overflow() { return current.state.overflow },
    update,
    setZoom(zoom) {
      active()
      checkZoom(zoom)
      if (pending) pending.options.zoom = zoom
      settings.zoom = zoom
      current.resize(zoom)
    },
    print() {
      active()
      if (pending) throw new Error('Wait for preview.update() before printing')
      current.resize(settings.zoom)
      if (!current.state.pageCount || current.state.overflow.length) throw new RangeError('No printable pages or oversized blocks')
      current.frame.contentWindow.print()
    },
    destroy() {
      destroyed = true
      pending?.controller.abort()
      viewport.remove()
    },
  }
}

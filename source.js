// This is a snapshot of trusted content, not an HTML sanitizer.
const excluded = 'script, iframe, object, embed'

function copyState(from, to) {
  for (const name of to.getAttributeNames()) {
    if (/^on/i.test(name)) to.removeAttribute(name)
  }
  switch (to.localName) {
    case 'input':
      if (from.type !== 'file') to.value = from.value
      to.checked = from.checked
      to.indeterminate = from.indeterminate
      break
    case 'textarea':
      to.value = from.value
      break
    case 'select':
      to.selectedIndex = from.selectedIndex
      if (from.multiple) {
        for (const option of from.selectedOptions) to.options[option.index].selected = true
      }
      break
    case 'canvas':
      if (from.width && from.height) to.getContext('2d')?.drawImage(from, 0, 0)
      break
    case 'img':
      to.loading = 'eager'
  }
}

export function waitFor(promise, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason)
    if (signal.aborted) abort()
    else signal.addEventListener('abort', abort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

function copyTheme(from, to) {
  for (const attr of ['lang', 'dir', 'class', 'data-theme']) {
    const value = from.getAttribute(attr)
    if (value !== null) to.setAttribute(attr, value)
  }
  for (const name of from.style) {
    if (name.startsWith('--')) {
      to.style.setProperty(name, from.style.getPropertyValue(name), from.style.getPropertyPriority(name))
    }
  }
}

export async function copySource(source, doc, signal) {
  signal.throwIfAborted()
  if (source.matches(excluded)) throw new TypeError('Unsupported preview source')
  const page = source.ownerDocument
  const base = doc.createElement('base')
  base.href = page.baseURI
  doc.head.append(base)
  copyTheme(page.documentElement, doc.documentElement)
  if (page.body) copyTheme(page.body, doc.body)

  const pending = []
  for (const style of page.head.querySelectorAll('style, link[rel~="stylesheet" i]')) {
    if (style.disabled || style.sheet?.disabled) continue
    const copy = doc.importNode(style, true)
    copyState(style, copy)
    // insertRule and deleteRule change the stylesheet without changing its text node.
    if (style.localName === 'style' && style.sheet) {
      copy.textContent = Array.from(style.sheet.cssRules, rule => rule.cssText).join('\n')
    }
    if (style.localName === 'link' || /@import/i.test(copy.textContent)) {
      pending.push(new Promise((resolve, reject) => {
        copy.onload = resolve
        copy.onerror = () => reject(new Error('Failed to load a preview stylesheet'))
      }))
    }
    doc.head.append(copy)
  }

  const root = doc.importNode(source, true)
  root.removeAttribute('hidden')
  copyState(source, root)
  const original = source.querySelectorAll('*')
  root.querySelectorAll('*').forEach((node, i) => {
    if (node.matches(excluded)) node.remove()
    else copyState(original[i], node)
  })
  doc.body.append(root)
  for (const image of doc.images) {
    if (image.getAttribute('src')?.trim() || image.srcset || image.currentSrc || image.closest('picture')) {
      pending.push(image.decode().catch(cause => {
        throw new Error('Failed to load a preview image', { cause })
      }))
    }
  }
  await waitFor(Promise.all(pending), signal)
  return root
}

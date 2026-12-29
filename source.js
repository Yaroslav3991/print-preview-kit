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

export async function copySource(source, doc) {
  if (source.matches(excluded)) throw new TypeError('Unsupported preview source')
  const page = source.ownerDocument
  const base = doc.createElement('base')
  base.href = page.baseURI
  doc.head.append(base)
  for (const attr of ['lang', 'dir', 'class', 'data-theme']) {
    const value = page.documentElement.getAttribute(attr)
    if (value !== null) doc.documentElement.setAttribute(attr, value)
  }

  const pending = []
  for (const style of page.head.querySelectorAll('style, link[rel~="stylesheet" i]')) {
    if (style.disabled || style.sheet?.disabled) continue
    const copy = doc.importNode(style, true)
    copyState(style, copy)
    if (style.localName === 'link' || /@import/i.test(style.textContent)) {
      pending.push(new Promise(resolve => { copy.onload = copy.onerror = resolve }))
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
  for (const image of doc.images) pending.push(image.decode().catch(() => {}))

  // An unreachable asset must not block the preview indefinitely.
  let timer
  const timeout = new Promise(resolve => { timer = setTimeout(resolve, 10_000) })
  await Promise.race([Promise.all(pending), timeout])
  clearTimeout(timer)
  return root
}

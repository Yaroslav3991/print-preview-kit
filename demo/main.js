import { pageLayout } from 'print-preview-kit'
import { mountPreview } from 'print-preview-kit/preview'

const $ = selector => document.querySelector(selector)
const target = $('#preview')
const source = $('#sample')
const print = $('#print')
const items = $('#items')
const size = $('#size')
const margin = $('#margin')
const zoom = $('#zoom')
const guides = $('#guides')
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const products = [
  ['Oak desk shelf', 2, 160], ['Task lamp', 3, 84], ['Felt desk mat', 4, 36],
  ['Aluminum stand', 2, 98], ['Cable clips', 6, 12], ['Pen tray', 3, 28], ['Notebook set', 5, 18],
  ['Drafting ruler', 3, 24], ['Wall planner', 2, 32], ['Canvas folio', 4, 46],
]
let preview
let tab = 'js'
let serial = 0

function selected(key) {
  return $('[data-' + key + '][aria-pressed=true]').dataset[key]
}

function choose(key, value) {
  for (const el of document.querySelectorAll('button[data-' + key + ']')) {
    el.setAttribute('aria-pressed', el.dataset[key] === value)
  }
}

function example() {
  const packing = selected('kind') === 'packing'
  const title = packing ? 'Packing slip' : 'Invoice'
  const ref = (packing ? 'PK' : 'INV') + '-0426'
  let total = 0
  let quantity = 0
  // All content comes from this local sample catalog.
  const rows = Array.from({ length: items.valueAsNumber }, (_, i) => {
    const [name, qty, price] = products[i % products.length]
    total += qty * price
    quantity += qty
    return `<div class="line"><span>${name}</span><span>${qty}</span>
      <span>${packing ? 'N-' + (101 + i) : money.format(price)}</span>
      <span>${packing ? '<i class="check"></i>' : money.format(qty * price)}</span></div>`
  })
  source.style.setProperty('--tone', selected('color'))
  source.innerHTML = `
    <div class="mast" data-keep-next><div class="studio"><b></b>Northline</div><span class="ref">${ref}</span></div>
    <div class="doc-title" data-keep-next>${title}</div>
    <div class="addresses" data-keep-next>
      <div><small>${packing ? 'Ship to' : 'Bill to'}</small>Fieldwork Studio</div>
      <div><small>Issued</small>Apr 02, 2026</div>
      <div><small>${packing ? 'Ship by' : 'Due'}</small>${packing ? 'Apr 06' : 'May 02'}, 2026</div>
    </div>
    <div class="line table-head" data-keep-next><span>Item</span><span>Qty</span>
      <span>${packing ? 'SKU' : 'Rate'}</span><span>${packing ? 'Packed' : 'Amount'}</span></div>
    ${rows.join('')}
    <div class="total" data-keep-next>${packing ? 'Total units' : 'Total due'}<strong>${packing ? quantity : money.format(total)}</strong></div>
    <div class="note"><span>${packing ? 'Packed by __________________' : 'Payment terms · Net 30'}</span><span>${packing ? ref : 'USD'}</span></div>`
  source.querySelector('.total').previousElementSibling.setAttribute('data-keep-next', '')
  $('#filename').textContent = title + ' · ' + ref
  return title + ' ' + ref
}

function settings() {
  return {
    size: size.value, orientation: selected('orientation'), margin: margin.valueAsNumber,
    zoom: Number(zoom.value) || zoom.value,
  }
}

function snippet() {
  const { size, orientation, margin, zoom } = settings()
  if (tab === 'html') return `${source.outerHTML}
<div id="preview" style="height: 70vh"></div>
<button id="print" disabled>Print / Save PDF</button>`
  if (tab === 'css') return `#preview {
  --ppk-gap: 20px;
  --ppk-paper: white;
  --ppk-shadow: 0 4px 16px #17234a20;
  --ppk-guide: ${guides.checked ? '#b84014' : 'transparent'};
}

${$('#paper-styles').textContent.trim()}`
  return `import { mountPreview } from 'print-preview-kit/preview'

const target = document.getElementById('preview')
const source = document.getElementById('sample')
const preview = await mountPreview(target, source, {
  size: '${size}', orientation: '${orientation}', margin: ${margin}, zoom: ${typeof zoom === 'number' ? zoom : "'" + zoom + "'"}
})

const button = document.getElementById('print')
button.disabled = preview.overflow.length > 0
button.onclick = () => preview.print()`
}

function renderCode() {
  const code = $('#snippet')
  code.replaceChildren()
  for (const text of snippet().split(/('[^']*'|"[^"]*"|\b(?:const|import|from|await)\b)/g)) {
    if (!text) continue
    if (/^['"]|^(const|import|from|await)$/.test(text)) {
      const token = document.createElement('span')
      token.className = /^['"]/.test(text) ? 'str' : 'key'
      token.textContent = text
      code.append(token)
    } else code.append(text)
  }
}

async function refresh() {
  const request = ++serial
  print.disabled = true
  $('#count').textContent = items.value
  $('#mm').textContent = margin.value + ' mm'
  target.classList.toggle('guides', guides.checked)
  const options = { ...settings(), title: example() }
  const { width, height } = pageLayout(options)
  renderCode()
  try {
    if (preview) await preview.update(options)
    else {
      const first = await mountPreview(target, source, options)
      if (request !== serial) return first.destroy()
      preview = first
    }
    if (request !== serial) return
    const latestZoom = settings().zoom
    if (latestZoom !== options.zoom) preview.setZoom(latestZoom)
    const n = preview.pageCount
    $('#summary').textContent = n + (n === 1 ? ' page' : ' pages') + ' · ' + options.size + ' · ' + width + ' × ' + height + ' mm'
    if (preview.overflow.length) throw new Error('A block is too large. Reduce margins or choose a larger sheet.')
    $('#error').hidden = true
    print.disabled = false
  } catch (error) {
    if (request !== serial) return
    $('#error').textContent = error.message
    $('#error').hidden = false
  }
}

for (const key of ['kind', 'orientation', 'color', 'tab', 'theme']) {
  for (const button of document.querySelectorAll('button[data-' + key + ']')) {
    const value = button.dataset[key]
    if (key === 'color') button.style.setProperty('--swatch', value)
    button.onclick = () => {
      choose(key, value)
      if (key === 'tab') {
        if (tab !== value) $('#snippet').parentElement.scrollTo(0, 0)
        tab = value
        renderCode()
      } else {
        if (key === 'theme') {
          document.documentElement.dataset.theme = value
          try { localStorage.setItem('ppk-theme', value) } catch {}
        }
        refresh()
      }
    }
  }
}
try {
  if (localStorage.getItem('ppk-theme') === 'dark') {
    document.documentElement.dataset.theme = 'dark'
    choose('theme', 'dark')
  }
} catch {}

let pending
items.oninput = margin.oninput = () => {
  cancelAnimationFrame(pending)
  pending = requestAnimationFrame(refresh)
}
size.onchange = guides.onchange = refresh
zoom.onchange = () => {
  preview?.setZoom(settings().zoom)
  renderCode()
}
function step(direction) {
  if (!preview) return
  const { scale } = preview
  const levels = Array.from(zoom.options, option => Number(option.value)).filter(Number.isFinite)
  if (direction < 0) levels.reverse()
  const next = levels.find(n => (n - scale) * direction > .01)
  if (next === undefined) return
  zoom.value = next
  zoom.onchange()
}
$('#less').onclick = () => step(-1)
$('#more').onclick = () => step(1)
print.onclick = () => preview.print()
$('#reset').onclick = () => {
  choose('kind', 'invoice')
  choose('orientation', 'portrait')
  choose('color', '#234be3')
  items.value = items.defaultValue
  margin.value = margin.defaultValue
  size.value = 'A4'
  zoom.value = 'fit'
  guides.checked = false
  refresh()
}

let timer
$('#copy').onclick = async () => {
  const status = $('#status')
  try {
    await navigator.clipboard.writeText(snippet())
    status.textContent = 'Code copied'
  } catch {
    const range = document.createRange()
    range.selectNodeContents($('#snippet'))
    const selection = getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    status.textContent = 'Code selected. Use your copy shortcut.'
  }
  clearTimeout(timer)
  timer = setTimeout(() => { status.textContent = '' }, 2200)
}
refresh()

import assert from 'node:assert/strict'
import { chromium, firefox, webkit } from 'playwright'

const engine = process.argv[2] ?? 'chromium'
const options = engine === 'chromium' ? { channel: process.env.BROWSER_CHANNEL } : {}
const browser = await ({ chromium, firefox, webkit })[engine].launch(options)
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()) })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async value => { window.copied = value } } })
  })
  await page.goto(new URL('index.html', import.meta.url).href)
  const get = selector => page.locator(selector)
  const frame = page.frameLocator('#preview iframe')
  const sheets = frame.locator('.ppk-page')
  const ready = () => get('#print:enabled').waitFor()
  await ready()
  assert.equal(await sheets.count(), 1)
  const fit = () => sheets.first().evaluate(page => {
    const rect = page.getBoundingClientRect()
    return rect.bottom <= innerHeight + 1 && rect.right <= innerWidth + 1
  })
  assert.ok(await fit())
  await get('#size').selectOption('Letter')
  await ready()
  await get('[data-orientation=landscape]').click()
  await ready()
  await get('#items').press('End')
  await get('#count').filter({ hasText: '30' }).waitFor()
  await ready()
  const pages = await sheets.count()
  assert.ok(pages > 1)
  assert.equal(await frame.locator('.line:not(.table-head)').count(), 30)
  await get('#zoom').selectOption('1')
  assert.equal(await sheets.count(), pages)
  assert.ok(!await fit())
  await get('#guides').check()
  await ready()
  assert.match(await get('#snippet').textContent(), /size: 'Letter', orientation: 'landscape'/)
  await get('[data-tab=css]').click()
  assert.match(await get('#snippet').textContent(), /--ppk-guide: #b84014/)
  await get('#copy').click()
  assert.equal(await page.evaluate(() => window.copied), await get('#snippet').textContent())
  await page.evaluate(() => {
    document.querySelector('[data-kind=packing]').click()
    const zoom = document.querySelector('#zoom')
    zoom.value = '1.5'
    zoom.dispatchEvent(new Event('change'))
  })
  await ready()
  assert.equal(await frame.locator('.doc-title').textContent(), 'Packing slip')
  const scale = await sheets.first().evaluate(sheet => sheet.getBoundingClientRect().width / sheet.offsetWidth)
  assert.ok(Math.abs(scale - 1.5) < 0.01, 'Zoom selected during refresh should be preserved')
  await get('[data-tab=html]').click()
  const html = await get('#snippet').textContent()
  assert.match(html, /Packing slip/)
  assert.equal(html.match(/class="line"/g).length, 30)
  await page.setViewportSize({ width: 320, height: 700 })
  const code = get('pre')
  await code.evaluate(el => { el.scrollTop = el.scrollHeight })
  assert.ok(await code.evaluate(el => el.scrollTop > 0))
  await get('[data-tab=css]').click()
  assert.equal(await code.evaluate(el => el.scrollTop), 0)
  await get('#size').selectOption('Legal')
  await ready()
  await get('#zoom').selectOption('fit')
  await get('#less').click()
  assert.equal(await get('#zoom').inputValue(), 'fit')
  await get('button[data-theme=dark]').click()
  await ready()
  assert.equal(await get('html').getAttribute('aria-pressed'), null)
  assert.equal(await get('button[data-theme=dark]').getAttribute('aria-pressed'), 'true')
  await get('#reset').click()
  await ready()
  assert.equal(await sheets.count(), 1)
  assert.ok(await fit())
  for (const width of [320, 390, 640, 820, 1024, 1440]) {
    await page.setViewportSize({ width, height: 820 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width))
  }
  await page.evaluate(() => {
    window.call = ''
    window.print = () => { window.call = 'outer' }
    document.querySelector('iframe').contentWindow.print = () => { window.call = 'inner' }
  })
  await get('#print').click()
  assert.equal(await page.evaluate(() => window.call), 'inner')
  assert.deepEqual(errors, [])
  console.log(engine, 'offline demo passed')
} finally {
  await browser.close()
}

// Run next to a clean install of the tarball and Playwright, as in CI.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium, firefox, webkit } from 'playwright'

const engine = process.argv[2] ?? 'chromium'
const options = engine === 'chromium' ? { channel: process.env.BROWSER_CHANNEL } : {}
const browser = await ({ chromium, firefox, webkit })[engine].launch(options)
try {
  const root = new URL('./', import.meta.resolve('print-preview-kit/package.json'))
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(7000)
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== 'https://print.test') return route.abort()
    const file = url.pathname.slice(1)
    if (['index.js', 'preview.js', 'source.js'].includes(file)) {
      return route.fulfill({ path: fileURLToPath(new URL(file, root)) })
    }
    if (file) return route.abort()
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
        <style>
          #paper .block { height: 88mm; color: rgb(20, 50, 80) }
          #preview { width: 960px; height: 540px }
        </style>
        <main id="paper" hidden>
          <div class="block">A<input value="initial"></div>
          <div class="block">B</div>
          <div class="block">C</div>
          <div class="block">D</div>
        </main>
        <div id="preview"></div>`,
    })
  })
  await page.goto('https://print.test/')
  const original = await page.evaluate(async () => {
    const { mountPreview } = await import('./preview.js')
    const source = document.querySelector('#paper')
    source.querySelector('input').value = 'edited'
    const initial = source.outerHTML
    window.kit = await mountPreview(document.querySelector('#preview'), source, {
      size: 'A4', orientation: 'portrait', margin: 12, zoom: 'fit',
    })
    return initial
  })
  async function checkPages(expected) {
    assert.equal(await page.evaluate(() => window.kit.pageCount), expected.length)
    const sheets = page.frameLocator('#preview iframe').locator('.ppk-page')
    assert.deepEqual(await sheets.evaluateAll(nodes => nodes.map(sheet =>
      Array.from(sheet.querySelectorAll('.block'), block => block.textContent).join('')
    )), expected)
  }
  // A4 fits three 88mm blocks in portrait, two in landscape.
  await checkPages(['ABC', 'D'])
  const frame = page.frameLocator('#preview iframe')
  assert.ok(await frame.locator('.ppk-page').first().evaluate(page => {
    const rect = page.getBoundingClientRect()
    return rect.height <= innerHeight + 1 && rect.width <= innerWidth + 1
  }), 'Fit must show one complete page in the viewport')
  assert.equal(await frame.locator('input').inputValue(), 'edited')
  assert.equal(await frame.locator('.block').first().evaluate(el => getComputedStyle(el).color), 'rgb(20, 50, 80)')
  const sheetWidth = () => frame.locator('.ppk-page').first().evaluate(el => el.getBoundingClientRect().width)
  await page.evaluate(() => window.kit.setZoom(1))
  const width = await sheetWidth()
  await page.evaluate(() => window.kit.setZoom(0.5))
  assert.ok(Math.abs(await sheetWidth() - width / 2) < 1)
  await checkPages(['ABC', 'D'])
  await page.evaluate(() => window.kit.update({ orientation: 'landscape' }))
  await checkPages(['AB', 'CD'])
  await page.evaluate(() => {
    document.querySelector('#paper').children[1].setAttribute('data-page-break', '')
    return window.kit.update({ orientation: 'portrait' })
  })
  await checkPages(['A', 'BCD'])
  await page.evaluate(() => {
    const blocks = document.querySelector('#paper').children
    blocks[1].removeAttribute('data-page-break')
    blocks[2].setAttribute('data-keep-next', '')
    return window.kit.update()
  })
  await checkPages(['AB', 'CD'])
  await page.evaluate(() => {
    const blocks = document.querySelector('#paper').children
    blocks[2].removeAttribute('data-keep-next')
    blocks[1].style.height = '300mm'
    return window.kit.update()
  })
  await checkPages(['A', 'B', 'CD'])
  assert.deepEqual(await page.evaluate(() => window.kit.overflow), [1])
  assert.equal(await page.evaluate(async () => {
    try { await window.kit.print() } catch (error) { return error.name }
  }), 'RangeError')
  await page.evaluate(() => {
    document.querySelector('#paper').children[1].removeAttribute('style')
    return window.kit.update()
  })
  assert.deepEqual(await page.evaluate(() => window.kit.overflow), [])
  // A short but wide block can lose its right edge even though it fits vertically.
  await page.evaluate(async () => {
    const el = document.querySelector('#paper').children[1]
    el.style.width = '250mm'
    await window.kit.update()
  })
  assert.deepEqual(await page.evaluate(() => window.kit.overflow), [1])
  await page.evaluate(async () => {
    const source = document.querySelector('#paper')
    source.children[1].removeAttribute('style')
    const style = document.createElement('style')
    style.textContent = '#paper .block:first-child {padding-top: 40mm; box-sizing: content-box}'
    document.head.append(style)
    const blocks = source.children
    for (const [i, h] of [140, 140, 110, 10].entries()) blocks[i].style.height = h + 'mm'
    await window.kit.update()
    style.remove()
    for (const block of blocks) block.removeAttribute('style')
  })
  assert.ok((await page.evaluate(() => window.kit.overflow)).includes(2), 'Recheck styles after splitting')
  assert.equal(await page.evaluate(async () => {
    const source = document.querySelector('#paper')
    source.append('Total 500')
    try { await window.kit.update() } catch (error) { return error.name }
    finally { source.lastChild.remove() }
  }), 'TypeError')
  await page.evaluate(() => window.kit.update())
  await checkPages(['ABC', 'D'])
  await page.evaluate(() => window.kit.destroy())
  assert.equal(await page.locator('#preview iframe').count(), 0)
  assert.equal(await page.locator('#paper').evaluate(el => el.outerHTML), original)
  assert.equal(await page.locator('#paper input').inputValue(), 'edited')
  assert.deepEqual(errors, [])
  console.log(engine, browser.version(), 'passed')
} finally {
  await browser.close()
}

// Run next to a clean install of the tarball and Playwright, as in CI.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium, firefox, webkit } from 'playwright'
import { checkSource } from './source.mjs'

const engine = process.argv[2] ?? 'chromium'
const options = engine === 'chromium' ? { channel: process.env.BROWSER_CHANNEL } : {}
const browser = await ({ chromium, firefox, webkit })[engine].launch(options)
try {
  await checkSource(browser)
  const root = new URL('./', import.meta.resolve('print-preview-kit/package.json'))
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(7000)
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== 'https://print.test') return route.abort()
    const file = url.pathname.slice(1)
    if (['index.js', 'preview.js', 'source.js', 'sheets.js'].includes(file)) {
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
  assert.equal(await page.evaluate(() => window.kit.scale), 1)
  await page.evaluate(() => window.kit.setZoom('width'))
  const applied = await page.evaluate(() => window.kit.scale)
  assert.ok(Math.abs(await sheetWidth() - width * applied) < 1)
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
  // The host is narrower than the browser window. Measure in the real viewport.
  await page.evaluate(async () => {
    const { mountPreview } = await import('./preview.js')
    const host = document.querySelector('#preview')
    const source = document.querySelector('#paper')
    host.style.width = '400px'
    const style = document.createElement('style')
    style.textContent = '.row { height:var(--h,100mm) } @media(max-width:600px){.row {height:180mm}}'
    document.head.append(style)
    source.innerHTML = '<section class="row">A</section><section class="row">B</section>'
    window.kit = await mountPreview(host, source)
  })
  async function sheetsCount() { return page.evaluate(() => kit.pageCount) }
  assert.equal(await sheetsCount(), 2)
  await page.evaluate(() => { document.querySelector('#preview').style.width = '800px' })
  await page.waitForFunction(() => kit.pageCount === 1)
  assert.ok(await frame.locator('.row').first().evaluate(el => Math.abs(el.offsetHeight - 378) < 1))
  await page.evaluate(async () => {
    const paper = document.querySelector('#paper')
    paper.innerHTML = '<div hidden data-page-break>Hidden</div><div style="height:186mm">Exact</div>'
    const update = kit.update({ size: 'A5' })
    kit.setZoom(0.5)
    await update
  })
  assert.equal(await sheetsCount(), 1)
  assert.deepEqual(await page.evaluate(() => kit.overflow), [])
  assert.ok(Math.abs(await sheetWidth() - 148 * 96 / 25.4 / 2) < 1, 'latest zoom wins')
  assert.equal(await page.evaluate(() => kit.scale), 0.5)
  await page.evaluate(async () => {
    document.querySelector('#paper').innerHTML = '<div style="display:contents"><div style="height:300mm">X</div></div>'
    await kit.update()
  })
  assert.deepEqual(await page.evaluate(() => kit.overflow), [0])
  await page.evaluate(async () => {
    document.querySelector('#paper').innerHTML = '<div hidden>Hidden</div>'
    await kit.update()
  })
  assert.equal(await sheetsCount(), 0)
  // Invisible nodes may supply styles and SVG definitions to visible blocks.
  await page.evaluate(async () => {
    document.querySelector('#paper').innerHTML = `
      <style>.detail { height: 110mm; color: rgb(32, 64, 96) }</style>
      <section class="detail" data-keep-next>A</section>
      <div hidden data-page-break>Silent</div>
      <section class="detail">B</section>
      <svg style="display:none"><symbol id="logo"></symbol></svg>`
    await kit.update()
  })
  assert.equal(await sheetsCount(), 2)
  assert.deepEqual(await page.evaluate(() => kit.overflow), [])
  assert.equal(await frame.locator('.detail').last().evaluate(el => getComputedStyle(el).color), 'rgb(32, 64, 96)')
  assert.equal(await frame.locator('#logo').count(), 1)
  await page.evaluate(() => kit.destroy())
  assert.deepEqual(errors, [])
  console.log(engine, browser.version(), 'passed')
} finally {
  await browser.close()
}

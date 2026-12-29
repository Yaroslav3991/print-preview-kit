import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

export async function checkSource(browser) {
  const root = new URL('./', import.meta.resolve('print-preview-kit/package.json'))
  const page = await browser.newPage()
  try {
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.origin !== 'https://source.test') return route.abort()
      const file = url.pathname.slice(1)
      if (['index.js', 'preview.js', 'source.js', 'sheets.js'].includes(file)) {
        return route.fulfill({ path: fileURLToPath(new URL(file, root)) })
      }
      if (file === 'theme.css') return route.fulfill({
        contentType: 'text/css',
        body: 'html.app[lang=en][dir=ltr][data-theme=day] body.editor[lang=ru][dir=rtl][data-theme=night] .line { color: var(--ink) }',
      })
      if (file) return route.abort()
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html>
          <html class="app" lang="en" dir="ltr" data-theme="day" style="--ink: rgb(1, 2, 3)">
          <style>@import "theme.css"; .line { background-color: var(--paper) }</style>
          <body class="editor" lang="ru" dir="rtl" data-theme="night" style="--paper: rgb(4, 5, 6)">
          <article hidden>
            <section class="line" onclick="document.body.dataset.ran = 'yes'">
              <input type="checkbox"><textarea>old</textarea>
              <select multiple><option selected>A</option><option>B</option><option>C</option></select>
              <canvas width="4" height="4"></canvas>
              <script>if (window !== top) document.body.dataset.ran = 'yes'</script>
            </section>
            <section class="line">Total</section>
          </article>
          <div id="preview" style="height:500px"></div>`,
      })
    })
    await page.goto('https://source.test/')
    const snapshot = await page.evaluate(async () => {
      const { mountPreview } = await import('./preview.js')
      const source = document.querySelector('article')
      const input = source.querySelector('input')
      input.checked = input.indeterminate = true
      source.querySelector('textarea').value = 'edited'
      const select = source.querySelector('select')
      select.selectedIndex = 1
      select.options[2].selected = true
      source.querySelector('canvas').getContext('2d').fillRect(0, 0, 4, 4)
      const target = document.querySelector('#preview')
      window.kit = await mountPreview(target, source)
      const sheet = document.querySelector('style').sheet
      sheet.insertRule('.line { height: 170mm }', sheet.cssRules.length)
      await window.kit.update()
      const doc = target.querySelector('iframe').contentDocument
      const line = doc.querySelector('.line')
      const style = getComputedStyle(line)
      line.click()
      return {
        count: window.kit.pageCount,
        color: style.color,
        background: style.backgroundColor,
        checked: doc.querySelector('input').checked,
        indeterminate: doc.querySelector('input').indeterminate,
        text: doc.querySelector('textarea').value,
        selected: Array.from(doc.querySelector('select').selectedOptions, option => option.index),
        alpha: doc.querySelector('canvas').getContext('2d').getImageData(0, 0, 1, 1).data[3],
        scripts: doc.querySelectorAll('script, [onclick], [data-ran]').length,
      }
    })
    assert.deepEqual(snapshot, {
      count: 2, color: 'rgb(1, 2, 3)', background: 'rgb(4, 5, 6)',
      checked: true, indeterminate: true, text: 'edited', selected: [1, 2], alpha: 255, scripts: 0,
    })
    await assert.rejects(page.evaluate(async () => {
      const image = new Image()
      image.src = '/missing.png'
      document.querySelector('article').append(image)
      try { await window.kit.update() } finally { image.remove() }
    }), /preview image/)
    await assert.rejects(page.evaluate(async () => {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = '/missing.css'
      document.head.append(link)
      try { await window.kit.update() } finally { link.remove() }
    }), /preview stylesheet/)
    // A failed snapshot leaves the previous pages in place.
    assert.equal(await page.locator('#preview iframe').count(), 1)
    assert.equal(await page.evaluate(() => window.kit.pageCount), 2)

    // Keep the next frame waiting for a stylesheet until it is superseded or destroyed.
    await page.route('**/stall.css', () => {})
    async function stall() {
      const requested = page.waitForRequest(request =>
        request.url().endsWith('/stall.css') && request.frame() !== page.mainFrame())
      await page.evaluate(() => {
        const link = document.createElement('link')
        link.rel = 'stylesheet'
        link.href = '/stall.css'
        document.head.append(link)
        window.waiting = window.kit.update()
        link.remove()
      })
      await requested
    }
    await stall()
    await assert.rejects(page.evaluate(() => window.kit.print()), /Wait for preview/)
    await page.evaluate(() => Promise.all([window.waiting, window.kit.update()]))
    assert.equal(await page.locator('#preview iframe').count(), 1)
    await stall()
    await page.evaluate(() => {
      window.kit.destroy()
      return window.waiting
    })
    assert.equal(await page.locator('#preview iframe').count(), 0)
  } finally {
    await page.close()
  }
}

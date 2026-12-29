// Chromium prints a top-level copy of the preview because Page.printToPDF
// cannot target a child frame. The browser test checks the real print target.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL })
try {
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  await context.route(/^https?:/, route => route.abort())
  const demo = await context.newPage()
  const paper = await context.newPage()
  const errors = []
  demo.on('pageerror', error => errors.push(error.message))
  demo.setDefaultTimeout(10000)
  await demo.goto(new URL('index.html', import.meta.url).href)
  async function ready(previous = null) {
    await demo.waitForFunction(old => {
      const frames = document.querySelectorAll('iframe')
      return frames.length === 1 && frames[0] !== old && getComputedStyle(frames[0]).visibility === 'visible' &&
        !!frames[0].contentDocument?.querySelector('.ppk-page')
    }, previous)
    return demo.locator('iframe').elementHandle()
  }
  async function update(action) {
    const old = await ready()
    await action()
    await ready(old)
    await old.dispose()
  }

  async function verify(label, width, height, minimum = 1) {
    const frame = await (await ready()).contentFrame()
    const count = await frame.locator('.ppk-page').count()
    assert.ok(count >= minimum, label + ' expected at least ' + minimum + ' sheets')
    const html = await frame.content()
    await paper.emulateMedia({ media: 'print' })
    await paper.setContent(/^<!doctype/i.test(html) ? html : '<!doctype html>' + html)
    await paper.evaluate(async () => {
      await Promise.all(Array.from(document.images, img => img.decode()))
      await document.fonts.ready
    })
    const expected = await frame.locator('.ppk-page').allInnerTexts()
    const bytes = await paper.pdf({ preferCSSPageSize: true, printBackground: true })
    const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 })
    try {
      const pdf = await task.promise
      assert.equal(pdf.numPages, count, label + ' PDF count differs from the preview')
      for (let i = 0; i < count; i++) {
        const sheet = await pdf.getPage(i + 1)
        const size = sheet.getViewport({ scale: 1 })
        const key = label + ' sheet ' + (i + 1) + '/' + count
        // The print pipeline rounds physical units to device pixels.
        assert.ok(Math.abs(size.width - width) < 1.5 && Math.abs(size.height - height) < 1.5,
          key + ' unexpected size ' + size.width + ' x ' + size.height + ' pt')
        const { items } = await sheet.getTextContent()
        const normalize = text => text.normalize('NFKC').replace(/\s+/g, '')
        const actual = normalize(items.map(item => item.str ?? '').join(''))
        assert.ok(actual.length, key + ' is blank')
        assert.equal(actual, normalize(expected[i]), key + ' differs from the preview')
      }
      console.log(label, count, 'pages verified')
    } finally {
      await task.destroy()
    }
    return expected.join(' ')
  }

  const initial = await verify('A4 portrait', 210 * 72 / 25.4, 297 * 72 / 25.4)
  assert.match(initial, /invoice/i)
  await update(() => demo.locator('#size').selectOption('A5'))
  await verify('A5 portrait', 148 * 72 / 25.4, 210 * 72 / 25.4)
  await update(() => demo.locator('#size').selectOption('Legal'))
  await verify('Legal portrait', 612, 1008)
  await update(() => demo.locator('#size').selectOption('Letter'))
  await verify('Letter portrait', 612, 792)
  await update(() => demo.locator('button[data-orientation=landscape]').click())
  await verify('Letter landscape', 792, 612)
  await update(() => demo.locator('#items').press('End'))
  assert.equal(await demo.locator('#items').inputValue(), '30')
  await verify('Letter landscape, 30 rows', 792, 612, 2)

  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}

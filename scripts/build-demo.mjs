import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
const data = (mime, value) => 'data:' + mime + ';base64,' + Buffer.from(value).toString('base64')
const moduleUrl = js => data('text/javascript', js)
const imports = {
  'print-preview-kit': moduleUrl(read('index.js')),
  'print-preview-kit/preview': moduleUrl(read('preview.js')
    .replace("'./index.js'", "'print-preview-kit'").replace("'./source.js'", "'source'")),
  source: moduleUrl(read('source.js')),
}
const styles = read('demo/styles.css')
  .replace('@manrope@', data('font/woff2', readFileSync('demo/fonts/manrope.woff2')))
  .replace('@plex@', data('font/woff2', readFileSync('demo/fonts/plex.woff2')))
const licenses = ['Manrope', 'Plex'].map(name => read('demo/fonts/LICENSE-' + name + '.txt')).join('\n')
const html = read('demo/template.html')
  .replace('@version@', JSON.parse(read('package.json')).version)
  .replace('/* styles */', () => styles + '\n/*\n' + licenses + '\n*/')
  .replace('/* paper */', () => read('demo/paper.css'))
  .replace('@imports@', () => JSON.stringify({ imports }))
  .replace('/* app */', () => read('demo/main.js'))
mkdirSync('playground', { recursive: true })
writeFileSync('playground/index.html', html)
console.log('Built offline playground (' + Buffer.byteLength(html) + ' bytes)')

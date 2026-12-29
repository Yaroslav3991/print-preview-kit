import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
const data = (mime, value) => 'data:' + mime + ';base64,' + Buffer.from(value).toString('base64')
const moduleUrl = js => data('text/javascript', js)
// Data URLs have no base for relative imports. Use the same packaged modules offline.
const modules = { index: 'print-preview-kit', preview: 'print-preview-kit/preview', source: 'source', sheets: 'sheets' }
const imports = {}
for (const [file, name] of Object.entries(modules)) {
  const js = read(file + '.js').replace(/from '\.\/(\w+)\.js'/g, (_, dep) => "from '" + modules[dep] + "'")
  imports[name] = moduleUrl(js)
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

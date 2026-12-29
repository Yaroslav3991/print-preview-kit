// Compile and run in a clean Node project with the installed tarball.
import { pageLayout, paginate, type PageLayout, type Pagination } from 'print-preview-kit'
import { mountPreview, type Preview, type PreviewOptions } from 'print-preview-kit/preview'
import pkg from 'print-preview-kit/package.json' with { type: 'json' }

const metadata: Record<string, unknown> = pkg
for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
  if (Object.keys(metadata[field] ?? {}).length) throw new Error(`Unexpected ${field}`)
}

const options: PreviewOptions = { size: 'A4', orientation: 'landscape', margin: 10, zoom: 'fit' }
const sheet: PageLayout = pageLayout(options)
if (sheet.contentWidth !== 277 || sheet.contentHeight !== 190) throw new Error('Incorrect printable area')

const result: Pagination = paginate([{ height: 90 }, { height: 100 }, { height: 191 }], sheet.contentHeight)
if (JSON.stringify(result.pages) !== '[[0,1],[2]]' || JSON.stringify(result.overflow) !== '[2]') {
  throw new Error('Incorrect pagination')
}

const mount: (target: HTMLElement, source: HTMLElement, options?: PreviewOptions) => Promise<Preview> = mountPreview
if (typeof mount !== 'function') throw new Error('Missing browser entry point')
console.log('Verified exports, types, dependencies and layout for', pkg.version)

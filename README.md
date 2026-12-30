<div align="center">

# print-preview-kit

**Preview HTML on paper, check page breaks and print from the browser.**

[![npm version](https://img.shields.io/npm/v/print-preview-kit?color=234be3)](https://www.npmjs.com/package/print-preview-kit)
[![CI](https://github.com/Yaroslav3991/print-preview-kit/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Yaroslav3991/print-preview-kit/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-35405c)](https://github.com/Yaroslav3991/print-preview-kit/blob/main/LICENSE)

[Open the playground](https://yaroslav3991.github.io/print-preview-kit/) · [npm](https://www.npmjs.com/package/print-preview-kit) · [Download the offline demo](https://raw.githubusercontent.com/Yaroslav3991/print-preview-kit/main/playground/index.html)

</div>

<a href="https://yaroslav3991.github.io/print-preview-kit/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Yaroslav3991/print-preview-kit/main/docs/playground-dark.png">
    <img src="https://raw.githubusercontent.com/Yaroslav3991/print-preview-kit/main/docs/playground.png" alt="Change paper size, orientation and margins in the live print preview" width="100%">
  </picture>
</a>

Keep an invoice total together, start an appendix on a new page or check how a report fits on Letter paper. Your app supplies the HTML and controls. The kit measures the blocks and lays out the pages.

- Zero runtime dependencies. ESM with TypeScript declarations.
- Browser preview and printing in `print-preview-kit/preview`.
- Pure page geometry and pagination in `print-preview-kit`, usable without a DOM.

## Quick start

```sh
npm install print-preview-kit
```

Give the preview a height. The source can stay hidden.

```html
<article id="report" hidden>
  <h1 data-keep-next>April report</h1>
  <p class="summary">We shipped 214 orders this month.</p>
  <h2 data-page-break>Appendix</h2>
  <p>Orders are counted by shipping date.</p>
</article>
<div id="preview" style="height: 70vh"></div>
<button id="print" type="button" disabled>Print</button>
```

Run this in a browser module after the elements exist. Use a bundler or an import map to resolve `print-preview-kit/preview`.

```js
import { mountPreview } from 'print-preview-kit/preview'

const target = document.getElementById('preview')
const source = document.getElementById('report')
const button = document.getElementById('print')
if (!target || !source || !(button instanceof HTMLButtonElement)) {
  throw new Error('Missing preview, report or print button')
}

const preview = await mountPreview(target, source, { size: 'A4', margin: 12 })
button.disabled = !preview.pageCount || preview.overflow.length > 0
button.onclick = () => preview.print()
```

The example creates two pages. Choose **Save as PDF** in the print dialog if your browser offers it. Check paper size, scaling and headers there. The browser and printer control the final output.

## Page settings and controls

| Option | Values |
| --- | --- |
| `size` | `'A4'` (default), `'A5'`, `'Letter'`, `'Legal'` |
| `orientation` | `'portrait'` (default) or `'landscape'` |
| `margin` | Uniform margin in millimetres, default `12`. Leave space for content. |
| `zoom` | `'fit'` for one sheet, `'width'` to fill the width or a positive scale such as `1` for 100% |
| `title` | Accessible frame title and suggested print title |

```js
await preview.update({ size: 'Letter', orientation: 'landscape' })
preview.setZoom('width')
console.log(preview.pageCount, preview.overflow, preview.scale)
button.disabled = !preview.pageCount || preview.overflow.length > 0
```

Call `await preview.update()` after changing the source or its styles. Resizing the preview recalculates page breaks from the captured content so media queries can adapt. Zoom only changes the view. Read `preview.scale` for the actual scale in any zoom mode (`1` means 100%).

Disable printing during an update. A newer update supersedes the previous one. If an image or linked stylesheet fails to load, or resources take longer than 10 seconds, the update rejects and the previous preview stays visible. Show the error and retry before printing. Call `preview.destroy()` to cancel pending work and remove the preview.

## What goes on a page

Each direct child element of the source is one indivisible block. Wrap text in paragraphs and related content in sections. Bare text directly inside the source raises a `TypeError`. Split a long table into smaller tables if it spans multiple sheets.

- `data-page-break` starts a new page before the block.
- `data-keep-next` keeps the block with its successor when they fit. A forced break takes priority.
- Children with `display: none` take no space. Give each visible direct child its own layout box. A direct child with `display: contents` cannot be measured and blocks printing.
- `preview.overflow` lists the zero-based indices of oversized or unmeasurable blocks in the original source. Printing is blocked for an empty or overflowing document. Resize or split oversized blocks, then call `update()`.

Use trusted HTML. The preview copies stylesheets and style elements from the document head, images, current form values and canvas content. File selections, shadow DOM, scripts and embedded frames are outside its scope. Keep layout rules consistent across screen and print. The preview uses screen measurements, so print-only size changes can affect the final result.

## Styling

Each sheet gets a copy of the source container with that page's children. Let the kit handle container layout. Style the document through classes on the blocks and theme the preview through its target.

The snapshot carries over `class`, `lang`, `dir`, `data-theme` and inline CSS variables from `html` and `body`. It also reads rules inserted into head `<style>` elements with `insertRule()`. Put document styles on the source or its children if they normally depend on a wrapper outside the source.

```css
.summary { font: 12pt/1.5 Georgia, serif }
#preview {
  --ppk-gap: 20px;
  --ppk-paper: #fff;
  --ppk-shadow: 0 3px 12px #17203520;
  --ppk-guide: #bac5d8;
}
```

The guide marks the margins. Call `update()` after changing these variables.

## Pagination without a browser

```js
import { pageLayout, paginate } from 'print-preview-kit'

const page = pageLayout({ size: 'A4', margin: 12 })
page.contentWidth  // 186 mm
page.contentHeight // 273 mm

const blocks = [{ height: 220 }, { height: 20, keepWithNext: true }, { height: 50 }]
paginate(blocks, page.contentHeight) // { pages: [[0], [1, 2]], overflow: [] }
```

Include spacing in each height and use the same units as the page capacity. Set `breakBefore: true` for a forced break. Long chains of linked blocks split into the largest groups that fit, in order. Each oversized block gets its own page and an entry in `overflow`.

## Development

From a repository clone, run `node --test` and `npm run build:demo`. Open [playground/index.html](https://github.com/Yaroslav3991/print-preview-kit/blob/main/playground/index.html) locally.

[CI](https://github.com/Yaroslav3991/print-preview-kit/actions/workflows/ci.yml) installs the packed tarball in temporary projects. It checks strict TypeScript usage and exercises the preview and demo in Chromium, Firefox and WebKit. Chromium also prints a copy of the preview frame to PDF. The tests compare page counts, physical dimensions and per-page text. Playwright and PDF.js are only installed in the test project.

## License

[MIT](https://github.com/Yaroslav3991/print-preview-kit/blob/main/LICENSE). The standalone demo embeds [Manrope](https://github.com/Yaroslav3991/print-preview-kit/blob/main/demo/fonts/LICENSE-Manrope.txt) and [IBM Plex Mono](https://github.com/Yaroslav3991/print-preview-kit/blob/main/demo/fonts/LICENSE-Plex.txt) under the SIL Open Font License.

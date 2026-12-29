import assert from 'node:assert/strict'
import test from 'node:test'
import { pageLayout, paginate } from '../index.js'

test('page sizes and printable dimensions are in millimetres', () => {
  assert.deepEqual(pageLayout(), {
    width: 210, height: 297, margin: 12, contentWidth: 186, contentHeight: 273,
  })
  for (const [size, w, h] of [
    ['A4', 210, 297], ['A5', 148, 210], ['Letter', 215.9, 279.4], ['Legal', 215.9, 355.6],
  ]) {
    const options = Object.freeze({ size, margin: 0, zoom: 'fit' })
    assert.deepEqual(pageLayout(options), {
      width: w, height: h, margin: 0, contentWidth: w, contentHeight: h,
    })
    const landscape = pageLayout({ ...options, orientation: 'landscape', margin: 3.5 })
    assert.deepEqual(landscape, {
      width: h, height: w, margin: 3.5, contentWidth: h - 7, contentHeight: w - 7,
    })
  }
})

test('invalid formats or margins cannot produce unusable pages', () => {
  for (const size of ['a4', 'constructor', '__proto__', ['A4'], 0, null]) {
    assert.throws(() => pageLayout({ size }), /size/)
  }
  assert.throws(() => pageLayout({ orientation: 'vertical' }), /orientation/)
  for (const margin of [NaN, Infinity, -1, 74, 100, null, '1']) {
    assert.throws(() => pageLayout({ size: 'A5', orientation: 'landscape', margin }), /margin/)
  }
  assert.equal(pageLayout({ size: 'A5', margin: 73.5 }).contentWidth, 1)
})

test('exact fits, leading breaks and oversized blocks never create blank pages', () => {
  assert.deepEqual(paginate([], 10), { pages: [], overflow: [] })
  const blocks = [
    { height: 6, breakBefore: true }, { height: 4 }, { height: 0 },
    { height: 12, keepWithNext: true }, { height: 0 }, { height: 11 }, { height: 10 },
  ]
  assert.deepEqual(paginate(blocks, 10), {
    pages: [[0, 1, 2], [3], [4], [5], [6]], overflow: [3, 5],
  })
})

test('move connected groups as a unit, respecting forced breaks and splitting overlong chains', () => {
  const first = { height: 4 }
  const linked = { height: 3, keepWithNext: true }
  assert.deepEqual(paginate([first, linked, linked, first], 10).pages, [[0], [1, 2, 3]])
  assert.deepEqual(paginate([linked, { height: 2, breakBefore: true }], 10).pages, [[0], [1]])
  assert.deepEqual(paginate([linked, linked, linked, linked], 8).pages, [[0, 1], [2, 3]])
})

test('reject invalid measurements and non-boolean flags', () => {
  for (const capacity of [0, -1, NaN, Infinity, '10']) {
    assert.throws(() => paginate([], capacity), /capacity/)
  }
  for (const height of [-1, NaN, Infinity, null, '1']) {
    assert.throws(() => paginate([{ height }], 10), /height/)
  }
  for (const flag of ['breakBefore', 'keepWithNext']) {
    assert.throws(() => paginate([{ height: 1, [flag]: 'false' }], 10), /boolean/)
  }
  assert.throws(() => paginate([null], 10), TypeError)
  assert.throws(() => paginate({}, 10), TypeError)
})

test('every block appears once in order and only isolated oversized blocks exceed capacity', () => {
  const blocks = Object.freeze(Array.from({ length: 100 }, (_, i) => Object.freeze({
    height: i % 11, breakBefore: i % 13 === 0, keepWithNext: i % 3 !== 0,
  })))
  for (const capacity of [1, 5, 10, 23, 1000]) {
    const { pages, overflow } = paginate(blocks, capacity)
    const indices = [...blocks.keys()]
    assert.deepEqual(pages.flat(), indices)
    assert.deepEqual(overflow, indices.filter(i => blocks[i].height > capacity))
    for (const page of pages) {
      assert.ok(page.length)
      assert.ok(page.slice(1).every(i => !blocks[i].breakBefore))
      const total = page.reduce((sum, i) => sum + blocks[i].height, 0)
      assert.ok(total <= capacity || page.length === 1)
    }
  }
})

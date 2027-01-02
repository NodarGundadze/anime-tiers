import { it, expect } from 'vitest'
import { defaults, newBoard } from '../ranking/model'
import { defaultColumns, layout, maxColumns, type Options } from './png'

const options: Options = {
  mode: 'single',
  columns: defaultColumns(defaults),
  width: 2560,
  titles: true,
  empty: false,
  heading: true,
  username: false,
}

it('keeps a large board in one image with no repeated headers or tier breaks', () => {
  const board = newBoard(1, [])
  const ids = Array.from({ length: 600 }, (_, i) => i + 1)
  board.tiers[1].ids = ids.slice(0, 387)
  board.tiers[5].ids = ids.slice(387)
  const single = layout(board, defaults, options)
  expect(single.pages).toHaveLength(1)
  expect(single.pixelWidth).toEqual(options.width)
  expect(single.pages[0].rows.map((r) => r.ids)).toEqual([ids.slice(0, 387), ids.slice(387)])
  const parts = layout(board, defaults, { ...options, mode: 'parts' })
  expect(parts.pages.length).toBeGreaterThan(1)
  expect(parts.pages.flatMap((p) => p.rows.flatMap((r) => r.ids))).toEqual(ids)
  expect(layout(board, defaults, { ...options, empty: true }).pages[0].rows).toHaveLength(6)
})

it('fits the requested columns within the image and scales only exceptionally tall layouts', () => {
  const board = newBoard(1, [])
  board.tiers[0].ids = Array.from({ length: 11000 }, (_, i) => i + 1)
  const prefs = { ...defaults, gap: 24, label: 210, poster: 140 }
  for (const columns of [1, 3, 10, 20, maxColumns]) {
    const result = layout(board, prefs, { ...options, columns })
    expect(result.pages).toHaveLength(1)
    expect(result.columns).toBe(columns)
    expect(result.poster).toBeGreaterThan(0)
    expect(result.label + 72 + result.poster * columns + result.gap * (columns - 1)).toBeCloseTo(result.width)
    expect(Math.ceil(result.pages[0].height * result.scale)).toBeLessThan(32768)
    expect(result.pages[0].rows[0].ids).toEqual(board.tiers[0].ids)
    if (columns === 10) expect(result.pixelWidth).toBeLessThan(options.width)
    if (columns === maxColumns) expect(result.pixelWidth).toBe(options.width)
  }
  expect(layout(board, prefs, { ...options, columns: 0 }).columns).toBe(1)
  expect(layout(board, prefs, { ...options, columns: 999 }).columns).toBe(maxColumns)
})

it('handles a single wide column even when one line exceeds the usual part size', () => {
  const board = newBoard(1, [])
  expect(layout(board, defaults, options).pages).toHaveLength(0)
  board.tiers[0].ids = [1, 2, 3]
  const result = layout(board, defaults, { ...options, width: 3840, mode: 'parts', columns: 1 })
  expect(result.pages.map((page) => page.rows[0].start)).toEqual([0, 1, 2])
  expect(result.pages.map((page) => page.rows[0].ids)).toEqual([[1], [2], [3]])
})

it('paginates the complete ranking without splitting a line or dropping positions', () => {
  const board = newBoard(1, [])
  const ids = Array.from({ length: 11000 }, (_, i) => i + 1)
  board.tiers[1].ids = ids.slice(0, 10)
  board.tiers[4].ids = ids.slice(10)
  for (const width of [1920, 2560, 3840]) {
    const { pages, scale, columns } = layout(
      board,
      { ...defaults, poster: 140, gap: 24, label: 210, height: 320 },
      { mode: 'parts', columns: 6, titles: true, empty: false, heading: true, username: true, width },
    )
    expect(pages.length).toBeGreaterThan(1)
    expect(pages.flatMap((page) => page.rows.flatMap((row) => row.ids))).toEqual(ids)
    for (const page of pages) {
      expect(width * Math.ceil(page.height * scale)).toBeLessThanOrEqual(15000000)
      for (const row of page.rows) {
        expect(row.ids.length).toBeGreaterThan(0)
        expect(row.start % columns).toBe(0)
        expect(row.ids[0]).toBe(row.tier.ids[row.start])
      }
    }
  }
})

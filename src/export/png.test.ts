import { it, expect } from 'vitest'
import { defaults, newBoard } from '../ranking/model'
import { layout } from './png'

it('paginates the complete ranking without splitting a line or dropping positions', () => {
  const board = newBoard(1, [])
  const ids = Array.from({ length: 11000 }, (_, i) => i + 1)
  board.tiers[1].ids = ids.slice(0, 10)
  board.tiers[4].ids = ids.slice(10)
  for (const width of [1920, 2560, 3840]) {
    const { pages, scale, columns } = layout(
      board,
      { ...defaults, poster: 140, gap: 24, label: 210, height: 320 },
      { titles: true, empty: false, heading: true, username: true, width },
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

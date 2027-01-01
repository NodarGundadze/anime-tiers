import { describe, expect, it } from 'vitest'
import { mergeRefresh, newBoard, place, positionIndex, queueFor, reorder, type Collection } from './model'
import { formatScore } from '../anilist/client'

const lists = [
  { name: 'Watching', key: 'CURRENT', ids: [1, 2, 3], custom: false },
  { name: 'Custom', key: 'custom:C', ids: [1, 3, 4], custom: true },
]
const empty = newBoard(
  5,
  lists.map((l) => l.key),
)
const row = { key: 'S' }
const full = Array.from({ length: 10 }, (_, i) => i + 1).reduce((b, id) => place(b, id, row), empty)

describe('ordered tiers', () => {
  it('moves item 5 to 1, retaining the order of all neighbors', () => {
    const next = place(full, 5, { ...row, index: positionIndex('1', 10)! })
    expect(next.tiers[0].ids).toEqual([5, 1, 2, 3, 4, 6, 7, 8, 9, 10])
    expect(full.tiers[0].ids[0]).toBe(1)
  })
  it('moves item 5 to the last position for 15 in a ten-title tier', () => {
    expect(place(full, 5, { ...row, index: positionIndex('15', 10)! }).tiers[0].ids).toEqual([
      1, 2, 3, 4, 6, 7, 8, 9, 10, 5,
    ])
    expect(positionIndex('-90', 3)).toBe(0)
    expect(positionIndex('0', 3)).toBe(0)
    for (const value of ['', '  ', 'hello', '2.5', '1e5']) expect(positionIndex(value, 5)).toBeNull()
  })
  it('supports non-destructive cancellation and movement', () => {
    expect(place(full, 2, { key: 'bad' })).toBe(full)
    expect(place(full, 2, { key: 'S', index: 1 })).toBe(full)
    const moved = place(full, 1, { key: 'F' })
    expect(moved.tiers[0].ids).not.toContain(1)
    expect(reorder(moved, 'F', 0).tiers[0].ids).toEqual([1])
    expect(place(moved, 1, 'collection').tiers[5].ids).toHaveLength(0)
  })
  it('deduplicates memberships and preserves skipped titles across filters', () => {
    const board = place(place(empty, 2, row), 1, 'skip')
    expect(queueFor(lists, board)).toEqual({ ranked: 1, unranked: [3, 4], skipped: [1], total: 4 })
    expect(queueFor(lists, { ...board, included: ['custom:C'] }).ranked).toBe(1)
    expect(queueFor(lists, place(board, 1, row)).skipped).toEqual([])
  })
  it('keeps unavailable ranked items and refuses cross-profile refreshes', () => {
    const old = { userId: 5, anime: { 1: { id: 1, title: 'Old' } } } as unknown as Collection
    const fresh = { ...old, anime: {} }
    expect(mergeRefresh(old, fresh, place(empty, 1, row)).anime[1].unavailable).toBe(true)
    expect(() => mergeRefresh(old, { ...fresh, userId: 6 }, empty)).toThrow()
  })
  it('uses the AniList scoring format and omits missing scores', () => {
    expect(formatScore(8.7, 'POINT_10_DECIMAL')).toBe('8.7/10')
    expect(formatScore(87, 'POINT_100')).toBe('87/100')
    expect(formatScore(0, 'POINT_5')).toBe('')
    expect(formatScore(3, 'POINT_3')).toBe('Liked')
  })
})

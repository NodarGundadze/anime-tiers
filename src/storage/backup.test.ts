import { expect, it } from 'vitest'
import { newBoard, place, type Collection } from '../ranking/model'
import { backup, restoreBackup, uniqueName } from './backup'

const profile: Collection = {
  userId: 7,
  name: 'test',
  avatar: '',
  lists: [],
  fetchedAt: 1,
  count: 1,
  capped: false,
  anime: {
    3: {
      id: 3,
      title: 'Name',
      english: '',
      cover: '',
      description: '',
      score: '',
      episodes: null,
      year: null,
    },
  },
}
const board = place(place(newBoard(7, ['CURRENT']), 3, { key: 'S' }), 4, 'skip')
const text = backup(board, profile)

it('restores a separate list and retains titles missing from a newer collection', () => {
  const copy = restoreBackup(text, { ...profile, anime: {} })
  expect(copy.board.id).not.toBe(board.id)
  expect(copy.board.tiers[0]).toMatchObject({ name: 'S', ids: [3] })
  expect(copy.board.skipped).toEqual([4])
  expect(copy.collection.anime[3]).toMatchObject({ title: 'Name', unavailable: true })
  expect(uniqueName(board.name, [board])).toBe('My tier list (2)')
})
it('rejects malformed, duplicate or mismatched backups', () => {
  for (const value of [
    { version: 2 },
    { userId: 9 },
    { skipped: [3] },
    { tiers: [] },
    { tiers: [{ ...board.tiers[0], color: 'red' }] },
  ]) {
    expect(() => restoreBackup(JSON.stringify({ ...JSON.parse(text), ...value }), profile)).toThrow()
  }
})

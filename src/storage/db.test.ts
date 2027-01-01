import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { defaults, newBoard, type Collection } from '../ranking/model'
import { persist, restore, StaleBoard } from './db'

it('saves a revision atomically and rejects a stale overwrite from another tab', async () => {
  const profile: Collection = {
    userId: 1,
    name: 'test',
    anime: {},
    count: 0,
    lists: [],
    avatar: '',
    fetchedAt: 1,
    capped: false,
  }
  const first = { ...newBoard(1, ['CURRENT']), revision: 1 }
  await persist(first, defaults, profile)
  await expect(persist(first, defaults, { ...profile, name: 'stale' })).rejects.toThrow(StaleBoard)
  await persist({ ...first, revision: 2 }, { ...defaults, width: 45 })
  const saved = await restore()
  expect(saved?.board.revision).toBe(2)
  expect(saved?.prefs.width).toBe(45)
  expect(saved?.collection.name).toBe('test')
})

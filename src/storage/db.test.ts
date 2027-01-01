import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { defaults, newBoard, type Collection } from '../ranking/model'
import { db, persist, restore, StaleBoard } from './db'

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
it('opens an existing Phase 1 save and keeps the original list when switching', async () => {
  const legacy = {
    userId: 2,
    revision: 14,
    included: ['CURRENT'],
    skipped: [4],
    tiers: [{ key: 'S', name: 'Best', color: '#ff9999', ids: [7] }],
  }
  await db.boards.put(legacy)
  await db.profiles.put({
    userId: 2,
    name: 'demo',
    anime: {},
    count: 0,
    lists: [],
    avatar: '',
    fetchedAt: 1,
    capped: false,
  })
  await db.settings.put(
    { active: 2, prefs: { width: 42, numbers: false, scores: true } as typeof defaults },
    'workspace',
  )
  const session = (await restore())!
  expect(session.board).toMatchObject({ ...legacy, name: 'My tier list' })
  expect(session.prefs).toMatchObject({ width: 42, numbers: false, language: 'romaji' })
  const next = { ...newBoard(2, ['CURRENT']), revision: 15, name: 'Alternate' }
  await persist(next, session.prefs, undefined, [session.board])
  expect((await restore())?.others).toEqual([session.board])
})

import Dexie, { type Table } from 'dexie'
import { defaults, type Board, type Collection, type Preferences } from '../ranking/model'

// One revision guards the active list and all its siblings in a single atomic write.
// Phase 1 records use the same key and have no name, list ID or siblings.
type SavedBoard = Omit<Board, 'id' | 'name'> &
  Partial<Pick<Board, 'id' | 'name'>> & { others?: Board[]; prefs?: Preferences }

class RankingDB extends Dexie {
  profiles!: Table<Collection, number>
  boards!: Table<SavedBoard, number>
  settings!: Table<{ active: number; prefs: Preferences }, string>
  constructor() {
    super('anime-tiers')
    this.version(1).stores({ profiles: 'userId, name', boards: 'userId', settings: '' })
  }
}
export const db = new RankingDB()

export async function library(userId: number) {
  const saved = await db.boards.get(userId)
  if (!saved) return
  const { others = [], id = 'original', name = 'My tier list', prefs, ...rest } = saved
  return { board: { ...rest, id, name }, others, prefs }
}

export async function restore() {
  const last = await db.settings.get('workspace')
  if (!last) return
  const [collection, lists] = await Promise.all([db.profiles.get(last.active), library(last.active)])
  if (collection && lists) return { collection, ...lists, prefs: { ...defaults, ...last.prefs } }
}

export class StaleBoard extends Error {}

export async function persist(
  board: Board,
  prefs: Preferences,
  collection?: Collection,
  others: Board[] = [],
) {
  await db.transaction('rw', db.boards, db.settings, db.profiles, async () => {
    const saved = await db.boards.get(board.userId)
    if ((saved?.revision ?? 0) !== board.revision - 1) throw new StaleBoard()
    if (collection) await db.profiles.put(collection)
    await db.boards.put({ ...board, others, prefs })
    await db.settings.put({ active: board.userId, prefs }, 'workspace')
  })
}

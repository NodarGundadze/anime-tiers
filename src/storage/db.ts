import Dexie, { type Table } from 'dexie'
import { defaults, type Board, type Collection, type Preferences } from '../ranking/model'

class RankingDB extends Dexie {
  profiles!: Table<Collection, number>
  boards!: Table<Board, number>
  settings!: Table<{ active: number; prefs: Preferences }, string>
  constructor() {
    super('anime-tiers')
    this.version(1).stores({ profiles: 'userId, name', boards: 'userId', settings: '' })
  }
}
export const db = new RankingDB()

export async function restore() {
  const last = await db.settings.get('workspace')
  if (!last) return
  const [collection, board] = await Promise.all([db.profiles.get(last.active), db.boards.get(last.active)])
  if (collection && board) return { collection, board, prefs: { ...defaults, ...last.prefs } }
}

export class StaleBoard extends Error {}

export async function persist(board: Board, prefs: Preferences, collection?: Collection) {
  await db.transaction('rw', db.boards, db.settings, db.profiles, async () => {
    const saved = await db.boards.get(board.userId)
    if ((saved?.revision ?? 0) !== board.revision - 1) throw new StaleBoard()
    if (collection) await db.profiles.put(collection)
    await db.boards.put(board)
    await db.settings.put({ active: board.userId, prefs }, 'workspace')
  })
}

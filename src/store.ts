import { create } from 'zustand'
import {
  defaults,
  mergeRefresh,
  newBoard,
  type Board,
  type Collection,
  type Preferences,
} from './ranking/model'
import { db, persist, restore, StaleBoard } from './storage/db'

type State = {
  ready: boolean
  collection?: Collection
  board?: Board
  prefs: Preferences
  saving: 'saved' | 'saving' | 'failed' | 'conflict'
  notice: string
}
export const useApp = create<State>(() => ({
  ready: false,
  prefs: defaults,
  saving: 'saved',
  notice: '',
}))
const { getState: current, setState: set } = useApp

export async function boot() {
  try {
    const session = await restore()
    set({ ...session, ready: true })
  } catch {
    set({
      ready: true,
      saving: 'failed',
      notice: 'Could not open local storage. Check your browser settings.',
    })
  }
}

export function notify(notice: string) {
  set({ notice })
}

// Serialize writes so a slow import cannot overtake a later ranking operation.
let pending = Promise.resolve()
let dirty: Collection | undefined
let revision = 0
let lastSavedId: number | undefined
function commit(board: Board, prefs = current().prefs, collection?: Collection) {
  if (current().saving === 'conflict') return
  if (collection) dirty = collection
  const profile = dirty
  set({ board, prefs, collection: collection ?? current().collection, saving: 'saving' })
  const write = pending.then(async () => {
    if (current().saving === 'conflict') return
    const next = (lastSavedId === board.userId ? revision : board.revision) + 1
    try {
      await persist({ ...board, revision: next }, prefs, profile)
      if (profile === dirty) dirty = undefined
      lastSavedId = board.userId
      revision = next
      if (pending === write) set({ saving: 'saved' })
    } catch (error) {
      if (error instanceof StaleBoard) set({ saving: 'conflict' })
      else if (pending === write) set({ saving: 'failed' })
    }
  })
  pending = write
}

export function changeBoard(update: (board: Board) => Board) {
  const { board } = current()
  if (!board) return
  const next = update(board)
  if (next !== board) commit(next)
}
export function preferences(partial: Partial<Preferences>) {
  const { board, prefs } = current()
  if (board) commit(board, { ...prefs, ...partial })
}
export async function openBoard(collection: Collection, included: string[]) {
  await pending
  const { board, prefs } = current()
  const saved =
    board?.userId === collection.userId
      ? board
      : await db.boards.get(collection.userId).catch(() => undefined)
  const before = saved && (await db.profiles.get(collection.userId).catch(() => undefined))
  commit(
    saved ? { ...saved, included } : newBoard(collection.userId, included),
    prefs,
    before && saved ? mergeRefresh(before, collection, saved) : collection,
  )
}

export function refreshBoard(fresh: Collection) {
  const { board, prefs, collection } = current()
  if (!board || !collection || board.userId !== fresh.userId) return
  commit(board, prefs, mergeRefresh(collection, fresh, board))
}

addEventListener('beforeunload', (event) => {
  if (current().saving !== 'saved' && current().board) event.preventDefault()
})

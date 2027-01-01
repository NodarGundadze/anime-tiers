import { create } from 'zustand'
import {
  defaults,
  mergeRefresh,
  newBoard,
  type Board,
  type Collection,
  type Preferences,
} from './ranking/model'
import { db, library, persist, restore, StaleBoard } from './storage/db'

type State = {
  ready: boolean
  collection?: Collection
  board?: Board
  others: Board[]
  past: Board[]
  future: Board[]
  prefs: Preferences
  saving: 'saved' | 'saving' | 'failed' | 'conflict'
  notice: string
}
export const useApp = create<State>(() => ({
  ready: false,
  others: [],
  past: [],
  future: [],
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
function commit(board: Board, prefs = current().prefs, collection?: Collection, others = current().others) {
  if (current().saving === 'conflict') return
  if (collection) dirty = collection
  const profile = dirty
  set({ board, others, prefs, collection: collection ?? current().collection, saving: 'saving' })
  const write = pending.then(async () => {
    if (current().saving === 'conflict') return
    const next = (lastSavedId === board.userId ? revision : board.revision) + 1
    try {
      await persist({ ...board, revision: next }, prefs, profile, others)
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

const resetHistory = { past: [], future: [] }
export function changeBoard(update: (board: Board) => Board) {
  const { board, past, saving } = current()
  if (!board || saving === 'conflict') return
  const next = update(board)
  if (next === board) return
  set({ past: [...past.slice(-99), board], future: [] })
  commit(next)
}

export function travel(direction: 'past' | 'future') {
  const state = current()
  if (!state.board || state.saving === 'conflict') return
  const stack = state[direction]
  const next = stack.at(-1)
  if (!next) return
  const opposite = direction === 'past' ? 'future' : 'past'
  set({ [direction]: stack.slice(0, -1), [opposite]: [...state[opposite], state.board] })
  commit(next)
}

export function activate(next: Board, removeCurrent = false, collection?: Collection) {
  const { board, others, prefs, saving } = current()
  if (!board || board.userId !== next.userId || saving === 'conflict') return
  const rest = others.filter((b) => b.id !== next.id)
  if (!removeCurrent && board.id !== next.id) rest.unshift(board)
  set(resetHistory)
  commit({ ...next, revision: board.revision }, prefs, collection, rest)
}

export function preferences(partial: Partial<Preferences>) {
  const { board, prefs } = current()
  if (board) commit(board, { ...prefs, ...partial })
}
export async function openBoard(collection: Collection, included: string[]) {
  await pending
  const { board, prefs, others } = current()
  const saved =
    board?.userId === collection.userId
      ? { board, others }
      : await library(collection.userId).catch(() => undefined)
  const before = saved && (await db.profiles.get(collection.userId).catch(() => undefined))
  set(resetHistory)
  commit(
    saved ? { ...saved.board, included } : newBoard(collection.userId, included),
    prefs,
    before && saved ? mergeRefresh(before, collection, saved.board, saved.others) : collection,
    saved?.others ?? [],
  )
}

export function refreshBoard(fresh: Collection) {
  const { board, prefs, collection } = current()
  if (!board || !collection || board.userId !== fresh.userId) return
  const merged = mergeRefresh(collection, fresh, board, current().others)
  set(resetHistory)
  commit(board, prefs, merged)
}

addEventListener('beforeunload', (event) => {
  if (current().saving !== 'saved' && current().board) event.preventDefault()
})

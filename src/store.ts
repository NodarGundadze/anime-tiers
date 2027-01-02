import { catalog, ensureItems } from './anilist/catalog'
import type { unpack } from './cloud/schema'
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
  active?: Collection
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
    set({ ...session, active: session ? catalog(session.collection, session.board) : undefined, ready: true })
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
  const root = collection ?? current().collection!
  set({ board, others, prefs, collection: root, active: catalog(root, board), saving: 'saving' })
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
    saved
      ? {
          ...saved.board,
          included: saved.board.kind && saved.board.kind !== 'anime' ? saved.board.included : included,
        }
      : newBoard(collection.userId, included),
    prefs,
    before && saved ? mergeRefresh(before, collection, saved.board, saved.others) : collection,
    saved?.others ?? [],
  )
}

export function refreshBoard(fresh: Collection) {
  const { board, prefs, collection } = current()
  if (!board || !collection || board.userId !== fresh.userId) return
  const merged =
    fresh.kind === 'manga'
      ? {
          ...collection,
          manga: mergeRefresh(
            collection.manga ?? fresh,
            { ...fresh, anime: { ...collection.manga?.anime, ...fresh.anime } },
            board,
            current().others,
          ),
        }
      : mergeRefresh(collection, fresh, board, current().others)
  set(resetHistory)
  commit(board, prefs, merged)
}

export function installLibrary(data: ReturnType<typeof unpack>) {
  const { collection, board, saving } = current()
  if (!collection || !board || saving !== 'saved' || data.board.userId !== collection.userId)
    throw Error('Wait for local saving to finish.')
  set(resetHistory)
  commit(
    { ...data.board, revision: board.revision },
    data.prefs,
    ensureItems(collection, [data.board, ...data.others]),
    data.others,
  )
}

export function addSource(source: import('./ranking/model').List, items: import('./ranking/model').Anime[]) {
  const { collection, board, past, saving } = current()
  if (
    !collection ||
    !board ||
    (board.kind !== 'character' && board.kind !== 'manga') ||
    saving === 'conflict'
  )
    return
  const root = withItems(collection, items)
  const sources = [...(board.sources ?? [])]
  const index = sources.findIndex((s) => s.key === source.key)
  if (index < 0) sources.push(source)
  else sources[index] = { ...source, ids: [...new Set([...sources[index].ids, ...source.ids])] }
  set({ past: [...past.slice(-99), board], future: [] })
  commit(
    { ...board, sources, included: [...new Set([...board.included, source.key])] },
    current().prefs,
    root,
  )
}

function withItems(collection: Collection, items: import('./ranking/model').Anime[]) {
  const manga = collection.manga
  if (items[0]?.kind === 'manga' && manga) {
    const anime = { ...manga.anime }
    for (const a of items) if (!anime[a.id] || anime[a.id].unavailable) anime[a.id] = a
    return { ...collection, manga: { ...manga, anime } }
  }
  const characters = { ...collection.characters }
  for (const item of items) characters[item.id] = item
  return { ...collection, characters }
}
export function restoreItems(userId: number, items: import('./ranking/model').Anime[]) {
  const { collection, board, prefs } = current()
  if (!collection || !board || board.userId !== userId) return
  if (items.length) commit(board, prefs, withItems(collection, items))
}

addEventListener('beforeunload', (event) => {
  if (current().saving !== 'saved' && current().board) event.preventDefault()
})

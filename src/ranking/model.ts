export type Anime = {
  id: number
  title: string
  english: string
  cover: string
  description: string
  year: number | null
  episodes: number | null
  score: string
  unavailable?: boolean
}
export type List = { key: string; name: string; ids: number[]; custom: boolean }
export type Collection = {
  userId: number
  name: string
  avatar: string
  fetchedAt: number
  lists: List[]
  anime: Record<number, Anime>
  count: number
  capped: boolean
}
export type Tier = { key: string; name: string; color: string; ids: number[] }
export type Board = {
  userId: number
  tiers: Tier[]
  included: string[]
  skipped: number[]
  revision: number
}
export type Preferences = { width: number; numbers: boolean; scores: boolean }
export const defaults: Preferences = { width: 33, numbers: true, scores: true }

export const colors = ['#ff7d88', '#ffad6f', '#ffda72', '#84dfac', '#83c1ff', '#b596fa']

export function newBoard(userId: number, included: string[]): Board {
  return {
    userId,
    included,
    skipped: [],
    revision: 0,
    tiers: Array.from('SABCDF', (name, i) => ({ key: name, name, color: colors[i], ids: [] })),
  }
}

export function selectedIds(lists: List[], keys: string[]) {
  const chosen = new Set(keys)
  return new Set(lists.flatMap((l) => (chosen.has(l.key) ? l.ids : [])))
}

export function queueFor(lists: List[], board: Board) {
  const selected = selectedIds(lists, board.included)
  const ranked = new Set(board.tiers.flatMap((t) => t.ids))
  const later = new Set(board.skipped)
  const unranked = [...selected].filter((id) => !ranked.has(id) && !later.has(id))
  const skipped = board.skipped.filter((id) => selected.has(id))
  return { unranked, skipped, ranked: ranked.size, total: ranked.size + unranked.length + skipped.length }
}

export function positionIndex(value: string, length: number) {
  const cleaned = value.trim()
  if (!/^[+-]?\d+$/.test(cleaned)) return null
  return Math.max(0, Math.min(length - 1, Number(cleaned) - 1))
}

export type Destination = { key: string; index?: number } | 'collection' | 'skip'

// The destination index is always relative to the row after removing the source item.
export function place(board: Board, id: number, to: Destination): Board {
  if (typeof to === 'object' && !board.tiers.some((t) => t.key === to.key)) return board
  const tiers = board.tiers.map((t) => {
    const source = t.ids.indexOf(id)
    const target = typeof to === 'object' && to.key === t.key
    if (!target && source === -1) return t
    const ids = t.ids.slice()
    if (source !== -1) ids.splice(source, 1)
    if (target) {
      const index = Math.max(0, Math.min(ids.length, to.index ?? ids.length))
      if (source === index) return t
      ids.splice(index, 0, id)
    }
    return { ...t, ids }
  })
  const skipped = board.skipped.filter((i) => i !== id)
  if (to === 'skip') skipped.push(id)
  if (tiers.every((t, i) => board.tiers[i] === t) && skipped.length === board.skipped.length) return board
  return { ...board, tiers, skipped }
}

export function reorder(board: Board, key: string, index: number): Board {
  const from = board.tiers.findIndex((t) => t.key === key)
  if (from < 0 || from === index || index < 0 || index >= board.tiers.length) return board
  const tiers = board.tiers.slice()
  tiers.splice(index, 0, tiers.splice(from, 1)[0])
  return { ...board, tiers }
}

export function mergeRefresh(previous: Collection, current: Collection, board: Board) {
  if (previous.userId !== current.userId || current.userId !== board.userId)
    throw new Error('This profile changed. Your saved collection was kept.')
  const anime = { ...current.anime }
  for (const id of board.tiers.flatMap((t) => t.ids)) {
    if (!anime[id] && previous.anime[id]) anime[id] = { ...previous.anime[id], unavailable: true }
  }
  return { ...current, anime }
}

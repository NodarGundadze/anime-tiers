export const mediaNames = { anime: 'Anime', manga: 'Manga', character: 'Characters' }
export type Kind = keyof typeof mediaNames
export type Anime = {
  kind?: Kind
  role?: string
  appearances?: string[]
  id: number
  title: string
  native?: string
  popularity?: number
  date?: number
  rating?: number
  trailer?: { site: string; id: string }
  artwork?: string
  english: string
  cover: string
  description: string
  genres?: string[]
  year: number | null
  episodes: number | null
  score: string
  progress?: string
  chartRank?: number
  unavailable?: boolean
}
export type List = { key: string; name: string; ids: number[]; custom: boolean }
export type Chart = {
  type: 'top'
  kind: Kind
  order: 'SCORE_DESC' | 'POPULARITY_DESC' | 'FAVOURITES_DESC'
  limit: number
  genre?: string
  format?: string
  from?: number
  to?: number
}
export type MalEntry = { malId: number; title: string; status: string; score: number; progress: string }
export type LocalSource = Chart | { type: 'mal'; unmatched: MalEntry[] }
export type Collection = {
  source?: LocalSource
  manga?: Collection
  characters?: Record<number, Anime>
  kind?: Kind
  userId: number
  name: string
  avatar: string
  fetchedAt: number
  lists: List[]
  anime: Record<number, Anime>
  count: number
  capped: boolean
}
export type Tier = { height?: number; key: string; name: string; color: string; ids: number[] }
export type Board = {
  kind?: Kind
  sources?: List[]
  id: string
  name: string
  userId: number
  tiers: Tier[]
  included: string[]
  skipped: number[]
  revision: number
}
export const sortOptions = [
  ['original', 'List order'],
  ['title', 'Title'],
  ['rating', 'Personal score'],
  ['popularity', 'Popularity'],
  ['date', 'Release date'],
] as const
export type Sort = (typeof sortOptions)[number][0]
export function orderOptions(profile: Collection): readonly (readonly [Sort, string])[] {
  if (profile.kind === 'character') return sortOptions.filter(([key]) => key !== 'rating' && key !== 'date')
  if (profile.source?.type === 'top')
    return sortOptions.map(([key, name]) => [key, key === 'rating' ? 'Average score' : name] as const)
  return sortOptions
}
export type Language = 'romaji' | 'english' | 'native'
export const defaults = {
  width: 33,
  numbers: true,
  scores: true,
  swapped: false,
  collapsed: false,
  compact: false,
  light: false,
  poster: 0,
  height: 0,
  label: 0,
  gap: 7,
  titles: false,
  background: '',
  language: 'romaji' as Language,
  alternate: true,
  synopsis: true,
  year: true,
  episodes: true,
  sort: 'original' as Sort,
  reverse: false,
}
export type Preferences = typeof defaults

export function titleOf(anime: Anime, language: Language) {
  return (language === 'english' ? anime.english : language === 'native' ? anime.native : '') || anime.title
}

export const colors = ['#ff7d88', '#ffad6f', '#ffda72', '#84dfac', '#83c1ff', '#b596fa']

export function newBoard(userId: number, included: string[]): Board {
  return {
    id: crypto.randomUUID(),
    name: 'My tier list',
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

export function mergeRefresh(previous: Collection, current: Collection, board: Board, others: Board[] = []) {
  if (previous.userId !== current.userId || current.userId !== board.userId)
    throw new Error('This profile changed. Your saved collection was kept.')
  const anime = { ...current.anime }
  for (const id of [board, ...others]
    .filter((b) => (b.kind ?? 'anime') === (current.kind ?? 'anime'))
    .flatMap((b) => b.tiers.flatMap((t) => t.ids))) {
    if (!anime[id] && previous.anime[id]) anime[id] = { ...previous.anime[id], unavailable: true }
  }
  return { ...current, anime, manga: previous.manga, characters: previous.characters }
}

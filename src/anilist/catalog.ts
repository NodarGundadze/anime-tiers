import { mediaNames, type Board, type Collection, type Anime, type Kind } from '../ranking/model'
import { description, requestGraph } from './client'

export function placeholder(id: number, kind: Kind, title?: string): Anime {
  return {
    id,
    kind,
    title: title || (kind === 'character' ? 'Character' : mediaNames[kind]) + ' #' + id,
    english: '',
    native: '',
    cover: '',
    description: '',
    year: null,
    episodes: null,
    score: '',
    unavailable: true,
  }
}

export function catalog(root: Collection, board: Board): Collection {
  const kind = board.kind ?? 'anime'
  if (root.source && kind === root.kind) return root
  if (kind === 'anime') return root
  const lists = board.sources ?? []
  if (kind === 'character')
    return {
      ...root,
      source: undefined,
      kind,
      lists,
      anime: root.characters ?? {},
      count: new Set(lists.flatMap((l) => l.ids)).size,
      capped: false,
    }
  const manga = root.manga ?? {
    userId: root.userId,
    name: root.name,
    avatar: root.avatar,
    kind,
    lists: [],
    anime: {},
    count: 0,
    capped: false,
    fetchedAt: 0,
  }
  if (!lists.length) return manga
  const combined = [...manga.lists, ...lists]
  return { ...manga, lists: combined, count: new Set(combined.flatMap((l) => l.ids)).size }
}
export function ensureItems(original: Collection, boards: Board[], names = new Map<number, string>()) {
  const root = { ...original, anime: { ...original.anime }, characters: { ...original.characters } }
  if (original.manga) root.manga = { ...original.manga, anime: { ...original.manga.anime } }
  for (const board of boards) {
    const kind = board.kind ?? 'anime'
    if (kind === 'manga' && !root.source && !root.manga)
      root.manga = catalog(original, { ...board, sources: [] })
    const target = catalog(root, board).anime
    const ids = board.tiers.flatMap((t) => t.ids).concat(board.sources?.flatMap((s) => s.ids) ?? [])
    for (const id of ids) if (!target[id]) target[id] = placeholder(id, kind, names.get(id))
  }
  return root
}

const fields =
  'id name { full native alternative } image { large } favourites description(asHtml:false) media(perPage:5,sort:POPULARITY_DESC){ nodes { title { romaji } } }'
export type Person = {
  id: number
  name?: { full: string; native: string; alternative?: string[] }
  image?: { large: string }
  description?: string
  favourites?: number
  media?: { nodes: { title: { romaji: string } }[] }
}
export function person(c: Person, role?: string): Anime {
  return {
    id: c.id,
    kind: 'character',
    title: c.name?.full || 'Character #' + c.id,
    native: c.name?.native || '',
    english: c.name?.alternative?.[0] || '',
    cover: c.image?.large || '',
    description: description(c.description),
    popularity: c.favourites,
    role,
    appearances: c.media?.nodes?.map((n) => n.title.romaji),
    year: null,
    episodes: null,
    score: '',
  }
}
export async function characters(
  source: 'cast' | 'favorites' | 'search',
  id: number,
  term: string,
  main: boolean,
  page: number,
  signal: AbortSignal,
) {
  if (source === 'cast') {
    const query =
      'query Cast($id:Int!,$page:Int!){ Media(id:$id,type:ANIME){ characters(page:$page,perPage:20,sort:[ROLE,RELEVANCE]' +
      (main ? ',role:MAIN' : '') +
      '){ pageInfo{hasNextPage} edges{role node{' +
      fields +
      '}} } } }'
    const data = await requestGraph(query, { id, page }, signal)
    const connection = data?.Media?.characters
    if (!connection?.edges) throw Error('Unable to load this cast.')
    return {
      more: !!connection.pageInfo?.hasNextPage,
      items: connection.edges.map((e: { node: Person; role: string }) =>
        person(e.node, e.role === 'MAIN' ? 'Main' : 'Supporting'),
      ) as Anime[],
    }
  }
  const query =
    source === 'favorites'
      ? 'query Favourites($id:Int!,$page:Int!){ User(id:$id){ favourites { characters(page:$page,perPage:20){ pageInfo{hasNextPage} nodes{' +
        fields +
        '} } } } }'
      : 'query Search($term:String!,$page:Int!){ Page(page:$page,perPage:20){pageInfo{hasNextPage} nodes:characters(search:$term){' +
        fields +
        '} } }'
  const data = await requestGraph(query, source === 'favorites' ? { id, page } : { term, page }, signal)
  const connection = source === 'favorites' ? data?.User?.favourites?.characters : data?.Page
  if (!connection?.nodes) throw Error('Unable to load characters.')
  return {
    more: !!connection.pageInfo?.hasNextPage,
    items: connection.nodes.map((c: Person) => person(c)) as Anime[],
  }
}

export async function lookup(kind: Kind, ids: number[], signal: AbortSignal): Promise<Anime[]> {
  if (kind === 'character') {
    const data = await requestGraph(
      'query Characters($ids:[Int]){Page(perPage:50){characters(id_in:$ids){' + fields + '}}}',
      { ids },
      signal,
    )
    return (data.Page.characters as Person[]).map((c) => person(c))
  }
  const data = await requestGraph(
    'query Posters($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:' +
      kind.toUpperCase() +
      '){id title{romaji english native} coverImage{large}}}}',
    { ids },
    signal,
  )
  return data.Page.media.map(
    (v: {
      id: number
      title: { romaji: string; english: string; native: string }
      coverImage: { large: string } | null
    }) => ({
      ...placeholder(v.id, kind, v.title.romaji || v.title.english),
      cover: v.coverImage?.large || '',
      english: v.title.english || '',
      native: v.title.native || '',
      unavailable: false,
    }),
  )
}
export async function searchManga(term: string, page: number, signal: AbortSignal) {
  const data = await requestGraph(
    'query FindManga($term:String!,$page:Int!){Page(page:$page,perPage:20){pageInfo{hasNextPage} media(type:MANGA,search:$term){id title{romaji english native} coverImage{large} chapters startDate{year} description(asHtml:false) genres popularity}}}',
    { term, page },
    signal,
  )
  const items: Anime[] = data.Page.media.map(
    (v: {
      id: number
      title: { romaji: string; english: string; native: string }
      coverImage: { large: string }
      chapters: number
      startDate: { year: number }
      description: string
      genres?: string[]
      popularity: number
    }) => ({
      ...placeholder(v.id, 'manga', v.title.romaji || v.title.english),
      cover: v.coverImage.large,
      english: v.title.english || '',
      native: v.title.native || '',
      unavailable: false,
      episodes: v.chapters,
      year: v.startDate.year,
      description: description(v.description),
      genres: v.genres ?? [],
      popularity: v.popularity,
    }),
  )
  return { items, more: !!data.Page.pageInfo?.hasNextPage }
}

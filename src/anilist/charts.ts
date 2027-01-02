import { batch, mediaFields, mediaItem, mediaSchema, requestGraph } from './client'
import { person, type Person } from './catalog'
import {
  mediaNames,
  type Anime,
  type Chart,
  type Collection,
  type List,
  type LocalSource,
} from '../ranking/model'

export const rankingNames = {
  SCORE_DESC: 'Highest rated',
  POPULARITY_DESC: 'Most popular',
  FAVOURITES_DESC: 'Most favorited',
}

export function localCollection(
  source: LocalSource,
  kind: Chart['kind'],
  name: string,
  items: Anime[],
  lists: List[],
): Collection {
  return {
    source,
    kind,
    name,
    userId: 0,
    fetchedAt: Date.now(),
    avatar: '',
    count: items.length,
    capped: false,
    lists,
    anime: Object.fromEntries(items.map((item) => [item.id, item])),
  }
}

export function chartName(options: Chart, count = options.limit) {
  const { kind, order, genre } = options
  const suffix = kind === 'character' ? '' : ' · ' + rankingNames[order]
  return 'Top ' + count + ' ' + (genre ? genre + ' ' : '') + mediaNames[kind] + suffix
}

async function pageOfChart(chart: Chart, page: number, signal: AbortSignal) {
  const { kind, order, genre, format, from, to, limit } = chart
  const vars = { page, size: Math.min(50, limit) }
  if (kind === 'character') {
    const data = await requestGraph(
      `query TopCharacters($page:Int!,$size:Int!) {
      Page(page:$page,perPage:$size) {
        pageInfo { hasNextPage }
        characters(sort:[FAVOURITES_DESC,ID]) { id name {full native alternative} image {large} favourites description(asHtml:false)
         media(perPage:3,sort:POPULARITY_DESC){ nodes { title { romaji } } } }
      }
    }`,
      vars,
      signal,
    )
    return {
      items: (data.Page.characters as Person[]).map((c) => person(c)),
      more: data.Page.pageInfo.hasNextPage as boolean,
    }
  }
  const query = `query TopMedia($page:Int!,$size:Int!,$type:MediaType!,$sort:[MediaSort],$genre:String,$format:MediaFormat,$from:FuzzyDateInt,$to:FuzzyDateInt) {
    Page(page:$page,perPage:$size) {
      pageInfo { hasNextPage }
      media(type:$type, sort:$sort, genre:$genre,format:$format,startDate_greater:$from,startDate_lesser:$to) {
        id averageScore ${mediaFields(kind === 'manga')}
      }
    }
  }`
  const data = await requestGraph(
    query,
    {
      ...vars,
      type: kind.toUpperCase(),
      sort: [order, 'ID'],
      genre,
      format,
      from: from ? from * 10000 : undefined,
      to: to ? (to + 1) * 10000 : undefined,
    },
    signal,
  )
  const items: Anime[] = data.Page.media.map((m: { id: number; averageScore?: number }) => ({
    ...mediaItem(m.id, mediaSchema.parse(m), kind === 'manga'),
    rating: m.averageScore || undefined,
    score: m.averageScore ? m.averageScore + '%' : '',
  }))
  return { items, more: Boolean(data.Page.pageInfo.hasNextPage) }
}

export async function loadChart(chart: Chart, signal: AbortSignal, progress: (message: string) => void) {
  const next = batch(signal, progress)
  const items = new Map<number, Anime>()
  for (let page = 1; items.size < chart.limit; page++) {
    const before = items.size
    const results = await next(`Loading ${before} of ${chart.limit}…`, () => pageOfChart(chart, page, signal))
    for (const item of results.items) {
      if (!items.has(item.id)) items.set(item.id, { ...item, chartRank: items.size + 1 })
      if (items.size === chart.limit) break
    }
    if (!results.more || before === items.size) break
  }
  if (!items.size) throw Error('No matches. Try broader filters.')
  const name = chartName(chart, items.size)
  return localCollection(
    chart,
    chart.kind,
    name,
    [...items.values()],
    [{ key: 'chart', name, custom: false, ids: [...items.keys()] }],
  )
}

import { z } from 'zod/mini'
import type { Anime, Collection, List } from '../ranking/model'

export const mediaFields = (manga: boolean) => `title { romaji english native }
          coverImage { large extraLarge }
          genres popularity trailer { site id }
          description(asHtml: false) ${manga ? 'episodes: chapters' : 'episodes'} startDate { year month day }`

const query = (manga: boolean) => `query ImportMedia($name: String, $id: Int, $chunk: Int!) {
  MediaListCollection(userName: $name, userId: $id, type: ${manga ? 'MANGA' : 'ANIME'}, chunk: $chunk, perChunk: 200) {
    hasNextChunk
    user { id name avatar { large } mediaListOptions { scoreFormat } }
    lists {
      name status isCustomList
      entries {
        mediaId score
        media {
          ${mediaFields(manga)}
        }
      }
    }
  }
}`

const maybeText = z.nullish(z.string())
const maybeNumber = z.nullish(z.number())
const genres = z.nullish(z.array(z.string()))
export const mediaSchema = z.object({
  title: z.nullish(z.object({ romaji: maybeText, english: maybeText, native: maybeText })),
  coverImage: z.nullish(z.object({ large: maybeText, extraLarge: maybeText })),
  popularity: maybeNumber,
  genres,
  trailer: z.nullish(z.object({ site: maybeText, id: maybeText })),
  description: maybeText,
  episodes: maybeNumber,
  startDate: z.nullish(z.object({ year: maybeNumber, month: maybeNumber, day: maybeNumber })),
})
const resultSchema = z.object({
  hasNextChunk: z.boolean(),
  user: z.object({
    id: z.number(),
    name: z.string(),
    avatar: z.nullish(z.object({ large: maybeText })),
    mediaListOptions: z.nullish(z.object({ scoreFormat: maybeText })),
  }),
  lists: z.array(
    z.object({
      name: maybeText,
      status: maybeText,
      isCustomList: z.nullish(z.boolean()),
      entries: z.array(
        z.object({
          mediaId: z.number(),
          score: maybeNumber,
          media: z.nullish(mediaSchema),
        }),
      ),
    }),
  ),
})
const statuses: Record<string, string> = {
  CURRENT: 'Watching',
  COMPLETED: 'Completed',
  PLANNING: 'Planning',
  PAUSED: 'Paused',
  DROPPED: 'Dropped',
  REPEATING: 'Rewatching',
}

export function description(value?: string | null) {
  if (!value) return ''
  const clean = value
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/~![\s\S]*?!~/g, '[Spoiler]')
    .replace(/\n{3,}/g, '\n\n')
  // Decode entities only. Descriptions are always rendered as React text.
  const field = document.createElement('textarea')
  field.innerHTML = clean.replaceAll('<', '&lt;')
  return field.value.trim()
}

export function formatScore(score?: number | null, format?: string | null): string {
  if (!score) return ''
  switch (format) {
    case 'POINT_100':
      return score + '/100'
    case 'POINT_5':
      return score + '/5'
    case 'POINT_3':
      return ['', 'Disliked', 'Neutral', 'Liked'][score] || ''
    default:
      return score + '/10'
  }
}

export function mediaItem(
  id: number,
  media: z.infer<typeof mediaSchema> | null | undefined,
  manga: boolean,
  score?: number | null,
  format?: string | null,
): Anime {
  const title = media?.title
  return {
    id,
    kind: manga ? 'manga' : 'anime',
    title: title?.romaji || title?.english || title?.native || 'Anime #' + id,
    native: title?.native || '',
    popularity: media?.popularity ?? undefined,
    rating: score || undefined,
    date: media?.startDate?.year
      ? media.startDate.year * 10000 + (media.startDate.month || 0) * 100 + (media.startDate.day || 0)
      : undefined,
    artwork: media?.coverImage?.extraLarge || '',
    trailer:
      media?.trailer?.site && media.trailer.id
        ? { site: media.trailer.site, id: media.trailer.id }
        : undefined,
    english: title?.english || '',
    cover: media?.coverImage?.large || '',
    description: description(media?.description),
    genres: media?.genres ?? [],
    episodes: media?.episodes ?? null,
    year: media?.startDate?.year ?? null,
    score: formatScore(score, format),
  }
}

let blockedUntil = 0

function wait(ms: number, signal: AbortSignal) {
  signal.throwIfAborted()
  return new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal.addEventListener('abort', stop, { once: true })
  })
}

// Serial pagination with a small initial burst, then space requests out.
export function batch(signal: AbortSignal, progress: (message: string) => void) {
  let pages = 0
  return async function next<T>(message: string, load: () => Promise<T>): Promise<T> {
    signal.throwIfAborted()
    progress(message)
    if (pages++) await wait(pages <= 4 ? 450 : 2100, signal)
    for (let retries = 0; ; retries++) {
      const delay = blockedUntil - Date.now()
      if (delay > 0) {
        progress('AniList is busy. Retrying in ' + Math.ceil(delay / 1000) + 's…')
        await wait(delay + 200, signal)
        progress(message)
      }
      try {
        const result = await load()
        signal.throwIfAborted()
        return result
      } catch (error) {
        if (Date.now() >= blockedUntil || signal.aborted || retries >= 2) throw error
      }
    }
  }
}
export async function requestGraph(query: string, variables: Record<string, unknown>, signal?: AbortSignal) {
  if (blockedUntil > Date.now())
    throw new Error(
      `AniList is rate limiting requests. Try again in ${Math.ceil((blockedUntil - Date.now()) / 1000)}s.`,
    )
  let response: Response
  try {
    response = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000),
    })
  } catch {
    throw new Error('Could not reach AniList. Check your connection and try again.')
  }
  const data = await response.json().catch(() => null)
  if (!data && response.ok) throw Error('The AniList response was interrupted. Please retry.')
  const status = data?.errors?.[0]?.status ?? response.status
  if (status === 429) {
    const wait = Math.max(1, Number(response.headers.get('Retry-After')) || 60)
    blockedUntil = Date.now() + wait * 1000
    throw new Error(`AniList is busy. Please try again in ${wait}s.`)
  }
  if (status === 404 || status === 401 || /private|not found/i.test(data?.errors?.[0]?.message ?? ''))
    throw new Error('Profile not found or private. Check the username and list visibility.')
  if (!response.ok || data?.errors?.length)
    throw new Error('AniList could not return the collection right now. Please try again later.')
  return data?.data
}

// Older local imports have no genres. Only fetch the title being viewed.
export async function fetchGenres(id: number, signal: AbortSignal) {
  const data = await requestGraph('query Genres($id: Int!) { Media(id: $id) { genres } }', { id }, signal)
  return genres.parse(data.Media.genres) ?? []
}

async function fetchPage(profile: string | number, chunk: number, manga: boolean, signal?: AbortSignal) {
  const variables = typeof profile === 'number' ? { id: profile, chunk } : { name: profile, chunk }
  const data = await requestGraph(query(manga), variables, signal)
  const page = resultSchema.safeParse(data?.MediaListCollection)
  if (!page.success) throw new Error('AniList returned an incomplete collection. Try refreshing later.')
  return page.data
}

export async function importCollection(
  profile: string | number,
  signal?: AbortSignal,
  progress?: (count: number) => void,
  manga = false,
): Promise<Collection> {
  const anime: Record<number, Anime> = {}
  const groups = new Map<string, List>()
  let chunk = 1
  let owner: number | undefined
  while (true) {
    const { user, lists, hasNextChunk } = await fetchPage(profile, chunk++, manga, signal)
    if (owner !== undefined && user.id !== owner)
      throw new Error('Profile changed during import. Please try again.')
    owner = user.id
    for (const group of lists) {
      const custom = !!group.isCustomList
      const status = manga
        ? ({ CURRENT: 'Reading', REPEATING: 'Rereading' } as Record<string, string>)[group.status ?? '']
        : undefined
      const name = custom ? group.name : (status ?? statuses[group.status ?? ''] ?? group.name)
      if (!name) continue
      const key = custom ? 'custom:' + name : group.status || name
      const list = groups.get(key) ?? { key, name, custom, ids: [] as number[] }
      for (const { mediaId: id, media, score } of group.entries) {
        list.ids.push(id)
        if (anime[id]) continue
        anime[id] = mediaItem(id, media, manga, score, user.mediaListOptions?.scoreFormat)
      }
      groups.set(key, list)
    }
    const count = Object.keys(anime).length
    if (!hasNextChunk) {
      const rank = (list: List) => (list.custom ? 99 : Object.keys(statuses).indexOf(list.key))
      const lists = [...groups.values()].sort((a, b) => rank(a) - rank(b))
      for (const list of lists) list.ids = [...new Set(list.ids)]
      return {
        userId: user.id,
        kind: manga ? 'manga' : 'anime',
        name: user.name,
        avatar: user.avatar?.large || '',
        fetchedAt: Date.now(),
        lists,
        anime,
        count,
        capped: count >= 11000,
      }
    }
    if (!lists.length || chunk > 60)
      throw new Error('AniList did not finish returning this collection. Please retry.')
    profile = user.id
    progress?.(count)
  }
}

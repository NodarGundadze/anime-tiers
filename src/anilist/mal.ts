import type { Anime, Collection, List, MalEntry } from '../ranking/model'
import { batch, mediaFields, mediaItem, mediaSchema, requestGraph } from './client'
import { localCollection } from './charts'

const maxBytes = 32 * 1024 * 1024
const sizeError = 'Choose an export under 32 MB when unpacked.'

async function readExport(file: File, signal: AbortSignal) {
  if (file.size > maxBytes) throw Error(sizeError)
  const header = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  const gzip = header[0] === 31 && header[1] === 139
  const stream = gzip ? file.stream().pipeThrough(new DecompressionStream('gzip')) : file.stream()
  const reader = stream.getReader()
  let size = 0
  const decoder = new TextDecoder()
  const parts: string[] = []
  try {
    while (true) {
      signal.throwIfAborted()
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) throw Error(sizeError)
      parts.push(decoder.decode(value, { stream: true }))
    }
    return parts.join('') + decoder.decode()
  } finally {
    await reader.cancel().catch(() => {})
  }
}

type MediaKind = 'anime' | 'manga'
export type MalImport = { kind: MediaKind; name: string; entries: MalEntry[]; matched: Map<MalEntry, Anime> }

function count(text: string) {
  const n = Number(text)
  return Number.isSafeInteger(n) && n > 0 && n <= 2147483647 ? n : 0
}

export function parseMal(xml: string) {
  if (!xml.trim() || /<!DOCTYPE|<!ENTITY/i.test(xml))
    throw Error('Choose an unmodified MyAnimeList XML export.')
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.documentElement.tagName !== 'myanimelist' || doc.querySelector('parsererror'))
    throw Error('This is not a valid MyAnimeList export.')
  const root = doc.documentElement
  const anime = root.querySelectorAll(':scope > anime')
  const manga = root.querySelectorAll(':scope > manga')
  if (anime.length && manga.length) throw Error('Import anime and manga exports separately.')
  if (!anime.length && !manga.length) throw Error('No titles found in this export.')
  const kind: MediaKind = manga.length ? 'manga' : 'anime'
  const entries: MalEntry[] = []
  const seen = new Set<number>()
  for (const node of manga.length ? manga : anime) {
    const get = (key: string) => node.getElementsByTagName(key)[0]?.textContent?.trim() || ''
    const malId = count(get(manga.length ? 'manga_mangadb_id' : 'series_animedb_id'))
    const title = get(manga.length ? 'manga_title' : 'series_title')
    if (!title && !malId) throw Error('An entry is missing its title and MyAnimeList ID.')
    if (malId && seen.has(malId)) continue
    seen.add(malId)
    const score = count(get('my_score'))
    const progress = manga.length
      ? count(get('my_read_chapters')) + ' chapters · ' + count(get('my_read_volumes')) + ' volumes'
      : count(get('my_watched_episodes')) + ' episodes'
    entries.push({
      malId,
      title: (title || 'MAL #' + malId).slice(0, 512),
      status: get('my_status').slice(0, 80) || 'Unknown',
      score: score <= 10 ? score : 0,
      progress,
    })
  }
  return { kind, entries }
}

async function findMedia(kind: MediaKind, ids: number[], byMal: boolean, signal: AbortSignal) {
  const data = await requestGraph(
    `query MatchTitles($type: MediaType!, $ids: [Int]) {
    Page(perPage:50) { media(type:$type,${byMal ? 'idMal_in' : 'id_in'}:$ids) {
      id idMal ${mediaFields(kind === 'manga')}
    } }
  }`,
    { type: kind.toUpperCase(), ids },
    signal,
  )
  const result = new Map<number, Anime>()
  for (const row of data.Page.media) {
    const key = byMal ? row.idMal : row.id
    if (ids.includes(key) && !result.has(key))
      result.set(key, mediaItem(row.id, mediaSchema.parse(row), kind === 'manga'))
  }
  return result
}

export async function matchMal(
  file: File,
  signal: AbortSignal,
  progress: (message: string) => void,
): Promise<MalImport> {
  const { kind, entries } = parseMal(await readExport(file, signal))
  const matched = new Map<MalEntry, Anime>()
  const next = batch(signal, progress)
  for (let i = 0; i < entries.length; i += 50) {
    const group = entries.slice(i, i + 50)
    const ids = group.map((e) => e.malId).filter(Boolean)
    if (!ids.length) continue
    const items = await next(`Matching ${i + 1}–${i + group.length} of ${entries.length}…`, () =>
      findMedia(kind, ids, true, signal),
    )
    for (const entry of group) {
      const item = items.get(entry.malId)
      if (item) matched.set(entry, item)
    }
  }
  return { kind, entries, matched, name: kind === 'anime' ? 'My MAL Anime' : 'My MAL Manga' }
}

export async function findById(kind: MediaKind, value: string, signal: AbortSignal) {
  const number =
    value.trim().match(/^\d+$/)?.[0] ??
    value
      .trim()
      .match(new RegExp('^https?://(?:www\\.)?anilist\\.co/' + kind + '/(\\d+)(?:[/?#]|$)', 'i'))?.[1]
  const id = count(number ?? '')
  if (!id) throw Error('Enter an AniList ' + kind + ' ID or URL.')
  const item = (await findMedia(kind, [id], false, signal)).get(id)
  if (!item) throw Error('No matching ' + kind + ' found on AniList.')
  return item
}

export function malCollection({ name, entries, matched, kind }: MalImport): Collection {
  const groups = new Map<string, List>()
  const items: Anime[] = []
  const unmatched: MalEntry[] = []
  for (const e of entries) {
    const item = matched.get(e)
    if (!item) {
      unmatched.push(e)
      continue
    }
    items.push({
      ...item,
      progress: e.progress,
      score: e.score ? e.score + '/10' : '',
      rating: e.score || undefined,
    })
    const key = 'mal:' + e.status
    const list = groups.get(key) ?? { key, name: e.status, ids: [] as number[], custom: false }
    list.ids.push(item.id)
    groups.set(key, list)
  }
  return localCollection({ type: 'mal', unmatched }, kind, name, items, [...groups.values()])
}

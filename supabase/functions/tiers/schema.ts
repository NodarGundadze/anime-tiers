import { z } from 'zod/mini'

export const mediaId = z.int().check(z.positive(), z.maximum(2147483647))
const label = (n: number) => z.string().check(z.trim(), z.minLength(1), z.maxLength(n))
const range = (min: number, max: number) => z.int().check(z.minimum(min), z.maximum(max))
const color = z.string().check(z.regex(/^#[0-9a-f]{6}$/i))
export const kind = z.enum(['anime', 'manga', 'character'])
const ids = z.array(mediaId).check(z.maxLength(20000))
export const sources = z
  .array(z.object({ key: label(256), name: label(256), custom: z.boolean(), ids }))
  .check(z.maxLength(1000))
export const tier = { name: label(32), color, ids, height: z.optional(range(80, 320)) }
const shared = {
  name: label(60),
  kind,
  tiers: z.array(z.object(tier)).check(z.minLength(1), z.maxLength(300)),
}
const unique = (ids: number[]) => ids.length <= 20000 && new Set(ids).size === ids.length
export const shareSchema = z.object(shared).check(z.refine((s) => unique(s.tiers.flatMap((t) => t.ids))))
export type Snapshot = z.infer<typeof shareSchema>

const key = z.string().check(z.regex(/^[a-zA-Z0-9_-]{1,80}$/))
const list = z
  .object({
    ...shared,
    id: key,
    skipped: ids,
    included: z.array(label(256)).check(z.maxLength(1000)),
    sources: z.optional(sources),
  })
  .check(
    z.refine(
      (b) =>
        unique([...b.skipped, ...b.tiers.flatMap((t) => t.ids)]) && (b.kind !== 'anime' || !b.sources),
    ),
  )
const size = (min: number, max: number) => z.union([z.literal(0), range(min, max)])
const bool = z.boolean()
const prefs = z.object({
  width: range(20, 55),
  numbers: bool,
  scores: bool,
  swapped: bool,
  collapsed: bool,
  compact: bool,
  light: bool,
  poster: size(40, 140),
  height: size(80, 320),
  label: size(52, 210),
  gap: range(0, 24),
  titles: bool,
  background: z.union([z.literal(''), color]),
  language: z.enum(['romaji', 'english', 'native']),
  alternate: bool,
  synopsis: bool,
  year: bool,
  episodes: bool,
  sort: z.enum(['original', 'title', 'date', 'rating', 'popularity']),
  reverse: bool,
})
export const documentSchema = z
  .object({
    format: z.literal(1),
    userId: mediaId,
    prefs,
    lists: z.array(list).check(z.minLength(1), z.maxLength(200)),
  })
  .check(z.refine((d) => new Set(d.lists.map((b) => b.id)).size === d.lists.length))
export type LibraryData = z.infer<typeof documentSchema>

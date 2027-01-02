import { kind, sources } from '../cloud/schema'
import { ensureItems } from '../anilist/catalog'
import { z } from 'zod/mini'
import type { Board, Collection } from '../ranking/model'

const id = z.int().check(z.positive(), z.maximum(2147483647))
const label = (max: number) => z.string().check(z.trim(), z.minLength(1), z.maxLength(max))
const schema = z.object({
  format: z.literal('anime-tiers'),
  version: z.literal(1),
  userId: z.union([id, z.int().check(z.negative())]),
  source: z.optional(z.enum(['top', 'mal'])),
  kind: z.optional(kind),
  sources: z.optional(sources),
  name: label(60),
  included: z.array(label(256)),
  skipped: z.array(id),
  tiers: z
    .array(
      z.object({
        name: label(32),
        color: z.string().check(z.regex(/^#[a-f0-9]{6}$/i)),
        height: z.optional(z.int().check(z.minimum(80), z.maximum(320))),
        ids: z.array(id),
      }),
    )
    .check(z.minLength(1)),
  titles: z.array(z.object({ id, title: label(1024) })),
})

export function backup(board: Board, profile: Collection) {
  const { name, userId, included, skipped, tiers } = board
  return JSON.stringify(
    {
      kind: board.kind,
      source: profile.source?.type,
      sources: board.sources,
      format: 'anime-tiers',
      version: 1,
      userId,
      name,
      included,
      skipped,
      tiers: tiers.map(({ name, color, height, ids }) => ({ name, color, height, ids })),
      titles: tiers.flatMap((t) => t.ids.map((id) => ({ id, title: profile.anime[id].title }))),
    },
    null,
    2,
  )
}

export function restoreBackup(text: string, profile: Collection) {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('Choose a valid JSON backup.')
  }
  const result = schema.safeParse(raw)
  if (!result.success) throw new Error('This file is not a supported Anime Tiers backup.')
  const { userId, name, included, skipped, tiers, titles } = result.data
  // A fresh import on another device has a new local ID. Never cross AniList accounts.
  const compatibleLocal =
    userId < 0 && profile.userId < 0 && profile.source && profile.source.type === result.data.source
  if (profile.userId !== userId && !compatibleLocal)
    throw new Error('Switch to the collection that created this file, then import it again.')
  if (
    profile.source &&
    result.data.kind !== profile.kind &&
    !(profile.kind === 'anime' && result.data.kind === 'character')
  )
    throw new Error('This backup is for a different collection type.')
  const ids = tiers.flatMap((t) => t.ids)
  if (new Set([...ids, ...skipped]).size !== ids.length + skipped.length)
    throw new Error('A title appears more than once in this backup.')
  const fallback = new Map(titles.map((t) => [t.id, t.title]))
  const board: Board = {
    kind: result.data.kind ?? 'anime',
    sources: result.data.kind && result.data.kind !== 'anime' ? result.data.sources : undefined,
    id: crypto.randomUUID(),
    name,
    userId: profile.userId,
    revision: 0,
    included,
    skipped,
    tiers: tiers.map((t) => ({ ...t, key: crypto.randomUUID() })),
  }
  return { board, collection: ensureItems(profile, [board], fallback) }
}

export function uniqueName(name: string, lists: Pick<Board, 'name'>[]) {
  const names = new Set(lists.map((b) => b.name.toLowerCase()))
  let candidate = name
  for (let i = 2; names.has(candidate.toLowerCase()); i++) {
    const suffix = ' (' + i + ')'
    candidate = name.slice(0, 60 - suffix.length).trimEnd() + suffix
  }
  return candidate
}

export function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name.replace(/[\\/:*?"<>|]/g, '-')
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

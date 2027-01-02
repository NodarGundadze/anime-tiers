import { defaults, type Board, type Preferences } from '../ranking/model'
import { documentSchema, shareSchema, type Snapshot } from '../../supabase/functions/tiers/schema'
export * from '../../supabase/functions/tiers/schema'
export function snapshot(b: Board): Snapshot {
  return shareSchema.parse({ name: b.name, kind: b.kind ?? 'anime', tiers: b.tiers })
}

export function pack(board: Board, others: Board[], preferences: Preferences) {
  return documentSchema.parse({
    format: 1,
    userId: board.userId,
    prefs: preferences,
    lists: [board, ...others].map((b) => ({ ...b, kind: b.kind ?? 'anime' })),
  })
}
export function unpack(raw: unknown, userId: number) {
  const restored = documentSchema.parse(raw)
  if (restored.userId !== userId) throw Error('The cloud account has changed.')
  const [board, ...others] = restored.lists.map((b): Board => ({
    ...b,
    userId,
    revision: 0,
    tiers: b.tiers.map((t) => ({ ...t, key: crypto.randomUUID() })),
  }))
  return { board, others, prefs: { ...defaults, ...restored.prefs } }
}

import { shareSchema, type Snapshot } from './schema'

async function transform(bytes: Uint8Array<ArrayBuffer>, compress: boolean) {
  const stream = compress ? new CompressionStream('deflate') : new DecompressionStream('deflate')
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.length
    if (size > 500000) {
      await reader.cancel()
      throw Error('This snapshot is too large.')
    }
    chunks.push(value)
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer())
}

export async function encodeSnapshot(value: Snapshot) {
  const data = await transform(new TextEncoder().encode(JSON.stringify(shareSchema.parse(value))), true)
  if (data.length > 12000) throw Error('This list is too big for a portable link. Use PNG or a cloud link.')
  return btoa(String.fromCharCode(...data))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}

export async function decodeSnapshot(value: string) {
  if (!/^[\w-]{1,16000}$/.test(value)) throw Error('Invalid snapshot')
  const bytes = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
  const json = new TextDecoder().decode(await transform(bytes, false))
  return shareSchema.parse(JSON.parse(json))
}

export function compare(left: Snapshot, right: Snapshot) {
  if (left.kind !== right.kind) return []
  const index = new Map(
    right.tiers.flatMap((t, i) => t.ids.map((id, n) => [id, { tier: t, position: n + 1, row: i }] as const)),
  )
  return left.tiers.flatMap((tier, row) =>
    tier.ids.flatMap((id, n) => {
      const match = index.get(id)
      return match ? [{ id, left: { tier, position: n + 1, row }, right: match }] : []
    }),
  )
}

import { z } from 'zod/mini'
import { documentSchema, shareSchema, mediaId } from './schema.ts'

const site = 'https://nodargundadze.github.io/anime-tiers/'
const grant = z.object({ code: z.string().check(z.minLength(1), z.maxLength(8192)) })
const link = z.object({ code: z.uuid() })
const write = z.object({ revision: z.int().check(z.nonnegative()), library: documentSchema })
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

type Env = (name: string) => string | undefined

async function json(url: string, body: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw Error('Upstream request failed')
  return await response.json()
}

// Never accept an account ID from the browser. Consume the AniList token only for Viewer.
async function login(code: string, env: Env) {
  const grant = await json('https://anilist.co/api/v2/oauth/token', {
    grant_type: 'authorization_code',
    client_id: env('ANILIST_CLIENT_ID'),
    client_secret: env('ANILIST_CLIENT_SECRET'),
    redirect_uri: site,
    code,
  })
  if (!grant?.access_token) throw Error()
  const data = await json(
    'https://graphql.anilist.co',
    { query: 'query Identity { Viewer { id name } }' },
    { Authorization: 'Bearer ' + grant.access_token },
  )
  return z.object({ id: mediaId, name: z.string() }).parse(data?.data?.Viewer)
}

export function handler(env: Env) {
  return async (req: Request) => {
    const origin = new URL(site).origin
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'content-type, x-session',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    }
    const respond = (data: unknown, status = 200) => Response.json(data, { status, headers })
    if (req.headers.get('origin') !== origin) return respond({}, 403)
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (req.method !== 'POST' || !req.headers.get('content-type')?.startsWith('application/json'))
      return respond({}, 400)
    if (Number(req.headers.get('content-length')) > 1000000) return respond({}, 413)
    try {
      const reader = req.body?.getReader()
      if (!reader) return respond({}, 400)
      const parts: Uint8Array<ArrayBuffer>[] = []
      let bytes = 0
      while (true) {
        const part = await reader.read()
        if (part.done) break
        bytes += part.value.byteLength
        if (bytes > 1000000) {
          await reader.cancel()
          return respond({}, 413)
        }
        parts.push(part.value)
      }
      const { op, payload } = await new Response(new Blob(parts)).json()
      if (op === 'config')
        return env('ANILIST_CLIENT_ID') && env('ANILIST_CLIENT_SECRET')
          ? respond({ clientId: env('ANILIST_CLIENT_ID'), redirect: site })
          : respond({}, 503)
      let ticket = req.headers.get('x-session') ?? ''
      let account: { id: number; name: string } | undefined
      if (op === 'login') {
        const parsed = grant.safeParse(payload)
        if (!parsed.success) return respond({}, 400)
        try {
          account = await login(parsed.data.code, env)
        } catch {
          return respond({}, 401)
        }
        ticket = hex(crypto.getRandomValues(new Uint8Array(32)))
      } else if (op !== 'view' && !/^[0-9a-f]{64}$/.test(ticket)) return respond({}, 401)
      if (!['login', 'logout', 'read', 'write', 'view', 'links', 'revoke', 'share'].includes(op))
        return respond({}, 400)
      const schema =
        op === 'write'
          ? write
          : op === 'share'
            ? shareSchema
            : op === 'view' || op === 'revoke'
              ? link
              : undefined
      const parsed = schema?.safeParse(payload)
      if (parsed && !parsed.success) return respond({}, 400)
      const ticket_hash = hex(
        new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ticket))),
      )
      const key = env('SUPABASE_SERVICE_ROLE_KEY') ?? JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default
      if (!key) return respond({}, 503)
      const result = await json(
        env('SUPABASE_URL') + '/rest/v1/rpc/anime_tiers',
        {
          op,
          ticket_hash,
          viewer: account?.id ?? null,
          payload: parsed?.data ?? {},
        },
        { apikey: key, ...(key.startsWith('sb_secret_') ? {} : { Authorization: 'Bearer ' + key }) },
      )
      if (result.error) return respond({}, result.error)
      return respond(account ? { ...account, ticket } : result)
    } catch {
      return respond({}, 503)
    }
  }
}

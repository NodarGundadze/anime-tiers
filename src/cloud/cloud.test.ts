import { it, expect, vi } from 'vitest'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { handler } from '../../supabase/functions/tiers/handler'
import { newBoard, place, defaults } from '../ranking/model'
import { pack, unpack, snapshot } from './schema'
import { compare, decodeSnapshot, encodeSnapshot } from './share'

const local = place(place(newBoard(42, ['custom:Secret']), 1, { key: 'A' }), 3, 'skip')

it('round trips a portable share without private lists, profile, skipped items or internal keys', async () => {
  const data = await decodeSnapshot(await encodeSnapshot(snapshot(local)))
  expect(data).toEqual({
    name: local.name,
    kind: 'anime',
    tiers: local.tiers.map(({ name, color, ids }) => ({ name, color, ids })),
  })
  expect(compare(data, snapshot(place(local, 1, { key: 'B' })))[0].right.tier.name).toEqual('B')
  expect(compare(data, { ...data, kind: 'manga' })).toEqual([])
  await expect(decodeSnapshot('nonsense')).rejects.toThrow()
})

it('restores a multi-mode library without storing metadata or trusting foreign profiles', () => {
  const cast = {
    ...newBoard(42, ['cast-2']),
    kind: 'character' as const,
    sources: [{ key: 'cast-2', name: 'Cast', custom: false, ids: [1] }],
  }
  const doc = pack(local, [cast], defaults)
  const { board, others } = unpack(doc, 42)
  expect(board.skipped).toEqual([3])
  expect(board.tiers[1].ids).toEqual([1])
  expect(others[0].sources).toEqual(cast.sources)
  expect(() => unpack(doc, 43)).toThrow()
  expect(() => unpack({ ...doc, prefs: { ...doc.prefs, gap: 999 } }, 42)).toThrow()
})

it('checks the Edge handler and migration together using disposable PostgreSQL and simulated AniList OAuth', async () => {
  const db = new PGlite()
  const service = handler(
    (k) =>
      (
        ({
          SUPABASE_URL: 'https://db.invalid',
          SUPABASE_SERVICE_ROLE_KEY: 'private',
          ANILIST_CLIENT_ID: '123',
          ANILIST_CLIENT_SECRET: 'secret',
        }) as Record<string, string>
      )[k],
  )
  const send = (op: string, payload: unknown = {}, ticket = '', origin = 'https://nodargundadze.github.io') =>
    service(
      new Request('https://test.invalid', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin, 'x-session': ticket },
        body: JSON.stringify({ op, payload }),
      }),
    )
  try {
    await db.exec('create role service_role bypassrls; create role authenticated; create role anon;')
    await db.exec(await readFile('supabase/migrations/20270102010708_anime_tiers.sql', 'utf8'))
    for (const role of ['anon', 'authenticated']) {
      await db.exec('set role ' + role)
      await expect(db.query("select public.anime_tiers('read',null,null,'{}')")).rejects.toThrow(
        /permission denied/,
      )
      await expect(db.query('select * from tiers_private.libraries')).rejects.toThrow(/permission denied/)
      await db.exec('reset role')
    }
    await db.exec('set role service_role')
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body))
      if (url === 'https://anilist.co/api/v2/oauth/token')
        return Response.json({ access_token: body.code === 'one' ? 'first' : 'second' })
      if (url === 'https://graphql.anilist.co')
        return Response.json({
          data: {
            Viewer: {
              name: 'test',
              id: new Headers(init.headers).get('Authorization') === 'Bearer first' ? 42 : 43,
            },
          },
        })
      if (url !== 'https://db.invalid/rest/v1/rpc/anime_tiers') throw Error('Unexpected call')
      const result = await db.query<{ data: unknown }>('select public.anime_tiers($1,$2,$3,$4) as data', [
        body.op,
        body.ticket_hash,
        body.viewer,
        JSON.stringify(body.payload),
      ])
      return Response.json(result.rows[0].data)
    })
    expect((await send('read')).status).toBe(401)
    expect((await send('login', {}, '', 'https://other.invalid')).status).toBe(403)
    const a = await (await send('login', { code: 'one', userId: 555 })).json()
    expect(a.id).toBe(42)
    expect(Object.keys(a).sort()).toEqual(['id', 'name', 'ticket'])
    const b = await (await send('login', { code: 'two' })).json()
    const request = { revision: 0, library: pack(local, [], defaults) }
    expect((await send('write', request, b.ticket)).status).toBe(403)
    expect(await (await send('write', request, a.ticket)).json()).toEqual({ revision: 1 })
    expect((await send('write', request, a.ticket)).status).toBe(409)
    expect(await (await send('write', { ...request, revision: 1 }, a.ticket)).json()).toEqual({ revision: 2 })
    expect((await send('write', { ...request, revision: 1 }, a.ticket)).status).toBe(409)
    expect(await (await send('read', {}, b.ticket)).json()).toEqual({ revision: 0 })
    expect((await (await send('read', {}, a.ticket)).json()).library).toEqual(request.library)
    const value = snapshot(local)
    const code = await (await send('share', { ...value, userId: 42, skipped: [8] }, a.ticket)).json()
    await send('revoke', code, b.ticket)
    expect(await (await send('view', code)).json()).toEqual(value)
    await send('revoke', code, a.ticket)
    expect((await send('view', code)).status).toBe(404)
    await send('logout', {}, a.ticket)
    expect((await send('read', {}, a.ticket)).status).toBe(401)
    await db.exec("update tiers_private.sessions set expires_at=now()-interval '1 minute'")
    expect((await send('read', {}, b.ticket)).status).toBe(401)
  } finally {
    vi.unstubAllGlobals()
    await db.close()
  }
}, 30000)

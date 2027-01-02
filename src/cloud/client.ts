import { create } from 'zustand'
import { installLibrary, notify, useApp } from '../store'
import { documentSchema, pack, unpack, type LibraryData, type Snapshot, shareSchema } from './schema'

const hosted =
  globalThis.location?.origin === 'https://nodargundadze.github.io' &&
  globalThis.location.pathname === '/anime-tiers/'
const endpoint =
  import.meta.env.VITE_SUPABASE_URL ?? (hosted ? 'https://wzkmiigzejelliwkyjne.supabase.co' : undefined)
const configured = !!endpoint && /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(endpoint)
const key = 'tiers-session-v1'
const pendingKey = 'tiers-pending-oauth'
type Session = { id: number; name: string; ticket: string; revision?: number; stamp?: string }
type Remote = { revision: number; library?: LibraryData; saved?: string }
type Cloud = {
  available: boolean
  session?: Session
  remote?: Remote
  busy: boolean
  error: string
  dirty: boolean
  show: boolean
}

function session(): Session | undefined {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') ?? undefined
  } catch {
    return
  }
}
export const useCloud = create<Cloud>(() => ({
  available: false,
  session: configured ? session() : undefined,
  busy: false,
  error: '',
  dirty: false,
  show: false,
}))
const { getState: cloud, setState: set } = useCloud
export const showCloud = (show: boolean) => set({ show })
function remember(session?: Session) {
  if (session) sessionStorage.setItem(key, JSON.stringify(session))
  else sessionStorage.removeItem(key)
  set({ session, remote: undefined, dirty: false, error: '' })
}

class ApiError extends Error {
  status: number
  constructor(status: number) {
    super(
      (
        {
          401: 'Sign in again to continue.',
          409: 'The cloud copy changed. Sync again to review it.',
          404: 'This link has expired or been revoked.',
          413: 'Your library is too large to sync.',
          429: 'Cloud limit reached. Try later or revoke an old link.',
        } as Record<number, string>
      )[status] || 'Cloud unavailable. Your local rankings are safe.',
    )
    this.status = status
  }
}

async function call<T>(op: string, payload?: unknown, auth = true): Promise<T> {
  const ticket = auth ? cloud().session?.ticket : undefined
  if (!configured || (auth && !ticket)) throw new ApiError(401)
  const res = await fetch(endpoint + '/functions/v1/tiers', {
    method: 'POST',
    referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'application/json', ...(ticket ? { 'x-session': ticket } : {}) },
    body: JSON.stringify({ op, payload }),
    signal: AbortSignal.timeout(25000),
  })
  if (!res.ok) {
    if (res.status === 401 && auth && cloud().session?.ticket === ticket) remember()
    throw new ApiError(res.status)
  }
  return res.json()
}
export const links = () => call<{ links: { code: string; name: string; created: string }[] }>('links')
export const publish = (snapshot: Snapshot) => call<{ code: string }>('share', snapshot)
export const revoke = (code: string) => call('revoke', { code })
export const view = async (code: string) => shareSchema.parse(await call('view', { code }, false))

async function run(fn: () => Promise<void>) {
  if (cloud().busy) return
  set({ busy: true, error: '' })
  try {
    await fn()
  } catch (e) {
    set({ error: e instanceof ApiError ? e.message : 'Cloud unavailable. Your local rankings are safe.' })
  } finally {
    set({ busy: false })
  }
}

async function loginConfig() {
  const data = await call<{ clientId: string; redirect: string }>('config', {}, false)
  if (!/^\d+$/.test(data.clientId) || data.redirect !== location.origin + location.pathname) throw Error()
  return data
}

export const signIn = () =>
  run(async () => {
    const { clientId, redirect } = await loginConfig()
    const state = crypto.randomUUID()
    sessionStorage.setItem(pendingKey, JSON.stringify({ state, time: Date.now() }))
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirect,
      response_type: 'code',
      state,
    })
    location.assign('https://anilist.co/api/v2/oauth/authorize?' + params)
  })
export const signOut = () =>
  run(async () => {
    try {
      await call('logout')
    } finally {
      remember()
    }
  })

function local() {
  const { board, others, prefs, collection, saving } = useApp.getState()
  if (!board || !collection || saving !== 'saved' || board.userId !== cloud().session?.id) return
  return pack(board, others, prefs)
}

async function stamp(data: LibraryData) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(documentSchema.parse(data))),
  )
  return Array.from(new Uint8Array(digest)).join('.')
}

let timer: number | undefined
function schedule() {
  set({ dirty: true })
  clearTimeout(timer)
  timer = window.setTimeout(() => void sync(), 2500)
}

export function sync(action: 'auto' | 'enable' | 'upload' | 'restore' = 'auto') {
  // An idle sync must not clear a failed sign-in or a paused conflict.
  if (action === 'auto' && (cloud().session?.revision === undefined || cloud().remote)) return
  return run(async () => {
    const { session, remote } = cloud()
    if (!session) return
    const current = local()
    if (!current) {
      set({ dirty: false })
      return
    }
    const base = useApp.getState()
    const fingerprint = await stamp(current)
    const changed = () =>
      useApp.getState().board !== base.board ||
      useApp.getState().prefs !== base.prefs ||
      useApp.getState().saving !== 'saved'
    try {
      const latest = await call<Remote>('read')
      if (latest.library && latest.library.userId !== session.id) throw new ApiError(401)
      if (changed()) {
        schedule()
        return
      }
      const same = latest.library && (await stamp(latest.library)) === fingerprint
      if (changed()) {
        schedule()
        return
      }
      if (same) {
        remember({ ...session, revision: latest.revision, stamp: fingerprint })
        return
      }
      if (remote && remote.revision !== latest.revision) {
        set({
          remote: latest,
          show: true,
          error: 'The cloud copy changed again. Review it before replacing either library.',
        })
        return
      }
      if (latest.library && action !== 'upload') {
        if (action === 'restore' || (session.stamp === fingerprint && session.revision !== undefined)) {
          const restored = unpack(latest.library, session.id)
          const hash = await stamp(latest.library)
          if (changed()) {
            schedule()
            return
          }
          installLibrary(restored)
          remember({ ...session, revision: latest.revision, stamp: hash })
          notify('Loaded your cloud rankings.')
          return
        }
        if (session.revision !== latest.revision) {
          set({ remote: latest, show: true })
          return
        }
      }
      const stored = await call<Remote>('write', { revision: latest.revision, library: current })
      remember({ ...session, revision: stored.revision, stamp: fingerprint })
      if (changed()) schedule()
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) set({ remote: undefined })
      throw e
    }
  })
}

export async function startCloud() {
  const params = new URLSearchParams(location.search)
  if (params.has('code') || params.has('error')) {
    history.replaceState(null, '', location.pathname)
    set({ available: configured })
    showCloud(true)
    await run(async () => {
      const pending = JSON.parse(sessionStorage.getItem(pendingKey) ?? 'null')
      sessionStorage.removeItem(pendingKey)
      if (
        !configured ||
        !pending ||
        !params.get('code') ||
        pending.state !== params.get('state') ||
        Date.now() - pending.time > 600000
      )
        throw new ApiError(401)
      remember(await call<Session>('login', { code: params.get('code') }, false))
    })
  } else if (cloud().session) {
    set({ available: true })
  } else if (configured && !location.hash.match(/^#(share|view)=/)) {
    // A missing provider configuration must never block local startup.
    void loginConfig()
      .then(() => set({ available: true }))
      .catch(() => {})
  }
  if (!configured) return
  useApp.subscribe((state, before) => {
    if (state.collection?.userId !== before.collection?.userId) set({ remote: undefined, dirty: false })
    if (
      state.saving === 'saved' &&
      before.saving === 'saving' &&
      state.board?.userId === cloud().session?.id &&
      cloud().session?.revision !== undefined &&
      !cloud().remote
    )
      schedule()
  })
  const resume = () => {
    if (document.visibilityState === 'visible') void sync()
  }
  addEventListener('online', resume)
  document.addEventListener('visibilitychange', resume)
  useCloud.subscribe((s, last) => {
    if (
      s.session &&
      s.session.id === useApp.getState().board?.userId &&
      !s.busy &&
      last.busy &&
      s.dirty &&
      !s.error &&
      !s.remote
    )
      schedule()
  })
  void sync()
}

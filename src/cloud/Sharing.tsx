import { useEffect, useState } from 'react'
import { ArrowLeft, Check, Copy, Link, Trash2, ExternalLink } from 'lucide-react'
import { useApp } from '../store'
import { Brand, Cover, Modal } from '../ui'
import { contrast } from '../ranking/contrast'
import { mediaNames, type Anime } from '../ranking/model'
import { lookup } from '../anilist/catalog'
import { snapshot, type Snapshot } from './schema'
import { compare, decodeSnapshot, encodeSnapshot } from './share'
import { links, publish, revoke, showCloud, useCloud, view } from './client'

const address = (hash: string) => location.origin + location.pathname + '#' + hash
export function ShareDialog({ close }: { close: () => void }) {
  const board = useApp((s) => s.board!)
  const session = useCloud((s) => s.session)
  const available = useCloud((s) => s.available)
  const auth = session?.id === board.userId
  const [url, setUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [items, setItems] = useState<Awaited<ReturnType<typeof links>>['links']>([])
  useEffect(() => {
    if (auth)
      links()
        .then((d) => setItems(d.links))
        .catch(() => setError('Could not list active links.'))
  }, [auth])
  async function action(cloud: boolean, remove?: string) {
    setBusy(true)
    setCopied(false)
    setUrl('')
    setError('')
    try {
      if (remove) await revoke(remove)
      else if (cloud) setUrl(address('share=' + (await publish(snapshot(board))).code))
      else setUrl(address('view=' + (await encodeSnapshot(snapshot(board)))))
      if (cloud) setItems((await links()).links)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create this link.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title="Share tier list" close={close}>
      <fieldset className="cloud-stack" disabled={busy}>
        <p>
          Anyone with the link can view “{board.name}” and compare rankings. It includes the list name, tier
          labels and ranked items. Future edits stay private.
        </p>
        <button className="primary" onClick={() => void action(false)}>
          <Link />
          Create portable link
        </button>
        <p className="text-sm">
          The snapshot is stored in the link itself. It can’t be revoked. Long links may be cut off by
          messaging apps.
        </p>
        {available &&
          (auth ? (
            <button className="secondary" onClick={() => void action(true)}>
              Create revocable cloud link
            </button>
          ) : (
            <button
              className="link"
              onClick={() => {
                close()
                showCloud(true)
              }}
            >
              Sign in for revocable links
            </button>
          ))}
        {url && (
          <div className="share-url">
            <input
              aria-label="Share link"
              className="text-field"
              readOnly
              value={url}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              className="link"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url)
                  setCopied(true)
                } catch {
                  setError('Select the link and copy it manually.')
                }
              }}
            >
              {copied ? <Check /> : <Copy />}
              {copied ? 'Copied' : 'Copy link'}
            </button>
            <a className="link ml-auto" href={url} target="_blank" rel="noreferrer">
              Preview <ExternalLink />
            </a>
          </div>
        )}
        {!!items.length && (
          <>
            <div className="small-title">Your active cloud links</div>
            <div className="links-list">
              {items.map((item) => (
                <div className="flex items-center gap-2" key={item.code}>
                  <button
                    className="truncate"
                    onClick={() => {
                      setCopied(false)
                      setUrl(address('share=' + item.code))
                    }}
                  >
                    {item.name}
                  </button>
                  <small className="ml-auto muted">{new Date(item.created).toLocaleDateString()}</small>
                  <button
                    className="icon"
                    title="Revoke link"
                    aria-label="Revoke link"
                    onClick={() => void action(true, item.code)}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </fieldset>
    </Modal>
  )
}

export function SharedView({ hash }: { hash: string }) {
  const [shared, load] = useState<Snapshot>()
  const [error, fail] = useState('')
  const [items, set] = useState<Record<number, Anime>>({})
  const [index, select] = useState(-1)
  const [page, next] = useState(0)
  const [loading, setLoading] = useState(false)
  const [retry, reload] = useState(0)
  const { board, others } = useApp()
  useEffect(() => {
    const [key, value] = hash.slice(1).split('=')
    const task = key === 'view' ? decodeSnapshot(value) : view(value)
    task.then(load).catch(() => fail('This link is invalid, unavailable or has been revoked.'))
  }, [hash])
  const ids = shared?.tiers.flatMap((t) => t.ids) ?? []
  useEffect(() => {
    if (!shared || !ids.length) return
    const controller = new AbortController()
    const signal = controller.signal
    const batch = ids.slice(page * 50, (page + 1) * 50)
    if (!batch.length) return
    setLoading(true)
    fail('')
    lookup(shared.kind, batch, signal)
      .then((found) => {
        if (!signal.aborted)
          set((before) => ({ ...before, ...Object.fromEntries(found.map((a) => [a.id, a])) }))
      })
      .catch(() => {
        if (!signal.aborted) fail('Could not load artwork. AniList links are still available.')
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [shared, page, retry])
  const lists = board ? [board, ...others].filter((b) => (b.kind ?? 'anime') === shared?.kind) : []
  const local = lists[index]
  const rows = local && shared ? compare(shared, snapshot(local)) : []
  function poster(id: number, n: number) {
    const item = items[id]
    return (
      <a
        key={id}
        className="shared-poster"
        target="_blank"
        rel="noreferrer"
        href={'https://anilist.co/' + shared!.kind + '/' + id}
        title={item?.title || '#' + id}
      >
        <div>{item ? <Cover anime={item} /> : <span>#{id}</span>}</div>
        <span>
          {n + 1}. {item?.title || '#' + id}
        </span>
      </a>
    )
  }
  return (
    <main className="shared">
      <header className="flex items-center justify-between">
        <Brand />
        <a className="secondary" href={location.pathname}>
          <ArrowLeft />
          My workspace
        </a>
      </header>
      {error && (
        <p role="alert" className="error">
          {error}{' '}
          {shared && (
            <button className="link" onClick={() => reload((n) => n + 1)}>
              Retry
            </button>
          )}
        </p>
      )}
      {!shared ? (
        !error && <p>Opening shared list…</p>
      ) : (
        <>
          <div className="shared-title">
            <div>
              <div className="small-title">
                Shared {mediaNames[shared.kind].toLowerCase()} · {ids.length} ranked
              </div>
              <h1>{shared.name}</h1>
            </div>
            {!!lists.length && (
              <label>
                Compare with
                <select value={index} onChange={(e) => select(+e.target.value)}>
                  <option value={-1}>View only</option>
                  {lists.map((b, i) => (
                    <option key={b.id} value={i}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {local ? (
            <>
              <p>
                {rows.length} ranked in common · {ids.length - rows.length} only in this share ·{' '}
                {local.tiers.flatMap((t) => t.ids).length - rows.length} only in yours
              </p>
              <div className="compare-row muted">
                <span>Title</span>
                <span>Shared ranking</span>
                <span>Your ranking</span>
              </div>
              {rows.map((r) => (
                <div key={r.id} className="compare-row">
                  <a target="_blank" rel="noreferrer" href={'https://anilist.co/' + shared.kind + '/' + r.id}>
                    {items[r.id]?.title || '#' + r.id}
                  </a>
                  {[r.left, r.right].map(({ tier, position }, i) => (
                    <span key={i}>
                      <b style={{ background: tier.color, color: contrast(tier.color) }}>{tier.name}</b> #
                      {position}
                    </span>
                  ))}
                </div>
              ))}
            </>
          ) : (
            shared.tiers.map((t, i) => (
              <section key={i} className="shared-row">
                <strong style={{ background: t.color, color: contrast(t.color) }}>{t.name}</strong>
                <div>{t.ids.map(poster)}</div>
              </section>
            ))
          )}
          {ids.length > (page + 1) * 50 && (
            <button className="secondary my-4" disabled={loading} onClick={() => next((n) => n + 1)}>
              Load more artwork
            </button>
          )}
        </>
      )}
    </main>
  )
}

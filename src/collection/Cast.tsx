import { useEffect, useRef, useState } from 'react'
import { Check, Search } from 'lucide-react'
import { useApp, addSource } from '../store'
import { characters, searchManga } from '../anilist/catalog'
import { Cover, Modal } from '../ui'
import type { Anime } from '../ranking/model'

const modes = { cast: 'From anime', favorites: 'Favorites', search: 'Search' }
type Mode = keyof typeof modes
export function Cast({ close }: { close: () => void }) {
  const profile = useApp((s) => s.collection!)
  const manga = useApp((s) => s.board?.kind === 'manga')
  const [mode, select] = useState<Mode>(manga ? 'search' : 'cast')
  const [term, search] = useState('')
  const [title, setTitle] = useState(0)
  const [main, toggle] = useState(true)
  const [page, setPage] = useState(0)
  const [more, setMore] = useState(false)
  const [items, setItems] = useState<Anime[]>([])
  const [chosen, choose] = useState<number[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  function reset() {
    active.current?.abort()
    setPage(0)
    setMore(false)
    setItems([])
    choose([])
    setMessage('')
    setBusy(false)
  }
  const options = Object.values(profile.anime).filter(
    (a) =>
      !a.unavailable &&
      [a.title, a.english, a.native].some((t) => t?.toLowerCase().includes(term.trim().toLowerCase())),
  )
  const id = title || options[0]?.id
  async function fetchNext() {
    if (busy || (mode === 'search' && !term.trim()) || (mode === 'cast' && !id) || (page && !more)) return
    const controller = (active.current = new AbortController())
    setBusy(true)
    setMessage('')
    try {
      const result = manga
        ? await searchManga(term.trim(), page + 1, controller.signal)
        : await characters(
            mode,
            mode === 'cast' ? id : profile.userId,
            term.trim(),
            main,
            page + 1,
            controller.signal,
          )
      if (controller.signal.aborted) return
      setPage(page + 1)
      setMore(result.more)
      const incoming = result.items.filter((a) => !items.some((v) => v.id === a.id))
      setItems([...items, ...incoming])
      if (mode !== 'search') choose([...chosen, ...incoming.map((a) => a.id)])
      if (!result.items.length)
        setMessage(manga ? 'No manga found. Try another title.' : 'No characters found. Try another source.')
    } catch (e) {
      if (!controller.signal.aborted)
        setMessage(e instanceof Error ? e.message : 'Could not fetch characters.')
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  const add = () => {
    const name =
      mode === 'cast'
        ? profile.anime[id].title.slice(0, 256)
        : mode === 'favorites'
          ? 'AniList favorites'
          : 'Handpicked'
    const key = mode === 'cast' ? 'cast-' + id : mode
    addSource(
      { key, name, custom: false, ids: chosen },
      items.filter((a) => chosen.includes(a.id)),
    )
    close()
  }
  return (
    <Modal title={manga ? 'Add manga' : 'Add characters'} className="cast" close={close}>
      {!manga && (
        <div className="segments">
          {(Object.keys(modes) as Mode[]).map((m) => (
            <button
              key={m}
              aria-pressed={m === mode}
              onClick={() => {
                reset()
                select(m)
                search('')
                setTitle(0)
              }}
            >
              {modes[m]}
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void fetchNext()
        }}
        className="cloud-stack"
      >
        {mode !== 'favorites' && (
          <input
            className="text-field"
            value={term}
            placeholder={
              mode === 'cast' ? 'Filter your anime collection' : manga ? 'Manga title' : 'Character name'
            }
            aria-label={mode === 'cast' ? 'Filter anime' : manga ? 'Manga title' : 'Character name'}
            onChange={(e) => {
              reset()
              search(e.target.value)
              setTitle(0)
            }}
          />
        )}
        {mode === 'cast' && (
          <>
            <select
              aria-label="Anime title"
              value={id ?? ''}
              onChange={(e) => {
                reset()
                setTitle(+e.target.value)
              }}
            >
              {options.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={main}
                onChange={(e) => {
                  reset()
                  toggle(e.target.checked)
                }}
              />
              Main characters only
            </label>
          </>
        )}
        {(!page || more) && (
          <button
            className="secondary"
            disabled={busy || (mode === 'search' && !term.trim()) || (mode === 'cast' && !id)}
          >
            <Search />
            {busy
              ? 'Loading…'
              : page
                ? 'Load more'
                : mode === 'cast'
                  ? 'Load cast'
                  : mode === 'search'
                    ? manga
                      ? 'Find manga'
                      : 'Find characters'
                    : 'Load favorites'}
          </button>
        )}
      </form>
      {message && (
        <p className="mt-3" role="status">
          {message}
        </p>
      )}
      {!!items.length && (
        <>
          <div className="flex gap-4 my-3">
            <button className="link" onClick={() => choose(items.map((a) => a.id))}>
              Select all
            </button>
            <button className="link" onClick={() => choose([])}>
              Deselect all
            </button>
          </div>
          <div className="cast-grid">
            {items.map((a) => (
              <button
                aria-pressed={chosen.includes(a.id)}
                key={a.id}
                onClick={() =>
                  choose(chosen.includes(a.id) ? chosen.filter((n) => n !== a.id) : [...chosen, a.id])
                }
              >
                <Cover anime={a} />
                <span>
                  {a.title}
                  <small>{a.role}</small>
                </span>
                {chosen.includes(a.id) && <Check />}
              </button>
            ))}
          </div>
          <div className="actions">
            <button className="primary" disabled={busy || !chosen.length} onClick={add}>
              Add selected ({chosen.length})
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}

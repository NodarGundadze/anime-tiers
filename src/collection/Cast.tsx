import { useEffect, useRef, useState } from 'react'
import { Check, Search, ChevronsDown } from 'lucide-react'
import { batch } from '../anilist/client'
import { useApp, addSources } from '../store'
import { characters, searchManga } from '../anilist/catalog'
import { Cover, Modal } from '../ui'
import { Dropdown } from '../Dropdown'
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
  const [multiple, multi] = useState(false)
  const [series, pick] = useState<number[]>([])
  const [index, setIndex] = useState(0)
  const membership = useRef(new Map<number, Set<number>>())
  const [more, setMore] = useState(false)
  const [items, setItems] = useState<Anime[]>([])
  const [chosen, choose] = useState<number[]>([])
  const selectedIds = new Set(chosen)
  const selectedTitles = new Set(series)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  function reset() {
    active.current?.abort()
    setPage(0)
    setIndex(0)
    membership.current.clear()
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
  const titles = mode === 'cast' ? (multiple ? series : id ? [id] : []) : [profile.userId]
  const started = page > 0 || index > 0
  const disabled = busy || (mode === 'search' && !term.trim()) || !titles.length
  function cancel() {
    active.current?.abort()
    setBusy(false)
    setMessage('Stopped loading. Your current selection is kept.')
  }
  async function fetchNext(all = false) {
    if (disabled || (started && !more)) return
    const controller = (active.current = new AbortController())
    const { signal } = controller
    const next = batch(signal, setMessage)
    setBusy(true)
    const loaded = new Map(items.map((a) => [a.id, a]))
    const selected = new Set(chosen)
    let current = index,
      at = page
    try {
      do {
        const sourceId = titles[current]
        const result = await next(
          (titles.length > 1 ? 'Anime ' + (current + 1) + ' of ' + titles.length + ' · ' : '') +
            loaded.size +
            ' loaded · Page ' +
            (at + 1) +
            '…',
          () =>
            manga
              ? searchManga(term.trim(), at + 1, signal)
              : characters(mode, sourceId, term.trim(), main, at + 1, signal),
        )
        signal.throwIfAborted()
        const ids = membership.current.get(sourceId) ?? new Set<number>()
        const before = ids.size
        for (const a of result.items) {
          ids.add(a.id)
          if (!loaded.has(a.id) && mode !== 'search') selected.add(a.id)
          if (!loaded.has(a.id) || a.role === 'Main') loaded.set(a.id, a)
        }
        membership.current.set(sourceId, ids)
        if (result.more && ids.size > before) at++
        else {
          current++
          at = 0
        }
        setIndex(current)
        setPage(at)
        setMore(current < titles.length)
        setItems([...loaded.values()])
        choose([...selected])
      } while (all && current < titles.length)
      setMessage(
        loaded.size
          ? ''
          : manga
            ? 'No manga found. Try another title.'
            : 'No characters found. Try another source.',
      )
    } catch (e) {
      if (!signal.aborted) setMessage(e instanceof Error ? e.message : 'Could not load this selection.')
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  const add = () => {
    const selected = new Set(chosen)
    const sources = [...membership.current]
      .map(([sourceId, ids]) => ({
        key: mode === 'cast' ? 'cast-' + sourceId : mode,
        name:
          mode === 'cast'
            ? profile.anime[sourceId].title.slice(0, 256)
            : mode === 'favorites'
              ? 'AniList favorites'
              : 'Handpicked',
        ids: [...ids].filter((id) => selected.has(id)),
        custom: false,
      }))
      .filter((s) => s.ids.length > 0)
    addSources(
      sources,
      items.filter((a) => selected.has(a.id)),
    )
    close()
  }
  return (
    <Modal title={manga ? 'Add manga' : 'Add characters'} className="cast" close={close}>
      {!manga && (
        <div className="segments">
          {(Object.keys(modes) as Mode[])
            .filter((m) => m !== 'favorites' || !profile.source)
            .map((m) => (
              <button
                key={m}
                aria-pressed={m === mode}
                onClick={() => {
                  reset()
                  select(m)
                  search('')
                  setTitle(0)
                  multi(false)
                  pick([])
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
          void fetchNext(multiple)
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
              if (!multiple) reset()
              search(e.target.value)
              setTitle(0)
            }}
          />
        )}
        {mode === 'cast' && (
          <>
            {multiple ? (
              <div className="series-picker">
                <div className="flex items-center gap-3">
                  <b>{series.length} selected</b>
                  <button
                    type="button"
                    className="link ml-auto"
                    onClick={() => {
                      reset()
                      pick([...new Set([...series, ...options.map((a) => a.id)])])
                    }}
                  >
                    Select filtered
                  </button>
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      reset()
                      pick([])
                    }}
                  >
                    Clear
                  </button>
                </div>
                <div>
                  {options.map((a) => (
                    <label key={a.id}>
                      <input
                        type="checkbox"
                        checked={selectedTitles.has(a.id)}
                        onChange={(e) => {
                          reset()
                          pick(e.target.checked ? [...series, a.id] : series.filter((n) => n !== a.id))
                        }}
                      />
                      {a.title}
                    </label>
                  ))}
                  {!options.length && <p>No matching anime.</p>}
                </div>
              </div>
            ) : (
              <Dropdown
                label="Anime title"
                value={id}
                options={options.map((a) => [a.id, a.title] as const)}
                onChange={(id) => {
                  reset()
                  setTitle(id)
                }}
              />
            )}
            <div className="flex items-center justify-between">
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
              <button
                type="button"
                className="link"
                onClick={() => {
                  reset()
                  multi(!multiple)
                  pick([])
                  search('')
                  setTitle(0)
                }}
              >
                {multiple ? 'Single anime' : 'Select multiple'}
              </button>
            </div>
          </>
        )}
        {busy ? (
          <div className="import-status" role="status">
            <span>{message}</span>
            <button type="button" className="link ml-auto" onClick={cancel}>
              Cancel
            </button>
          </div>
        ) : (
          (!started || more) && (
            <div className="cast-load">
              {!multiple && (
                <button className="secondary" disabled={disabled}>
                  <Search />
                  {started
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
              {mode !== 'search' && (
                <button
                  type="button"
                  className="secondary"
                  disabled={disabled}
                  onClick={() => void fetchNext(true)}
                >
                  <ChevronsDown />
                  Load all
                </button>
              )}
            </div>
          )
        )}
      </form>
      {!busy && message && (
        <p className="mt-3" role="status">
          {message}
        </p>
      )}
      {!!items.length && (
        <>
          <div className="flex gap-4 my-3">
            <button disabled={busy} className="link" onClick={() => choose(items.map((a) => a.id))}>
              Select all
            </button>
            <button disabled={busy} className="link" onClick={() => choose([])}>
              Deselect all
            </button>
          </div>
          <div className="cast-grid">
            {items.map((a) => (
              <button
                disabled={busy}
                aria-pressed={selectedIds.has(a.id)}
                key={a.id}
                onClick={() =>
                  choose(selectedIds.has(a.id) ? chosen.filter((n) => n !== a.id) : [...chosen, a.id])
                }
              >
                <Cover anime={a} />
                <span>
                  {a.title}
                  <small>{a.role}</small>
                </span>
                {selectedIds.has(a.id) && <Check />}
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

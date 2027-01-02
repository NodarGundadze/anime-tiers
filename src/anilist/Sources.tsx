import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ChartNoAxesColumn,
  ChevronDown,
  FileUp,
  ListFilter,
  LoaderCircle,
  Monitor,
} from 'lucide-react'
import { Dropdown } from '../Dropdown'
import { Modal, selectOnFocus } from '../ui'
import { mediaNames, type Anime, type Chart, type Collection, type MalEntry } from '../ranking/model'
import { openLocal, notify } from '../store'
import { loadChart, rankingNames } from './charts'
import { findById, malCollection, matchMal, type MalImport } from './mal'

const genres = [
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Ecchi',
  'Fantasy',
  'Horror',
  'Mahou Shoujo',
  'Mecha',
  'Music',
  'Mystery',
  'Psychological',
  'Romance',
  'Sci-Fi',
  'Slice of Life',
  'Sports',
  'Supernatural',
  'Thriller',
]
const formats = {
  anime: [
    ['TV', 'TV series'],
    ['TV_SHORT', 'TV short'],
    ['MOVIE', 'Movie'],
    ['SPECIAL', 'Special'],
    ['OVA', 'OVA'],
    ['ONA', 'ONA'],
    ['MUSIC', 'Music'],
  ],
  manga: [
    ['MANGA', 'Manga'],
    ['NOVEL', 'Novel'],
    ['ONE_SHOT', 'One-shot'],
  ],
} as const

function useImport() {
  const active = useRef<AbortController | null>(null)
  const [busy, progress] = useState('')
  const [error, fail] = useState('')
  function stop() {
    active.current?.abort()
    progress('')
  }
  useEffect(() => () => active.current?.abort(), [])
  async function run(
    start: string,
    work: (signal: AbortSignal, report: (s: string) => void) => Promise<void>,
  ) {
    stop()
    const controller = (active.current = new AbortController())
    fail('')
    progress(start)
    try {
      await work(controller.signal, progress)
    } catch (e) {
      if (!controller.signal.aborted)
        fail(e instanceof Error ? e.message : 'Import failed. Please try again.')
    } finally {
      if (!controller.signal.aborted) progress('')
    }
  }
  const status = busy ? (
    <div className="import-status" role="status">
      <LoaderCircle className="animate-spin" />
      <span>{busy}</span>
      <button className="link" type="button" onClick={stop}>
        Cancel
      </button>
    </div>
  ) : error ? (
    <p className="error" role="alert">
      {error}
    </p>
  ) : null
  return { busy, run, status }
}

export function TopLists({ done }: { done?: () => void }) {
  const [kind, category] = useState<Chart['kind']>('anime')
  const [order, rank] = useState<Chart['order']>('SCORE_DESC')
  const [amount, setAmount] = useState('100')
  const [genre, filter] = useState('')
  const [format, setFormat] = useState('')
  const [from, start] = useState('')
  const [to, end] = useState('')
  const { busy, run, status } = useImport()
  const characters = kind === 'character'
  const invalid = !characters && !!from && !!to && +from > +to
  return (
    <form
      className="chart-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (busy || invalid) return
        void run('Opening chart…', async (signal, report) => {
          const chart: Chart = {
            type: 'top',
            kind,
            limit: +amount,
            order: characters ? 'FAVOURITES_DESC' : order,
            ...(!characters && {
              genre: genre || undefined,
              format: format || undefined,
              from: Number(from) || undefined,
              to: Number(to) || undefined,
            }),
          }
          const data = await loadChart(chart, signal, report)
          signal.throwIfAborted()
          await openLocal(data, ['chart'])
          if (data.count < chart.limit) notify('Loaded all ' + data.count + ' available matches.')
          done?.()
        })
      }}
    >
      <fieldset disabled={!!busy}>
        <div className="source-row">
          <div>
            <span>Category</span>
            <Dropdown
              label="Category"
              value={kind}
              options={Object.entries(mediaNames) as [Chart['kind'], string][]}
              onChange={(value) => {
                category(value)
                setFormat('')
              }}
            />
          </div>
          <div>
            <span>Ranked by</span>
            {characters ? (
              <div className="chart-fixed">
                <ChartNoAxesColumn />
                Most favorited
              </div>
            ) : (
              <Dropdown
                label="Ranked by"
                value={order}
                options={Object.entries(rankingNames) as [Chart['order'], string][]}
                onChange={rank}
              />
            )}
          </div>
        </div>
        <div className="amount-label">
          <label htmlFor="chart-size">List size</label>
          <span>Presets or custom</span>
        </div>
        <div className="chart-amount">
          {[25, 50, 100, 250, 500].map((n) => (
            <button
              type="button"
              key={n}
              aria-pressed={amount === String(n)}
              onClick={() => setAmount(String(n))}
            >
              {n}
            </button>
          ))}
          <input
            id="chart-size"
            type="number"
            min={1}
            max={20000}
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            {...selectOnFocus}
          />
        </div>
        {!characters && (
          <details className="chart-filters">
            <summary>
              <ListFilter />
              Filters
              {[genre, format, from || to].filter(Boolean).length > 0
                ? ' · ' + [genre, format, from || to].filter(Boolean).length
                : ''}
              <ChevronDown />
            </summary>
            <div className="source-row">
              <div>
                <span>Genre</span>
                <Dropdown
                  label="Genre"
                  value={genre}
                  onChange={filter}
                  options={[['', 'All genres'], ...genres.map((g) => [g, g] as const)]}
                />
              </div>
              <div>
                <span>Format</span>
                <Dropdown
                  label="Format"
                  value={format}
                  onChange={setFormat}
                  options={[['', 'All formats'], ...formats[kind]]}
                />
              </div>
              <label>
                From year
                <input
                  type="number"
                  min={1800}
                  max={9999}
                  placeholder="Any"
                  value={from}
                  onChange={(e) => start(e.target.value)}
                />
              </label>
              <label>
                To year
                <input
                  type="number"
                  min={1800}
                  max={9999}
                  placeholder="Any"
                  value={to}
                  onChange={(e) => end(e.target.value)}
                />
              </label>
            </div>
          </details>
        )}
      </fieldset>
      {invalid && <p className="error">The end year must be at least the start year.</p>}
      {status}
      {!busy && (
        <button className="primary source-action" disabled={invalid || !amount}>
          Load top {amount} <ArrowRight />
        </button>
      )}
      <p className="source-caption">
        <Monitor />
        Saved in this browser · Refresh manually
      </p>
    </form>
  )
}

function ManualMatch({
  entry,
  kind,
  existing,
  apply,
  close,
}: {
  entry: MalEntry
  kind: MalImport['kind']
  existing: Set<number>
  apply: (item: Anime) => void
  close: () => void
}) {
  const [id, change] = useState('')
  const [item, show] = useState<Anime>()
  const { busy, run, status } = useImport()
  return (
    <Modal title="Match a title" close={close}>
      <p className="mb-4">{entry.title}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void run('Checking AniList…', async (signal) => {
            const match = await findById(kind, id, signal)
            signal.throwIfAborted()
            if (existing.has(match.id)) throw Error('This title is already in your collection.')
            show(match)
          })
        }}
      >
        <label>
          AniList {kind} ID or URL
          <input
            className="text-field"
            autoFocus
            required
            value={id}
            disabled={!!busy}
            onChange={(e) => {
              change(e.target.value)
              show(undefined)
            }}
          />
        </label>
        {status}
        {item && (
          <p className="mt-4">
            <b>{item.title}</b> {item.year}
          </p>
        )}
        <div className="actions">
          <button className="secondary" type="button" onClick={close}>
            Back
          </button>
          {item ? (
            <button className="primary" type="button" onClick={() => apply(item)}>
              Confirm match
            </button>
          ) : (
            <button className="primary" disabled={!!busy || !id.trim()}>
              Check title
            </button>
          )}
        </div>
      </form>
    </Modal>
  )
}

export function ReviewMal({
  initial,
  close,
  accept,
}: {
  initial: MalImport
  close: () => void
  accept: (data: Collection) => void
}) {
  const [data, edit] = useState(initial)
  const [target, match] = useState<MalEntry>()
  const missing = data.entries.filter((e) => !data.matched.has(e))
  return (
    <Modal title="Review MyAnimeList import" close={close} className="mal-review">
      <label>
        Collection name
        <input
          className="text-field"
          value={data.name}
          maxLength={60}
          onChange={(e) => edit({ ...data, name: e.target.value })}
        />
      </label>
      <p className="mt-4">
        {data.matched.size} of {data.entries.length} {data.kind} matched · {missing.length} unmatched
      </p>
      {missing.length > 0 && (
        <>
          <p className="text-sm my-3">
            Match these titles by AniList ID or URL. Unmatched titles stay in this collection for later
            review.
          </p>
          <div className="missing-list">
            {missing.map((entry, i) => (
              <div key={i}>
                <span>{entry.title}</span>
                <button className="link" onClick={() => match(entry)}>
                  Match
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="actions">
        <button className="secondary" onClick={close}>
          Back
        </button>
        <button
          className="primary"
          disabled={!data.matched.size || !data.name.trim()}
          onClick={() => accept(malCollection({ ...data, name: data.name.trim() }))}
        >
          Choose lists <ArrowRight />
        </button>
      </div>
      {target && (
        <ManualMatch
          entry={target}
          kind={data.kind}
          existing={new Set([...data.matched.values()].map((a) => a.id))}
          close={() => match(undefined)}
          apply={(item) => {
            edit({ ...data, matched: new Map(data.matched).set(target, item) })
            match(undefined)
          }}
        />
      )}
    </Modal>
  )
}

export function MatchRemaining({
  profile,
  save,
  close,
}: {
  profile: Collection
  save: (next: Collection, key: string) => void
  close: () => void
}) {
  const [target, match] = useState<MalEntry>()
  const source = profile.source
  if (source?.type !== 'mal') return null
  return (
    <Modal title="Unmatched titles" close={close}>
      <div className="missing-list">
        {source.unmatched.map((entry, i) => (
          <div key={i}>
            <span>{entry.title}</span>
            <button className="link" onClick={() => match(entry)}>
              Match
            </button>
          </div>
        ))}
      </div>
      {target && (
        <ManualMatch
          entry={target}
          kind={profile.kind === 'manga' ? 'manga' : 'anime'}
          existing={new Set(Object.values(profile.anime).map((a) => a.id))}
          close={() => match(undefined)}
          apply={(item) => {
            const extra = malCollection({
              name: profile.name,
              entries: [target],
              kind: profile.kind === 'manga' ? 'manga' : 'anime',
              matched: new Map([[target, item]]),
            })
            const group = extra.lists[0]
            const lists = profile.lists.some((l) => l.key === group.key)
              ? profile.lists.map((l) => (l.key === group.key ? { ...l, ids: [...l.ids, item.id] } : l))
              : [...profile.lists, group]
            save(
              {
                ...profile,
                source: { ...source, unmatched: source.unmatched.filter((e) => e !== target) },
                lists,
                anime: { ...profile.anime, ...extra.anime },
                count: profile.count + 1,
              },
              group.key,
            )
            match(undefined)
            if (source.unmatched.length === 1) close()
          }}
        />
      )}
    </Modal>
  )
}

export function MalFile({ accept }: { accept: (data: Collection) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [drag, over] = useState(false)
  const [review, show] = useState<MalImport>()
  const { busy, run, status } = useImport()
  function read(file?: File) {
    if (!file || busy) return
    void run('Reading export…', async (signal, report) => {
      const result = await matchMal(file, signal, report)
      signal.throwIfAborted()
      show(result)
    })
  }
  return (
    <div className="mal-file">
      <input
        ref={input}
        type="file"
        accept=".xml,.gz,application/xml,application/gzip"
        hidden
        aria-label="MyAnimeList file"
        onChange={(e) => {
          read(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <button
        className={'drop-file' + (drag ? ' drag-over' : '')}
        disabled={!!busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          over(true)
        }}
        onDragLeave={() => over(false)}
        onDrop={(e) => {
          e.preventDefault()
          over(false)
          read(e.dataTransfer.files[0])
        }}
      >
        <FileUp />
        <b>Drop a MyAnimeList export here</b>
        <span>Anime or manga · .xml or .xml.gz</span>
        <strong>Choose file</strong>
      </button>
      {status}
      <p className="source-caption">
        Your file stays here. Only IDs and media type go to AniList for matching.
      </p>
      <a
        className="link mt-3"
        href="https://myanimelist.net/panel.php?go=export"
        rel="noreferrer"
        target="_blank"
      >
        Export from MyAnimeList <ArrowRight />
      </a>
      {review && <ReviewMal initial={review} close={() => show(undefined)} accept={accept} />}
    </div>
  )
}

import { contrast } from '../ranking/contrast'
import { memo, useMemo, useEffect, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowUpRight,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Search,
  Shuffle,
  Scan,
  Rows3,
  CalendarDays,
  CheckCheck,
  ChevronRight,
  CornerUpLeft,
  ExternalLink,
  GripVertical,
  ListFilter,
  RefreshCw,
  SkipForward,
  Star,
  Tv,
  UsersRound,
  BookOpen,
  Undo2,
} from 'lucide-react'
import { useHandle } from '../ranking/drag'
import { Trailer } from './Trailer'
import { order, rankedMatches, shuffle } from './order'
import { titleOf, orderOptions, place, type Anime, type queueFor } from '../ranking/model'
import { Dropdown } from '../Dropdown'
import { fetchGenres } from '../anilist/client'
import { preferences, changeBoard, useApp } from '../store'
import { Cover, Modal } from '../ui'

export function Metadata({ anime }: { anime: Anime }) {
  const { scores, year, episodes } = useApp((s) => s.prefs)
  return (
    <div className="metadata flex items-center">
      {anime.chartRank && !anime.unavailable && (
        <span className="chart-rank" title="Chart position">
          #{anime.chartRank}
        </span>
      )}
      {scores && anime.score && (
        <span className="score" title={anime.chartRank ? 'AniList average score' : 'Personal score'}>
          <Star fill="currentColor" />
          {anime.score}
        </span>
      )}
      {year && anime.year && (
        <span>
          <CalendarDays />
          {anime.year}
        </span>
      )}
      {episodes && anime.episodes != null && (
        <span>
          {anime.kind === 'manga' ? <BookOpen /> : <Tv />}
          {anime.episodes} {anime.kind === 'manga' ? 'ch' : 'ep'}
        </span>
      )}
      {anime.kind === 'character' && (
        <>
          {anime.role && <span>{anime.role}</span>}
          <span>
            <Star />
            {anime.popularity ?? 0} favorites
          </span>
        </>
      )}
      {anime.unavailable && <span>Unavailable</span>}
    </div>
  )
}

function Titles({ anime }: { anime: Anime }) {
  const { language, alternate } = useApp((s) => s.prefs)
  const title = titleOf(anime, language)
  const other = title === anime.title ? anime.english : anime.title
  return (
    <>
      <h3>{title}</h3>
      {alternate && other && title.toLowerCase() !== other.toLowerCase() && (
        <div className="english">{other}</div>
      )}
    </>
  )
}

const genreCache = new Map<number, string[]>()

function Genres({ anime }: { anime: Anime }) {
  const { id, genres } = anime
  const [loaded, setLoaded] = useState(() => genreCache.get(id))
  useEffect(() => {
    if (genres || loaded) return
    const controller = new AbortController()
    fetchGenres(id, controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return
        genreCache.set(id, items)
        setLoaded(items)
      })
      .catch(() => {
        // Keep the cached details usable offline. Try again on the next open.
      })
    return () => controller.abort()
  }, [id, genres, loaded])
  const items = genres ?? loaded
  if (!items?.length) return null
  return (
    <ul className="detail-genres" aria-label="Genres">
      {items.map((genre) => (
        <li key={genre}>{genre}</li>
      ))}
    </ul>
  )
}

export function AnimeInfo({ anime, close }: { anime: Anime; close: () => void }) {
  const tiers = useApp((s) => s.board!.tiers)
  const row = tiers.find((t) => t.ids.includes(anime.id))
  return (
    <Modal
      title={
        anime.kind === 'character'
          ? 'Character details'
          : anime.kind === 'manga'
            ? 'Manga details'
            : 'Anime details'
      }
      close={close}
      className="info-dialog"
    >
      <div className="detail-grid">
        <div className="detail-art">
          <Cover anime={anime} />
        </div>
        <div>
          <Titles anime={anime} />
          <Metadata anime={anime} />
          {anime.progress && <p className="mb-3 text-sm">MyAnimeList progress · {anime.progress}</p>}
          {anime.kind !== 'character' && <Genres key={anime.id} anime={anime} />}
          <div className="flex gap-5">
            <Trailer anime={anime} />
            <a
              target="_blank"
              rel="noreferrer"
              href={'https://anilist.co/' + (anime.kind ?? 'anime') + '/' + anime.id}
              className="link"
            >
              View on AniList <ExternalLink />
            </a>
          </div>
        </div>
      </div>
      {anime.unavailable && (
        <p className="notice-text">
          This title is no longer on the imported lists. Its saved position is preserved.
        </p>
      )}
      {anime.kind === 'character' ? (
        <>
          <p className="mt-4">{anime.appearances?.join(' · ')}</p>
          <details className="my-4">
            <summary className="link">Show biography · possible spoilers</summary>
            <p className="synopsis">{anime.description || 'Biography unavailable.'}</p>
          </details>
        </>
      ) : (
        <p className="synopsis">{anime.description || 'No synopsis available.'}</p>
      )}
      <div className="small-title mb-3">{row ? 'Move to tier' : 'Rank in tier'}</div>
      <div className="choices flex flex-wrap gap-2">
        {tiers.map((t) => (
          <button
            key={t.key}
            className={t === row ? 'chosen' : ''}
            style={{ backgroundColor: t.color, color: contrast(t.color) }}
            onClick={() => {
              if (row !== t) changeBoard((b) => place(b, anime.id, { key: t.key }))
              close()
            }}
          >
            {t.name}
          </button>
        ))}
      </div>
      {row && (
        <button
          className="link mt-5"
          onClick={() => {
            changeBoard((b) => place(b, anime.id, 'collection'))
            close()
          }}
        >
          <CornerUpLeft />
          Return to collection
        </button>
      )}
    </Modal>
  )
}

type OpenInfo = (id: number) => void
const AnimeCard = memo(function AnimeCard({
  anime,
  open,
  skipped,
}: {
  anime: Anime
  open: OpenInfo
  skipped: boolean
}) {
  const { language, synopsis, compact } = useApp((s) => s.prefs)
  const { handle, isDragging } = useHandle({ type: 'anime', id: anime.id })
  return (
    <article className={'anime-card' + (isDragging ? ' lifting' : '')}>
      <div
        {...handle}
        className="card-body"
        aria-label={titleOf(anime, language)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') open(anime.id)
        }}
        onClick={() => open(anime.id)}
      >
        <div className="card-art">
          <Cover anime={anime} />
        </div>
        <div className="card-info min-w-0">
          <GripVertical className="card-grip" />
          <Titles anime={anime} />
          <Metadata anime={anime} />
          {anime.kind === 'character' ? (
            <p>{anime.appearances?.join(' · ')}</p>
          ) : (
            synopsis && !compact && <p>{anime.description || 'No synopsis available.'}</p>
          )}
        </div>
      </div>
      <Trailer anime={anime} small />
      <div className="card-actions flex items-center">
        <button className="link" onClick={() => open(anime.id)}>
          Details <ChevronRight />
        </button>
        <a
          href={'https://anilist.co/' + (anime.kind ?? 'anime') + '/' + anime.id}
          aria-label="View on AniList"
          title="View on AniList"
          rel="noreferrer"
          target="_blank"
        >
          AniList <ArrowUpRight />
        </a>
        <button
          className="ml-auto"
          onClick={() => changeBoard((b) => place(b, anime.id, skipped ? 'collection' : 'skip'))}
        >
          {skipped ? (
            <>
              <Undo2 />
              Restore
            </>
          ) : (
            <>
              <SkipForward />
              Skip
            </>
          )}
        </button>
      </div>
    </article>
  )
})

function FocusCard({ anime, open }: { anime: Anime; open: OpenInfo }) {
  const tiers = useApp((s) => s.board!.tiers)
  return (
    <article className="focus-card">
      <div className="focus-art">
        <Cover anime={anime} />
      </div>
      <Titles anime={anime} />
      <Metadata anime={anime} />
      <div className="choices flex flex-wrap gap-2">
        {tiers.map((t) => (
          <button
            key={t.key}
            style={{ backgroundColor: t.color, color: contrast(t.color) }}
            onClick={() => changeBoard((b) => place(b, anime.id, { key: t.key }))}
          >
            {t.name}
          </button>
        ))}
      </div>
      <div className="flex gap-4 my-4">
        <button className="link" onClick={() => open(anime.id)}>
          Details <ChevronRight />
        </button>
        <Trailer anime={anime} />
        <button className="link ml-auto" onClick={() => changeBoard((b) => place(b, anime.id, 'skip'))}>
          <SkipForward />
          Skip
        </button>
      </div>
      <p>
        {anime.kind === 'character'
          ? anime.appearances?.join(' · ')
          : anime.description || 'No synopsis available.'}
      </p>
    </article>
  )
}

export function CollectionPanel({
  queue,
  findRanked,
  cast,
  lists,
  open,
  refresh,
  busy,
  returning,
}: {
  queue: ReturnType<typeof queueFor>
  findRanked: (query: string) => void
  cast: () => void
  lists: () => void
  open: OpenInfo
  refresh: () => void
  busy: boolean
  returning: boolean
}) {
  const profile = useApp((s) => s.active!)
  const manga = profile.kind === 'manga'
  const character = profile.kind === 'character'
  const canAdd = !profile.source && (character || manga)
  const fromFile = profile.source?.type === 'mal'
  const unmatched = profile.source?.type === 'mal' ? profile.source.unmatched.length : 0
  const noun = character ? 'characters' : profile.kind === 'manga' ? 'manga' : 'anime'
  const included = useApp((s) => s.board!.included)
  const [later, setLater] = useState(false)
  const settings = useApp((s) => s.prefs)
  const prefs = useMemo(
    () =>
      character && ['date', 'rating'].includes(settings.sort)
        ? { ...settings, sort: 'original' as const }
        : settings,
    [settings, character],
  )
  const [search, find] = useState('')
  const tiers = useApp((s) => s.board!.tiers)
  const matches = useMemo(
    () => rankedMatches(tiers, profile.anime, search).length,
    [tiers, profile.anime, search],
  )
  const [focus, setFocus] = useState(false)
  const [random, randomize] = useState<Map<number, number>>()
  const source = later ? queue.skipped : queue.unranked
  const shuffled = later ? undefined : random
  const ids = useMemo(
    () => order(source, profile.anime, prefs, search, shuffled),
    [source, profile, prefs, search, shuffled],
  )
  const ascending = (prefs.sort === 'title' || prefs.sort === 'original') !== prefs.reverse
  const reverse = { checked: prefs.reverse, toggle: () => preferences({ reverse: !prefs.reverse }) }
  useEffect(() => {
    randomize(undefined)
  }, [prefs.sort, prefs.reverse])
  const old =
    !character &&
    profile.count > 0 &&
    profile.anime[profile.lists.find((l) => l.ids.length)?.ids[0] ?? -1]?.native === undefined
  const viewport = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({
    count: focus ? 0 : ids.length,
    getScrollElement: () => viewport.current,
    estimateSize: () => (prefs.compact ? 107 : 196),
    getItemKey: (index) => ids[index],
    overscan: 4,
  })
  const focusedId = focus ? ids[0] : undefined
  useEffect(() => {
    viewport.current?.scrollTo(0, 0)
  }, [later, included, search, shuffled, prefs.sort, prefs.reverse, focus, focusedId])
  useEffect(() => virtual.measure(), [virtual, prefs.compact])

  return (
    <aside
      className={'collection' + (prefs.compact ? ' compact' : '') + (returning ? ' returning' : '')}
      aria-label="Collection"
    >
      <div className="collection-head">
        <div className="flex items-center gap-2">
          <h2>{character ? 'Characters' : profile.kind === 'manga' ? 'Manga' : 'Collection'}</h2>
          <span className="pill">{profile.count.toLocaleString()}</span>
          {canAdd && (
            <button
              className="icon ml-auto"
              onClick={cast}
              aria-label={manga ? 'Choose manga' : 'Choose characters'}
              title={manga ? 'Add manga' : 'Add characters'}
            >
              {manga ? <BookOpen /> : <UsersRound />}
            </button>
          )}
          {unmatched > 0 && (
            <button className="link ml-auto" title="Match remaining titles" onClick={refresh}>
              {unmatched} unmatched
            </button>
          )}
          {!fromFile &&
            (profile.source || !character || Object.values(profile.anime).some((a) => a.unavailable)) && (
              <button
                className="icon ml-auto"
                aria-label="Refresh collection"
                disabled={busy}
                onClick={refresh}
                title={'Refresh collection · Last updated ' + new Date(profile.fetchedAt).toLocaleString()}
              >
                <RefreshCw className={busy ? 'animate-spin' : ''} />
              </button>
            )}
          <button
            className={'secondary' + (fromFile && !unmatched ? ' ml-auto' : '')}
            disabled={!profile.lists.length}
            onClick={lists}
          >
            <ListFilter />
            Lists <span>{profile.lists.filter((l) => included.includes(l.key)).length}</span>
          </button>
        </div>
        <div className="search-tools">
          <label className="search-box">
            <Search />
            <input
              type="search"
              placeholder={'Search ' + noun}
              aria-label={'Search ' + noun}
              value={search}
              onChange={(e) => find(e.target.value)}
            />
          </label>
          <Dropdown
            label={'Sort ' + noun}
            value={shuffled ? undefined : prefs.sort}
            placeholder="Shuffled"
            options={orderOptions(profile)}
            onChange={(sort) => {
              randomize(undefined)
              preferences({ sort })
            }}
            reverse={shuffled ? undefined : reverse}
          />
          {!shuffled && (
            <button
              className="icon sort-direction"
              title={
                prefs.sort === 'original'
                  ? 'Reverse list order'
                  : ascending
                    ? 'Sort descending'
                    : 'Sort ascending'
              }
              aria-label="Reverse sort"
              aria-pressed={prefs.reverse}
              onClick={reverse.toggle}
            >
              {ascending ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />}
            </button>
          )}
        </div>
        <div className="tabs flex">
          <button aria-pressed={!later} onClick={() => setLater(false)}>
            Unranked <span>{queue.unranked.length.toLocaleString()}</span>
          </button>
          <button
            aria-pressed={later}
            onClick={() => {
              setFocus(false)
              setLater(true)
            }}
          >
            Skipped <span>{queue.skipped.length.toLocaleString()}</span>
          </button>
          <div className="ml-auto flex controls">
            {!later && (
              <button
                className="icon"
                title={'Shuffle remaining ' + noun}
                aria-label={'Shuffle remaining ' + noun}
                disabled={source.length < 2}
                onClick={() => randomize(shuffle(source))}
              >
                <Shuffle />
              </button>
            )}
            <button
              className="icon"
              aria-pressed={focus}
              title={focus ? 'Exit focus mode' : 'Focus mode'}
              aria-label={focus ? 'Exit focus mode' : 'Focus mode'}
              onClick={() => {
                setLater(false)
                setFocus(!focus)
              }}
            >
              {focus ? <Rows3 /> : <Scan />}
            </button>
          </div>
        </div>
      </div>
      {matches > 0 && (
        <button className="ranked-link link" onClick={() => findRanked(search)}>
          <Search />
          {matches === 1 ? 'View 1 ranked match' : 'View ' + matches + ' ranked matches'}
          <ChevronRight className="ml-auto" />
        </button>
      )}
      {old && (
        <button className="link py-2" onClick={refresh} disabled={busy}>
          Refresh for popularity, native titles and trailers
        </button>
      )}
      {profile.capped && <p className="px-5 py-2">AniList returned the latest 11,000 items.</p>}
      <div ref={viewport} data-scroll className="cards-scroll">
        {ids.length && focus ? (
          <FocusCard key={ids[0]} anime={profile.anime[ids[0]]} open={open} />
        ) : ids.length > 0 ? (
          <>
            <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
              {virtual.getVirtualItems().map((item) => (
                <div
                  className="virtual-row"
                  key={item.key}
                  ref={virtual.measureElement}
                  data-index={item.index}
                  style={{ transform: 'translateY(' + item.start + 'px)' }}
                >
                  <AnimeCard anime={profile.anime[ids[item.index]]} open={open} skipped={later} />
                </div>
              ))}
            </div>
            {later && !search && (
              <button
                onClick={() =>
                  changeBoard((b) => {
                    const restored = new Set(queue.skipped)
                    return { ...b, skipped: b.skipped.filter((id) => !restored.has(id)) }
                  })
                }
                className="secondary w-full"
              >
                <Undo2 />
                Restore all skipped
              </button>
            )}
          </>
        ) : search.trim() ? (
          <div className="empty">
            <Search />
            <b>
              No matching {later ? 'skipped' : 'unranked'} {noun}
            </b>
            <button className="link" onClick={() => find('')}>
              Clear search
            </button>
          </div>
        ) : (
          <div className="empty">
            <CheckCheck />
            <b>
              {later
                ? 'Nothing skipped'
                : character && !profile.count
                  ? 'Build your cast'
                  : manga && !profile.count
                    ? 'Build your reading list'
                    : 'No unranked ' + noun}
            </b>
            <p>
              {later
                ? 'Skipped items will appear here.'
                : profile.source
                  ? 'Review your included lists or move a poster back to the collection.'
                  : character
                    ? 'Choose an anime, load favorites or search by name.'
                    : manga
                      ? 'Search for a title or refresh your AniList manga.'
                      : 'Review skipped titles or include more lists.'}
            </p>
            {!later && (
              <button className="link" onClick={canAdd ? cast : lists}>
                {!canAdd ? 'Choose lists' : character ? 'Add characters' : 'Add manga'}
              </button>
            )}
          </div>
        )}
      </div>
      {returning && (
        <div className="return-hint">
          <Undo2 /> Drop to return to collection
        </div>
      )}
    </aside>
  )
}

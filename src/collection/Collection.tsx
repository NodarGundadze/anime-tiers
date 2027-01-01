import { memo, useEffect, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowUpRight,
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
  Undo2,
} from 'lucide-react'
import { useHandle } from '../ranking/drag'
import { place, type Anime, type queueFor } from '../ranking/model'
import { changeBoard, useApp } from '../store'
import { Cover, Modal } from '../ui'

export function Metadata({ anime }: { anime: Anime }) {
  const scores = useApp((s) => s.prefs.scores)
  return (
    <div className="metadata flex items-center">
      {scores && anime.score && (
        <span className="score" title="Personal score">
          <Star fill="currentColor" />
          {anime.score}
        </span>
      )}
      {anime.year && (
        <span>
          <CalendarDays />
          {anime.year}
        </span>
      )}
      {anime.episodes != null && (
        <span>
          <Tv />
          {anime.episodes} ep
        </span>
      )}
      {anime.unavailable && <span>Unavailable</span>}
    </div>
  )
}

function Titles({ anime }: { anime: Anime }) {
  return (
    <>
      <h3>{anime.title}</h3>
      {anime.english && anime.title.toLowerCase() !== anime.english.toLowerCase() && (
        <div className="english">{anime.english}</div>
      )}
    </>
  )
}

export function AnimeInfo({ anime, close }: { anime: Anime; close: () => void }) {
  const tiers = useApp((s) => s.board!.tiers)
  const row = tiers.find((t) => t.ids.includes(anime.id))
  return (
    <Modal title="Anime details" close={close} className="info-dialog">
      <div className="detail-grid">
        <div className="detail-art">
          <Cover anime={anime} />
        </div>
        <div>
          <Titles anime={anime} />
          <Metadata anime={anime} />
          <a target="_blank" rel="noreferrer" href={'https://anilist.co/anime/' + anime.id} className="link">
            View on AniList <ExternalLink />
          </a>
        </div>
      </div>
      {anime.unavailable && (
        <p className="notice-text">
          This title is no longer on the imported lists. Its saved position is preserved.
        </p>
      )}
      <p className="synopsis">{anime.description || 'No synopsis available.'}</p>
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

export function contrast(color: string) {
  const channels = [1, 3, 5]
    .map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)))
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2] > 0.19 ? '#141525' : '#fff'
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
  const { handle, isDragging } = useHandle({ type: 'anime', id: anime.id })
  return (
    <article className={'anime-card' + (isDragging ? ' lifting' : '')}>
      <div
        {...handle}
        className="card-body"
        aria-label={anime.title}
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
          <p>{anime.description || 'No synopsis available.'}</p>
        </div>
      </div>
      <div className="card-actions flex items-center">
        <button className="link" onClick={() => open(anime.id)}>
          Details <ChevronRight />
        </button>
        <a
          href={'https://anilist.co/anime/' + anime.id}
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

export function CollectionPanel({
  queue,
  lists,
  open,
  refresh,
  busy,
  returning,
}: {
  queue: ReturnType<typeof queueFor>
  lists: () => void
  open: OpenInfo
  refresh: () => void
  busy: boolean
  returning: boolean
}) {
  const profile = useApp((s) => s.collection!)
  const included = useApp((s) => s.board!.included)
  const [later, setLater] = useState(false)
  const ids = later ? queue.skipped : queue.unranked
  const viewport = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({
    count: ids.length,
    getScrollElement: () => viewport.current,
    estimateSize: () => 196,
    getItemKey: (index) => ids[index],
    overscan: 4,
  })
  useEffect(() => {
    viewport.current?.scrollTo(0, 0)
  }, [later, included])

  return (
    <aside className={'collection' + (returning ? ' returning' : '')} aria-label="Collection">
      <div className="collection-head">
        <div className="flex items-center gap-2">
          <h2>Collection</h2>
          <span className="pill">{profile.count.toLocaleString()}</span>
          <button
            className="icon ml-auto"
            aria-label="Refresh collection"
            disabled={busy}
            onClick={refresh}
            title={'Refresh collection · Last updated ' + new Date(profile.fetchedAt).toLocaleString()}
          >
            <RefreshCw className={busy ? 'animate-spin' : ''} />
          </button>
          <button className="secondary" onClick={lists}>
            <ListFilter />
            Lists <span>{profile.lists.filter((l) => included.includes(l.key)).length}</span>
          </button>
        </div>
        <div className="tabs flex">
          <button aria-pressed={!later} onClick={() => setLater(false)}>
            Unranked <span>{queue.unranked.length.toLocaleString()}</span>
          </button>
          <button aria-pressed={later} onClick={() => setLater(true)}>
            Skipped <span>{queue.skipped.length.toLocaleString()}</span>
          </button>
        </div>
      </div>
      {profile.capped && <p className="px-5 py-2">AniList returned the latest 11,000 anime.</p>}
      <div ref={viewport} data-scroll className="cards-scroll">
        {ids.length > 0 ? (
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
            {later && (
              <button
                onClick={() =>
                  changeBoard((b) => ({
                    ...b,
                    skipped: b.skipped.filter((id) => !queue.skipped.includes(id)),
                  }))
                }
                className="secondary w-full"
              >
                <Undo2 />
                Restore all skipped
              </button>
            )}
          </>
        ) : (
          <div className="empty">
            <CheckCheck />
            <b>{later ? 'Nothing skipped' : 'No unranked anime'}</b>
            <p>
              {later ? 'Skipped anime will appear here.' : 'Review skipped titles or include more lists.'}
            </p>
            {!later && (
              <button className="link" onClick={lists}>
                Choose lists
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

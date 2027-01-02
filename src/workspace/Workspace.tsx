import { useEffect, useMemo, useState, type PointerEvent } from 'react'
import { Statistics } from './Statistics'
import { Cast } from '../collection/Cast'
import { CloudButton } from '../cloud/Cloud'
import { ShareDialog } from '../cloud/Sharing'
import { lookup } from '../anilist/catalog'
import { Library as LibraryIcon, BarChart3, Share2 } from 'lucide-react'
import { Library } from './Library'
import { ExportDialog } from './ExportDialog'
import {
  Undo2,
  Redo2,
  Download,
  Maximize,
  Minimize,
  PanelLeft,
  Check,
  ChevronDown,
  LoaderCircle,
  Plus,
  RotateCcw,
  Settings as Gear,
} from 'lucide-react'
import {
  restoreItems,
  travel,
  changeBoard,
  notify,
  preferences,
  refreshBoard,
  saveMatches,
  useApp,
} from '../store'
import { importCollection } from '../anilist/client'
import { ListPicker, Collections } from '../anilist/Import'
import { MatchRemaining } from '../anilist/Sources'
import { loadChart } from '../anilist/charts'
import { AnimeInfo, CollectionPanel } from '../collection/Collection'
import { RankingDrag } from '../ranking/drag'
import { queueFor } from '../ranking/model'
import { Tiers } from '../ranking/Tiers'
import { useRankedSearch } from '../ranking/RankedSearch'
import { Avatar, Brand, Help, Modal } from '../ui'
import { Confirm, Settings, TierDialog } from './Dialogs'

function SaveStatus() {
  const saving = useApp((s) => s.saving)
  if (saving === 'failed')
    return (
      <button className="error" onClick={() => preferences({})}>
        Save failed · Retry
      </button>
    )
  if (saving === 'conflict') return <span className="error">Changed in another tab · Reload to resume</span>
  return (
    <span className="saved">
      {saving === 'saving' ? (
        <>
          <LoaderCircle className="animate-spin" />
          Saving…
        </>
      ) : (
        <>
          <Check />
          Saved locally
        </>
      )}
    </span>
  )
}

function useWidth(swapped: boolean) {
  const pref = useApp((s) => s.prefs.width)
  const [value, resize] = useState(pref)
  useEffect(() => resize(pref), [pref])
  const [screen, setScreen] = useState(innerWidth)
  useEffect(() => {
    const listener = () => setScreen(innerWidth)
    addEventListener('resize', listener)
    return () => removeEventListener('resize', listener)
  }, [])
  const minimum = Math.max(20, Math.ceil((346 / screen) * 100))
  const clamp = (n: number) => Math.min(55, Math.max(minimum, Math.round(n)))
  const width = clamp(value)
  function save(width: number) {
    resize(width)
    preferences({ width })
  }
  const pointerWidth = (e: PointerEvent) => clamp(((swapped ? screen - e.clientX : e.clientX) / screen) * 100)
  const divider = (
    <div
      role="separator"
      tabIndex={0}
      className="divider"
      aria-label="Collection width"
      title="Drag to resize · Double-click to reset"
      aria-valuemin={minimum}
      aria-valuemax={55}
      aria-valuenow={width}
      aria-orientation="vertical"
      onDoubleClick={() => save(33)}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) resize(pointerWidth(e))
      }}
      onPointerUp={(e) => save(pointerWidth(e))}
      onPointerCancel={() => resize(pref)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault()
          save(clamp(width + ((e.key === 'ArrowLeft') !== swapped ? -1 : 1)))
        }
      }}
    />
  )
  return { width, divider, minimum, resize }
}

export function Workspace() {
  const profile = useApp((s) => s.active!)
  const root = useApp((s) => s.collection!)
  const board = useApp((s) => s.board!)
  const ranked = useRankedSearch()
  const prefs = useApp((s) => s.prefs)
  const undo = useApp((s) => s.past.length > 0)
  const redo = useApp((s) => s.future.length > 0)
  const { width, divider, minimum, resize } = useWidth(prefs.swapped)
  const [full, setFull] = useState(false)
  const hidden = prefs.collapsed || full
  const columns = hidden
    ? 'minmax(0,1fr)'
    : prefs.swapped
      ? 'minmax(0,1fr) 0 ' + width + '%'
      : width + '% 0 minmax(0,1fr)'
  function fullscreen() {
    setFull(!full)
    if (full && document.fullscreenElement) void document.exitFullscreen()
    if (!full) void document.documentElement.requestFullscreen?.().catch(() => {})
  }
  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === document.documentElement)
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open], .dragging, input.number'))
        setFull(false)
    }
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  const [modal, setModal] = useState<
    | 'lists'
    | 'settings'
    | 'profile'
    | 'reset'
    | 'add'
    | 'library'
    | 'export'
    | 'share'
    | 'stats'
    | 'cast'
    | 'matches'
  >()
  const [info, open] = useState<number>()
  const [editing, edit] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [task, setTask] = useState<AbortController>()
  const [message, progress] = useState('')
  useEffect(() => () => task?.abort(), [task])
  const canSwitch = useApp((s) => s.saving === 'saved')
  const queue = useMemo(() => queueFor(profile.lists, board), [profile, board])
  const percent = queue.total ? (queue.ranked / queue.total) * 100 : 0
  const close = () => {
    setModal(undefined)
    edit(undefined)
    open(undefined)
  }
  const lists = () => setModal('lists')
  // Only hydrate the current board. Defer larger libraries to explicit refreshes.
  useEffect(() => {
    if (profile.source) return
    if (board.kind !== 'character' && board.kind !== 'manga') return
    const controller = new AbortController()
    const missing = [
      ...new Set([...board.tiers.flatMap((t) => t.ids), ...(board.sources?.flatMap((s) => s.ids) ?? [])]),
    ]
      .filter((id) => profile.anime[id]?.unavailable)
      .slice(0, 50)
    async function restore() {
      try {
        if (board.kind === 'manga' && !profile.fetchedAt)
          refreshBoard(await importCollection(profile.userId, controller.signal, undefined, true))
        if (missing.length) {
          const items = await lookup(board.kind!, missing, controller.signal)
          if (!controller.signal.aborted) restoreItems(profile.userId, items)
        }
      } catch {
        if (!controller.signal.aborted) notify('Some artwork is unavailable. Refresh to try again.')
      }
    }
    void restore()
    return () => controller.abort()
  }, [board.id])
  async function refresh() {
    if (profile.source?.type === 'mal') return setModal('matches')
    setBusy(true)
    const controller = new AbortController()
    try {
      if (profile.source?.type === 'top') {
        setTask(controller)
        const next = await loadChart(profile.source, controller.signal, progress)
        if (!controller.signal.aborted) {
          refreshBoard({ ...next, userId: profile.userId, name: profile.name })
          notify('Chart updated · ' + next.count + ' items. Existing ranks were kept.')
        }
        return
      }
      if (board.kind === 'character') {
        const ids = Object.values(profile.anime)
          .filter((a) => a.unavailable)
          .slice(0, 50)
          .map((a) => a.id)
        if (ids.length)
          restoreItems(profile.userId, await lookup('character', ids, AbortSignal.timeout(20000)))
        else setModal('cast')
        return
      }
      const next = await importCollection(profile.userId, undefined, undefined, board.kind === 'manga')
      refreshBoard(next)
      if (board.kind === 'manga') {
        const missing = Object.values(profile.anime)
          .filter((a) => a.unavailable && !next.anime[a.id])
          .slice(0, 50)
          .map((a) => a.id)
        if (missing.length)
          restoreItems(profile.userId, await lookup('manga', missing, AbortSignal.timeout(20000)))
      }
      notify(`Collection refreshed · ${next.count} ${board.kind === 'manga' ? 'manga' : 'anime'}`)
    } catch (e) {
      if (!controller.signal.aborted)
        notify(e instanceof Error ? e.message : 'Unable to refresh. Your saved collection is unchanged.')
    } finally {
      setTask(undefined)
      setBusy(false)
    }
  }
  return (
    <main className={'workspace' + (full ? ' fullscreen' : '')}>
      <header className="topbar flex items-center">
        <Brand />
        <div className="history flex gap-1">
          <button
            className="icon"
            aria-label="Tier library"
            title="Tier library"
            onClick={() => setModal('library')}
          >
            <LibraryIcon />
          </button>
          <button
            className="icon"
            disabled={!undo}
            aria-label="Undo"
            title="Undo"
            onClick={() => travel('past')}
          >
            <Undo2 />
          </button>
          <button
            className="icon"
            disabled={!redo}
            aria-label="Redo"
            title="Redo"
            onClick={() => travel('future')}
          >
            <Redo2 />
          </button>
          <button
            className="icon"
            title={hidden ? 'Show collection' : 'Hide collection'}
            aria-label={hidden ? 'Show collection' : 'Hide collection'}
            onClick={() => preferences({ collapsed: !hidden })}
          >
            <PanelLeft style={{ transform: prefs.swapped ? 'scaleX(-1)' : undefined }} />
          </button>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <SaveStatus />
          {!root.source && <CloudButton />}
          <button
            className="icon"
            title="Share tier list"
            aria-label="Share tier list"
            onClick={() => setModal('share')}
          >
            <Share2 />
          </button>
          <button className="primary export" onClick={() => setModal('export')}>
            <Download />
            Export
          </button>
          <Help compact />
          <button
            className="icon"
            title="Settings"
            aria-label="Settings"
            onClick={() => setModal('settings')}
          >
            <Gear />
          </button>
          <button
            className="account"
            title="Collections"
            aria-label={'Collections · ' + root.name}
            disabled={busy || !canSwitch}
            onClick={() => setModal('profile')}
          >
            <Avatar profile={profile} />
            <span className="truncate">
              <small>Collections</small>
              {root.name}
            </span>
            <ChevronDown />
          </button>
        </div>
      </header>
      <RankingDrag>
        {(drag) => (
          <div
            className={
              'panels' +
              (drag ? ' dragging' : '') +
              (prefs.swapped ? ' swapped' : '') +
              (hidden ? ' collapsed' : '')
            }
            style={{ gridTemplateColumns: columns }}
          >
            <CollectionPanel
              key={board.id}
              findRanked={ranked.start}
              queue={queue}
              open={open}
              lists={lists}
              cast={() => setModal('cast')}
              busy={busy}
              refresh={refresh}
              returning={
                drag?.source.type === 'anime' &&
                drag.target?.key === 'collection' &&
                board.tiers.some((t) => t.ids.includes(drag.source.type === 'anime' ? drag.source.id : -1))
              }
            />
            {divider}
            <section className="ranking">
              <header className="ranking-head flex items-center">
                {ranked.toolbar || (
                  <>
                    <h2>
                      <button
                        className="board-name"
                        title="Manage tier lists"
                        aria-label={'Manage tier lists · ' + board.name}
                        onClick={() => setModal('library')}
                      >
                        <span className="truncate">{board.name}</span>
                        <ChevronDown />
                      </button>
                    </h2>
                    <div className="progress flex items-center gap-3">
                      <span>
                        <b>{queue.ranked}</b> / {queue.total} ranked
                      </span>
                      <div>
                        <div style={{ width: percent + '%' }} />
                      </div>
                    </div>
                    {ranked.button}
                    <button
                      className="icon"
                      title="Ranking statistics"
                      aria-label="Ranking statistics"
                      onClick={() => setModal('stats')}
                    >
                      <BarChart3 />
                    </button>
                    <button className="secondary add-tier" onClick={() => setModal('add')}>
                      <Plus />
                      Add tier
                    </button>
                    <button
                      className="icon"
                      onClick={() => setModal('reset')}
                      title="Reset rankings"
                      aria-label="Reset rankings"
                    >
                      <RotateCcw />
                    </button>
                  </>
                )}
                <button
                  className="icon"
                  aria-label={full ? 'Exit fullscreen' : 'Fullscreen tier list'}
                  title={full ? 'Exit fullscreen' : 'Fullscreen tier list'}
                  onClick={fullscreen}
                >
                  {full ? <Minimize /> : <Maximize />}
                </button>
              </header>
              <Tiers key={board.id} match={ranked.match} open={open} edit={edit} drag={drag} />
            </section>
          </div>
        )}
      </RankingDrag>
      {modal === 'share' && <ShareDialog close={close} />}
      {modal === 'stats' && <Statistics close={close} />}
      {modal === 'cast' && <Cast close={close} />}
      {modal === 'library' && <Library close={close} />}
      {modal === 'export' && <ExportDialog close={close} />}
      {modal === 'settings' && <Settings {...{ width, minimum, resize, close, lists, fullscreen }} />}
      {modal === 'profile' && <Collections close={close} />}
      {modal === 'matches' && <MatchRemaining profile={root} save={saveMatches} close={close} />}
      {task && (
        <Modal title="Refresh chart" close={() => task.abort()}>
          <p role="status">{message}</p>
          <div className="actions">
            <button className="secondary" onClick={() => task.abort()}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
      {modal === 'lists' && (
        <ListPicker
          profile={profile}
          initial={board.included}
          close={close}
          apply={(included) => {
            changeBoard((b) => ({ ...b, included }))
            close()
          }}
        />
      )}
      {modal === 'reset' && (
        <Confirm
          title="Reset rankings"
          close={close}
          message="Return all ranked and skipped items to your collection? Your custom tier names, colors and order will stay in place."
          action={() =>
            changeBoard((b) => ({ ...b, tiers: b.tiers.map((t) => ({ ...t, ids: [] })), skipped: [] }))
          }
        />
      )}
      {(modal === 'add' || editing) && (
        <TierDialog row={board.tiers.find((t) => t.key === editing)} close={close} />
      )}
      {info && profile.anime[info] && <AnimeInfo anime={profile.anime[info]} close={close} />}
    </main>
  )
}

import { useEffect, useMemo, useState, type PointerEvent } from 'react'
import { Check, ChevronDown, LoaderCircle, Plus, RotateCcw, Settings as Gear } from 'lucide-react'
import { changeBoard, notify, preferences, refreshBoard, useApp } from '../store'
import { importCollection } from '../anilist/client'
import { ListPicker, SwitchProfile } from '../anilist/Import'
import { AnimeInfo, CollectionPanel } from '../collection/Collection'
import { RankingDrag } from '../ranking/drag'
import { queueFor } from '../ranking/model'
import { Tiers } from '../ranking/Tiers'
import { Avatar, Brand, Help } from '../ui'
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

function useWidth() {
  const pref = useApp((s) => s.prefs.width)
  const [value, resize] = useState(pref)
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
  const pointerWidth = (e: PointerEvent) => clamp((e.clientX / screen) * 100)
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
          save(clamp(width + (e.key === 'ArrowLeft' ? -1 : 1)))
        }
      }}
    />
  )
  return { width, divider, minimum, resize }
}

export function Workspace() {
  const profile = useApp((s) => s.collection!)
  const board = useApp((s) => s.board!)
  const { width, divider, minimum, resize } = useWidth()
  const [modal, setModal] = useState<'lists' | 'settings' | 'profile' | 'reset' | 'add'>()
  const [info, open] = useState<number>()
  const [editing, edit] = useState<string>()
  const [busy, setBusy] = useState(false)
  const canSwitch = useApp((s) => s.saving === 'saved')
  const queue = useMemo(() => queueFor(profile.lists, board), [profile, board])
  const percent = queue.total ? (queue.ranked / queue.total) * 100 : 0
  const close = () => {
    setModal(undefined)
    edit(undefined)
    open(undefined)
  }
  const lists = () => setModal('lists')
  async function refresh() {
    setBusy(true)
    try {
      const next = await importCollection(profile.userId)
      refreshBoard(next)
      notify(`Collection refreshed · ${next.count} anime`)
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Unable to refresh. Your saved collection is unchanged.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="workspace">
      <header className="topbar flex items-center">
        <Brand />
        <div className="ml-auto flex items-center gap-2">
          <SaveStatus />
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
            title="Switch AniList profile"
            disabled={busy || !canSwitch}
            onClick={() => setModal('profile')}
          >
            <Avatar profile={profile} />
            {profile.name}
            <ChevronDown />
          </button>
        </div>
      </header>
      <RankingDrag>
        {(drag) => (
          <div
            className={'panels' + (drag ? ' dragging' : '')}
            style={{ gridTemplateColumns: width + '% 0 minmax(0,1fr)' }}
          >
            <CollectionPanel
              queue={queue}
              open={open}
              lists={lists}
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
                <h2>My tier list</h2>
                <div className="progress flex items-center gap-3">
                  <span>
                    <b>{queue.ranked}</b> / {queue.total} ranked
                  </span>
                  <div>
                    <div style={{ width: percent + '%' }} />
                  </div>
                </div>
                <button className="secondary add-tier ml-auto" onClick={() => setModal('add')}>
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
              </header>
              <Tiers open={open} edit={edit} drag={drag} />
            </section>
          </div>
        )}
      </RankingDrag>
      {modal === 'settings' && <Settings {...{ width, minimum, resize, close, lists }} />}
      {modal === 'profile' && <SwitchProfile close={close} />}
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
          message="Return all ranked and skipped anime to your collection? Your custom tier names, colors and order will stay in place."
          action={() =>
            changeBoard((b) => ({ ...b, tiers: b.tiers.map((t) => ({ ...t, ids: [] })), skipped: [] }))
          }
        />
      )}
      {(modal === 'add' || editing) && (
        <TierDialog row={board.tiers.find((t) => t.key === editing)} close={close} />
      )}
      {info && <AnimeInfo anime={profile.anime[info]} close={close} />}
    </main>
  )
}

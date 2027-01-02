import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import { importCollection } from '../anilist/client'
import { mediaNames, type Kind, newBoard } from '../ranking/model'
import { activate, changeBoard, notify, useApp } from '../store'
import { restoreBackup, uniqueName } from '../storage/backup'
import { Modal } from '../ui'
import { Dropdown } from '../Dropdown'
import { Confirm } from './Dialogs'

export function ImportBackup({ close }: { close: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  async function read(file: File) {
    try {
      if (file.size > 16 * 1024 * 1024) throw new Error('Choose an Anime Tiers backup smaller than 16 MB.')
      const text = await file.text()
      const state = useApp.getState()
      const { board, collection } = restoreBackup(text, state.collection!)
      const name = uniqueName(board.name, [state.board!, ...state.others])
      activate({ ...board, name }, false, collection)
      notify('Opened “' + name + '” as a new tier list')
      close()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to open this backup.')
    }
  }
  return (
    <>
      <input
        type="file"
        accept=".json,application/json"
        hidden
        ref={input}
        aria-label="JSON file"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void read(file)
          e.target.value = ''
        }}
      />
      <button className="link" onClick={() => input.current?.click()}>
        <Upload />
        Import JSON
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </>
  )
}

export function Library({ close }: { close: () => void }) {
  const board = useApp((s) => s.board!)
  const others = useApp((s) => s.others)
  const [mode, edit] = useState<'New tier list' | 'Rename' | 'Duplicate' | 'Delete'>()
  const profile = useApp((s) => s.collection!)
  const [kind, setKind] = useState<Kind>(profile.source ? profile.kind! : 'anime')
  const kinds = profile.source
    ? profile.kind === 'anime'
      ? (['anime', 'character'] as const)
      : [profile.kind!]
    : (Object.keys(mediaNames) as Kind[])
  const [template, setTemplate] = useState('')
  const [busy, wait] = useState(false)
  const [problem, fail] = useState('')
  const mounted = useRef(true)
  useEffect(
    () => () => {
      mounted.current = false
    },
    [],
  )
  const [name, setName] = useState('')
  const all = [board, ...others]
  const taken = all.some(
    (b) => (mode !== 'Rename' || b !== board) && b.name.toLowerCase() === name.trim().toLowerCase(),
  )
  async function create() {
    wait(true)
    fail('')
    try {
      let root = profile
      if (kind === 'manga' && !profile.source && !profile.manga?.fetchedAt) {
        const manga = await importCollection(profile.userId, undefined, undefined, true)
        if (manga.userId !== profile.userId) throw Error('Unexpected profile. Try again.')
        root = { ...profile, manga: { ...manga, anime: { ...profile.manga?.anime, ...manga.anime } } }
      }
      if (useApp.getState().board !== board || !mounted.current) return
      const base = kind === 'manga' && !root.source ? root.manga : root
      const included =
        kind === 'character' && root.kind !== 'character'
          ? []
          : kind === (board.kind ?? 'anime')
            ? board.included
            : base!.lists.map((l) => l.key)
      const next = newBoard(board.userId, included)
      const original = all.find((b) => b.id === template)
      if (original) next.tiers = original.tiers.map((t) => ({ ...t, ids: [] }))
      activate({ ...next, name: name.trim(), kind }, false, root === profile ? undefined : root)
      close()
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to open the list.')
    } finally {
      wait(false)
    }
  }
  if (mode === 'Delete')
    return (
      <Confirm
        title="Delete list"
        close={close}
        message={
          'Permanently delete “' + board.name + '” and its rankings? Your other lists will stay in place.'
        }
        action={() => activate(others[0], true)}
      />
    )
  if (mode)
    return (
      <Modal title={mode} close={close}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (taken || !name.trim() || busy) return
            if (mode === 'New tier list') {
              void create()
              return
            }
            const fields = { name: name.trim() }
            if (mode === 'Rename') changeBoard((b) => ({ ...b, ...fields }))
            else activate({ ...board, id: crypto.randomUUID(), ...fields })
            close()
          }}
        >
          <label>
            List name
            <input
              className="text-field"
              autoFocus
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {mode === 'New tier list' && (
            <fieldset disabled={busy} className="cloud-stack mt-5">
              <div className="segments">
                {kinds.map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={kind === k}
                    onClick={() => {
                      setKind(k)
                      fail('')
                    }}
                  >
                    {mediaNames[k]}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between">
                Tier template
                <Dropdown
                  label="Tier template"
                  className="max-w-52"
                  value={template}
                  onChange={setTemplate}
                  options={[['', 'Default tiers'], ...all.map((b) => [b.id, b.name] as const)]}
                />
              </div>
              <p>
                {profile.source && kind === profile.kind
                  ? 'Start with empty tiers and this saved collection.'
                  : profile.source
                    ? 'Add cast members from this collection or search by name.'
                    : kind === 'character'
                      ? 'Add cast members, favorites or individual characters after creating the list.'
                      : kind === 'manga'
                        ? 'Use your public AniList manga collection or add titles by searching.'
                        : 'Start with empty tiers and your anime collection.'}
              </p>
              {problem && (
                <p className="error" role="alert">
                  {problem}
                </p>
              )}
            </fieldset>
          )}
          {taken && (
            <p role="alert" className="error">
              A list already has this name.
            </p>
          )}
          <div className="actions">
            <button type="button" className="secondary" disabled={busy} onClick={() => edit(undefined)}>
              Back
            </button>
            <button type="submit" className="primary" disabled={taken || !name.trim() || busy}>
              {busy ? 'Loading…' : mode === 'New tier list' ? 'Create list' : mode}
            </button>
          </div>
        </form>
      </Modal>
    )
  return (
    <Modal title="Tier lists" close={close}>
      <div className="library">
        {all.map((b) => (
          <button
            key={b.id}
            aria-current={b === board}
            onClick={() => {
              if (b !== board) activate(b)
              close()
            }}
          >
            <span className="palette">
              {b.tiers.slice(0, 6).map((t) => (
                <i key={t.key} style={{ background: t.color }} />
              ))}
            </span>
            <span className="truncate">
              <b>{b.name}</b>
              <small>
                {mediaNames[b.kind ?? 'anime']} · {b.tiers.reduce((n, t) => n + t.ids.length, 0)} ranked ·{' '}
                {b.tiers.length} tiers
              </small>
            </span>
            {b === board && <Check className="ml-auto" />}
          </button>
        ))}
      </div>
      <div className="flex gap-5 my-5">
        <button
          className="link"
          onClick={() => {
            setName(board.name)
            edit('Rename')
          }}
        >
          <Pencil />
          Rename
        </button>
        <button
          className="link"
          onClick={() => {
            setName(uniqueName(board.name, all))
            edit('Duplicate')
          }}
        >
          <Copy />
          Duplicate
        </button>
        <button className="link destructive ml-auto" disabled={!others.length} onClick={() => edit('Delete')}>
          <Trash2 />
          Delete
        </button>
      </div>
      <div className="actions items-center">
        <div>
          <ImportBackup close={close} />
        </div>
        <button
          className="primary"
          onClick={() => {
            setName('')
            edit('New tier list')
          }}
        >
          <Plus />
          New tier list
        </button>
      </div>
    </Modal>
  )
}

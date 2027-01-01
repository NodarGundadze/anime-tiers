import { useRef, useState } from 'react'
import { Check, Copy, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import { newBoard } from '../ranking/model'
import { activate, changeBoard, notify, useApp } from '../store'
import { restoreBackup, uniqueName } from '../storage/backup'
import { Modal } from '../ui'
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
  const [name, setName] = useState('')
  const all = [board, ...others]
  const taken = all.some(
    (b) => (mode !== 'Rename' || b !== board) && b.name.toLowerCase() === name.trim().toLowerCase(),
  )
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
            if (taken || !name.trim()) return
            const fields = { name: name.trim() }
            if (mode === 'Rename') changeBoard((b) => ({ ...b, ...fields }))
            else
              activate({
                ...(mode === 'Duplicate'
                  ? { ...board, id: crypto.randomUUID() }
                  : newBoard(board.userId, board.included)),
                ...fields,
              })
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
          {taken && (
            <p role="alert" className="error">
              A list already has this name.
            </p>
          )}
          <div className="actions">
            <button type="button" className="secondary" onClick={() => edit(undefined)}>
              Back
            </button>
            <button type="submit" className="primary" disabled={taken || !name.trim()}>
              {mode === 'New tier list' ? 'Create list' : mode}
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
                {b.tiers.reduce((n, t) => n + t.ids.length, 0)} ranked · {b.tiers.length} tiers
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

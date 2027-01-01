import { useState } from 'react'
import { ArrowDown, ArrowUp, Check, Eraser, ListFilter, RotateCcw, Trash2 } from 'lucide-react'
import { changeBoard, preferences, useApp } from '../store'
import { Modal } from '../ui'
import { colors, defaults, reorder, type Tier } from '../ranking/model'

type Close = { close: () => void }
export function Confirm({
  title,
  message,
  action,
  close,
}: Close & {
  title: string
  message: string
  action: () => void
}) {
  return (
    <Modal title={title + '?'} close={close}>
      <p>{message}</p>
      <div className="actions">
        <button className="secondary" onClick={close}>
          Cancel
        </button>
        <button
          className="danger"
          onClick={() => {
            action()
            close()
          }}
        >
          {title}
        </button>
      </div>
    </Modal>
  )
}

export function TierDialog({ row, close }: { row?: Tier } & Close) {
  const tiers = useApp((s) => s.board!.tiers)
  const [name, setName] = useState(row?.name ?? '')
  const [color, setColor] = useState(row?.color ?? '#9ca7c7')
  const [confirm, setConfirm] = useState<'clear' | 'delete'>()
  const [index, setIndex] = useState(() => (row ? tiers.indexOf(row) : -1))
  function move(offset: number) {
    setIndex((value) => value + offset)
  }
  if (confirm && row) {
    const remove = confirm === 'delete'
    return (
      <Confirm
        close={close}
        title={remove ? 'Delete tier' : 'Clear tier'}
        message={`${remove ? 'Delete' : 'Clear'} “${row.name}”? This returns all ${row.ids.length} ranked anime to the collection. Only titles in your selected lists will appear.`}
        action={() =>
          changeBoard((b) => ({
            ...b,
            tiers: remove
              ? b.tiers.filter((t) => t !== row)
              : b.tiers.map((t) => (t === row ? { ...t, ids: [] } : t)),
          }))
        }
      />
    )
  }
  return (
    <Modal title={row ? 'Edit tier' : 'Add tier'} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          const fields = { name: name.trim(), color }
          const key = crypto.randomUUID()
          changeBoard((b) => {
            if (!row) return { ...b, tiers: [...b.tiers, { ...fields, key, ids: [] }] }
            const tiers = b.tiers.map((t) => (t === row ? { ...t, ...fields } : t))
            return reorder({ ...b, tiers }, row.key, index)
          })
          close()
          if (!row)
            requestAnimationFrame(() =>
              document.querySelector('[data-row="' + key + '"]')?.scrollIntoView({ block: 'nearest' }),
            )
        }}
      >
        <label>
          Tier name
          <input
            className="text-field"
            placeholder="Name this tier"
            value={name}
            maxLength={32}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <p className="mt-5 mb-2">Label color</p>
        <div className="swatches">
          {[...colors, '#ef83c6', '#9ca7c7'].map((c) => (
            <button
              type="button"
              key={c}
              style={{ background: c }}
              aria-label={'Use color ' + c}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
            >
              {color === c && <Check />}
            </button>
          ))}
          <input
            type="color"
            aria-label="Custom color"
            title="Custom color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
        </div>
        {row && (
          <div className="edit-options">
            <div className="flex items-center gap-2">
              Row {index + 1} of {tiers.length}
              <button
                type="button"
                className="icon ml-auto"
                disabled={!index}
                onClick={() => move(-1)}
                title="Move up"
                aria-label="Move up"
              >
                <ArrowUp />
              </button>
              <button
                type="button"
                className="icon"
                disabled={index === tiers.length - 1}
                onClick={() => move(1)}
                title="Move down"
                aria-label="Move down"
              >
                <ArrowDown />
              </button>
            </div>
            <div className="flex gap-6 mt-3">
              <button
                className="link"
                type="button"
                disabled={!row.ids.length}
                onClick={() => setConfirm('clear')}
              >
                <Eraser />
                Clear tier
              </button>
              <button
                className="link destructive"
                type="button"
                disabled={tiers.length === 1}
                onClick={() => setConfirm('delete')}
              >
                <Trash2 />
                Delete tier
              </button>
            </div>
          </div>
        )}
        <div className="actions">
          <button type="button" className="secondary" onClick={close}>
            {row ? 'Close' : 'Cancel'}
          </button>
          <button className="primary" type="submit" disabled={!name.trim()}>
            {row ? 'Save changes' : 'Add tier'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function Settings({
  close,
  lists,
  width,
  minimum,
  resize,
}: Close & {
  lists: () => void
  width: number
  minimum: number
  resize: (value: number) => void
}) {
  const prefs = useApp((s) => s.prefs)
  return (
    <Modal title="Settings" close={close}>
      <div className="small-title">Layout</div>
      <label className="flex justify-between mt-4 mb-3" htmlFor="width">
        Collection width <b aria-hidden>{width}%</b>
      </label>
      <input
        id="width"
        className="w-full accent-violet-400"
        type="range"
        min={minimum}
        max={55}
        value={width}
        onChange={(e) => resize(Number(e.target.value))}
        onKeyUp={(e) => preferences({ width: Number(e.currentTarget.value) })}
        onPointerUp={(e) => preferences({ width: Number(e.currentTarget.value) })}
      />
      <div className="small-title mt-6 mb-3">Ranking</div>
      <label className="setting">
        Show position numbers
        <input
          role="switch"
          type="checkbox"
          checked={prefs.numbers}
          onChange={(e) => preferences({ numbers: e.target.checked })}
        />
      </label>
      <div className="small-title mt-6 mb-3">Collection</div>
      <label className="setting">
        Show personal scores
        <input
          role="switch"
          type="checkbox"
          checked={prefs.scores}
          onChange={(e) => preferences({ scores: e.target.checked })}
        />
      </label>
      <button className="link my-4" onClick={lists}>
        <ListFilter />
        Choose included lists
      </button>
      <div className="actions">
        <button
          className="secondary"
          onClick={() => {
            resize(defaults.width)
            preferences(defaults)
          }}
        >
          <RotateCcw />
          Restore defaults
        </button>
        <button className="primary" onClick={close}>
          Done
        </button>
      </div>
    </Modal>
  )
}

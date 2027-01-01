import { useState } from 'react'
import { ArrowDown, ArrowUp, Check, Eraser, ListFilter, RotateCcw, Trash2 } from 'lucide-react'
import { changeBoard, preferences, useApp } from '../store'
import { Modal } from '../ui'
import {
  colors,
  defaults,
  reorder,
  sortLabels,
  type Preferences,
  type Sort,
  type Language,
  type Tier,
} from '../ranking/model'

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
  const [height, setHeight] = useState(row?.height ?? 0)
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
          const fields = { name: name.trim(), color, height: height || undefined }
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
        <div className="mt-4">
          <Size label="Minimum row height" value={height} min={80} max={320} set={setHeight} />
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

function Size({
  label,
  min,
  max,
  value,
  set,
}: {
  label: string
  min: number
  max: number
  value: number
  set: (value: number) => void
}) {
  const start = min ? min - 1 : 0
  const display = value || !min ? value + ' px' : 'Auto'
  return (
    <label className="size">
      <span>{label}</span>
      <input
        type="range"
        aria-label={label}
        min={start}
        aria-valuetext={display}
        max={max}
        value={value || start}
        onChange={(e) => set(+e.target.value < min ? 0 : +e.target.value)}
      />
      <b aria-hidden>{display}</b>
    </label>
  )
}

type ToggleKey = { [K in keyof Preferences]: Preferences[K] extends boolean ? K : never }[keyof Preferences]
export function Toggle({
  label,
  checked,
  toggle,
}: {
  label: string
  checked: boolean
  toggle: (on: boolean) => void
}) {
  return (
    <label className="setting">
      {label}
      <input role="switch" type="checkbox" checked={checked} onChange={(e) => toggle(e.target.checked)} />
    </label>
  )
}

export function Settings({
  close,
  lists,
  width,
  minimum,
  resize,
  fullscreen,
}: Close & {
  lists: () => void
  width: number
  minimum: number
  resize: (value: number) => void
  fullscreen: () => void
}) {
  const prefs = useApp((s) => s.prefs)
  const [section, select] = useState('Layout')
  const toggle = (key: ToggleKey, label: string) => (
    <Toggle label={label} checked={prefs[key]} toggle={(on) => preferences({ [key]: on })} />
  )
  const size = (key: 'poster' | 'height' | 'label' | 'gap', label: string, min: number, max: number) => (
    <Size label={label} min={min} max={max} value={prefs[key]} set={(v) => preferences({ [key]: v })} />
  )
  return (
    <Modal title="Settings" close={close} className="settings-dialog">
      <div className="segments">
        {['Layout', 'Appearance', 'Content'].map((name) => (
          <button key={name} aria-pressed={section === name} onClick={() => select(name)}>
            {name}
          </button>
        ))}
      </div>
      <div className="settings-content">
        {section === 'Layout' ? (
          <>
            <label className="flex justify-between" htmlFor="width">
              Collection width <b aria-hidden>{width}%</b>
            </label>
            <input
              id="width"
              className="w-full accent-violet-400"
              type="range"
              min={minimum}
              max={55}
              value={width}
              onChange={(e) => {
                resize(+e.target.value)
                preferences({ width: +e.target.value })
              }}
            />
            {toggle('swapped', 'Swap panels')}
            {toggle('collapsed', 'Collapse collection')}
            {toggle('compact', 'Compact cards')}
            {toggle('numbers', 'Show position numbers')}
            {toggle('titles', 'Show titles below posters')}
            <button
              className="link"
              onClick={() => {
                close()
                fullscreen()
              }}
            >
              Fullscreen tier list
            </button>
          </>
        ) : section === 'Appearance' ? (
          <>
            {toggle('light', 'Light theme')}
            <div className="flex items-center gap-3">
              Tier background
              <button
                className="link ml-auto"
                disabled={!prefs.background}
                onClick={() => preferences({ background: '' })}
              >
                Reset
              </button>
              <input
                type="color"
                aria-label="Tier background"
                value={prefs.background || (prefs.light ? '#ffffff' : '#161a29')}
                onChange={(e) => preferences({ background: e.target.value })}
              />
            </div>
            {size('poster', 'Poster width', 40, 140)}
            {size('height', 'Minimum tier height', 80, 320)}
            {size('label', 'Label width', 52, 210)}
            {size('gap', 'Poster spacing', 0, 24)}
            <p>
              Move a size slider all the way left for automatic sizing. Edit a tier to override its height.
            </p>
          </>
        ) : (
          <>
            <label>
              Preferred title
              <select
                value={prefs.language}
                onChange={(e) => preferences({ language: e.target.value as Language })}
              >
                <option value="romaji">Romaji</option>
                <option value="english">English</option>
                <option value="native">Native</option>
              </select>
            </label>
            <label>
              Default order
              <select
                value={prefs.sort}
                onChange={(e) => preferences({ sort: e.target.value as Sort, reverse: false })}
              >
                {Object.entries(sortLabels).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {toggle('alternate', 'Alternate titles')}
            {toggle('scores', 'Show personal scores')}
            {toggle('year', 'Release year')}
            {toggle('episodes', 'Episode count')}
            {toggle('synopsis', 'Synopsis on detailed cards')}
            <button className="link" onClick={lists}>
              <ListFilter />
              Choose included lists
            </button>
          </>
        )}
      </div>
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

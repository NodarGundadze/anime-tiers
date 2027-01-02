import { useState } from 'react'
import { ArrowDown, ArrowUp, Check, Eraser, ListFilter, RotateCcw, Trash2 } from 'lucide-react'
import { changeBoard, preferences, useApp } from '../store'
import { Modal, selectOnFocus } from '../ui'
import { Dropdown } from '../Dropdown'
import { colors, defaults, reorder, orderOptions, type Preferences, type Tier } from '../ranking/model'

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
        message={`${remove ? 'Delete' : 'Clear'} “${row.name}”? This returns all ${row.ids.length} ranked items to the collection. Only items in your selected lists will appear.`}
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

export function Size({
  label,
  min,
  max,
  value,
  set,
  unit = 'px',
}: {
  label: string
  min: number
  max: number
  value: number
  set: (value: number) => void
  unit?: 'px' | '%' | ''
}) {
  const [draft, edit] = useState<string>()
  const automatic = unit === 'px' && min > 0
  const start = automatic ? min - 1 : min
  const auto = automatic && value === 0
  const position = auto ? start : value
  const progress = ((position - start) / (max - start)) * 100
  const display = auto ? 'Auto' : value + (unit === 'px' ? ' px' : unit)
  function commit() {
    edit(undefined)
    if (!draft?.trim()) return
    const n = Math.round(Number(draft))
    if (!Number.isFinite(n)) return
    const next = automatic && n === 0 ? 0 : Math.max(min, Math.min(max, n))
    if (next !== value) set(next)
  }
  return (
    <div className={unit === '%' ? 'size size-wide' : 'size'}>
      <span>{label}</span>
      <input
        type="range"
        style={{ backgroundSize: progress + '% 6px, 100% 6px' }}
        aria-label={label}
        min={start}
        aria-valuetext={display}
        max={max}
        value={position}
        onChange={(e) => set(+e.target.value < min ? 0 : +e.target.value)}
      />
      <label className="size-value">
        <input
          type="text"
          inputMode="numeric"
          aria-label={unit ? label + ' value in ' + (unit === '%' ? 'percent' : 'pixels') : label}
          title={min + '–' + max + (unit ? ' ' + unit : '') + (automatic ? ' · 0 for Auto' : '')}
          placeholder={auto ? 'Auto' : undefined}
          value={draft ?? (auto ? '' : value)}
          {...selectOnFocus}
          onChange={(e) => {
            if (/^\d*$/.test(e.currentTarget.value)) edit(e.currentTarget.value)
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') {
              e.preventDefault()
              edit(undefined)
            }
          }}
        />
        {unit && (!auto || draft) && <span aria-hidden>{unit}</span>}
      </label>
    </div>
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

const sections = ['Layout', 'Appearance', 'Content'] as const
type Section = (typeof sections)[number]
const sectionKeys: Record<Section, (keyof Preferences)[]> = {
  Layout: ['width', 'swapped', 'collapsed', 'compact', 'numbers', 'titles'],
  Appearance: ['light', 'background', 'poster', 'height', 'label', 'gap'],
  Content: ['language', 'sort', 'reverse', 'alternate', 'scores', 'year', 'episodes', 'synopsis'],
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
  const active = useApp((s) => s.active!)
  const orders = orderOptions(active)
  const [section, select] = useState<Section>('Layout')
  const toggle = (key: ToggleKey, label: string) => (
    <Toggle label={label} checked={prefs[key]} toggle={(on) => preferences({ [key]: on })} />
  )
  const size = (key: 'poster' | 'height' | 'label' | 'gap', label: string, min: number, max: number) => (
    <Size label={label} min={min} max={max} value={prefs[key]} set={(v) => preferences({ [key]: v })} />
  )
  return (
    <Modal title="Settings" close={close} className="settings-dialog">
      <div className="segments">
        {sections.map((name) => (
          <button key={name} aria-pressed={section === name} onClick={() => select(name)}>
            {name}
          </button>
        ))}
      </div>
      <div className="settings-content">
        {section === 'Layout' ? (
          <>
            <Size
              label="Collection width"
              unit="%"
              min={minimum}
              max={55}
              value={width}
              set={(width) => {
                resize(width)
                preferences({ width })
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
            <p>For automatic sizing, enter 0 or drag all the way left. Poster spacing can be 0 px.</p>
          </>
        ) : (
          <>
            <div className="setting">
              Preferred title
              <Dropdown
                label="Preferred title"
                value={prefs.language}
                options={
                  [
                    ['romaji', 'Romaji'],
                    ['english', 'English'],
                    ['native', 'Native'],
                  ] as const
                }
                onChange={(language) => preferences({ language })}
              />
            </div>
            <div className="setting">
              Default order
              <Dropdown
                label="Default order"
                value={orders.some(([key]) => key === prefs.sort) ? prefs.sort : 'original'}
                options={orders}
                onChange={(sort) => preferences({ sort })}
              />
            </div>
            {toggle('reverse', 'Reverse order')}
            {toggle('alternate', 'Alternate titles')}
            {active.kind !== 'character' &&
              toggle(
                'scores',
                active.source?.type === 'top' ? 'Show average scores' : 'Show personal scores',
              )}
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
          title={'Restore ' + section + ' defaults only'}
          onClick={() => {
            if (section === 'Layout') resize(defaults.width)
            preferences(Object.fromEntries(sectionKeys[section].map((key) => [key, defaults[key]])))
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

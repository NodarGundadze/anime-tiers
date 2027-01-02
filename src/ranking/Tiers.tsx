import { memo, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Ellipsis, GripVertical, MousePointer2 } from 'lucide-react'
import { changeBoard, useApp } from '../store'
import { Cover } from '../ui'
import { contrast } from './contrast'
import { Metadata } from '../collection/Collection'
import { titleOf, place, positionIndex, type Anime, type Tier } from './model'
import { useHandle, type Preview } from './drag'

function animateOrder(grid: Element) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const previous = Array.from(grid.children, (el) => ({ el, from: el.getBoundingClientRect() }))
  requestAnimationFrame(() => {
    for (const { el, from } of previous) {
      const to = el.getBoundingClientRect()
      const x = from.left - to.left
      const y = from.top - to.top
      if ((x || y) && to.bottom > 0 && to.top < innerHeight) {
        el.animate([{ translate: x + 'px ' + y + 'px' }, { translate: '0 0' }], {
          duration: 190,
          easing: 'ease-out',
        })
      }
    }
  })
}

function Position({ index, row, anime }: { index: number; row: Tier; anime: Anime }) {
  const [editing, edit] = useState(false)
  const cancelled = useRef(false)
  const label =
    'Position of ' +
    titleOf(
      anime,
      useApp((s) => s.prefs.language),
    )
  return editing ? (
    <input
      className="number"
      aria-label={label}
      inputMode="numeric"
      defaultValue={index + 1}
      autoFocus
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || e.key === 'Enter') {
          cancelled.current = e.key === 'Escape'
          e.currentTarget.blur()
        }
      }}
      onBlur={(e) => {
        const next = positionIndex(e.target.value, row.ids.length)
        edit(false)
        if (cancelled.current || next === null || next === index) return
        animateOrder(e.currentTarget.closest('.posters')!)
        changeBoard((b) => place(b, anime.id, { key: row.key, index: next }))
        requestAnimationFrame(() =>
          document.querySelector(`[data-handle="anime"][data-move="${anime.id}"]`)?.scrollIntoView({
            block: 'nearest',
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
          }),
        )
      }}
    />
  ) : (
    <button
      className="number"
      title="Edit position"
      aria-label={label}
      onClick={() => {
        cancelled.current = false
        edit(true)
      }}
    >
      {index + 1}
    </button>
  )
}

type Open = (id: number) => void
const Poster = memo(function Poster({
  id,
  index,
  row,
  marker,
  open,
}: {
  id: number
  index: number
  row: Tier
  marker: string
  open: Open
}) {
  const anime = useApp((s) => s.active!.anime[id])
  const { numbers, titles, language } = useApp((s) => s.prefs)
  const title = titleOf(anime, language)
  const { handle, isDragging } = useHandle({ type: 'anime', id })
  const [hover, setHover] = useState<{ x: number; y: number; above: boolean }>()
  useEffect(() => {
    if (!hover) return
    const hide = () => setHover(undefined)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [hover])
  function preview(node: HTMLElement) {
    const rect = node.getBoundingClientRect()
    const above = rect.top > 135
    setHover({
      x: Math.min(window.innerWidth - 133, rect.left + rect.width / 2),
      y: above ? rect.top - 8 : rect.bottom + 8,
      above,
    })
  }

  return (
    <div className={'poster ' + marker + (isDragging ? ' lifting' : '')}>
      <button
        {...handle}
        className="cover-button"
        aria-label={title}
        onMouseEnter={(e) => preview(e.currentTarget)}
        onFocus={(e) => {
          if (e.target.matches(':focus-visible')) preview(e.target)
        }}
        onMouseLeave={() => setHover(undefined)}
        onBlur={() => setHover(undefined)}
        onClick={() => {
          setHover(undefined)
          open(id)
        }}
      >
        <Cover anime={anime} />
      </button>
      {titles && (
        <span className="poster-caption" title={title}>
          {title}
        </span>
      )}
      {anime.unavailable && (
        <span className="removed" title="No longer in this collection">
          !
        </span>
      )}
      {numbers && <Position index={index} row={row} anime={anime} />}
      {hover &&
        !isDragging &&
        createPortal(
          <div
            className="tooltip"
            style={{
              left: hover.x,
              top: hover.y,
              transform: hover.above ? 'translate(-50%,-100%)' : 'translateX(-50%)',
            }}
          >
            <b>{title}</b>
            <Metadata anime={anime} />
          </div>,
          document.body,
        )}
    </div>
  )
})

const Row = memo(function Row({
  row,
  match,
  open,
  edit,
  marker,
  first,
}: {
  row: Tier
  match?: number
  open: Open
  edit: (key: string) => void
  marker?: Preview
  first: boolean
}) {
  const { handle, isDragging } = useHandle({ type: 'tier', key: row.key })
  const slot = marker?.target?.slot
  const noun = useApp((s) =>
    s.board!.kind === 'character' ? 'characters' : s.board!.kind === 'manga' ? 'manga' : 'anime',
  )
  const movingRow = marker?.source.type === 'tier'
  const effect = movingRow ? (slot ? ' row-after' : ' row-before') : marker ? ' row-active' : ''
  return (
    <section
      data-row={row.key}
      style={{ minHeight: row.height }}
      className={'tier-row' + effect + (isDragging ? ' lifting' : '')}
      aria-label={'Tier ' + row.name}
    >
      <button
        className="tier-label"
        style={{ backgroundColor: row.color, color: contrast(row.color) }}
        aria-label={'Edit tier ' + row.name}
        title={'Edit tier ' + row.name}
        data-long={row.name.length > 3}
        onClick={() => edit(row.key)}
      >
        <span>{row.name}</span>
      </button>
      <div className="poster-area">
        <div className="posters">
          {row.ids.map((id, index) => (
            <Poster
              key={id}
              id={id}
              index={index}
              row={row}
              open={open}
              marker={
                id === match && !marker
                  ? 'ranked-match'
                  : movingRow
                    ? ''
                    : slot === index
                      ? 'slot-start'
                      : slot === row.ids.length && index === slot - 1
                        ? 'slot-end'
                        : ''
              }
            />
          ))}
        </div>
        {!row.ids.length && (first || marker) && !movingRow && (
          <div className="drop-hint">
            <MousePointer2 />
            {marker ? 'Drop here' : 'Drag ' + noun + ' here to start ranking'}
          </div>
        )}
      </div>
      <div className="row-tools">
        <button
          className="icon"
          title="Tier options"
          aria-label={row.name + ' tier options'}
          onClick={() => edit(row.key)}
        >
          <Ellipsis />
        </button>
        <span className="row-count">{row.ids.length}</span>
        <button
          {...handle}
          className="icon grip"
          title="Drag to reorder"
          aria-label={'Reorder tier ' + row.name}
        >
          <GripVertical />
        </button>
      </div>
    </section>
  )
})

export function Tiers({
  open,
  edit,
  drag,
  match,
}: {
  open: Open
  edit: (key: string) => void
  drag?: Preview
  match?: number
}) {
  const tiers = useApp((s) => s.board!.tiers)
  const { poster, height, label, gap, background } = useApp((s) => s.prefs)
  const empty = tiers.every((t) => !t.ids.length)
  return (
    <div
      className="tier-scroll"
      data-scroll
      style={
        {
          '--poster-width': poster ? poster + 'px' : undefined,
          '--tier-height': height ? height + 'px' : undefined,
          '--tier-label': label ? label + 'px' : undefined,
          '--spacing': gap + 'px',
          '--canvas': background || undefined,
          '--caption': background ? contrast(background) : undefined,
        } as React.CSSProperties
      }
    >
      {tiers.map((row, index) => (
        <Row
          key={row.key}
          row={row}
          match={match !== undefined && row.ids.includes(match) ? match : undefined}
          open={open}
          edit={edit}
          marker={drag?.target?.key === row.key ? drag : undefined}
          first={empty && !index && !drag}
        />
      ))}
    </div>
  )
}

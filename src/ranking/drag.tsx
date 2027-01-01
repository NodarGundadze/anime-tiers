import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
  type Modifier,
} from '@dnd-kit/core'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { changeBoard, useApp } from '../store'
import { Cover } from '../ui'
import { place, reorder, type Board } from './model'

type Source = { type: 'anime'; id: number } | { type: 'tier'; key: string }
type Target = { key: string; slot: number }
type Point = { x: number; y: number }
const collection = { key: 'collection', slot: 0 }

export function useHandle(source: Source) {
  const id = source.type === 'tier' ? 'tier-' + source.key : 'anime-' + source.id
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id, data: source })
  return {
    handle: {
      ...attributes,
      ...listeners,
      ref: setNodeRef,
      'data-move': source.type === 'tier' ? source.key : source.id,
      'data-handle': source.type,
    },
    isDragging,
  }
}

// A slot is a gap between posters before removing the dragged one. Keep the
// original grid stable during preview, even when a row wraps onto several lines.
function drop(board: Board, source: Source, target: Target) {
  const row = board.tiers.findIndex((t) => t.key === target.key)
  if (source.type === 'tier') {
    const start = board.tiers.findIndex((t) => t.key === source.key)
    return reorder(board, source.key, row + target.slot - Number(row >= start))
  }
  if (target.key === 'collection') return place(board, source.id, 'collection')
  if (row < 0) return board
  const start = board.tiers[row].ids.indexOf(source.id)
  const index = target.slot - Number(start >= 0 && start < target.slot)
  return place(board, source.id, { key: target.key, index })
}

function locate({ x, y }: Point, source: Source): Target | null {
  const node = document.elementFromPoint(x, y)
  if (node?.closest('.collection')) return source.type === 'anime' ? collection : null
  const row = node?.closest<HTMLElement>('[data-row]')
  if (!row) return null
  const key = row.dataset.row!
  if (source.type === 'tier') {
    const rect = row.getBoundingClientRect()
    return { key, slot: Number(y > rect.top + rect.height / 2) }
  }
  const grid = row.querySelector<HTMLElement>('.posters')!
  const count = grid.childElementCount
  if (!count) return { key, slot: 0 }
  // Search the rendered rectangles. A fractional amount of unused space at
  // the end of a flex line must never be mistaken for an extra column.
  const gap = parseFloat(getComputedStyle(grid).gap) / 2
  let low = 0,
    high = count
  while (low < high) {
    const mid = (low + high) >>> 1
    const cell = grid.children[mid].getBoundingClientRect()
    const after = y >= cell.bottom + gap || (y >= cell.top - gap && x >= cell.left + cell.width / 2)
    if (after) low = mid + 1
    else high = mid
  }
  return { key, slot: low }
}

function scrollAtEdge(point: Point) {
  const panel = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('[data-scroll]')
  if (!panel) return
  const rect = panel.getBoundingClientRect()
  const speed = Math.max(0, 55 - (rect.bottom - point.y)) - Math.max(0, 55 - (point.y - rect.top))
  if (speed) panel.scrollTop += Math.sign(speed) * Math.ceil(Math.abs(speed) * 0.28)
}

const overlayPosition: Modifier = ({ transform, activeNodeRect, activatorEvent }) => {
  if (!activeNodeRect || !(activatorEvent instanceof PointerEvent)) return transform
  return {
    ...transform,
    x: transform.x + activatorEvent.clientX - activeNodeRect.left - 33,
    y: transform.y + activatorEvent.clientY - activeNodeRect.top - 44,
  }
}

export type Preview = { source: Source; target: Target | null }

export function RankingDrag({ children }: { children: (drag?: Preview) => ReactNode }) {
  const [preview, setPreview] = useState<Preview>()
  const active = useRef<Preview | undefined>(undefined)
  const point = useRef<Point | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const profile = useApp((s) => s.collection!)
  const board = useApp((s) => s.board!)
  const source = preview?.source
  const target = preview?.target
  const tier = board.tiers.find((t) => t.key === target?.key)
  const offset = source?.type === 'anime' ? (tier?.ids.indexOf(source.id) ?? -1) : -1
  const position = target && target.slot + 1 - Number(offset >= 0 && offset < target.slot)
  const label = tier ? tier.name + (source?.type === 'anime' ? ', position ' + position : '') : 'Collection'

  function update(next?: Preview) {
    active.current = next
    setPreview(next)
  }
  function finish(cancel = false) {
    const drag = active.current
    if (drag && point.current && !cancel) {
      const to = locate(point.current, drag.source)
      if (to) changeBoard((b) => drop(b, drag.source, to))
    }
    point.current = null
    update()
  }

  useEffect(() => {
    let frame = 0
    function follow() {
      const current = active.current
      if (!point.current || !current) return
      scrollAtEdge(point.current)
      const target = locate(point.current, current.source)
      if (target?.key !== current.target?.key || target?.slot !== current.target?.slot)
        update({ source: current.source, target })
      frame = requestAnimationFrame(follow)
    }
    function move(e: PointerEvent) {
      if (!active.current || !point.current) return
      point.current = { x: e.clientX, y: e.clientY }
      if (!frame) frame = requestAnimationFrame(follow)
    }
    function cancelPointerDrag(e: KeyboardEvent) {
      // A cancelled drag must never reach the WebKit pointer-up fallback.
      if (point.current && e.key === 'Escape') {
        resetFrame()
        finish(true)
      }
    }
    function resetFrame(e?: PointerEvent) {
      if (e && point.current) {
        point.current = { x: e.clientX, y: e.clientY }
        // WebKit can deliver the entire drag before React paints the first
        // overlay. In that case dnd-kit has no measured rect and omits dragEnd.
        const drag = active.current
        setTimeout(() => {
          if (drag && active.current === drag) finish(e.type === 'pointercancel')
        }, 0)
      }
      cancelAnimationFrame(frame)
      frame = 0
    }
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', resetFrame, true)
    window.addEventListener('pointercancel', resetFrame, true)
    window.addEventListener('keydown', cancelPointerDrag, true)
    return () => {
      resetFrame()
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', resetFrame, true)
      window.removeEventListener('pointercancel', resetFrame, true)
      window.removeEventListener('keydown', cancelPointerDrag, true)
    }
  }, [])

  return (
    <DndContext
      sensors={sensors}
      accessibility={{
        screenReaderInstructions: {
          draggable: 'Open anime details to choose a tier. Use the tier options to reorder rows.',
        },
      }}
      autoScroll={false}
      onDragStart={(e) => {
        const pointer = e.activatorEvent as PointerEvent
        point.current = { x: pointer.clientX, y: pointer.clientY }
        update({ source: e.active.data.current as Source, target: null })
      }}
      onDragCancel={() => finish(true)}
      onDragEnd={() => finish()}
    >
      {children(preview)}
      <span className="sr-only" aria-live="polite">
        {target && 'Target ' + label}
      </span>
      <DragOverlay modifiers={[overlayPosition]} dropAnimation={null} style={{ pointerEvents: 'none' }}>
        {source?.type === 'anime' && (
          <div className="floating-poster">
            <Cover anime={profile.anime[source.id]} />
          </div>
        )}
        {source?.type === 'tier' && (
          <div className="floating-row">{board.tiers.find((t) => t.key === source.key)?.name}</div>
        )}
      </DragOverlay>
    </DndContext>
  )
}

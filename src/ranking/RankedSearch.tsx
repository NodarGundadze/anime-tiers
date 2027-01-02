import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react'
import { rankedMatches } from '../collection/order'
import { useApp } from '../store'
import { contrast } from './contrast'
import { titleOf } from './model'

function reveal(id: number) {
  document.querySelector(`.tier-scroll .cover-button[data-move="${id}"]`)?.scrollIntoView({
    block: 'center',
    inline: 'nearest',
  })
}

export function useRankedSearch() {
  const board = useApp((s) => s.board!)
  const anime = useApp((s) => s.active!.anime)
  const language = useApp((s) => s.prefs.language)
  const [query, setQuery] = useState<string>()
  const [selected, select] = useState<number>()
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const results = useMemo(() => rankedMatches(board.tiers, anime, query ?? ''), [board.tiers, anime, query])
  const index =
    selected === undefined
      ? 0
      : Math.max(
          0,
          results.findIndex((r) => r.id === selected),
        )
  const current = results[index]
  const title = current && titleOf(anime[current.id], language)

  useEffect(() => {
    setQuery(undefined)
    select(undefined)
  }, [board.id])
  useEffect(() => {
    if (!current) return
    // Keep the same poster selected when a move changes the order of matches.
    if (selected !== current.id) select(current.id)
  }, [current?.id, selected])
  useEffect(() => {
    if (current) reveal(current.id)
  }, [current?.id, current?.tier.key, current?.position, query])

  function start(text: string) {
    if (text === query && current) reveal(current.id)
    setQuery(text)
    select(undefined)
    input.current?.focus()
  }
  function close() {
    setQuery(undefined)
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }))
  }
  function step(by: number) {
    if (!current) return
    if (results.length === 1) return reveal(current.id)
    select(results[(index + by + results.length) % results.length].id)
  }

  const button = (
    <button
      ref={trigger}
      className="secondary find-ranked ml-auto"
      aria-label="Find ranked"
      title="Find ranked"
      onClick={() => start('')}
    >
      <Search /> <span>Find ranked</span>
    </button>
  )
  const toolbar = query !== undefined && (
    <div
      role="search"
      aria-label="Ranked items"
      className="ranked-search"
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          close()
        } else if (e.key === 'Enter' && e.target === input.current) {
          e.preventDefault()
          step(e.shiftKey ? -1 : 1)
        }
      }}
    >
      <label className="search-box">
        <Search />
        <input
          ref={input}
          type="search"
          aria-label="Search ranked"
          placeholder="Search ranked"
          value={query}
          autoFocus
          onChange={(e) => start(e.target.value)}
        />
      </label>
      <div className="ranked-result" role="status" aria-atomic="true">
        {current ? (
          <>
            <span>
              {index + 1} / {results.length}
            </span>
            <button onClick={() => reveal(current.id)} title={title + ' · Show on board'}>
              <span
                className="match-tier"
                style={{ background: current.tier.color, color: contrast(current.tier.color) }}
              >
                <span className="truncate">{current.tier.name}</span> #{current.position}
              </span>
              <span className="match-title truncate">{title}</span>
            </button>
          </>
        ) : !board.tiers.some((t) => t.ids.length) ? (
          'Nothing ranked yet'
        ) : query.trim() ? (
          'No matches'
        ) : (
          'Search all tiers'
        )}
      </div>
      <button
        className="icon"
        aria-label="Previous match"
        title="Previous match"
        disabled={results.length < 2}
        onClick={() => step(-1)}
      >
        <ChevronUp />
      </button>
      <button
        className="icon"
        aria-label="Next match"
        title="Next match"
        disabled={results.length < 2}
        onClick={() => step(1)}
      >
        <ChevronDown />
      </button>
      <button className="icon" aria-label="Close ranked search" title="Close ranked search" onClick={close}>
        <X />
      </button>
    </div>
  )
  return { button, toolbar, start, match: current?.id }
}

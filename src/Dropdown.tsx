import { useId, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDownUp, Check, ChevronDown } from 'lucide-react'

type Choice<T> = readonly [T, string]

export function Dropdown<T extends string | number>({
  label,
  value,
  options,
  onChange,
  className = '',
  placeholder = 'No matches',
  reverse,
}: {
  label: string
  value: T | undefined
  options: readonly Choice<T>[]
  onChange: (value: T) => void
  className?: string
  placeholder?: string
  reverse?: { checked: boolean; toggle: () => void }
}) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const search = useRef({ text: '', time: 0 })
  const selected = options.findIndex(([key]) => key === value)
  const current = options[selected]?.[1] ?? placeholder

  function close() {
    menu.current?.hidePopover()
    trigger.current?.focus({ preventScroll: true })
  }

  // The top layer keeps menus above scrolling panels and inside modal dialogs.
  useLayoutEffect(() => {
    if (!open) return
    const popup = menu.current!
    const anchor = trigger.current!
    search.current = { text: '', time: 0 }
    function position() {
      const rect = anchor.getBoundingClientRect()
      const below = innerHeight - rect.bottom - 16
      const above = rect.top - 16
      popup.style.minWidth = Math.max(170, rect.width) + 'px'
      popup.style.maxHeight = Math.min(320, Math.max(above, below)) + 'px'
      const up = popup.offsetHeight > below && above > below
      popup.style.top = (up ? rect.top - popup.offsetHeight - 6 : rect.bottom + 6) + 'px'
      popup.style.left = Math.max(8, Math.min(rect.left, innerWidth - popup.offsetWidth - 8)) + 'px'
    }
    position()
    const target = popup.children[Math.max(0, selected)] as HTMLElement | undefined
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest' })
    const container = anchor.closest('dialog') ?? window
    container.addEventListener('scroll', position)
    window.addEventListener('resize', position)
    return () => {
      container.removeEventListener('scroll', position)
      window.removeEventListener('resize', position)
    }
  }, [open, selected])

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={'dropdown ' + className}
        aria-label={label}
        aria-description={current}
        title={label + ' · ' + current}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        disabled={!options.length}
        popoverTarget={id}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            menu.current?.showPopover()
          }
        }}
      >
        <span>{current}</span>
        <ChevronDown />
      </button>
      <div
        ref={menu}
        id={id}
        role="menu"
        aria-label={label}
        popover="auto"
        className="dropdown-menu"
        onToggle={(e) => setOpen(e.newState === 'open')}
        onKeyDown={(e) => {
          if (e.key === 'Tab' || e.key === 'Escape') {
            if (e.key === 'Escape') e.preventDefault()
            close()
            return
          }
          const items = Array.from(e.currentTarget.querySelectorAll('button'))
          const index = items.indexOf(document.activeElement as HTMLButtonElement)
          let next: number
          if (e.key === 'ArrowDown') next = (index + 1) % items.length
          else if (e.key === 'ArrowUp') next = (index - 1 + items.length) % items.length
          else if (e.key === 'Home') next = 0
          else if (e.key === 'End') next = items.length - 1
          else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const start = e.timeStamp - search.current.time < 600 ? search.current.text : ''
            const text = start + e.key.toLowerCase()
            search.current = { text, time: e.timeStamp }
            next = options.findIndex(([, name]) => name.toLowerCase().startsWith(text))
          } else return
          e.preventDefault()
          items[next]?.focus()
        }}
      >
        {open &&
          options.map(([key, name]) => (
            <button
              type="button"
              role="menuitemradio"
              tabIndex={-1}
              aria-checked={key === value}
              key={key}
              onClick={() => {
                close()
                onChange(key)
              }}
            >
              <span>{name}</span>
              {key === value && <Check />}
            </button>
          ))}
        {open && reverse && (
          <button
            type="button"
            role="menuitemcheckbox"
            tabIndex={-1}
            aria-checked={reverse.checked}
            onClick={() => {
              close()
              reverse.toggle()
            }}
          >
            <ArrowDownUp />
            <span>Reverse order</span>
            {reverse.checked && <Check />}
          </button>
        )}
      </div>
    </>
  )
}

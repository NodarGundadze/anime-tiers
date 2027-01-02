import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { CircleHelp, CloudDownload, Grip, Hash, Layers, LockKeyhole, X } from 'lucide-react'
import { useApp } from './store'
import { titleOf, type Anime, type Collection } from './ranking/model'

export const selectOnFocus: InputHTMLAttributes<HTMLInputElement> = {
  onFocus: (e) => e.currentTarget.select(),
  onMouseDown: (e) => {
    if (e.button !== 0 || document.activeElement === e.currentTarget) return
    // Keep WebKit from moving the caret after the initial focus selection.
    e.preventDefault()
    e.currentTarget.focus()
  },
}

export function Brand() {
  return (
    <div className="brand flex items-center">
      <img src={import.meta.env.BASE_URL + 'mark.svg'} alt="" />
      Anime Tiers
    </div>
  )
}

export function Modal({
  title,
  close,
  children,
  className = '',
}: {
  title: string
  close: () => void
  children: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      className={className}
      ref={ref}
      aria-label={title}
      onCancel={close}
      onMouseDown={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal-content">
        <header className="flex items-center justify-between">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Help({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        className={compact ? 'icon' : 'help'}
        title="How it works"
        aria-label="How it works"
        onClick={() => setOpen(true)}
      >
        <CircleHelp />
        {!compact && 'How it works'}
      </button>
      {open && (
        <Modal title="How it works" close={() => setOpen(false)}>
          <div className="instructions">
            <CloudDownload />
            <div>
              <b>Start a collection</b>
              <p>
                Use a public AniList profile, a Top List or a MyAnimeList export. Open Collections in the top
                right to switch or import more.
              </p>
            </div>
            <Grip />
            <div>
              <b>Rank your collection</b>
              <p>
                Drag a card into a tier, or open it and choose a tier. Skip undecided titles and find them in
                Skipped. Use Find ranked above the board to locate a poster and see its tier and position.
              </p>
            </div>
            <Hash />
            <div>
              <b>Set the exact order</b>
              <p>
                Drag a poster or edit its number and press Enter. Drop it back in the collection to unrank it.
              </p>
            </div>
            <Layers />
            <div>
              <b>Manage tier lists</b>
              <p>
                Click the list name to create or restore a list. On a character list, use Select multiple and
                Load all to combine casts. Shared characters get one ranking.
              </p>
            </div>
            <LockKeyhole />
            <div>
              <b>Saved on this device</b>
              <p>
                Top Lists and file imports stay in this browser. Cloud sync is optional for AniList profiles.
                Export backups before clearing site data.
              </p>
            </div>
          </div>
          <button className="primary w-full" onClick={() => setOpen(false)}>
            Got it
          </button>
        </Modal>
      )}
    </>
  )
}

export function Avatar({ profile }: { profile: Collection }) {
  return (
    <div className="avatar">
      {profile.name[0]}
      {profile.avatar && (
        <img
          src={profile.avatar}
          alt=""
          onError={(e) => {
            e.currentTarget.hidden = true
          }}
        />
      )}
    </div>
  )
}

export function Cover({ anime }: { anime: Anime }) {
  const language = useApp((s) => s.prefs.language)
  const [broken, setBroken] = useState('')
  if (!anime.cover || broken === anime.cover)
    return (
      <div className="missing">
        <Layers />
        <span>{titleOf(anime, language)}</span>
      </div>
    )
  return (
    <img loading="lazy" draggable={false} src={anime.cover} alt="" onError={() => setBroken(anime.cover)} />
  )
}

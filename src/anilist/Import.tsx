import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, Check, ChevronLeft, LoaderCircle, LockKeyhole, UserRound } from 'lucide-react'
import { CloudButton } from '../cloud/Cloud'
import { selectedIds, type Collection } from '../ranking/model'
import { db } from '../storage/db'
import { openBoard } from '../store'
import { Avatar, Brand, Help, Modal } from '../ui'
import { importCollection } from './client'

export function ListPicker({
  profile,
  initial,
  close,
  apply,
  first,
}: {
  profile: Collection
  initial: string[]
  close: () => void
  first?: boolean
  apply: (keys: string[]) => void
}) {
  const [keys, setKeys] = useState(initial)
  const count = selectedIds(profile.lists, keys).size
  return (
    <Modal title={first ? 'Choose your lists' : 'Included lists'} close={close} className="list-dialog">
      <div className="profile-line flex items-center gap-3">
        <Avatar profile={profile} />
        <div>
          <b>{profile.name}</b>
          <p>
            {profile.count.toLocaleString()}{' '}
            {profile.kind === 'manga' ? 'manga' : profile.kind === 'character' ? 'characters' : 'anime'} in
            collection
          </p>
        </div>
      </div>
      {profile.capped && (
        <p className="notice-text">AniList limits this import to the latest 11,000 titles.</p>
      )}
      <div className="flex items-center justify-between py-3">
        <span className="small-title">
          {profile.kind === 'manga'
            ? 'Manga lists'
            : profile.kind === 'character'
              ? 'Sources'
              : 'Anime lists'}
        </span>
        <div className="flex gap-4">
          <button className="link" onClick={() => setKeys(profile.lists.map((l) => l.key))}>
            Select all
          </button>
          <button className="link" onClick={() => setKeys([])}>
            Deselect all
          </button>
        </div>
      </div>
      <div className="list-scroll">
        {profile.lists.map(({ key, name, ids, custom }, index) => (
          <div key={key}>
            {custom && !profile.lists[index - 1]?.custom && (
              <div className="small-title pt-4 pb-2">Custom lists</div>
            )}
            <label className="option">
              <input
                type="checkbox"
                checked={keys.includes(key)}
                onChange={(e) => setKeys(e.target.checked ? [...keys, key] : keys.filter((k) => k !== key))}
              />
              <span className="checkbox">
                <Check size={14} strokeWidth={3} />
              </span>
              <span className="truncate">{name}</span>
              <span className="ml-auto muted">{ids.length.toLocaleString()}</span>
            </label>
          </div>
        ))}
      </div>
      <p className="my-4">
        {count.toLocaleString()} unique{' '}
        {profile.kind === 'character' ? 'characters' : profile.kind === 'manga' ? 'manga' : 'anime'} selected
        {!first && ' · Existing ranks stay in place'}
      </p>
      <div className="actions">
        <button className="secondary" onClick={close}>
          {first && <ChevronLeft />}
          {first ? 'Back' : 'Cancel'}
        </button>
        <button className="primary" disabled={!count} onClick={() => apply(keys)}>
          {first ? 'Start ranking' : 'Apply lists'}
          <ArrowRight />
        </button>
      </div>
    </Modal>
  )
}

function ImportForm({ done }: { done?: () => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [candidate, setCandidate] = useState<{ profile: Collection; initial: string[] }>()
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const username = name.trim()
    if (!username) return setError('Enter your AniList username.')
    setBusy('Importing collection…')
    setError('')
    const controller = (request.current = new AbortController())
    try {
      const cached = await db.profiles
        .where('name')
        .equalsIgnoreCase(username)
        .first()
        .catch(() => undefined)
      const profile =
        cached && Date.now() - cached.fetchedAt < 30 * 60_000
          ? cached
          : await importCollection(username, controller.signal, (n) => setBusy(`Imported ${n} anime…`))
      if (!profile.count) throw new Error('No public anime found on this profile. Try another username.')
      const saved = await db.boards.get(profile.userId).catch(() => undefined)
      const initial = (saved?.kind && saved.kind !== 'anime' ? undefined : saved?.included) || [
        'CURRENT',
        'COMPLETED',
        'REPEATING',
      ]
      setCandidate({
        profile,
        initial: selectedIds(profile.lists, initial).size ? initial : profile.lists.map((l) => l.key),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import the collection. Please retry.')
    } finally {
      setBusy('')
    }
  }
  return (
    <>
      <form className="import-form" onSubmit={submit}>
        <label htmlFor="username">AniList username</label>
        <div className="username">
          <UserRound />
          <input
            id="username"
            name="username"
            placeholder="Enter your username"
            spellCheck={false}
            autoComplete="off"
            maxLength={100}
            value={name}
            disabled={!!busy}
            onChange={(e) => {
              setName(e.target.value)
              setError('')
            }}
          />
        </div>
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
        <button className="primary" type="submit" disabled={!!busy}>
          {busy ? (
            <>
              <LoaderCircle className="animate-spin" />
              {busy}
            </>
          ) : (
            <>
              Import collection <ArrowRight />
            </>
          )}
        </button>
        <p className="privacy">
          <LockKeyhole /> Public profiles only <span>·</span> No sign-in required
        </p>
      </form>
      {candidate && (
        <ListPicker
          {...candidate}
          first
          close={() => setCandidate(undefined)}
          apply={async (keys) => {
            setBusy('Opening workspace…')
            setCandidate(undefined)
            await openBoard(candidate.profile, keys)
            setBusy('')
            done?.()
          }}
        />
      )}
    </>
  )
}

export function SwitchProfile({ close }: { close: () => void }) {
  return (
    <Modal title="Switch profile" close={close}>
      <p className="mb-5">
        Each profile has its own tier lists saved in this browser. Enter a username to import or resume a
        collection.
      </p>
      <ImportForm done={close} />
    </Modal>
  )
}

export function Welcome() {
  return (
    <main className="welcome">
      <header className="flex items-center justify-between">
        <Brand />
        <Help />
      </header>
      <div className="welcome-body">
        <section>
          <h1>
            Your anime.
            <br />
            <span>Your tiers.</span>
          </h1>
          <p className="intro">
            Turn your AniList collection into a personalized tier list with drag and drop.
          </p>
          <ImportForm />
          <CloudButton welcome />
        </section>
      </div>
      <footer>
        <a href="https://anilist.co" target="_blank" rel="noreferrer">
          <svg viewBox="0 0 32 24" width="29" height="22" fill="currentColor" aria-hidden="true">
            <path d="M6.3 2H13l6.2 20h-5.7l-1-4H6.8l-1.1 4H.3zm3.3 5.1-1.8 6.7h3.6z" />
            <path d="M17 2h5.3v15.3H31V22H20.6L17 10.1z" />
          </svg>
          Powered by AniList
        </a>
      </footer>
    </main>
  )
}

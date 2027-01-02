import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  LoaderCircle,
  LockKeyhole,
  UserRound,
  ChartNoAxesColumn,
  FileText,
  Library,
} from 'lucide-react'
import { CloudButton } from '../cloud/Cloud'
import { selectedIds, type Collection } from '../ranking/model'
import { db } from '../storage/db'
import { openBoard, openLocal, resumeCollection, useApp } from '../store'
import { MalFile, TopLists } from './Sources'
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
  const [working, wait] = useState(false)
  const [problem, fail] = useState('')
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
      {problem && (
        <p role="alert" className="error">
          {problem}
        </p>
      )}
      <div className="actions">
        <button className="secondary" disabled={working} onClick={close}>
          {first && <ChevronLeft />}
          {first ? 'Back' : 'Cancel'}
        </button>
        <button
          className="primary"
          disabled={!count || working}
          onClick={async () => {
            wait(true)
            try {
              await apply(keys)
            } catch {
              fail('Could not save this collection. Check browser storage and try again.')
            } finally {
              wait(false)
            }
          }}
        >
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
        .filter((c) => !c.source)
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

function ImportSources({ done }: { done?: () => void }) {
  const [tab, select] = useState('AniList Profile')
  const [candidate, review] = useState<Collection>()
  return (
    <>
      <div className="segments source-tabs">
        {['AniList Profile', 'Top Lists', 'Import File'].map((label) => (
          <button key={label} aria-pressed={tab === label} onClick={() => select(label)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'AniList Profile' ? (
        <ImportForm done={done} />
      ) : tab === 'Top Lists' ? (
        <TopLists done={done} />
      ) : (
        <MalFile accept={review} />
      )}
      {candidate && (
        <ListPicker
          profile={candidate}
          initial={candidate.lists.map((l) => l.key)}
          first
          close={() => review(undefined)}
          apply={async (keys) => {
            await openLocal(candidate, keys)
            done?.()
          }}
        />
      )}
      {!done && tab === 'AniList Profile' && <CloudButton welcome />}
    </>
  )
}

type Summary = Pick<Collection, 'userId' | 'name' | 'count' | 'kind' | 'fetchedAt'> & { type?: 'mal' | 'top' }
export function Collections({ close }: { close: () => void }) {
  const active = useApp((s) => s.collection?.userId)
  const [saved, setSaved] = useState<Summary[]>([])
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  useEffect(() => {
    const rows: Summary[] = []
    void db.profiles
      .each(({ name, count, userId, source, kind, fetchedAt }) => {
        rows.push({ name, count, userId, kind, fetchedAt, type: source?.type })
      })
      .then(() => setSaved(rows.sort((a, b) => b.fetchedAt - a.fetchedAt)))
      .catch(() => fail('Unable to read saved collections.'))
  }, [])
  return (
    <Modal title="Collections" close={close} className="collections-dialog">
      <div className="collection-columns">
        <div>
          <h3 className="small-title mb-3 flex items-center gap-2">
            <Library size={15} />
            Saved here
          </h3>
          <div className="saved-sources">
            {saved.map((c) => {
              const Icon = c.type === 'top' ? ChartNoAxesColumn : c.type === 'mal' ? FileText : UserRound
              return (
                <button
                  key={c.userId}
                  aria-current={c.userId === active}
                  disabled={busy}
                  onClick={async () => {
                    if (c.userId === active) return close()
                    wait(true)
                    try {
                      await resumeCollection(c.userId)
                      close()
                    } catch {
                      wait(false)
                      fail('Could not open this collection.')
                    }
                  }}
                >
                  <Icon />
                  <span>
                    <b>{c.name}</b>
                    <small>
                      {c.type === 'top' ? 'Top List' : c.type === 'mal' ? 'MyAnimeList' : 'AniList'} ·{' '}
                      {c.count} {c.kind === 'character' ? 'characters' : (c.kind ?? 'anime')}
                    </small>
                  </span>
                  {active === c.userId && <Check />}
                </button>
              )
            })}
          </div>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </div>
        <div>
          <h3 className="small-title mb-3">Open a collection</h3>
          <ImportSources done={close} />
        </div>
      </div>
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
          <p className="intro">Rank anime, manga and characters from your collection or a global chart.</p>
          <ImportSources />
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

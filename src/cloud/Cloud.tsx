import { Cloud, CloudOff, CloudCheck, LoaderCircle, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Modal } from '../ui'
import { openBoard, useApp } from '../store'
import { importCollection } from '../anilist/client'
import { db } from '../storage/db'
import { showCloud, useCloud, signIn, signOut, sync } from './client'

export function CloudButton({ welcome = false }: { welcome?: boolean }) {
  const { session, remote, busy, error, dirty, available } = useCloud()
  const id = useApp((s) => s.board?.userId)
  if (!available) return null
  const enabled = session?.id === id && session?.revision !== undefined
  const label = remote
    ? 'Review changes'
    : error
      ? 'Sync paused'
      : enabled
        ? dirty
          ? 'Sync pending'
          : 'Synced'
        : 'Cloud sync'
  const Icon = busy ? LoaderCircle : error ? CloudOff : enabled && !dirty ? CloudCheck : Cloud
  return (
    <button
      className={welcome ? 'link mt-4' : 'icon cloud-icon'}
      title={label}
      aria-label={welcome && !session ? 'Sign in with AniList' : 'Cloud sync'}
      onClick={() => showCloud(true)}
    >
      <Icon className={busy ? 'animate-spin' : error || remote ? 'error' : ''} />
      {welcome && (session ? 'Open cloud sync' : 'Sign in with AniList')}
    </button>
  )
}

export function CloudDialog() {
  const { session, remote, busy, error, show, available } = useCloud()
  const profile = useApp((s) => s.collection)
  const saving = useApp((s) => s.saving)
  const [opening, setOpening] = useState(false)
  const [problem, setProblem] = useState('')
  if (!show) return null
  const close = () => showCloud(false)
  async function open() {
    if (!session) return
    setProblem('')
    setOpening(true)
    try {
      const loaded = (await db.profiles.get(session.id)) ?? (await importCollection(session.id))
      const saved = await db.boards.get(session.id)
      await openBoard(loaded, saved?.included ?? loaded.lists.map((l) => l.key))
    } catch {
      setProblem('Could not open the public AniList collection. Try again later.')
    } finally {
      setOpening(false)
    }
  }
  return (
    <Modal title="Cloud sync" close={close}>
      <fieldset className="cloud-stack" disabled={busy || opening || saving !== 'saved'}>
        {!available ? (
          <p>
            Cloud sync is not connected on this site. Your lists stay in this browser. You can still export a
            JSON backup or share a portable link.
          </p>
        ) : !session ? (
          <>
            <p>
              Sign in with AniList to sync your own lists or create links you can revoke. You choose when to
              upload. Public profile imports still work without signing in.
            </p>
            <button className="primary" onClick={signIn}>
              <Cloud />
              Sign in with AniList
            </button>
          </>
        ) : (
          <>
            <b>Signed in as {session.name}</b>
            {profile?.userId !== session.id ? (
              <>
                <p>Only this account’s own lists can sync. Open its collection to continue.</p>
                <button className="primary" onClick={open}>
                  Open {session.name}’s collection
                </button>
              </>
            ) : remote ? (
              <>
                <p>
                  These copies differ. Choose which library and settings to keep. This replaces the other
                  copy, including all its lists. Export any local lists you want to keep first.
                </p>
                <p>
                  Cloud · {remote.library?.lists.length} lists · {new Date(remote.saved!).toLocaleString()}
                </p>
                <button className="secondary" onClick={() => void sync('restore')}>
                  Replace local library with cloud copy
                </button>
                <button className="secondary" onClick={() => void sync('upload')}>
                  Replace cloud library with local copy
                </button>
                <button className="link" onClick={close}>
                  Keep both and pause sync
                </button>
              </>
            ) : (
              <>
                <p>
                  {session.revision === undefined
                    ? 'Sync all your tier lists, selections and settings privately. You’ll review differences before replacing an existing library.'
                    : 'Sync enabled for this tab. Changes save after a short pause. Return to the tab or sync now to check for updates.'}
                </p>
                <button className="primary" onClick={() => void sync('enable')}>
                  <RefreshCw />
                  {session.revision === undefined ? 'Enable sync' : 'Sync now'}
                </button>
              </>
            )}
            <button className="link" onClick={signOut}>
              Sign out and keep local lists
            </button>
          </>
        )}
      </fieldset>
      {busy && (
        <p role="status" className="mt-3">
          Connecting…
        </p>
      )}
      {(error || problem) && (
        <p role="alert" className="error">
          {error || problem}
        </p>
      )}
    </Modal>
  )
}

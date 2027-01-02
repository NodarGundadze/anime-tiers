import { createRoot } from 'react-dom/client'
import { lazy, Suspense, useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Welcome } from './anilist/Import'
import { boot, notify, useApp } from './store'
import { CloudDialog } from './cloud/Cloud'
import { SharedView } from './cloud/Sharing'
import { startCloud } from './cloud/client'
import { Brand } from './ui'
import './styles.css'
import './workspace/workspace.css'

const Workspace = lazy(async () => ({ default: (await import('./workspace/Workspace')).Workspace }))

function App() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const update = () => setHash(location.hash)
    addEventListener('hashchange', update)
    return () => removeEventListener('hashchange', update)
  }, [])
  const ready = useApp((s) => s.ready)
  const profile = useApp((s) => s.collection?.userId)
  const light = useApp((s) => s.prefs.light)
  useEffect(() => {
    document.documentElement.dataset.theme = light ? 'light' : 'dark'
  }, [light])
  const notice = useApp((s) => s.notice)
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => notify(''), 5500)
    return () => clearTimeout(id)
  }, [notice])
  return (
    <>
      <div className="desktop">
        {!ready ? (
          <div className="center">
            <Brand />
          </div>
        ) : /^#(share|view)=/.test(hash) ? (
          <SharedView key={hash} hash={hash} />
        ) : profile ? (
          <Suspense
            fallback={
              <div className="center">
                <Brand />
              </div>
            }
          >
            <Workspace key={profile} />
          </Suspense>
        ) : (
          <Welcome />
        )}
        <CloudDialog />
        {notice && (
          <div className="toast" role="status">
            {notice}
            <button aria-label="Dismiss" className="icon" onClick={() => notify('')}>
              <X />
            </button>
          </div>
        )}
      </div>
      <div className="narrow center">
        <Brand />
        <h2>Open on desktop</h2>
        <p>
          Anime Tiers needs a wider screen. Open it on a desktop or expand your window to at least 960 pixels.
        </p>
      </div>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
void boot().then(startCloud)

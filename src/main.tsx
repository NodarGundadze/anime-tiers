import { createRoot } from 'react-dom/client'
import { useEffect } from 'react'
import { X } from 'lucide-react'
import { Welcome } from './anilist/Import'
import { Workspace } from './workspace/Workspace'
import { boot, notify, useApp } from './store'
import { Brand } from './ui'
import './styles.css'
import './workspace/workspace.css'

function App() {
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
        ) : profile ? (
          <Workspace key={profile} />
        ) : (
          <Welcome />
        )}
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
void boot()

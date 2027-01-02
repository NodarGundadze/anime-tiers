import { useEffect, useRef, useState } from 'react'
import { Download, FileJson, Image, LoaderCircle } from 'lucide-react'
import { layout, renderPage, type Options } from '../export/png'
import { backup, download } from '../storage/backup'
import { useApp } from '../store'
import { Modal } from '../ui'
import { Dropdown } from '../Dropdown'
import { Toggle } from './Dialogs'
import { ImportBackup } from './Library'

export function ExportDialog({ close }: { close: () => void }) {
  const profile = useApp((s) => s.active!)
  const source = useApp((s) => s.collection?.source)
  const prefs = useApp((s) => s.prefs)
  const board = useApp((s) => s.board!)
  const [options, set] = useState<Options>({
    width: 2560,
    titles: prefs.titles,
    heading: true,
    username: false,
    empty: true,
  })
  const [index, select] = useState(0)
  const [json, tab] = useState(false)
  const [message, show] = useState('')
  const [done, progress] = useState<number>()
  const controller = useRef<AbortController | null>(null)
  const { pages, scale } = layout(board, prefs, options)
  const page = pages[index]
  const total = page?.rows.reduce((n, t) => n + t.ids.length, 0)
  function update(patch: Partial<Options>) {
    set({ ...options, ...patch })
    select(0)
    show('')
  }
  useEffect(() => () => controller.current?.abort(), [])
  async function save() {
    const request = (controller.current = new AbortController())
    progress(0)
    show('')
    try {
      const { blob, missing } = await renderPage(
        board,
        profile,
        prefs,
        options,
        index,
        request.signal,
        progress,
      )
      if (request.signal.aborted) return
      const suffix = pages.length > 1 ? '-' + (index + 1) : ''
      download(blob, board.name + suffix + '.png')
      show(missing ? missing + ' missing covers replaced with titles.' : 'PNG ready.')
      if (index < pages.length - 1) select(index + 1)
    } catch {
      show('Could not create the image. Try a smaller width.')
    } finally {
      progress(undefined)
    }
  }
  return (
    <Modal title="Export tier list" close={close}>
      <fieldset disabled={done !== undefined}>
        <div className="segments">
          <button aria-pressed={!json} onClick={() => tab(false)}>
            <Image />
            PNG image
          </button>
          <button aria-pressed={json} onClick={() => tab(true)}>
            <FileJson />
            JSON backup
          </button>
        </div>
        {json ? (
          <>
            <p>
              Save “{board.name}” with its tiers, positions, skipped items and included lists. Import it in
              the same collection to create a new list.
            </p>
            <div className="mt-5">
              <ImportBackup close={close} />
            </div>
            <div className="actions">
              <button
                className="primary"
                onClick={() =>
                  download(
                    new Blob([backup(board, { ...profile, source })], { type: 'application/json' }),
                    board.name + '.json',
                  )
                }
              >
                <Download />
                Download JSON
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="settings-content">
              <div className="setting">
                Image width
                <Dropdown
                  label="Image width"
                  value={options.width}
                  options={[1920, 2560, 3840].map((w) => [w, w + ' px'] as const)}
                  onChange={(width) => update({ width })}
                />
              </div>
              <Toggle label="List name" checked={options.heading} toggle={(heading) => update({ heading })} />
              <Toggle
                label={source ? 'Collection name' : 'AniList username'}
                checked={options.username}
                toggle={(username) => update({ username })}
              />
              <Toggle
                label="Titles below posters"
                checked={options.titles}
                toggle={(titles) => update({ titles })}
              />
              <Toggle
                label="Include empty tiers"
                checked={options.empty}
                toggle={(empty) => update({ empty })}
              />
              {pages.length > 1 && (
                <div className="setting">
                  Download in parts
                  <Dropdown
                    label="Download in parts"
                    value={index}
                    onChange={select}
                    options={pages.map((_, i) => [i, `Part ${i + 1} of ${pages.length}`] as const)}
                  />
                </div>
              )}
              <p>
                {page
                  ? options.width +
                    ' × ' +
                    Math.ceil(page.height * scale) +
                    ' px · ' +
                    total +
                    ' ranked in this image'
                  : 'Rank an anime or include empty tiers.'}
              </p>
              {message && <p role="status">{message}</p>}
            </div>
            <div className="actions">
              <button className="primary" disabled={!page || done !== undefined} onClick={save}>
                {done === undefined ? (
                  <>
                    <Download />
                    Download PNG{pages.length > 1 ? ' · Part ' + (index + 1) : ''}
                  </>
                ) : (
                  <>
                    <LoaderCircle className="animate-spin" />
                    Rendering {done} / {total}
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </fieldset>
    </Modal>
  )
}

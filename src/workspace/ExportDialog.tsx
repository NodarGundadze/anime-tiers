import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, FileJson, Files, Image, LoaderCircle, RectangleVertical } from 'lucide-react'
import { defaultColumns, layout, maxColumns, renderPage, type Options } from '../export/png'
import { backup, download } from '../storage/backup'
import { useApp } from '../store'
import { Modal } from '../ui'
import { Dropdown } from '../Dropdown'
import { Size, Toggle } from './Dialogs'
import { ImportBackup } from './Library'

export function ExportDialog({ close }: { close: () => void }) {
  const profile = useApp((s) => s.active!)
  const source = useApp((s) => s.collection?.source)
  const prefs = useApp((s) => s.prefs)
  const board = useApp((s) => s.board!)
  const [options, set] = useState<Options>({
    mode: 'single',
    columns: defaultColumns(prefs),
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
  const { pages, scale, pixelWidth } = useMemo(() => layout(board, prefs, options), [board, prefs, options])
  const page = pages[index]
  const total = page?.rows.reduce((n, t) => n + t.ids.length, 0) ?? 0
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
      if (!request.signal.aborted)
        show('Could not create the image. Try more columns, a smaller width or separate parts.')
    } finally {
      progress(undefined)
    }
  }
  return (
    <Modal title="Export tier list" close={close} className="export-dialog">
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
              <div className="png-mode" role="group" aria-label="PNG layout">
                <button aria-pressed={options.mode === 'single'} onClick={() => update({ mode: 'single' })}>
                  <RectangleVertical /> Single image
                </button>
                <button aria-pressed={options.mode === 'parts'} onClick={() => update({ mode: 'parts' })}>
                  <Files /> Separate parts
                </button>
              </div>
              <div className="setting">
                Image width
                <Dropdown
                  label="Image width"
                  value={options.width}
                  options={[1920, 2560, 3840].map((w) => [w, w + ' px'] as const)}
                  onChange={(width) => update({ width })}
                />
              </div>
              <Size
                label="Columns"
                min={1}
                max={maxColumns}
                unit=""
                value={options.columns}
                set={(columns) => update({ columns })}
              />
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
                    onChange={(i) => {
                      select(i)
                      show('')
                    }}
                    options={pages.map((_, i) => [i, `Part ${i + 1} of ${pages.length}`] as const)}
                  />
                </div>
              )}
              <div className="png-summary" aria-live="polite">
                {page ? (
                  <>
                    <p>
                      <b>
                        {pixelWidth} × {Math.ceil(page.height * scale)} px
                      </b>{' '}
                      · {total.toLocaleString()} ranked in this image
                    </p>
                    {pixelWidth < options.width && (
                      <p>
                        Width reduced to keep the image under 32,768 px tall. Use more columns or separate
                        parts for higher resolution.
                      </p>
                    )}
                    {options.mode === 'parts' && pages.length === 1 && <p>This layout fits in one part.</p>}
                  </>
                ) : (
                  <p>Rank an item or include empty tiers.</p>
                )}
              </div>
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
                    {done === total ? 'Encoding PNG…' : 'Rendering ' + done + ' / ' + total}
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

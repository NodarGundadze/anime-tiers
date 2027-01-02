import { Modal } from '../ui'
import { useApp } from '../store'
import { queueFor } from '../ranking/model'

export function Statistics({ close }: { close: () => void }) {
  const profile = useApp((s) => s.active!)
  const board = useApp((s) => s.board!)
  const { unranked, ranked, skipped, total } = queueFor(profile.lists, board)
  return (
    <Modal title="Ranking statistics" close={close}>
      <h3>{board.name}</h3>
      <p className="mt-2">
        {ranked} of {total} ranked · {unranked.length} unranked · {skipped.length} skipped
      </p>
      <div className="stats">
        {board.tiers.map((t) => {
          const percent = ranked ? (t.ids.length / ranked) * 100 : 0
          return (
            <div key={t.key}>
              <b className="truncate" title={t.name}>
                {t.name}
              </b>
              <div>
                <div style={{ background: t.color, width: percent + '%' }} />
              </div>
              <span>
                {t.ids.length} · {Math.round(percent)}%
              </span>
            </div>
          )
        })}
      </div>
      <p className="text-sm">Percentages show each tier’s share of ranked items.</p>
    </Modal>
  )
}

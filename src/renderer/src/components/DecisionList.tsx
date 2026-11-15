import { type ProjectData } from '../lib/data'
import { formatWhen } from '../lib/format'
import { markOf } from '../lib/marks'
import DecisionMark from './DecisionMark'

type Props = { data: ProjectData; onOpen: (decisionId: string) => void }

// The project's decisions, newest first. Clicking one opens it with its why (DecisionView).
export default function DecisionList({ data, onOpen }: Props): React.JSX.Element {
  if (data.decisions.length === 0) {
    return <p className="muted">No decisions yet. Log the first one above.</p>
  }

  const people = new Map(data.members.map((m) => [m.id, m.name]))
  const threads = new Map(data.threads.map((t) => [t.id, t.name]))
  const replaced = new Set(data.decisions.flatMap((d) => (d.replaces_id ? [d.replaces_id] : [])))

  return (
    <div className="decision-list">
      {data.decisions.map((d) => {
        const meta = [
          people.get(d.author_id),
          d.thread_id ? threads.get(d.thread_id) : null,
          formatWhen(d.decided_at)
        ].filter(Boolean)

        return (
          <article
            key={d.id}
            className={replaced.has(d.id) ? 'decision decision-replaced' : 'decision'}
          >
            <button
              className="decision-head"
              type="button"
              aria-haspopup="dialog"
              onClick={() => onOpen(d.id)}
            >
              <span className="row">
                <span className="t-section decision-title">{d.title}</span>
                <DecisionMark mark={markOf(d, data.clashes)} />
              </span>
              <span className="t-caption muted">{meta.join(' · ')}</span>
            </button>
          </article>
        )
      })}
    </div>
  )
}

import { Split } from 'lucide-react'
import { type ProjectData } from '../lib/data'
import { formatWhen } from '../lib/format'
import { statusOf } from '../lib/marks'
import EmptyStart from './EmptyStart'
import Item, { Rows } from './Item'
import StatusBadge from './StatusBadge'

type Props = { data: ProjectData; onOpen: (decisionId: string) => void }

// The project's decisions, newest first. Clicking one opens it with its why (DecisionSheet).
export default function DecisionList({ data, onOpen }: Props): React.JSX.Element {
  if (data.decisions.length === 0) return <EmptyStart icon={Split} title="No decisions yet" />

  const people = new Map(data.members.map((m) => [m.id, m.name]))
  const threads = new Map(data.threads.map((t) => [t.id, t.name]))
  const replaced = new Set(data.decisions.flatMap((d) => (d.replaces_id ? [d.replaces_id] : [])))

  return (
    <Rows>
      {data.decisions.map((d) => (
        <Item
          key={d.id}
          // A decision a newer one replaced stays in the list, struck through.
          text={replaced.has(d.id) ? <s className="decision-replaced">{d.title}</s> : d.title}
          mark={<StatusBadge status={statusOf(d, data.clashes)} />}
          sub={[
            people.get(d.author_id),
            d.thread_id ? threads.get(d.thread_id) : undefined,
            formatWhen(d.decided_at)
          ].filter((part): part is string => Boolean(part))}
          onOpen={() => onOpen(d.id)}
        />
      ))}
    </Rows>
  )
}

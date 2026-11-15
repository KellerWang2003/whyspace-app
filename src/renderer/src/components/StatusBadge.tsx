import { MARK_OF, STATUS_WORD, type Mark, type Status } from '../lib/marks'
import Badge from './Badge'

type MarkProps = { mark: Mark; size?: 12 | 14 | 16 }

// One mark, 16px unless you say otherwise. ● is filled Forest, ◉ a gray ring around a Forest
// core, ○ a gray ring, ▲ rose. The ring takes the text color around it.
export function MarkIcon({ mark, size }: MarkProps): React.JSX.Element {
  return (
    <svg className="mark" data-size={size} viewBox="0 0 16 16" aria-hidden="true">
      {mark === 'triangle' ? (
        <path className="mark-triangle" d="M8 3.95 L12.2 11.35 H3.8 Z" strokeWidth={2.2} />
      ) : mark === 'filled' ? (
        <circle className="mark-filled" cx={8} cy={8} r={5} />
      ) : (
        <>
          <circle className="mark-ring" cx={8} cy={8} r={4.45} strokeWidth={1.1} />
          {mark === 'ringed' && <circle className="mark-core" cx={8} cy={8} r={1.85} />}
        </>
      )}
    </svg>
  )
}

// A decision's one mark and its word: <StatusBadge status="inf" />. A confirmed decision sits
// on a gray fill; the others get an outline.
export default function StatusBadge({ status }: { status: Status }): React.JSX.Element {
  const mark = MARK_OF[status]
  return (
    <Badge variant={mark === 'filled' ? 'secondary' : 'outline'} className="status-badge">
      <MarkIcon mark={mark} />
      {STATUS_WORD[status]}
    </Badge>
  )
}

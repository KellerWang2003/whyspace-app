import { Badge } from '@/components/ui/badge'
import type { Status } from '@/lib/workspace'
import { MARK_OF, stateLabel, type Mark } from '@/lib/marks'
import { HifiMark } from './mark-shapes'

// One mark, drawn inside a box the size the caller gives (size-4 by default): Forest and rose (mark-shapes.tsx).
export function MarkIcon({ mark, className }: { mark: Mark; className?: string }) {
  return <HifiMark mark={mark} className={className} />
}

export function StatusIcon({ status, className }: { status: Status; className?: string }) {
  return (
    <MarkIcon
      mark={MARK_OF[status]}
      className={className ?? 'size-4 shrink-0 text-muted-foreground'}
    />
  )
}

export function StatusBadge({ status }: { status: Status }) {
  return (
    <Badge
      variant={MARK_OF[status] === 'filled' ? 'secondary' : 'outline'}
      className="gap-1.5 font-normal"
    >
      <MarkIcon mark={MARK_OF[status]} className="size-3" />
      {stateLabel(status)}
    </Badge>
  )
}

// What each mark means, for the bottom of screens that show them.
const MEANING: [Mark, string][] = [
  ['filled', 'Confirmed by a person'],
  ['ringed', 'Follows an earlier confirmed decision'],
  ['empty', 'A guess, nobody confirmed it yet'],
  ['triangle', 'Clashes with another decision']
]

export function StatusLegend({ className }: { className?: string }) {
  return (
    <div
      className={
        className ?? 'flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground'
      }
      aria-label="Decision states"
    >
      {MEANING.map(([m, text]) => (
        <span key={m} className="flex items-center gap-1.5">
          <MarkIcon mark={m} className="size-3.5 shrink-0" />
          {text}
        </span>
      ))}
    </div>
  )
}

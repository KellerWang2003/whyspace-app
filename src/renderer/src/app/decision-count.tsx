import { DECISIONS, type Decision } from '@/lib/workspace'
import { useDecisionCount } from '@/lib/work'
import { cn } from '@/lib/utils'
import { decisionCount } from './card-model'

// "5 decisions" next to a thread or a piece of work. `short` drops the word for tight rows.
export function DecisionCount({
  decisions,
  short,
  className
}: {
  decisions: Decision[]
  short?: boolean
  className?: string
}) {
  const n = useDecisionCount(decisions)
  if (!n) return null
  return (
    <span className={cn('shrink-0 text-xs text-muted-foreground tabular-nums', className)}>
      {short ? n : decisionCount(n)}
    </span>
  )
}

export function ThreadCount({
  projectId,
  part,
  short,
  className
}: {
  projectId: string
  part: string
  short?: boolean
  className?: string
}) {
  return (
    <DecisionCount
      decisions={DECISIONS.filter((d) => d.project === projectId && d.part === part)}
      short={short}
      className={className}
    />
  )
}

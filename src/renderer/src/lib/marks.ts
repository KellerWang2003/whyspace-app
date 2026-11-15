// Every decision shows one mark and its word, and the shape carries the meaning:
// ● Confirmed, ◉ From precedent, ○ Guess, ○ Open or ▲ Clash. The names match the design
// system page, so <StatusBadge status="inf" /> reads the same in code and in the design.
import type { Clash, Decision } from './data'

export type Status = 'conf' | 'prec' | 'inf' | 'open' | 'flag'
export type Mark = 'filled' | 'ringed' | 'empty' | 'triangle'

export const STATUSES: Status[] = ['conf', 'prec', 'inf', 'open', 'flag']

export const MARK_OF: Record<Status, Mark> = {
  conf: 'filled',
  prec: 'ringed',
  inf: 'empty',
  open: 'empty',
  flag: 'triangle'
}

// An open question keeps its own word: nobody guessed it yet.
export const STATUS_WORD: Record<Status, string> = {
  conf: 'Confirmed',
  prec: 'From precedent',
  inf: 'Guess',
  open: 'Open',
  flag: 'Clash'
}

// A clash replaces the mark of the decision that clashes (the clash's decision_id), never the
// mark of the one it clashes with. From precedent needs to know which confirmed decision one
// builds on, and the database doesn't keep that yet, so no decision shows it for now.
export function statusOf(decision: Pick<Decision, 'id' | 'state'>, openClashes: Clash[]): Status {
  if (openClashes.some((c) => c.decision_id === decision.id)) return 'flag'
  if (decision.state === 'confirmed') return 'conf'
  return decision.state === 'inferred' ? 'inf' : 'open'
}

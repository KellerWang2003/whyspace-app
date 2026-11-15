// Every decision shows one mark and its word, and the shape carries the meaning:
// ● Confirmed, ○ Guess, ○ Open or ▲ Clash. A clash replaces the mark of the decision
// that clashes (the clash's decision_id), never the mark of the one it clashes with.
// ◉ From precedent needs to know which confirmed decision one builds on, and the
// database doesn't keep that yet.
import type { Clash, Decision } from './data'

export type Mark = 'confirmed' | 'guess' | 'open' | 'clash'

export const MARK_WORD: Record<Mark, string> = {
  confirmed: 'Confirmed',
  guess: 'Guess',
  open: 'Open',
  clash: 'Clash'
}

export function markOf(decision: Pick<Decision, 'id' | 'state'>, openClashes: Clash[]): Mark {
  if (openClashes.some((c) => c.decision_id === decision.id)) return 'clash'
  if (decision.state === 'confirmed') return 'confirmed'
  return decision.state === 'inferred' ? 'guess' : 'open'
}

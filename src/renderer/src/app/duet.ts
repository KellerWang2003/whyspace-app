import { DUET_LOG, type DuetLine, type Sure } from '@/lib/workspace'

// What each person's Duet did on their behalf. The Duet answers teammates only from its person's
// confirmed decisions (and the precedent they set); with nothing to answer from it says so and
// queues the question for its person. Today and the Duet read the same log (duet_actions).

export type { DuetLine, Sure }

// How sure your Duet was. sure: a decision says it outright. fairly: it applied a decision to a
// similar case. unsure: it stretched a decision to cover something further away.
export const SURE_LEVELS: Sure[] = ['sure', 'fairly', 'unsure']
export const SURE_LABEL: Record<Sure, string> = {
  sure: 'Sure',
  fairly: 'Fairly sure',
  unsure: 'Not sure'
}

// An answer comes from a decision that says it; taking a decision into your own work applies it to a new case.
export const sureOf = (l: DuetLine): Sure => l.sure ?? (l.kind === 'precedent' ? 'fairly' : 'sure')

export const duetOf = (owner: string) => DUET_LOG.filter((l) => l.owner === owner)

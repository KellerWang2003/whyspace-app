// The clash email (Keller, Dec 8 2026, UX audit fix 8), as the round 1 mock-up drew it: whose
// decision may go against yours, both decisions in a line, and Open the decision. It goes to the
// person whose decision is gone against, so "You decided" is theirs.

import type { Email } from '../_shared/email.ts'
import { plainName } from '../_shared/names.ts'

/** One clash email that's due, as the database hands it over (clash_emails_claim). */
export type ClashOwed = {
  clash_id: string
  owed_at?: string
  /** The address it goes to: the account email of the person whose decision is gone against. */
  to: string
  /** Who decided the decision that goes against theirs. */
  by: string | null
  /** That decision's title. */
  mine: string
  /** Their own decision's title. */
  theirs: string
  project: string | null
  project_id: string
  /** The decision that goes against theirs, where the clash is settled. */
  decision_id: string
}

const LONGEST_TITLE = 140

/** A decision's title on one line, nothing invisible, cut when it runs long. */
function titleOf(title: unknown): string {
  const text =
    typeof title === 'string' ? title.replace(/\p{C}/gu, ' ').replace(/\s+/g, ' ').trim() : ''
  if (!text) return 'a decision'
  return text.length > LONGEST_TITLE ? `${text.slice(0, LONGEST_TITLE - 1).trimEnd()}…` : text
}

/** Someone's first name, as their teammates call them. Empty when there's none to use. */
const firstName = (name: unknown): string => plainName(name, '').split(' ')[0] ?? ''

/** The email, with its link to the decision in the web app (appLink). */
export function clashEmail(o: ClashOwed, open: string): Email {
  const by = firstName(o.by)
  const whose = by ? `${by}’s` : 'A teammate’s'
  const project = plainName(o.project, 'your project')
  return {
    to: o.to,
    subject: `${whose} decision may go against yours`,
    // The door with the ribbon through it, as in the mock-up, until clashes get a piece of their own.
    art: 'invited-project',
    title: `${whose} decision may go against yours`,
    lines: [
      `${by || 'A teammate'} decided “${titleOf(o.mine)}” in ${project}. You decided “${titleOf(o.theirs)}”.`
    ],
    button: { label: 'Open the decision', url: open },
    why: 'You get this because a decision of yours is part of it. Change which emails you get in Settings.',
    // One email for each time the clash was owed, however often it's tried.
    idempotencyKey: `clash/${o.clash_id}/${o.owed_at ?? ''}`
  }
}

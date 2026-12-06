import {
  DECISIONS,
  ME,
  PEOPLE,
  reachOf,
  type Artifact,
  type Decision,
  type Task
} from '@/lib/workspace'
import { formatWhen } from '@/lib/format'
import { MARK_CHAR, markOf } from '@/lib/marks'

// What a piece of work's card says. The components live in card.tsx; this file has no components
// so they can be imported anywhere.

const first = (id: string) => PEOPLE[id]?.name.split(' ')[0] ?? 'Someone'

// The decisions a piece of work carries: those whose reach includes it, or that cite it as evidence.
export const decisionsOf = (a: Artifact, tasks: Task[]) =>
  DECISIONS.filter(
    (d) =>
      reachOf(d.id, tasks).some((r) => r.artifact.id === a.id) ||
      d.evidence?.some((e) => e.artifact === a.id)
  )

// The line after a decision: who decided it and why, or that it's an open question. A decision that goes
// against another says so after.
export function tailOf(d: Decision, goesAgainst?: Decision) {
  const who = d.by ?? PEOPLE[d.owner]?.name ?? ''
  const said = d.status === 'open' ? 'open question' : d.why ? `${who}: ${d.why}` : who
  return goesAgainst
    ? `${said} · goes against ${first(goesAgainst.owner)}’s “${goesAgainst.title}”`
    : said
}

// "Archived by Maya · Nov 25". Nobody for one archived before Whyspace kept who.
// For a decision or an artifact: "Archived by Keller · 2 days ago".
export const archivedLine = (d: { archivedBy?: string; archivedAt?: string }): string =>
  [
    d.archivedBy
      ? `Archived by ${d.archivedBy === ME.id ? 'you' : first(d.archivedBy)}`
      : 'Archived',
    d.archivedAt ? formatWhen(d.archivedAt) : ''
  ]
    .filter(Boolean)
    .join(' · ')

// "5 decisions", "1 decision".
export const decisionCount = (n: number): string => `${n} decision${n === 1 ? '' : 's'}`

export function cardText(
  a: Artifact,
  decisions: Decision[],
  goesAgainst: (d: Decision) => Decision | undefined
) {
  const lines = [`Whyspace · ${a.name} · ${decisionCount(decisions.length)}`]
  for (const d of decisions)
    lines.push(`${MARK_CHAR[markOf(d.status)]} ${d.title} — ${tailOf(d, goesAgainst(d))}`)
  return lines.join('\n')
}

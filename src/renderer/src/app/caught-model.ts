import { markProjectSeen } from '@/lib/data'
import { dayLabel, formatWhen } from '@/lib/format'
import { useStatusOf } from '@/lib/work'
import {
  CLASHES,
  DECISIONS,
  ME,
  MY_PROJECTS,
  PROJECTS,
  decisionById,
  type Decision,
  type DuetLine
} from '@/lib/workspace'
import { useDuetActivity, type Handled } from './duet-state'

// While you were away, on a project's Home: what your Duet caught since your last visit, from every
// thread's decisions and the questions people asked it, wherever they were said.

// Your last visit, read once per project each time the app opens, so the list stays put while you
// work. Opening the project records this visit for next time.
const WEEK_MS = 7 * 86_400_000
const since = new Map<string, string>()
export function sinceOf(projectId: string): string {
  const known = since.get(projectId)
  if (known) return known
  const seen =
    PROJECTS.find((p) => p.id === projectId)?.lastSeenAt ??
    new Date(Date.now() - WEEK_MS).toISOString()
  since.set(projectId, seen)
  void markProjectSeen(projectId, ME.id).catch(() => undefined)
  return seen
}
export const sinceLabel = (projectId: string) => formatWhen(sinceOf(projectId))
// The same moment, read without recording a visit: for cards that show a project's artifacts outside it (search, a
// chat, Library), which mustn't count as opening the project.
export const peekSinceOf = (projectId: string): string =>
  since.get(projectId) ??
  PROJECTS.find((p) => p.id === projectId)?.lastSeenAt ??
  new Date(Date.now() - WEEK_MS).toISOString()

// One of your decisions clashes with a teammate's confirmed one.
export type CaughtClash = {
  id: string
  mine: Decision
  theirs: Decision
  other: string
  project: string
}

export type Caught = {
  clashes: CaughtClash[]
  // Questions nothing of yours covers yet.
  waiting: DuetLine[]
  // What your Duet told people from your confirmed decisions.
  answered: Handled[]
  // Decisions teammates confirmed, wherever they were said.
  confirmed: Decision[]
}

export function useCaught(projectId?: string): Caught {
  const { asked, handled } = useDuetActivity(projectId)
  const statusOf = useStatusOf()
  const inScope = (project: string) =>
    projectId ? project === projectId : MY_PROJECTS.some((p) => p.id === project)
  const after = (at: string | undefined, project: string) => !!at && at >= sinceOf(project)
  // Who confirmed it: its author, or a member who confirmed it once its author left.
  const theirs = (d: Decision) => (d.confirmedBy ?? d.owner) !== ME.id
  const clashes: CaughtClash[] = []
  for (const c of CLASHES) {
    if (!c.open || !inScope(c.project)) continue
    const mine = decisionById(c.decision)
    const other = decisionById(c.clashesWith)
    if (mine?.owner === ME.id && other)
      clashes.push({ id: c.id, mine, theirs: other, other: other.owner, project: c.project })
  }
  return {
    clashes,
    waiting: asked,
    answered: handled.filter((h) => h.kind === 'answered' && !h.byYou && after(h.at, h.project)),
    confirmed: DECISIONS.filter(
      (d) =>
        inScope(d.project) &&
        theirs(d) &&
        ['conf', 'chg'].includes(statusOf(d)) &&
        after(d.confirmedAt ?? d.at, d.project)
    ).sort((a, b) => (b.confirmedAt ?? b.at ?? '').localeCompare(a.confirmedAt ?? a.at ?? ''))
  }
}

export const isEmpty = (c: Caught) =>
  !c.clashes.length && !c.waiting.length && !c.answered.length && !c.confirmed.length

// "8:30", "Yesterday 17:40" or "Nov 12" for what a Duet did; "Today", "Yesterday" or "Oct 22" for a decision.
export const whenOf = (x: { when?: string; day?: DuetLine['day']; at?: string }) => {
  if (x.day === 'yesterday') return `Yesterday ${x.when ?? ''}`.trim()
  if (x.day === 'earlier' && x.at) return dayLabel(x.at)
  return x.when ?? ''
}

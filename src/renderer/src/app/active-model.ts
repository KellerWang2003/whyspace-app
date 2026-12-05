import {
  ACTIVITY,
  ARTIFACTS,
  DECISIONS,
  ME,
  MY_PROJECTS,
  PROJECTS,
  stillHere,
  type Project,
  type Task,
  type Thread
} from '@/lib/workspace'
import { inPinOrder } from './pins'

// What the active-projects nav shows (Keller, Dec 3): people work in a few projects and threads at once, so the nav
// keeps only those. A thread is yours when you have an open knot in it, or logged a decision or changed an artifact
// there lately, or are working in it now. Active projects shows your pinned projects, then the ones your agent is
// working in (Keller, Dec 4).

const RECENT_MS = 21 * 86_400_000

// A knot names its project by name or by id.
const projectIdOf = (nameOrId: string) =>
  PROJECTS.find((p) => p.id === nameOrId || p.name === nameOrId)?.id ?? nameOrId
const isTheirs = (t: Task, id: string) => t.owner === id || !!t.assignees?.includes(id)
const recent = (at: string | undefined, now: number) =>
  !!at && now - new Date(at).getTime() < RECENT_MS

/** The ids of your threads in a project. */
export function myThreads(projectId: string, tasks: Task[], now = Date.now()): Set<string> {
  const mine = new Set<string>()
  for (const t of tasks)
    if (t.status !== 'done' && t.part && projectIdOf(t.project) === projectId && isTheirs(t, ME.id))
      mine.add(t.part)
  for (const d of DECISIONS)
    if (d.project === projectId && d.part && d.owner === ME.id && recent(d.loggedAt, now))
      mine.add(d.part)
  for (const a of ARTIFACTS)
    if (a.project === projectId && a.part && a.owner === ME.id && recent(a.at, now))
      mine.add(a.part)
  for (const a of ACTIVITY)
    if (a.project === projectId && a.part && a.who === ME.id && a.state === 'active')
      mine.add(a.part)
  return mine
}

/** Whether your agent (one of your AI tools) is working in a project right now: it's active (Keller, Dec 4). */
export function agentWorking(projectId: string): boolean {
  return ACTIVITY.some(
    (a) => a.project === projectId && a.who === ME.id && a.state === 'active' && !!a.tool
  )
}

/** Your projects in Active projects: pinned ones always, in your order, then the ones your agent is working in. */
export function activeProjects(): Project[] {
  const live = MY_PROJECTS.filter((p) => !p.archived)
  const pinned = inPinOrder(live.filter((p) => p.pinned))
  const working = live.filter((p) => !p.pinned && agentWorking(p.id))
  return [...pinned, ...working]
}

/** Your threads first, then the rest. With none of your own, every thread counts as yours. */
export function splitThreads(threads: Thread[], mine: Set<string>): [Thread[], Thread[]] {
  const yours = threads.filter((t) => mine.has(t.id))
  if (!yours.length) return [threads, []]
  return [yours, threads.filter((t) => !mine.has(t.id))]
}

/** Teammates working in a thread now: live in a tool, or with a knot in progress there. Not you. */
export function peopleIn(projectId: string, part: string, tasks: Task[]): string[] {
  const live = ACTIVITY.filter(
    (a) => a.state === 'active' && a.project === projectId && a.part === part
  ).map((a) => a.who)
  const busy = tasks
    .filter((t) => t.status === 'prog' && t.part === part && projectIdOf(t.project) === projectId)
    .flatMap((t) => [t.owner, ...(t.assignees ?? [])])
  return [...new Set([...live, ...busy])].filter((id) => id && id !== ME.id && stillHere(id))
}

// `live`: working right now (an activity), not only a task in progress. `tool`: the AI tool they're in.
export type Doing = { who: string; part: string; text: string; live?: boolean; tool?: string }

/** Who's working on what in a project right now: live work first, then knots in progress. */
export function workingNow(projectId: string, tasks: Task[]): Doing[] {
  const out: Doing[] = []
  const seen = new Set<string>()
  for (const a of ACTIVITY) {
    if (a.state !== 'active' || a.project !== projectId || seen.has(a.who) || !stillHere(a.who))
      continue
    seen.add(a.who)
    out.push({ who: a.who, part: a.part, text: a.doing, live: true, tool: a.tool })
  }
  for (const t of tasks) {
    if (t.status !== 'prog' || projectIdOf(t.project) !== projectId) continue
    for (const who of [t.owner, ...(t.assignees ?? [])]) {
      if (!who || seen.has(who) || !stillHere(who)) continue
      seen.add(who)
      out.push({ who, part: t.part, text: t.title })
    }
  }
  return out
}

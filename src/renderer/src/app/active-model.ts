import {
  ACTIVITY,
  ARTIFACTS,
  WORKED_AT,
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
// there lately, or are working in it now. The nav's pages are your pinned projects; Active projects shows them, then
// the ones you're working in (Keller, Dec 4 and Dec 10).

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

// A project is active for you while you work in it, in the app or through one of your AI tools, and for 2 hours
// after (Keller, Dec 5). The database keeps the last time (WORKED_AT); the app notes it while you're on one of the
// project's pages (useWorkHere, below), and the connector each time a tool reads or saves something there.
export const ACTIVE_FOR_MS = 2 * 3_600_000

// For demos, the Debug panel marks a project active or inactive by hand (Keller, Dec 5), on this computer only.
// Marking it active counts as working in it then, so it stays active for 2 hours like real work; marking it
// inactive ends that, and new work makes it active again. Both windows (the app and the overlay) share it.
export const MARKS_KEY = 'whyspace.active-marks'
export const MARKS_CHANGED = 'whyspace:active-marks'
type Mark = { on: boolean; at: number }

function readMarks(): Record<string, Mark> {
  try {
    const marks = JSON.parse(localStorage.getItem(MARKS_KEY) ?? '{}')
    return marks && typeof marks === 'object' ? marks : {}
  } catch {
    return {}
  }
}

/** Marks a project active or inactive by hand, from now (the Debug panel). */
export function markActive(projectId: string, on: boolean, now = Date.now()) {
  const marks = readMarks()
  marks[projectId] = { on, at: now }
  try {
    localStorage.setItem(MARKS_KEY, JSON.stringify(marks))
  } catch {
    // Storage blocked: the mark won't stick.
  }
  window.dispatchEvent(new Event(MARKS_CHANGED))
}

/** When a project's active stretch started counting from, or 0 when it isn't active: real work and marks. */
export function activeSince(projectId: string, now = Date.now()): number {
  const worked = WORKED_AT[projectId] ?? 0
  const mark = readMarks()[projectId]
  let last = worked
  if (mark?.on) last = Math.max(worked, mark.at)
  else if (mark && worked <= mark.at) last = 0
  return last && now - last < ACTIVE_FOR_MS ? last : 0
}

/** Whether you're working in a project: you worked in it in the last 2 hours (Keller, Dec 5). The name is from
 * when only your agent counted (Dec 4). */
export function agentWorking(projectId: string, now = Date.now()): boolean {
  return activeSince(projectId, now) > 0
}

// Its dot in the nav says how fresh the work is (Keller, Dec 6): it breathes while you or one of your AI tools are
// working there now, meaning something in the last 10 minutes (the app notes your work every 5 minutes while you use
// it), and turns a still gray for the rest of the 2 hours. After that the project isn't active and has no dot.
export const WORKING_NOW_MS = 10 * 60_000
export type WorkState = 'now' | 'recent'

/** How fresh your work in a project is, or null when it isn't active. */
export function workState(projectId: string, now = Date.now()): WorkState | null {
  const last = activeSince(projectId, now)
  if (!last) return null
  return now - last < WORKING_NOW_MS ? 'now' : 'recent'
}

/** The projects you're working in, freshest first, so the ones you're working in now lead: the overlay's pill shows
 * them (Keller, Dec 6). */
export function workingProjects(now = Date.now()): Project[] {
  const since = (p: Project) => activeSince(p.id, now)
  return MY_PROJECTS.filter((p) => !p.archived && since(p) > 0).sort((a, b) => since(b) - since(a))
}

/** Your pinned projects, in your order: the nav's pages (Keller, Dec 10). */
export function pinnedProjects(): Project[] {
  return inPinOrder(MY_PROJECTS.filter((p) => !p.archived && p.pinned))
}

/** Your projects in Active projects: pinned ones always, in your order, then the ones you're working in. */
export function activeProjects(): Project[] {
  const working = MY_PROJECTS.filter((p) => !p.archived && !p.pinned && agentWorking(p.id))
  return [...pinnedProjects(), ...working]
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

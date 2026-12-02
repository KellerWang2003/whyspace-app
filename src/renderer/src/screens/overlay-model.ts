import { useSyncExternalStore } from 'react'
import { clashOf, forgetSeenClashes, sawClash, seenClash } from '@/app/needs-model'
import type { Row } from '@/app/today-model'
import { threadsNow } from '@/app/threads'
import type { Mark } from '@/lib/marks'
import { MY_PROJECTS, decisionById, type Clash } from '@/lib/workspace'

// Where the overlay saves, and what it saved there this session. No components here.

// A project and one of its threads, by their ids.
export type Where = { project: string; part: string }

// What the overlay shows of what needs you: a clash you haven't seen yet, whether the decision that
// clashes is yours or goes against yours, or a guess of yours to give a reason.
export type OverlayRow = Extract<Row, { kind: 'decide' }>
// The thread a row shows in: the thread of your decision. A teammate's decision that goes against
// yours shows where yours lives.
export const partOfRow = (r: OverlayRow): string =>
  (r.ask === 'clashed' && decisionById(r.decision.clashes)?.part) || r.decision.part

// Each person sees a clash in the overlay once: until they've seen it, here or in Needs you. One
// the overlay showed since Whyspace opened stays until it's answered, so it doesn't leave mid-read.
const shown = new Set<string>()
export const showedClash = (clash: Clash | undefined): void => {
  if (!clash) return
  shown.add(clash.id)
  sawClash(clash)
}
const clashShows = (r: OverlayRow): boolean => {
  const clash = clashOf(r.decision)
  return !!clash && (shown.has(clash.id) || !seenClash(clash))
}

export const isOverlayRow = (r: Row): r is OverlayRow =>
  r.kind === 'decide' &&
  (r.ask === 'confirm' || ((r.ask === 'clash' || r.ask === 'clashed') && clashShows(r))) &&
  !!partOfRow(r)
export const isHere = (r: OverlayRow, where: Where) =>
  r.project === where.project && partOfRow(r) === where.part

// What the folded pill says, for screen readers and its tooltip: how many things wait, or that a clash does.
export const foldLabel = (count: number, clash?: boolean) =>
  clash
    ? 'A clash waits'
    : count === 0
      ? 'Nothing waits'
      : `${count} ${count === 1 ? 'thing waits' : 'things wait'}`

// Every thread the overlay can save to: your projects, each with its threads, in the team's order.
export const wheresNow = () =>
  MY_PROJECTS.map((project) => ({ project, threads: threadsNow(project.id) })).filter(
    (p) => p.threads.length > 0
  )

// A link's where, when it names a thread of yours.
export const whereOf = (project?: string, part?: string): Where | undefined =>
  wheresNow().some((p) => p.project.id === project && p.threads.some((t) => t.part === part))
    ? { project: project!, part: part! }
    : undefined

// Where it opens without a link to a thread: the thread of the first thing that needs you, else your
// first thread.
export function firstWhere(rows: Row[]): Where | undefined {
  const first = rows.filter(isOverlayRow).find((r) => whereOf(r.project, partOfRow(r)))
  if (first) return { project: first.project, part: partOfRow(first) }
  const p = wheresNow()[0]
  return p && { project: p.project.id, part: p.threads[0].part }
}

// Saved: what you saved from the overlay since Whyspace opened, newest first. A record of your answers;
// the decisions and knots themselves are in the database.
export type SavedEntry = {
  id: string
  where: Where
  mark: Mark | 'task'
  title: string
  note?: string
}
let saved: SavedEntry[] = []
const listeners = new Set<() => void>()
const set = (next: SavedEntry[]) => {
  saved = next
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
export const useSaved = () => useSyncExternalStore(subscribe, () => saved)
export const logSaved = (entry: SavedEntry) =>
  set([entry, ...saved.filter((e) => e.id !== entry.id)])
export const unlogSaved = (id: string) => set(saved.filter((e) => e.id !== id))
// Nothing saved by one person shows for the next one who signs in.
export const resetOverlay = () => {
  shown.clear()
  forgetSeenClashes()
  set([])
}

import { useSyncExternalStore } from 'react'
import type { Row } from '@/app/today-model'
import { threadsNow } from '@/app/threads'
import type { Mark } from '@/lib/marks'
import { MY_PROJECTS } from '@/lib/workspace'

// Where the overlay saves, and what it saved there this session. No components here.

// A project and one of its threads, by their ids.
export type Where = { project: string; part: string }

// What the overlay shows of what needs you: a clash of yours, or a guess of yours to give a reason.
export type OverlayRow = Extract<Row, { kind: 'decide' }>
export const isOverlayRow = (r: Row): r is OverlayRow =>
  r.kind === 'decide' && (r.ask === 'clash' || r.ask === 'confirm') && !!r.decision.part
export const isHere = (r: OverlayRow, where: Where) =>
  r.project === where.project && r.decision.part === where.part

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
  const first = rows.filter(isOverlayRow).find((r) => whereOf(r.project, r.decision.part))
  if (first) return { project: first.project, part: first.decision.part }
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
export const resetOverlay = () => set([])

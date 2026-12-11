import { useSyncExternalStore } from 'react'
import { markProjectSeen } from '@/lib/data'
import { dayLabel, formatWhen } from '@/lib/format'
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
import { toastUndo } from './undo'
import { forgetSummaries, keepSummaries } from './updates-summary'

// While you were away, on a project's Home: what your Duet caught since your last visit, from every
// thread's decisions and the questions people asked it, wherever they were said.

// When you last looked at a project's news (project_members.last_seen_at). Only Mark as seen on Latest updates moves it
// (Keller, Dec 8): opening the project, or leaving the app open on it in the background, never counts as looking. A
// week back for a project you've never marked.
const WEEK_MS = 7 * 86_400_000
const lastSeenOf = (projectId: string): string | undefined =>
  marked.has(projectId)
    ? marked.get(projectId)
    : PROJECTS.find((p) => p.id === projectId)?.lastSeenAt
export function sinceOf(projectId: string): string {
  return lastSeenOf(projectId) ?? new Date(Date.now() - WEEK_MS).toISOString()
}
export const sinceLabel = (projectId: string) => formatWhen(sinceOf(projectId))
/** Whether you've ever marked the project as seen. */
export const markedSeen = (projectId: string): boolean => !!lastSeenOf(projectId)

/**
 * Whether the project is new to you (Keller, Dec 8): you've never marked it as seen and didn't start it, like a project
 * you were just added to. Its Home then opens on where it stands (app/where-it-stands.tsx), since all of it is news.
 */
export function isNewToMe(projectId: string): boolean {
  const project = PROJECTS.find((p) => p.id === projectId)
  return !!project && !lastSeenOf(projectId) && project.createdBy !== ME.id
}
// Reading it never records anything now, so this is the same moment. Kept for the cards that show a project's
// artifacts outside it (search, a chat, Library).
export const peekSinceOf = sinceOf

// What you marked on this computer since the app loaded, until the next load reads it back from the database.
const marked = new Map<string, string | undefined>()
let seenVersion = 0
const seenListeners = new Set<() => void>()
const subscribeSeen = (l: () => void) => {
  seenListeners.add(l)
  return () => seenListeners.delete(l)
}
function setSeen(projectId: string, at: string | undefined) {
  marked.set(projectId, at)
  seenVersion += 1
  for (const l of seenListeners) l()
  void markProjectSeen(projectId, ME.id, at ?? null).catch(() => undefined)
}
/** Draws again when you mark a project as seen, or undo it. */
export const useSeen = (): number => useSyncExternalStore(subscribeSeen, () => seenVersion)

/**
 * Mark as seen: everything in the project up to now counts as looked at, on Home and on the Projects overview. Your
 * Bobbin's sentences about it are put away with it. Undo on the toast puts both back.
 */
export function markSeen(projectId: string): void {
  const before = lastSeenOf(projectId)
  const sentences = forgetSummaries(projectId)
  setSeen(projectId, new Date().toISOString())
  toastUndo('Marked as seen.', () => {
    keepSummaries(sentences)
    setSeen(projectId, before)
  })
}

// One of your decisions goes against a teammate's.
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
  // What your Duet told people from your decisions.
  answered: Handled[]
  // Decisions teammates made, wherever they were said.
  decided: Decision[]
}

export function useCaught(projectId?: string): Caught {
  const { asked, handled } = useDuetActivity(projectId)
  const inScope = (project: string) =>
    projectId ? project === projectId : MY_PROJECTS.some((p) => p.id === project)
  const after = (at: string | undefined, project: string) => !!at && at >= sinceOf(project)
  // Who decided it: its author, or whoever answered it as an open question.
  const theirs = (d: Decision) => (d.decidedBy ?? d.owner) !== ME.id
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
    decided: DECISIONS.filter(
      (d) =>
        inScope(d.project) &&
        theirs(d) &&
        d.status === 'decided' &&
        after(d.decidedAt ?? d.at, d.project)
    ).sort((a, b) => (b.decidedAt ?? b.at ?? '').localeCompare(a.decidedAt ?? a.at ?? ''))
  }
}

export const isEmpty = (c: Caught) =>
  !c.clashes.length && !c.waiting.length && !c.answered.length && !c.decided.length

// "8:30", "Yesterday 17:40" or "Nov 12" for what a Duet did; "Today", "Yesterday" or "Oct 22" for a decision.
export const whenOf = (x: { when?: string; day?: DuetLine['day']; at?: string }) => {
  if (x.day === 'yesterday') return `Yesterday ${x.when ?? ''}`.trim()
  if (x.day === 'earlier' && x.at) return dayLabel(x.at)
  return x.when ?? ''
}

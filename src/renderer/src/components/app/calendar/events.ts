import { useSyncExternalStore } from 'react'
import { cancelMeeting, scheduleMeeting, updateMeeting } from '@/lib/data'
import {
  MY_PROJECTS,
  SESSIONS,
  change,
  getDataVersion,
  inProjectNow,
  subscribeData,
  type Session
} from '@/lib/workspace'

import { extrasOf } from '@/components/app/event-extras'
export { dateOfDay } from '@/lib/days'

// Calendar events: every meeting across your projects, from the meetings in the database. A change
// shows at once while it saves (so a dragged meeting stays where you dropped it), then the saved
// meetings take over. Syncing Google or Outlook calendars comes later.

export type CalEvent = {
  id: string
  project: string
  title: string
  start: number // epoch ms
  end: number
  people: string[]
  status: Session['status']
  repeats?: string // "Every Monday"
  link?: string // MOCKUP
  thread?: string // MOCKUP
}

const fromSession = (s: Session): CalEvent => ({
  id: s.id,
  project: s.project,
  title: s.title,
  start: new Date(s.startsAt).getTime(),
  end: new Date(s.endsAt).getTime(),
  people: s.people,
  status: s.status,
  repeats: s.repeats,
  ...extrasOf(s.title, s.project)
})

// Stand-ins while a change saves.
let patches: Record<string, Partial<CalEvent>> = {}
let added: CalEvent[] = []
const removed = new Set<string>()
let stamp = 0
const listeners = new Set<() => void>()
const emit = () => {
  stamp += 1
  listeners.forEach((l) => l())
}

let cache: { version: number; stamp: number; events: CalEvent[] } | null = null
function events(): CalEvent[] {
  const version = getDataVersion()
  if (cache && cache.version === version && cache.stamp === stamp) return cache.events
  const mine = new Set(MY_PROJECTS.map((p) => p.id))
  const saved = SESSIONS.filter((s) => mine.has(s.project) && !removed.has(s.id)).map(fromSession)
  cache = {
    version,
    stamp,
    events: [...saved.map((e) => (patches[e.id] ? { ...e, ...patches[e.id] } : e)), ...added]
  }
  return cache.events
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  const off = subscribeData(l)
  return () => {
    listeners.delete(l)
    off()
  }
}

export const useEvents = () => useSyncExternalStore(subscribe, events)

const iso = (ms: number) => new Date(ms).toISOString()

export async function addEvent(
  e: Omit<CalEvent, 'id' | 'status'>,
  done?: string
): Promise<boolean> {
  const temp: CalEvent = { ...e, id: `new-${Date.now()}`, status: 'Scheduled' }
  added = [...added, temp]
  emit()
  const ok = await change(
    () =>
      scheduleMeeting({
        projectId: e.project,
        title: e.title,
        startsAt: iso(e.start),
        endsAt: iso(e.end),
        people: e.people
      }),
    done
  )
  added = added.filter((x) => x !== temp)
  emit()
  return ok
}

// A meeting stays in its project; only its title and times change.
export async function updateEvent(
  id: string,
  patch: Partial<Pick<CalEvent, 'title' | 'start' | 'end'>>,
  done?: string
): Promise<boolean> {
  patches = { ...patches, [id]: { ...patches[id], ...patch } }
  emit()
  const ok = await change(
    () =>
      updateMeeting(id, {
        ...(patch.title !== undefined && { title: patch.title }),
        ...(patch.start !== undefined && { starts_at: iso(patch.start) }),
        ...(patch.end !== undefined && { ends_at: iso(patch.end) })
      }),
    done
  )
  const rest = { ...patches }
  delete rest[id]
  patches = rest
  emit()
  return ok
}

export async function removeEvent(id: string, done?: string): Promise<boolean> {
  removed.add(id)
  emit()
  const ok = await change(() => cancelMeeting(id), done)
  removed.delete(id)
  emit()
  return ok
}

// Undoing a delete schedules the same meeting again, with the people still in its project.
export const restoreEvent = (e: CalEvent) =>
  addEvent({
    project: e.project,
    title: e.title,
    start: e.start,
    end: e.end,
    people: e.people.filter((id) => inProjectNow(e.project, id))
  })

/* ---------------- Time helpers ---------------- */

export const DAY_MS = 86_400_000
export const startOfDay = (ms: number) => {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}
export const addDays = (ms: number, n: number) => {
  const d = new Date(ms)
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() + n,
    d.getHours(),
    d.getMinutes()
  ).getTime()
}
// Weeks start on Monday.
export const startOfWeek = (ms: number) =>
  addDays(startOfDay(ms), -((new Date(ms).getDay() + 6) % 7))
export const startOfMonth = (ms: number) => {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime()
}
export const minutesOf = (ms: number) => {
  const d = new Date(ms)
  return d.getHours() * 60 + d.getMinutes()
}
export const sameDay = (a: number, b: number) => startOfDay(a) === startOfDay(b)
export const pad = (n: number) => String(n).padStart(2, '0')
export const fmtTime = (ms: number) => {
  const d = new Date(ms)
  return `${d.getHours()}:${pad(d.getMinutes())}`
}
export const fmtRange = (e: { start: number; end: number }) =>
  `${fmtTime(e.start)}–${fmtTime(e.end)}`
export const fmtDay = (
  ms: number,
  opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }
) => new Intl.DateTimeFormat('en-US', opts).format(ms)

// Events whose times overlap this one (same day, any project).
export const overlapsOf = (e: CalEvent, all: CalEvent[]) =>
  all.filter((x) => x.id !== e.id && x.start < e.end && e.start < x.end)

import { addThread as insertThread, setThreadHidden, updateThread as saveThread } from '@/lib/data'
import type { ThreadColor } from '@/lib/data'
import {
  DECISIONS,
  HIDDEN_THREADS,
  PART_SUMMARY,
  THREADS,
  THREAD_COLORS,
  change,
  getDataVersion,
  previewRows,
  useDataVersion,
  type Thread
} from '@/lib/workspace'

// A project is made of threads, and each thread owns its knots, decisions and artifacts.
// Threads live in the database (order, name, icon, color, archived, intent), so the sidebar, Home and
// the thread page stay in step for everyone. A work item's `part` is the id of the thread it belongs to.
export type { Thread }
export { THREAD_COLORS }

export const intentOf = (t: Pick<Thread, 'intent'>) => t.intent
export const iconOf = (t: Pick<Thread, 'icon'>) => t.icon ?? 'hash'

const colorName = (hex: string): ThreadColor =>
  (THREAD_COLORS.find((c) => c.value === hex)?.name.toLowerCase() ?? 'gray') as ThreadColor

// Lists keep their identity until the data changes, so screens can compare them.
const cache = new Map<string, { version: number; list: unknown[] }>()
function cached<T>(key: string, make: () => T[]): T[] {
  const version = getDataVersion()
  const hit = cache.get(key)
  if (hit && hit.version === version) return hit.list as T[]
  const list = make()
  cache.set(key, { version, list })
  return list
}

// Every thread of a project, archived ones included, in the team's order.
const allOf = (projectId: string): Thread[] =>
  cached(`all:${projectId}`, () =>
    [...(THREADS[projectId] ?? [])].sort((a, b) => a.position - b.position)
  )
const listOf = (projectId: string): Thread[] =>
  cached(`live:${projectId}`, () => allOf(projectId).filter((t) => !t.archived))
const archivedOf = (projectId: string): Thread[] =>
  cached(`archived:${projectId}`, () => allOf(projectId).filter((t) => t.archived))

export function useThreads(projectId: string): Thread[] {
  useDataVersion()
  return listOf(projectId)
}

export const threadsNow = (projectId: string) => listOf(projectId)

// The thread a piece of work belongs to, by its `part`. Work outside any thread gets a gray stand-in.
export function threadOf(projectId: string, part: string): Thread {
  return (
    allOf(projectId).find((t) => t.part === part) ?? {
      id: part,
      name: part ? 'Thread' : 'No thread',
      part,
      color: THREAD_COLORS[7].value,
      colorName: 'gray',
      position: 0
    }
  )
}

export function useThread(projectId: string, id?: string): Thread | undefined {
  return useThreads(projectId).find((t) => t.id === id)
}

// Archived threads keep their page (read-only notice, Restore) and their work in Home's rollups.
export function useArchived(projectId: string): Thread[] {
  useDataVersion()
  return archivedOf(projectId)
}

// Live threads first, then archived ones: the order rollups sort and filter by.
export function useAllThreads(projectId: string): Thread[] {
  useDataVersion()
  return cached(`every:${projectId}`, () => [...listOf(projectId), ...archivedOf(projectId)])
}

export function useAnyThread(projectId: string, id?: string): Thread | undefined {
  return useAllThreads(projectId).find((t) => t.id === id)
}

// The one-line summary of where a thread stands, once it has decisions to summarize.
export const summaryOf = (projectId: string, part: string) =>
  DECISIONS.some((d) => d.project === projectId && d.part === part) ? PART_SUMMARY[part] : undefined

// Adds a thread at the end. Resolves to the new thread once it's saved, or null if it wasn't.
export async function addThread(
  projectId: string,
  name: string,
  color: string,
  icon?: string
): Promise<Thread | null> {
  let id = ''
  const position = Math.max(0, ...allOf(projectId).map((t) => t.position + 1))
  const ok = await change(async () => {
    id = await insertThread(
      projectId,
      name.trim() || 'Untitled thread',
      colorName(color),
      icon ?? 'hash',
      position
    )
  })
  return ok ? (allOf(projectId).find((t) => t.id === id) ?? null) : null
}

export function updateThread(
  _projectId: string,
  id: string,
  patch: Partial<Pick<Thread, 'name' | 'color' | 'icon' | 'archived' | 'intent'>>
) {
  const row = {
    ...(patch.name !== undefined && { name: patch.name.trim() || 'Untitled thread' }),
    ...(patch.color !== undefined && { color: colorName(patch.color) }),
    ...(patch.icon !== undefined && { icon: patch.icon }),
    ...(patch.intent !== undefined && { intent: patch.intent?.trim() || null }),
    ...(patch.archived !== undefined && {
      archived_at: patch.archived ? new Date().toISOString() : null
    })
  }
  // Shown at once; the save follows (Keller, Nov 21: optimistic UX).
  return change(() => saveThread(id, row), undefined, {
    preview: previewRows('threads', (ts) => ts.map((t) => (t.id === id ? { ...t, ...row } : t))),
    failed: 'That change to the thread didn’t save. Try again.'
  })
}

// Move a thread before another one (or to the end). Only the threads whose place changed are saved.
export function moveThread(projectId: string, id: string, before?: string) {
  const all = allOf(projectId)
  const moving = all.find((t) => t.id === id)
  if (!moving || id === before) return
  const rest = all.filter((t) => t.id !== id)
  const at = before ? rest.findIndex((t) => t.id === before) : -1
  rest.splice(at >= 0 ? at : rest.length, 0, moving)
  const moved = rest.flatMap((t, position) =>
    t.position === position ? [] : [{ id: t.id, position }]
  )
  const moves = new Map(moved.map((m) => [m.id, m.position]))
  return change(
    () => Promise.all(moved.map((m) => saveThread(m.id, { position: m.position }))),
    undefined,
    {
      preview: previewRows('threads', (ts) =>
        ts
          .map((t) => (moves.has(t.id) ? { ...t, position: moves.get(t.id)! } : t))
          .sort((a, b) => a.position - b.position)
      ),
      failed: 'The threads’ new order didn’t save. Try again.'
    }
  )
}

// The next color nobody in the project uses yet.
export function nextColor(projectId: string) {
  const used = listOf(projectId).map((t) => t.color)
  return (THREAD_COLORS.find((c) => !used.includes(c.value)) ?? THREAD_COLORS[0]).value
}

// Which threads you've chosen not to see in your sidebar and on Home. Yours only.
export function useHidden(projectId: string): string[] {
  useDataVersion()
  return cached(`hidden:${projectId}`, () =>
    allOf(projectId)
      .filter((t) => HIDDEN_THREADS.has(t.id))
      .map((t) => t.id)
  )
}

export function setShown(_projectId: string, id: string, shown: boolean) {
  return change(() => setThreadHidden(id, !shown), undefined, {
    preview: previewRows('hiddenThreads', (hs) => [
      ...hs.filter((h) => h.thread_id !== id),
      ...(shown ? [] : [{ thread_id: id }])
    ]),
    failed: 'That didn’t save. Try again.'
  })
}

// The live threads you've chosen to see.
export function useShownThreads(projectId: string): Thread[] {
  const threads = useThreads(projectId)
  const off = useHidden(projectId)
  return off.length ? threads.filter((t) => !off.includes(t.id)) : threads
}

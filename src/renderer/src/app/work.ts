import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { deleteArtifact, moveArtifact as saveMove } from '@/lib/data'
import {
  ARTIFACTS,
  ARTIFACT_SOURCE,
  PROJECTS,
  change,
  useDataVersion,
  type Artifact,
  type ArtifactSource,
  type Task
} from '@/lib/workspace'
import { useTasks } from '@/lib/work'
import { dayOfDate } from '@/lib/days'

// Knots and artifacts as Home, thread pages and search read them. What you add or move saves to the
// database and comes back with the next load (lib/workspace.ts), so every page shows it alike.

export type Item = Artifact & { source: ArtifactSource; where: string; url?: string; file?: string }

export const projectNameOf = (projectId: string) =>
  PROJECTS.find((p) => p.id === projectId)?.name ?? projectId

// Every knot with its latest state, including a change that's still saving.
export const useAllTasks = useTasks

// Removing an artifact waits a few seconds so Undo can take it back. Until then it's only hidden.
// Leaving a group and deleting a message or a chat with your Duet wait the same way.
export const UNDO_MS = 5000
let hidden: ReadonlySet<string> = new Set()
const listeners = new Set<() => void>()
const setHidden = (next: Set<string>) => {
  hidden = next
  listeners.forEach((l) => l())
}
const useHidden = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => hidden
  )

export function removeArtifact(a: Item) {
  setHidden(new Set([...hidden, a.id]))
  const later = window.setTimeout(() => {
    void change(() => deleteArtifact(a.id, a.file)).then(() =>
      setHidden(new Set([...hidden].filter((id) => id !== a.id)))
    )
  }, UNDO_MS)
  toast('Removed from Whyspace', {
    action: {
      label: 'Undo',
      onClick: () => {
        window.clearTimeout(later)
        setHidden(new Set([...hidden].filter((id) => id !== a.id)))
      }
    },
    duration: UNDO_MS
  })
}

export const moveArtifact = (id: string, threadId: string, done?: string) =>
  change(() => saveMove(id, threadId || null), done)

// An artifact with where it lives.
export const itemOf = (a: Artifact): Item => ({
  ...a,
  ...(ARTIFACT_SOURCE[a.id] ?? { source: 'Link' as const, where: '' })
})

const artifactsOf = (projectId: string, gone: ReadonlySet<string>): Item[] =>
  ARTIFACTS.filter((a) => a.project === projectId && !gone.has(a.id)).map(itemOf)

// A project's artifacts as links.
export function useArtifacts(projectId: string): Item[] {
  useDataVersion()
  return artifactsOf(projectId, useHidden())
}

// Every project's artifacts at once, for search across projects.
export function useArtifactsOf(projectIds: string[]): Item[] {
  useDataVersion()
  const gone = useHidden()
  return projectIds.flatMap((id) => artifactsOf(id, gone))
}

// A knot's due date as a day number, so knots sort by it. No date sorts last.
export const NO_DUE = 1e9
export const dueDay = (t: Task) => (t.dueOn ? dayOfDate(t.dueOn) : NO_DUE)

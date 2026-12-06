import { toast } from 'sonner'
import {
  archiveArtifact as saveArchive,
  moveArtifact as saveMove,
  restoreArtifact as saveRestore
} from '@/lib/data'
import {
  ARTIFACTS,
  ARTIFACT_SOURCE,
  ME,
  PROJECTS,
  archivedArtifacts,
  artifactById,
  change,
  previewRows,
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

// Leaving a group and deleting a message or a chat with your Duet wait a few seconds, so Undo can take it back.
export const UNDO_MS = 5000

// Archiving (Keller, Dec 6) takes it out of every list at once, with Undo in the toast; Restore brings it back.
// Anyone in its project does either, and nobody is told.
export async function archiveArtifact(a: Item): Promise<boolean> {
  const shown = toast('Artifact archived', {
    action: { label: 'Undo', onClick: () => void restoreArtifact(a, true) },
    duration: UNDO_MS
  })
  const saved = await change(() => saveArchive(a.id), undefined, {
    preview: previewRows('artifacts', (rows) =>
      rows.map((r) =>
        r.id === a.id ? { ...r, archived_at: new Date().toISOString(), archived_by: ME.id } : r
      )
    ),
    failed: 'Couldn’t archive the artifact. Try again.'
  })
  if (!saved) toast.dismiss(shown)
  return saved
}

// `quiet` for the archive toast's own Undo.
export const restoreArtifact = (a: Item, quiet = false): Promise<boolean> =>
  change(() => saveRestore(a.id), quiet ? undefined : 'Artifact restored', {
    preview: previewRows('artifacts', (rows) =>
      rows.map((r) => (r.id === a.id ? { ...r, archived_at: null, archived_by: null } : r))
    ),
    failed: 'Couldn’t restore the artifact. Try again.'
  })

export const moveArtifact = (id: string, threadId: string, done?: string) =>
  change(() => saveMove(id, threadId || null), done)

// An artifact with where it lives.
export const itemOf = (a: Artifact): Item => ({
  ...a,
  ...(ARTIFACT_SOURCE[a.id] ?? { source: 'Link' as const, where: '' })
})

const artifactsOf = (projectId: string): Item[] =>
  ARTIFACTS.filter((a) => a.project === projectId).map(itemOf)

// A project's artifacts as links.
export function useArtifacts(projectId: string): Item[] {
  useDataVersion()
  return artifactsOf(projectId)
}

// A project's archived artifacts, newest archived first.
export function useArchivedArtifacts(projectId: string): Item[] {
  useDataVersion()
  return archivedArtifacts(projectId).map(itemOf)
}

// One artifact, archived or not, for its overlay.
export function useArtifactById(id?: string): Item | undefined {
  useDataVersion()
  const a = artifactById(id)
  return a && itemOf(a)
}

// Every project's artifacts at once, for search across projects.
export function useArtifactsOf(projectIds: string[]): Item[] {
  useDataVersion()
  return projectIds.flatMap((id) => artifactsOf(id))
}

// A knot's due date as a day number, so knots sort by it. No date sorts last.
export const NO_DUE = 1e9
export const dueDay = (t: Task) => (t.dueOn ? dayOfDate(t.dueOn) : NO_DUE)

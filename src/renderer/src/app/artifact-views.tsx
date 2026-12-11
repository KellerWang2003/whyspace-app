import { useState, type DragEvent } from 'react'
import { Plus, Shapes, Spline } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PEOPLE, PROJECTS, type Project } from '@/lib/workspace'
import { useTasks } from '@/lib/work'
import { AddTile, useAddMenu } from './add-menu'
import { openArtifact } from './artifact-open'
import { saveNewArtifact, stateOf } from './artifact-parts'
import { ArtifactShelves, useRepoOverlay } from './artifact-shelf'
import { ArchivedFold } from './archived-artifacts'
import { EmptyStart } from './empty-start'
import { Illo } from '@/components/brand/illo/pieces'
import { reposOf, useGitHub } from './github-model'
import { NewThreadDialog } from './thread-ui'
import { threadOf, type Thread } from './threads'
import { useArtifacts, type Item } from './work'
import { moveArtifactUndo } from './undo'
import { ThreadToolbar } from './thread-toolbar'

// Artifacts. Home: a shelf per thread, in sidebar order. A thread page: its own artifacts in a wrapping grid. Both
// show the same rows as the Decisions and artifacts panel (app/artifact-shelf.tsx), open the same overlay over the
// page you are on (app/artifact-overlay.tsx), and take drops.

// Before the workspace loads, a stand-in so the hooks run the same way.
const EMPTY_PROJECT = { id: '', name: '', archived: true } as unknown as Project

export function useArtifactActions(projectId: string) {
  const move = (id: string, part: string) =>
    moveArtifactUndo(id, part, part ? `Moved to ${threadOf(projectId, part).name}` : 'Moved')
  // Drop a tile to move it, or drop a file or link straight into a thread.
  const drop = (all: Item[], part: string, e: DragEvent) => {
    e.preventDefault()
    const id = e.dataTransfer.getData('whyspace/artifact')
    if (id) {
      if (all.find((a) => a.id === id)?.part !== part) move(id, part)
      return
    }
    const file = e.dataTransfer.files[0]
    if (file) {
      void saveNewArtifact(projectId, { type: 'file', file, threadId: part })
      return
    }
    const url = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')
    if (/^https?:\/\/\S+$/.test(url.trim()))
      void saveNewArtifact(projectId, { type: 'link', url: url.trim(), threadId: part })
  }
  return { move, drop }
}

export const artifactMatches = (a: Item, query: string) =>
  !query ||
  `${a.name} ${a.source} ${a.where} ${threadOf(a.project, a.part).name} ${PEOPLE[a.owner]?.name}`
    .toLowerCase()
    .includes(query)

// An artifact opens over the page (app/artifact-open.ts): the page under it stays as it was.
// Home: a shelf per thread, its repos in line with its artifacts and your stars first, and one + to add (Keller,
// Dec 6). Nothing yet: one empty state instead of empty shelves.
export function HomeArtifacts({ projectId, search = '' }: { projectId: string; search?: string }) {
  const project = PROJECTS.find((p) => p.id === projectId)
  const all = useArtifacts(projectId)
  useGitHub()
  const add = useAddMenu(project ?? EMPTY_PROJECT, undefined)
  const repo = useRepoOverlay()
  const [threading, setThreading] = useState(false)
  const query = search.trim().toLowerCase()
  const empty = !all.length && !reposOf(projectId).length && !query && !add.bringing

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {empty ? (
        <EmptyStart
          icon={Shapes}
          title="Add your first artifact"
          art={<Illo name="new-project" className="mb-3 h-28" />}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {add.button(
                <Button size="sm">
                  <Plus />
                  Add artifact
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setThreading(true)}>
                <Spline />
                New thread
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <div className="flex items-center justify-end">{add.button()}</div>
          {/* Tiles wrap at full width, as the Decisions and artifacts panel's full view did. */}
          <ArtifactShelves
            projectId={projectId}
            query={query}
            wrap
            bringing={add.bringing}
            addTile={(t) => add.button(<AddTile />, t.part)}
            empty={<p className="py-12 text-center text-sm text-muted-foreground">No matches.</p>}
            onOpenArtifact={(a) => openArtifact(a.id)}
            onOpenRepo={repo.open}
          />
        </>
      )}
      <ArchivedFold
        projectId={projectId}
        query={query}
        wrap
        onOpenArtifact={(a) => openArtifact(a.id)}
      />
      {repo.overlay}
      <NewThreadDialog projectId={projectId} open={threading} onOpenChange={setThreading} />
    </div>
  )
}

// A thread's own artifacts: a wrapping grid, your stars first, then its repos, then needs-update, then newest.
export function ThreadArtifacts({
  projectId,
  thread,
  search = ''
}: {
  projectId: string
  thread: Thread
  search?: string
}) {
  const project = PROJECTS.find((p) => p.id === projectId)
  const tasks = useTasks()
  const add = useAddMenu(project ?? EMPTY_PROJECT, thread)
  const repo = useRepoOverlay()
  const query = search.trim().toLowerCase()
  const pending = (a: Item) => stateOf(a, tasks).pending.length > 0
  const order = (items: Item[]) =>
    [...items].sort(
      (a, b) => Number(pending(b)) - Number(pending(a)) || (b.at ?? '').localeCompare(a.at ?? '')
    )

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ThreadToolbar>
        <div className="ml-auto flex items-center gap-2">{add.button()}</div>
      </ThreadToolbar>
      <ArtifactShelves
        projectId={projectId}
        thread={thread}
        query={query}
        wrap
        headless
        order={order}
        bringing={add.bringing}
        addTile={(t) => add.button(<AddTile />, t.part)}
        empty={
          <p className="py-12 text-center text-sm text-muted-foreground">
            {query ? 'No matches.' : 'No artifacts yet.'}
          </p>
        }
        onOpenArtifact={(a) => openArtifact(a.id)}
        onOpenRepo={repo.open}
      />
      <ArchivedFold
        projectId={projectId}
        thread={thread}
        query={query}
        wrap
        className="mt-4"
        onOpenArtifact={(a) => openArtifact(a.id)}
      />
      {repo.overlay}
    </div>
  )
}

import { useState, type DragEvent } from 'react'
import { Plus, Shapes, Spline } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ArtifactDrawer } from '@/components/app/artifact-drawer'
import { PEOPLE, PROJECTS, type Project } from '@/lib/workspace'
import { navigate } from '@/lib/router'
import { useTasks } from '@/lib/work'
import { useAddMenu } from './add-menu'
import { saveNewArtifact, stateOf } from './artifact-parts'
import { ArtifactShelves, useRepoOverlay } from './artifact-shelf'
import { EmptyStart } from './empty-start'
import { Illo } from '@/components/brand/illo/pieces'
import { reposOf, useGitHub } from './github-model'
import { NewThreadDialog } from './thread-ui'
import { threadOf, useThreads, type Thread } from './threads'
import { moveArtifact, removeArtifact, useArtifacts, type Item } from './work'
import { ThreadToolbar } from './thread-toolbar'

// Artifacts. Home: a shelf per thread, in sidebar order. A thread page: its own artifacts in a wrapping grid. Both
// show the same rows as the Decisions and artifacts panel (app/artifact-shelf.tsx), open the same drawer
// (components/app/artifact-drawer.tsx), and take drops.

// Before the workspace loads, a stand-in so the hooks run the same way.
const EMPTY_PROJECT = { id: '', name: '', archived: true } as unknown as Project

export function useArtifactActions(projectId: string) {
  const move = (id: string, part: string) =>
    void moveArtifact(id, part, part ? `Moved to ${threadOf(projectId, part).name}` : 'Moved')
  const remove = (a: Item, after: () => void) => {
    removeArtifact(a)
    after()
  }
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
  return { move, remove, drop }
}

export const artifactMatches = (a: Item, query: string) =>
  !query ||
  `${a.name} ${a.source} ${a.where} ${threadOf(a.project, a.part).name} ${PEOPLE[a.owner]?.name}`
    .toLowerCase()
    .includes(query)

// `inPlace` (the Library's full view): opening an artifact keeps you where you are instead of following its link.
// Home: a shelf per thread, its repos in line with its artifacts and your stars first, and one + to add (Keller,
// Dec 6). Nothing yet: one empty state instead of empty shelves.
export function HomeArtifacts({
  projectId,
  selectedId,
  search = '',
  inPlace = false
}: {
  projectId: string
  selectedId?: string
  search?: string
  inPlace?: boolean
}) {
  const project = PROJECTS.find((p) => p.id === projectId)
  const threads = useThreads(projectId)
  const all = useArtifacts(projectId)
  useGitHub()
  const { move, remove } = useArtifactActions(projectId)
  const add = useAddMenu(project ?? EMPTY_PROJECT, undefined)
  const repo = useRepoOverlay()
  const [threading, setThreading] = useState(false)
  const query = search.trim().toLowerCase()
  const [picked, setPicked] = useState<string | null>(null)
  const selected = all.find((a) => a.id === (inPlace ? picked : selectedId))
  const close = () => (inPlace ? setPicked(null) : navigate(`/p/${projectId}/artifacts`))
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
          <ArtifactShelves
            projectId={projectId}
            query={query}
            bringing={add.bringing}
            empty={<p className="py-12 text-center text-sm text-muted-foreground">No matches.</p>}
            onOpenArtifact={(a) =>
              inPlace ? setPicked(a.id) : navigate(`/p/${projectId}/artifacts/${a.id}`)
            }
            onOpenRepo={repo.open}
          />
        </>
      )}
      <ArtifactDrawer
        artifact={selected}
        onClose={close}
        threads={threads}
        onMove={(p) => selected && move(selected.id, p)}
        onRemove={() => selected && remove(selected, close)}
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
  selectedId,
  search = '',
  inPlace = false
}: {
  projectId: string
  thread: Thread
  selectedId?: string
  search?: string
  inPlace?: boolean
}) {
  const project = PROJECTS.find((p) => p.id === projectId)
  const tasks = useTasks()
  const threads = useThreads(projectId)
  const all = useArtifacts(projectId)
  const { move, remove } = useArtifactActions(projectId)
  const add = useAddMenu(project ?? EMPTY_PROJECT, thread)
  const repo = useRepoOverlay()
  const query = search.trim().toLowerCase()
  const base = `/p/${projectId}/t/${thread.id}/artifacts`
  const mine = all.filter((a) => a.part === thread.part)
  const pending = (a: Item) => stateOf(a, tasks).pending.length > 0
  const order = (items: Item[]) =>
    [...items].sort(
      (a, b) => Number(pending(b)) - Number(pending(a)) || (b.at ?? '').localeCompare(a.at ?? '')
    )
  const [picked, setPicked] = useState<string | null>(null)
  const selected = mine.find((a) => a.id === (inPlace ? picked : selectedId))
  const close = () => (inPlace ? setPicked(null) : navigate(base))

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
        empty={
          <p className="py-12 text-center text-sm text-muted-foreground">
            {query ? 'No matches.' : 'No artifacts yet.'}
          </p>
        }
        onOpenArtifact={(a) => (inPlace ? setPicked(a.id) : navigate(`${base}/${a.id}`))}
        onOpenRepo={repo.open}
      />
      <ArtifactDrawer
        artifact={selected}
        onClose={close}
        threads={threads}
        onMove={(p) => selected && move(selected.id, p)}
        onRemove={() => selected && remove(selected, close)}
      />
      {repo.overlay}
    </div>
  )
}

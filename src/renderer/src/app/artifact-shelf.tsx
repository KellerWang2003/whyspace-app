import { useState, type DragEvent, type ReactNode } from 'react'
import { ArtifactTile } from '@/components/app/artifact-card'
import { RepoTile, RepoTileBringing } from '@/components/app/github'
import { RepoOverlay } from '@/components/app/repo-overlay'
import { navigate } from '@/lib/router'
import { useScrollFade } from '@/lib/use-scroll-fade'
import { cn } from '@/lib/utils'
import { artifactMatches, useArtifactActions } from './artifact-views'
import {
  moveRepo,
  reposIn,
  reposOf,
  useGitHub,
  workMatches,
  workOfRepo,
  type Repo,
  type Work
} from './github-model'
import { pigmentOf } from './hifi-model'
import { toggleStar, useStars } from './stars'
import { ThreadIcon } from './thread-ui'
import { threadOf, useArchived, useThreads, type Thread } from './threads'
import { useArtifacts, type Item } from './work'

// A thread's row of artifacts (Keller, Dec 6): its repos are tiles in line with its artifacts, and what you starred
// comes first. The same row everywhere artifacts show: the Decisions and artifacts panel and its full view, and the
// Artifacts pages. In the panel a row scrolls sideways to the panel's edge; at full size it wraps.

export type Tile =
  | { kind: 'repo'; id: string; repo: Repo; work: Work[]; starred: boolean }
  | { kind: 'artifact'; id: string; item: Item; starred: boolean }

// Stars first, then repos, then artifacts in the order given (newest first unless the caller says otherwise). A
// search keeps the repos whose name or work matches it.
export function useThreadTiles(projectId: string) {
  useGitHub()
  const stars = useStars()
  const all = useArtifacts(projectId)
  return (part: string, query: string, artifacts?: Item[]): Tile[] => {
    const repos: Tile[] = reposIn(projectId, part)
      .map((repo) => ({ repo, work: workOfRepo(repo) }))
      .filter(
        ({ repo, work }) =>
          !query ||
          repo.name.toLowerCase().includes(query) ||
          work.some((w) => workMatches(w, query))
      )
      .map(({ repo, work }) => ({
        kind: 'repo',
        id: repo.id,
        repo,
        work,
        starred: stars.repo(repo.id)
      }))
    const items: Tile[] = (
      artifacts ??
      all
        .filter((a) => a.part === part && artifactMatches(a, query))
        .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
    ).map((item) => ({ kind: 'artifact', id: item.id, item, starred: stars.artifact(item.id) }))
    const tiles = [...repos, ...items]
    return [...tiles.filter((t) => t.starred), ...tiles.filter((t) => !t.starred)]
  }
}

const starOf = (t: Tile) => () =>
  void toggleStar(t.kind === 'repo' ? { repoId: t.id } : { artifactId: t.id })

// The tiles themselves, with a tile for a repo still linking first.
export function ShelfTiles({
  tiles,
  bringing,
  draggable = false,
  onOpenArtifact,
  onOpenRepo
}: {
  tiles: Tile[]
  bringing?: string | null
  draggable?: boolean
  onOpenArtifact: (a: Item) => void
  onOpenRepo: (r: Repo) => void
}) {
  return (
    <>
      {bringing && <RepoTileBringing name={bringing} />}
      {tiles.map((t) =>
        t.kind === 'repo' ? (
          <RepoTile
            key={t.id}
            repo={t.repo}
            work={t.work}
            draggable={draggable}
            starred={t.starred}
            onStar={starOf(t)}
            onOpen={() => onOpenRepo(t.repo)}
          />
        ) : (
          <ArtifactTile
            key={t.id}
            artifact={t.item}
            draggable={draggable}
            starred={t.starred}
            onStar={starOf(t)}
            onOpen={() => onOpenArtifact(t.item)}
          />
        )
      )}
    </>
  )
}

// Dropping a tile on a thread's row moves it there: an artifact, a repo, or a file or link from outside.
export function useShelfDrop(projectId: string) {
  const all = useArtifacts(projectId)
  const { drop } = useArtifactActions(projectId)
  return (part: string, e: DragEvent) => {
    const repoId = e.dataTransfer.getData('whyspace/repo')
    if (repoId) {
      e.preventDefault()
      const repo = reposOf(projectId).find((r) => r.id === repoId)
      if (repo && (repo.thread_id ?? '') !== part) void moveRepo(repo, part || null)
      return
    }
    drop(all, part, e)
  }
}

// One thread's shelf: its icon, name and count, then its row. The name takes you to the thread, except on the thread
// you're on and for the project's own artifacts (no thread).
export function ThreadShelf({
  projectId,
  thread,
  here = false,
  count,
  wrap = false,
  headless = false,
  add,
  onDrop,
  children
}: {
  projectId: string
  thread: Thread
  here?: boolean
  count: number
  // The + at the end of its name's line, in the panel.
  add?: ReactNode
  // At full size the row wraps instead of scrolling sideways.
  wrap?: boolean
  // The thread page names its thread already.
  headless?: boolean
  onDrop?: (e: DragEvent) => void
  children: ReactNode
}) {
  const fade = useScrollFade<HTMLDivElement>({ wheel: false })
  const [over, setOver] = useState(false)
  const name = (
    <>
      <ThreadIcon
        thread={thread}
        className={cn(wrap && 'size-4', thread.archived && 'opacity-50')}
        style={thread.part ? { color: pigmentOf(thread) } : undefined}
      />
      <span className="truncate">{thread.name}</span>
    </>
  )
  return (
    <section
      className={cn(
        'flex min-w-0 flex-col rounded-card transition-colors',
        wrap ? 'gap-3' : 'gap-2',
        over && 'bg-muted/60'
      )}
      onDragOver={
        onDrop
          ? (e) => {
              e.preventDefault()
              setOver(true)
            }
          : undefined
      }
      onDragLeave={onDrop ? () => setOver(false) : undefined}
      onDrop={
        onDrop
          ? (e) => {
              setOver(false)
              onDrop(e)
            }
          : undefined
      }
    >
      {!headless && (
        <h3
          className={cn(
            'flex h-7 min-w-0 items-center gap-2 px-1 font-medium',
            wrap ? 'text-base' : 'text-sm'
          )}
        >
          {thread.part && !here ? (
            <button
              type="button"
              onClick={() => navigate(`/p/${projectId}/t/${thread.id}`)}
              className={cn(
                'flex min-w-0 items-center gap-1.5 rounded-sm outline-none hover:underline focus-ring',
                thread.archived && 'text-muted-foreground'
              )}
            >
              {name}
            </button>
          ) : (
            <span className="flex min-w-0 items-center gap-1.5">{name}</span>
          )}
          <span className="text-xs font-normal text-muted-foreground tabular-nums">{count}</span>
          {add && <span className="ml-auto flex shrink-0">{add}</span>}
        </h3>
      )}
      <div
        ref={wrap ? undefined : fade}
        className={cn(
          wrap
            ? 'grid grid-cols-[repeat(auto-fill,13.5rem)] gap-3'
            : 'scroll-fade -mx-3 flex gap-2 overflow-x-auto px-3'
        )}
      >
        {children}
      </div>
    </section>
  )
}

// A repo opens over the page, like an artifact.
export function useRepoOverlay() {
  const [open, setOpen] = useState<string | null>(null)
  return {
    open: (r: Repo) => setOpen(r.id),
    overlay: <RepoOverlay repoId={open} onClose={() => setOpen(null)} />
  }
}

// Every shelf for where you are: on Home the project's own artifacts first, then each thread, then archived threads
// that still hold something; on a thread only its own. A thread with nothing in it (or nothing that matches a search)
// has no shelf, unless a repo is linking into it. With nothing at all it says so, or on a thread shows its shelf with
// only the + tile. In the panel each shelf has a + beside its name (`addTo`).
export function ArtifactShelves({
  projectId,
  thread,
  query,
  wrap = false,
  headless = false,
  bringing,
  empty,
  order,
  addTo,
  addTile,
  onOpenArtifact,
  onOpenRepo
}: {
  projectId: string
  thread?: Thread
  query: string
  // A thread's + beside its name, and the tile that's only a + for a thread with nothing yet.
  addTo?: (t: Thread) => ReactNode
  addTile?: (t: Thread) => ReactNode
  wrap?: boolean
  headless?: boolean
  bringing?: { name: string; part: string } | null
  // What it says with nothing to show.
  empty: ReactNode
  // The artifacts of one thread in another order than newest first.
  order?: (items: Item[]) => Item[]
  onOpenArtifact: (a: Item) => void
  onOpenRepo: (r: Repo) => void
}) {
  const threads = useThreads(projectId)
  const archived = useArchived(projectId)
  const all = useArtifacts(projectId)
  const tilesOf = useThreadTiles(projectId)
  const drop = useShelfDrop(projectId)
  const shelves = thread
    ? [thread]
    : [threadOf(projectId, ''), ...threads, ...archived].filter(
        (t, i, list) => list.findIndex((x) => x.part === t.part) === i
      )
  const rows = shelves
    .map((t) => {
      const mine = all.filter((a) => a.part === t.part && artifactMatches(a, query))
      return {
        t,
        tiles: tilesOf(t.part, query, order ? order(mine) : undefined),
        bringing: bringing && bringing.part === t.part ? bringing.name : null
      }
    })
    .filter((r) => r.tiles.length || r.bringing)
  if (!rows.length && thread && !query && addTile && !thread.archived)
    return (
      <ThreadShelf
        projectId={projectId}
        thread={thread}
        here
        headless={headless}
        wrap={wrap}
        count={0}
        onDrop={(e) => drop(thread.part, e)}
      >
        {addTile(thread)}
      </ThreadShelf>
    )
  if (!rows.length) return <>{empty}</>
  return (
    <div className={cn('flex min-w-0 flex-col', wrap ? 'gap-8' : 'gap-5')}>
      {rows.map(({ t, tiles, bringing: linking }) => (
        <ThreadShelf
          key={t.id}
          projectId={projectId}
          thread={t}
          here={!!thread}
          headless={headless}
          wrap={wrap}
          count={tiles.length}
          add={addTo && !t.archived ? addTo(t) : undefined}
          onDrop={t.archived ? undefined : (e) => drop(t.part, e)}
        >
          <ShelfTiles
            tiles={tiles}
            bringing={linking}
            draggable
            onOpenArtifact={onOpenArtifact}
            onOpenRepo={onOpenRepo}
          />
        </ThreadShelf>
      ))}
    </div>
  )
}

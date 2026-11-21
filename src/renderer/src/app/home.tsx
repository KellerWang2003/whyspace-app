import { useState } from 'react'
import { ListFilter, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ProjectIconButton } from '@/components/app/project-icon-picker'
import { DECISIONS, type Project, type Task } from '@/lib/workspace'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import { HomeArtifacts, artifactMatches } from './artifact-views'
import { DecisionList, DecisionsFooter, decisionMatches } from './decision-list'
import { useLibrary } from './library-state'
import { KnotsWithSide, ProjectEvents, WhoIsOnWhat } from './project-side'
import { ProjectSearch } from './project-search'
import { TaskList, taskMatches } from './task-list'
import { ThreadToolbarSlot } from './thread-toolbar'
import { useAllTasks, useArtifacts } from './work'
import { ConfirmedCount } from './confirmed'
import { pigmentOf } from './hifi-model'
import { NewThreadDialog, ShowThreadsMenu, ThreadIcon } from './thread-ui'
import { intentOf, summaryOf, useShownThreads, useThreads } from './threads'

// Home: the project's landing page (Keller, Nov 21, IA refresh): its knots, grouped by thread, with Events and
// Who's on what beside them. Threads live in the main nav, decisions and artifacts in the Library. The full
// lists (Knots, Decisions, Artifacts) are still pages, reached from the Library's "See all".

export type HomeTab = 'home' | 'tasks' | 'decisions' | 'artifacts'

export function ProjectHome({
  project,
  tab,
  sub
}: {
  project: Project
  tab: HomeTab
  sub?: string
}) {
  const tasks = useAllTasks().filter((t) => t.project === project.id)
  const decisions = DECISIONS.filter((d) => d.project === project.id)
  const artifacts = useArtifacts(project.id)
  // One search for the full lists; it follows you between them and clears when you change project.
  const [found, setFound] = useState({ id: project.id, q: '' })
  const search = found.id === project.id ? found.q : ''
  const query = search.trim().toLowerCase()
  const open = tasks.filter((t) => t.status !== 'done' && taskMatches(t, query)).length
  const library = useLibrary().open
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null)

  if (tab === 'home')
    return (
      <div className="@container min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 pt-8 pb-10 sm:px-10">
          {/* No New here (Keller, Nov 21): threads, knots and events each have their own +. */}
          <header className="flex items-center gap-3">
            <ProjectIconButton id={project.id} className="size-9 rounded-lg" />
            <h1 className="min-w-0 truncate type-title">{project.name}</h1>
          </header>
          <KnotsWithSide
            stacked={library}
            knots={
              // Threads sit in the main column above the knots (Keller, Nov 21), not across the side's column too.
              <div className="flex flex-col gap-8">
                <ProjectThreads project={project} tasks={tasks} />
                <section aria-labelledby="knots" className="flex flex-col gap-3">
                  <div className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2">
                    <h2 id="knots" className="type-section">
                      Knots
                    </h2>
                    {/* The knots' own controls (views, filter, New knot) land here. */}
                    <div ref={setToolbar} className="flex flex-1 items-center gap-2" />
                  </div>
                  <ThreadToolbarSlot.Provider value={toolbar}>
                    <TaskList key={project.id} projectId={project.id} tasks={tasks} />
                  </ThreadToolbarSlot.Provider>
                </section>
              </div>
            }
            side={(wide) => (
              <>
                <ProjectEvents project={project} />
                <WhoIsOnWhat project={project} wide={wide} />
              </>
            )}
          />
        </div>
      </div>
    )

  return (
    <>
      <div className="@container min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6 sm:p-8">
          {/* The full lists, one click from the Library's "See all". */}
          <header className="flex items-center gap-3">
            <h1 className="flex min-w-0 items-baseline gap-2 type-title">
              {PAGE_TITLE[tab]}
              <Count
                n={
                  tab === 'tasks'
                    ? open
                    : tab === 'decisions'
                      ? decisions.filter((d) => decisionMatches(d, query)).length
                      : artifacts.filter((a) => artifactMatches(a, query)).length
                }
              />
            </h1>
            <div className="ml-auto flex items-center gap-2">
              <ProjectSearch
                label={`Search ${project.name}`}
                value={search}
                onChange={(q) => setFound({ id: project.id, q })}
              />
            </div>
          </header>
          {tab === 'tasks' ? (
            <TaskList key={project.id} projectId={project.id} tasks={tasks} search={search} />
          ) : tab === 'decisions' ? (
            <DecisionList
              key={project.id}
              projectId={project.id}
              decisions={decisions}
              search={search}
            />
          ) : (
            <HomeArtifacts
              key={project.id}
              projectId={project.id}
              selectedId={sub}
              search={search}
            />
          )}
        </div>
      </div>
      {tab === 'decisions' && <DecisionsFooter />}
    </>
  )
}

const PAGE_TITLE = {
  home: 'Home',
  tasks: 'Knots',
  decisions: 'Decisions',
  artifacts: 'Artifacts'
} as const

export function Count({ n }: { n: number }) {
  return <span className="text-xs font-normal text-muted-foreground tabular-nums">{n}</span>
}

// The project's threads (Keller, Nov 21: Home has to show them, and start new ones). One card each, in the nav's
// order, with where it stands. + in the header starts one (a dashed card does while there are none). Hidden
// threads stay one click away in Show threads.
function ProjectThreads({ project, tasks }: { project: Project; tasks: Task[] }) {
  const all = useThreads(project.id)
  const threads = useShownThreads(project.id)
  const [creating, setCreating] = useState(false)
  const decisions = DECISIONS.filter((d) => d.project === project.id)
  return (
    <section aria-labelledby="threads" className="flex flex-col gap-3">
      <div className="flex min-h-8 items-center gap-2">
        <h2 id="threads" className="type-section">
          Threads
        </h2>
        <span className="ml-auto flex items-center">
          {all.length > 0 && (
            <ShowThreadsMenu
              projectId={project.id}
              trigger={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className={cn(
                    'text-muted-foreground',
                    threads.length < all.length && 'text-foreground'
                  )}
                  aria-label="Show threads"
                  title="Show threads"
                >
                  <ListFilter />
                </Button>
              }
            />
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground"
            aria-label="New thread"
            onClick={() => setCreating(true)}
          >
            <Plus />
          </Button>
        </span>
      </div>
      <ul className="grid grid-cols-1 gap-2 @xl:grid-cols-2 @4xl:grid-cols-3 @6xl:grid-cols-4">
        {threads.map((t) => {
          const summary = intentOf(t) ?? summaryOf(project.id, t.part)
          const open = tasks.filter((k) => k.part === t.part && k.status !== 'done').length
          return (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => navigate(`/p/${project.id}/t/${t.id}`)}
                className="flex h-full w-full flex-col gap-1.5 rounded-card-inner bg-muted/60 px-3.5 py-3 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex w-full items-center gap-2 text-sm">
                  <ThreadIcon thread={t} style={{ color: pigmentOf(t) }} />
                  <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                </span>
                {summary && (
                  <span className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                    {summary}
                  </span>
                )}
                <span className="mt-auto flex items-center gap-1.5 pt-1 text-xs text-muted-foreground tabular-nums">
                  {open === 1 ? '1 open knot' : `${open || 'No'} open knots`}
                  {decisions.some((d) => d.part === t.part) && (
                    <>
                      <span aria-hidden>·</span>
                      <ConfirmedCount decisions={decisions.filter((d) => d.part === t.part)} />
                    </>
                  )}
                </span>
              </button>
            </li>
          )
        })}
        {threads.length === 0 && (
          <li>
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="flex h-full min-h-20 w-full items-center justify-center gap-2 rounded-card-inner border border-dashed border-border px-3.5 py-3 text-sm text-muted-foreground outline-none hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-4" />
              New thread
            </button>
          </li>
        )}
      </ul>
      {threads.length === 0 && all.length > 0 && (
        <p className="text-sm text-muted-foreground">All threads hidden.</p>
      )}
      <NewThreadDialog projectId={project.id} open={creating} onOpenChange={setCreating} />
    </section>
  )
}

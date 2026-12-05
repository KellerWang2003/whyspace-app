import { useState } from 'react'
import { DECISIONS, type Project } from '@/lib/workspace'
import { navigate } from '@/lib/router'
import { HomeArtifacts, artifactMatches } from './artifact-views'
import { DecisionList, DecisionsFooter, decisionMatches } from './decision-list'
import { ArchivedProjectNote } from './archived-project-note'
import { PageWithSide, SIDE_CARD } from './project-side'
import { ComingUp } from './coming-up'
import { LatestUpdates } from './latest-updates'
import { WhosOnWhatSection } from './people-cards'
import { ProjectSearch } from './project-search'
import { ProjectStart } from './project-start'
import { TaskList, taskMatches } from './task-list'
import { ArchivedThreadNote } from './thread-ui'
import { ThreadToolbarSlot } from './thread-toolbar'
import { threadOf, type Thread } from './threads'
import { useAllTasks, useArtifacts } from './work'

// Home: the project's landing page (Keller, Nov 21, IA refresh): what changed since your last visit (Latest updates),
// and Events and Who's on what in the side column at the far right, as on Today. Its tasks are a page of their own,
// Tasks under Home in the nav (Keller, Dec 4); a thread's page still lists the thread's tasks. Decisions and artifacts
// live in the Library. The full lists (Knots, Decisions, Artifacts) are still pages, reached from the Library's "See
// all".
// A thread is Home with its Thread filter on (Keller, Nov 29): `thread` keeps Latest updates, the knots and Who's on
// what to it, and picking another thread in the knots' filter goes there. Events stay on Home: a thread's page has
// none (Keller, Dec 5). The page has no title: its bar says where
// you are, "Whiskr › All threads" or "Whiskr › Marketing" (app/project-header.tsx).

export type HomeTab = 'home' | 'tasks' | 'decisions' | 'artifacts'

export function ProjectHome({
  project,
  tab,
  sub,
  thread
}: {
  project: Project
  tab: HomeTab
  sub?: string
  thread?: Thread
}) {
  const tasks = useAllTasks().filter((t) => t.project === project.id)
  const decisions = DECISIONS.filter((d) => d.project === project.id)
  const artifacts = useArtifacts(project.id)
  // One search for the full lists; it follows you between them and clears when you change project.
  const [found, setFound] = useState({ id: project.id, q: '' })
  const search = found.id === project.id ? found.q : ''
  const query = search.trim().toLowerCase()
  const open = tasks.filter((t) => t.status !== 'done' && taskMatches(t, query)).length
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null)
  // One Thread filter for the whole page: picking a thread in the knots' filter opens it, and All threads opens the
  // project's Tasks page (Keller, Dec 4).
  const goToThread = (part: string) => {
    const to = part === 'all' ? undefined : threadOf(project.id, part)
    navigate(to ? `/p/${project.id}/t/${to.id}` : `/p/${project.id}/tasks`)
  }

  if (tab === 'home')
    return (
      <PageWithSide
        // A new project's start floats at the bottom right until its first decision (Keller, Nov 24).
        corner={<ProjectStart key={project.id} project={project} />}
        side={
          <>
            {!thread && <ComingUp project={project} limit={6} className={SIDE_CARD} />}
            <WhosOnWhatSection projects={[project.id]} part={thread?.part} />
          </>
        }
      >
        <ArchivedProjectNote project={project} />
        {thread && <ArchivedThreadNote projectId={project.id} thread={thread} />}
        {/* What changed since you were last here, first (Keller, Nov 23). */}
        <LatestUpdates project={project} part={thread?.part} />
        {thread && (
          <section aria-labelledby="knots" className="flex flex-col gap-3">
            <div className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2">
              <h2 id="knots" className="type-section">
                Tasks
              </h2>
              {/* The knots' own controls (views, filter, New knot) land here. */}
              <div ref={setToolbar} className="flex flex-1 items-center gap-2" />
            </div>
            <ThreadToolbarSlot.Provider value={toolbar}>
              <TaskList
                key={project.id}
                projectId={project.id}
                tasks={tasks}
                part={thread?.part ?? 'all'}
                onPart={goToThread}
              />
            </ThreadToolbarSlot.Provider>
          </section>
        )}
      </PageWithSide>
    )

  return (
    <>
      <div className="@container min-h-0 flex-1 overflow-y-auto">
        <div className="flex w-full flex-col gap-6 p-6 sm:p-8">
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
          <ArchivedProjectNote project={project} />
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
  tasks: 'Tasks',
  decisions: 'Decisions',
  artifacts: 'Artifacts'
} as const

export function Count({ n }: { n: number }) {
  return <span className="text-xs font-normal text-muted-foreground tabular-nums">{n}</span>
}

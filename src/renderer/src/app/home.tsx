import { useState } from 'react'
import { DECISIONS, type Project } from '@/lib/workspace'
import { navigate } from '@/lib/router'
import { HomeArtifacts, artifactMatches } from './artifact-views'
import { DecisionList, DecisionsFooter, decisionMatches } from './decision-list'
import { ArchivedProjectNote } from './archived-project-note'
import { PageWithSide, SIDE_CARD, SideGroup } from './project-side'
import { ComingUp } from './coming-up'
import { WhosOnWhatSection } from './people-cards'
import { ProjectSearch } from './project-search'
import { FirstThread, ProjectCorner, StartHereSide } from './start-here'
import { TaskList, taskMatches } from './task-list'
import { ArchivedThreadNote } from './thread-ui'
import { ThreadToolbarSlot } from './thread-toolbar'
import { threadOf, useThreads, type Thread } from './threads'
import { cn } from '@/lib/utils'
import { useAllTasks, useArtifacts } from './work'
import { HomeLead } from './where-it-stands'
import { ContextCard } from './context-card'

// Home: the project's landing page (Keller, Nov 21, IA refresh): what changed since your last visit (Latest updates),
// and Events and Who's on what in the side column at the far right, as on Today. Its tasks are a page of their own,
// Tasks under Home in the nav (Keller, Dec 4); a thread's page still lists the thread's tasks. Artifacts and Decisions
// are pages under Tasks in the nav too (Keller, Dec 10), where a panel from the top bar used to hold them, so a
// thread's page opens with the thread's context doc, which sat on top of that panel.
// A thread is Home with its Thread filter on (Keller, Nov 29): `thread` keeps Latest updates, the knots and Who's on
// what to it, and picking another thread in the knots' filter goes there. Events stay on Home: a thread's page has
// none (Keller, Dec 5). The page has no title: its bar says where
// you are, "Whiskr" or "Whiskr › Marketing" (app/project-header.tsx).

export type HomeTab = 'home' | 'tasks' | 'decisions' | 'artifacts'

export function ProjectHome({
  project,
  tab,
  thread
}: {
  project: Project
  tab: HomeTab
  thread?: Thread
}) {
  const tasks = useAllTasks().filter((t) => t.project === project.id)
  const decisions = DECISIONS.filter((d) => d.project === project.id)
  const artifacts = useArtifacts(project.id)
  // A project with no threads yet starts its Home with the first one (Keller, Dec 6). Until something has happened
  // in it, Latest updates has nothing to say, so it waits.
  const threads = useThreads(project.id)
  const firstThread = !thread && !threads.length && !project.archived
  const quiet = firstThread && !decisions.length && !artifacts.length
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
        // A new project's Quick start floats at the bottom right until its first decision (Keller, Nov 24), once Start
        // here is over.
        corner={<ProjectCorner key={project.id} project={project} />}
        // Start here, then Events, then Who's on what (Keller, Dec 8). On a narrow page, as with the panel open, Events
        // sits on the left and the other two on the right, straight under the page's content.
        paired
        side={
          <>
            {!thread && (
              <SideGroup>
                <ComingUp
                  project={project}
                  limit={6}
                  className={cn(SIDE_CARD, '@5xl/page:order-2')}
                />
              </SideGroup>
            )}
            <SideGroup>
              <StartHereSide key={project.id} project={project} className="@5xl/page:order-1" />
              <WhosOnWhatSection
                projects={[project.id]}
                part={thread?.part}
                className="@5xl/page:order-3"
              />
            </SideGroup>
          </>
        }
      >
        <ArchivedProjectNote project={project} />
        {thread && <ArchivedThreadNote projectId={project.id} thread={thread} />}
        {firstThread && <FirstThread project={project} />}
        {thread && (
          <ContextCard key={`context-${thread.id}`} project={project} thread={thread} compact />
        )}
        {/* What changed since you were last here, first (Keller, Nov 23), or where the project stands when it's new to
            you (Keller, Dec 8, app/where-it-stands.tsx). Marking it as seen keeps the same card (Keller, Dec 11). */}
        {!quiet && <HomeLead project={project} part={thread?.part} />}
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
          {/* The full lists, from the nav's Tasks, Artifacts and Decisions. */}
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
            <HomeArtifacts key={project.id} projectId={project.id} search={search} />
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

import { useState } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ProjectIconButton } from '@/components/app/project-icon-picker'
import { DECISIONS, type Project } from '@/lib/workspace'
import { HomeArtifacts, artifactMatches } from './artifact-views'
import { DecisionList, DecisionsFooter, decisionMatches } from './decision-list'
import { useLibrary } from './library-state'
import { ProjectMenu } from './main-nav'
import { PageWithSide, SIDE_CARD, SideCard } from './project-side'
import { ComingUp } from './coming-up'
import { LatestUpdates } from './latest-updates'
import { WorkingByProject } from './people-cards'
import { ProjectSearch } from './project-search'
import { ProjectStart, useStartClosed } from './project-start'
import { TaskList, taskMatches } from './task-list'
import { ThreadToolbarSlot } from './thread-toolbar'
import { useAllTasks, useArtifacts } from './work'

// Home: the project's landing page (Keller, Nov 21, IA refresh), its bar's All tab (app/project-header.tsx): what changed since your last visit (Latest updates), its knots, and Events and Who's on what in the side column at the far right, as on Today. Threads live in the main nav, decisions and artifacts in the Library. The full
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
  // A new project asks what it's about until it has its first decision or you close it (Keller, Nov 23).
  const startClosed = useStartClosed(project.id)
  const starting = !decisions.length && !startClosed

  if (tab === 'home')
    return (
      <PageWithSide
        stacked={library}
        foot={starting && <ProjectStart projectId={project.id} name={project.name} />}
        side={
          <>
            <ComingUp project={project} limit={6} className={SIDE_CARD} />
            <SideCard title="Who’s on what">
              <WorkingByProject projects={[project.id]} />
            </SideCard>
          </>
        }
      >
        {/* The project's name with its icon and ⋯ (settings, pin, copy link, archive), as in the nav (Keller, Nov 21). */}
        <header className="flex items-center gap-3">
          <ProjectIconButton id={project.id} className="size-9 rounded-lg" />
          <h1 className="min-w-0 truncate type-title">{project.name}</h1>
          <ProjectMenu
            id={project.id}
            name={project.name}
            side="bottom"
            trigger={
              <Button
                variant="ghost"
                size="icon-sm"
                className="shrink-0 text-muted-foreground"
                aria-label={`${project.name} options`}
              >
                <MoreHorizontal />
              </Button>
            }
          />
        </header>
        {/* What changed since you were last here, first (Keller, Nov 23). */}
        <LatestUpdates project={project} />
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

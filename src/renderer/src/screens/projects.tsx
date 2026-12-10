import { Pin, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { PinTip } from '@/app/onboarding-tips'
import { markSeen } from '@/app/onboarding'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Toggle } from '@/components/ui/toggle'
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { AppShell, PageHeader } from '@/components/app/app-shell'
import { MY_PROJECTS, PROJECTS, useDataVersion, type Project } from '@/lib/workspace'
import { useStore } from '@/lib/store'
import { setPinned, usePinned } from '@/app/pins'
import { cn } from '@/lib/utils'
import { Illo } from '@/components/brand/illo/pieces'
import { ProjectMark } from '@/components/app/project-mark'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { archivedLine, bringBackProject } from '@/app/project-archive'

// Pinned projects sit in the nav. Just the pin, with no button around it (Keller, Dec 10): filled in ink when
// pinned, outlined in gray when not, darkening on hover.
// The first project's carries the one-time tip about pinning (`tip`), which pinning or unpinning anything ends.
function PinButton({ id, name, tip }: { id: string; name: string; tip?: boolean }) {
  const pinned = usePinned(id)
  const [el, setEl] = useState<HTMLButtonElement | null>(null)
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Toggle
              ref={setEl}
              size="sm"
              pressed={pinned}
              onPressedChange={(on) => {
                markSeen('pin')
                setPinned(id, on)
              }}
              aria-label={pinned ? `Unpin ${name} from sidebar` : `Pin ${name} to sidebar`}
              className="shrink-0 px-0 text-muted-foreground hover:bg-transparent hover:text-foreground data-pressed:bg-transparent data-pressed:text-foreground"
            />
          }
        >
          <Pin className={cn(pinned && 'fill-current')} />
        </TooltipTrigger>
        <TooltipContent>{pinned ? 'Unpin from sidebar' : 'Pin to sidebar'}</TooltipContent>
      </Tooltip>
      {tip && <PinTip anchor={el} />}
    </>
  )
}

// Every project you're in. For a member of the workspace that's every project there is. With
// limited access it's the ones you were added to, and there's no "New project": starting one is
// for members.
export function Projects() {
  useDataVersion()
  const { current, setNewProjectOpen } = useStore()
  const projects = MY_PROJECTS
  // The latest archived first.
  const archived = PROJECTS.filter((p) => p.archived).sort((a, b) =>
    (b.archivedAt ?? '').localeCompare(a.archivedAt ?? '')
  )
  const canStart = !current?.limited
  const [tab, setTab] = useState<'yours' | 'archived'>('yours')

  return (
    <AppShell crumbs={[{ label: current?.name ?? '' }, { label: 'All projects' }]}>
      {/* Its top clears the window's buttons with the nav shown or hidden, so nothing moves down when you hide it. */}
      {/* The page sits in a centered column with a set widest (Keller, Dec 6). */}
      <div className="mx-auto flex w-full max-w-(--all-projects-w) flex-1 flex-col gap-6 p-6 sm:px-8 sm:pt-12 sm:pb-8">
        <PageHeader
          title="All projects"
          actions={
            canStart && (
              <Button onClick={() => setNewProjectOpen(true)}>
                <Plus />
                New project
              </Button>
            )
          }
        />
        {/* Your projects and the archived ones are tabs (Keller, Dec 6). */}
        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v === 'archived' ? 'archived' : 'yours')}
          className="flex-1 gap-6"
        >
          <div className="flex items-center justify-between gap-3">
            <TabsList variant="line" className="-ml-2">
              <TabsTrigger value="yours">Your projects</TabsTrigger>
              <TabsTrigger value="archived">Archived</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="yours" className="flex flex-col">
            {projects.length === 0 ? (
              <Empty className="flex-1 border border-dashed">
                <EmptyHeader>
                  <Illo name="no-projects" className="mb-3 h-20" />
                  <EmptyTitle>No projects yet</EmptyTitle>
                </EmptyHeader>
                {canStart && (
                  <EmptyContent>
                    <Button onClick={() => setNewProjectOpen(true)}>
                      <Plus />
                      New project
                    </Button>
                  </EmptyContent>
                )}
              </Empty>
            ) : (
              <ProjectList projects={projects} />
            )}
          </TabsContent>
          <TabsContent value="archived" className="flex flex-col">
            <ArchivedProjects projects={archived} canBringBack={!current?.limited} />
          </TabsContent>
        </Tabs>
      </div>
    </AppShell>
  )
}

// The Archived tab: the latest first, each with who archived it (Keller, Nov 24), on the same rows as the list view
// with its mark in gray. Its name opens it, and members of the workspace can bring it back.
export function ArchivedProjects({
  projects,
  canBringBack
}: {
  projects: Project[]
  canBringBack: boolean
}) {
  if (projects.length === 0)
    return (
      <Empty className="flex-1 border border-dashed">
        <EmptyHeader>
          <EmptyTitle>No archived projects</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )
  return (
    <div className={LIST}>
      {projects.map((p) => (
        <RowShell key={p.id} project={p} line={archivedLine(p)} gray>
          {canBringBack && (
            <Button size="sm" variant="outline" onClick={() => bringBackProject(p.id, p.name)}>
              Bring back
            </Button>
          )}
        </RowShell>
      ))}
    </div>
  )
}

// All projects is one list (Keller, Dec 10): a row per project with its mark, its name and Pin, nothing else,
// two to a line once the page is wide enough. Projects have no cover, so there's no grid of cards.
const LIST = 'grid gap-2 sm:grid-cols-2'
function ProjectList({ projects }: { projects: Project[] }) {
  return (
    <div className={LIST}>
      {projects.map((p, i) => (
        <ProjectRow key={p.id} project={p} tip={i === 0} />
      ))}
    </div>
  )
}

export function ProjectRow({ project, tip }: { project: Project; tip?: boolean }) {
  return (
    <RowShell project={project}>
      <PinButton id={project.id} name={project.name} tip={tip} />
    </RowShell>
  )
}

// A bordered row, as artifact rows are: the project's mark, the name in the nav's project card's type (Keller, Dec 10)
// with one line under it in Archived, and what goes at its end.
function RowShell({
  project,
  line,
  gray,
  children
}: {
  project: Project
  line?: string | false
  gray?: boolean
  children?: ReactNode
}) {
  const ask = `#/p/${project.id}/home`
  return (
    <div className="relative flex min-w-0 items-center gap-3 rounded-artifact-row border py-3.5 pr-3 pl-3.5 text-sm">
      <ProjectMark
        project={project.id}
        look="tile"
        className={cn('size-8 shrink-0', gray && 'grayscale')}
      />
      <div className="min-w-0 flex-1">
        <a
          href={ask}
          className="block truncate font-medium outline-none after:absolute after:inset-0 after:rounded-artifact-row hover:underline focus-visible:after:focus-ring"
        >
          {project.name}
        </a>
        {line && <p className="truncate text-xs text-muted-foreground">{line}</p>}
      </div>
      {/* Over the row's link, so its buttons never open the project. */}
      {children && <div className="relative">{children}</div>}
    </div>
  )
}

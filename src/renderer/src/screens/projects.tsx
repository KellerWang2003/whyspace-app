import { ChevronRight, Pin, Plus, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { AppShell, PageHeader } from '@/components/app/app-shell'
import { updateProject } from '@/lib/data'
import {
  MY_PROJECTS,
  PROJECTS,
  WEEK_SUMMARY,
  change,
  nextMilestone,
  useDataVersion,
  type Project
} from '@/lib/workspace'
import { useNeedsYou } from '@/lib/work'
import { useStore } from '@/lib/store'
import { setPinned, usePinned } from '@/app/pins'
import { cn } from '@/lib/utils'
import { Illo } from '@/components/brand/illo/pieces'
import { ProjectCover } from '@/components/app/project-cover'

function ProjectCard({ project }: { project: Project }) {
  const ask = `#/p/${project.id}/home`
  const summary =
    WEEK_SUMMARY[project.id]?.match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? 'No updates yet.'
  const waiting = useNeedsYou(project.id).length
  const next = nextMilestone(project.id)

  return (
    <Card className="min-w-0 gap-0 overflow-hidden py-0 shadow-none">
      <a
        href={ask}
        aria-label={`Open ${project.name}`}
        className="block overflow-hidden bg-muted focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2"
      >
        <ProjectCover id={project.id} name={project.name} />
      </a>
      <div className="space-y-3 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="min-w-0 type-heading">
            <a href={ask} className="block truncate hover:underline">
              {project.name}
            </a>
          </h2>
          <span className="shrink-0 text-xs text-muted-foreground">{project.updated}</span>
          <PinButton id={project.id} name={project.name} />
        </div>
        <p className="flex gap-1.5 text-sm leading-relaxed text-muted-foreground">
          <Sparkles className="mt-1 size-3 shrink-0" />
          {summary}
        </p>
        <div className="flex items-center justify-between gap-3 border-t pt-3 text-xs">
          <a
            href={ask}
            className={waiting ? 'font-medium hover:underline' : 'text-muted-foreground'}
          >
            {waiting ? `${waiting} need you` : 'All clear'}
          </a>
          {next && (
            <span className="text-muted-foreground">
              Next: {next.name} · {next.date}
            </span>
          )}
        </div>
      </div>
    </Card>
  )
}

// Pinned projects sit in the rail. Filled pin = pinned.
function PinButton({ id, name }: { id: string; name: string }) {
  const pinned = usePinned(id)
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-pressed={pinned}
      aria-label={pinned ? `Unpin ${name} from the rail` : `Pin ${name} to the rail`}
      title={pinned ? 'Unpin from rail' : 'Pin to rail'}
      onClick={() => setPinned(id, !pinned)}
      className="-my-1 -mr-2 shrink-0"
    >
      <Pin className={cn(pinned ? 'fill-current text-foreground' : 'text-muted-foreground')} />
    </Button>
  )
}

// Every project you're in. For a member of the workspace that's every project there is. With
// limited access it's the ones you were added to, and there's no "New project": starting one is
// for members.
export function Projects() {
  useDataVersion()
  const { current, setNewProjectOpen } = useStore()
  const projects = MY_PROJECTS
  const archived = PROJECTS.filter((p) => p.archived)
  const canStart = !current?.limited

  return (
    <AppShell crumbs={[{ label: current?.name ?? '' }, { label: 'All projects' }]}>
      {/* Its top clears the window's buttons with the nav shown or hidden, so nothing moves down when you hide it. */}
      <div className="flex flex-1 flex-col gap-6 p-6 sm:px-8 sm:pt-12 sm:pb-8">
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
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,380px),1fr))] items-start gap-6">
            {projects.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        )}
        {archived.length > 0 && <Archived projects={archived} />}
      </div>
    </AppShell>
  )
}

// Archived projects fold away under the rest. Anyone in one can bring it back.
function Archived({ projects }: { projects: Project[] }) {
  return (
    <Collapsible>
      <CollapsibleTrigger className="group flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronRight className="size-4 transition-transform group-data-panel-open:rotate-90" />
        Archived<span className="tabular-nums">{projects.length}</span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-2 flex flex-col divide-y rounded-lg border">
          {projects.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="min-w-0 flex-1 truncate text-sm">{p.name}</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void change(() => updateProject(p.id, { archived_at: null }), `${p.name} is back`)
                }
              >
                Bring back
              </Button>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

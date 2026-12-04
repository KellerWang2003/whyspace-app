import { ChevronRight, ImageUp, LayoutGrid, List, Pin, Plus, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { AppShell, PageHeader } from '@/components/app/app-shell'
import {
  MY_PROJECTS,
  PROJECTS,
  WEEK_SUMMARY,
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
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useCoverPicker } from '@/app/cover-picker'
import { archivedLine, bringBackProject } from '@/app/project-archive'

export function ProjectCard({ project }: { project: Project }) {
  const ask = `#/p/${project.id}/home`
  const summary =
    WEEK_SUMMARY[project.id]?.match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? 'No updates yet.'
  const waiting = useNeedsYou(project.id).length
  const next = nextMilestone(project.id)

  return (
    <Card className="group/card min-w-0 gap-0 overflow-hidden py-0 shadow-none">
      <div className="relative">
        <a
          href={ask}
          aria-label={`Open ${project.name}`}
          className="block overflow-hidden bg-muted focus-ring"
        >
          <ProjectCover id={project.id} name={project.name} />
        </a>
        <CoverButton project={project} />
      </div>
      <div className="space-y-3 p-5">
        {/* Name and pin on one row; when it last changed under the name (Keller, Nov 21). */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="type-heading">
              <a href={ask} className="block truncate hover:underline">
                {project.name}
              </a>
            </h2>
            {project.updated && (
              <p className="mt-0.5 text-xs text-muted-foreground">Updated {project.updated}</p>
            )}
          </div>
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

// The edit button on a card's cover, on hover or keyboard focus: change the cover picture, as in Project settings.
// It sits beside the cover's link, so it never opens the project.
function CoverButton({ project }: { project: Project }) {
  const { busy, pick, input } = useCoverPicker(project)
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Change cover"
              disabled={!!busy}
              onClick={pick}
              className={cn(
                'absolute top-(--cover-edit-gap) right-(--cover-edit-gap) rounded-(--cover-edit-radius) border bg-background/90 text-foreground opacity-0 group-hover/card:opacity-100 hover:bg-background focus-visible:opacity-100',
                busy && 'opacity-100'
              )}
            />
          }
        >
          <ImageUp />
        </TooltipTrigger>
        <TooltipContent>{busy ? 'Uploading…' : 'Change cover'}</TooltipContent>
      </Tooltip>
      {input}
    </>
  )
}

// Pinned projects sit in the nav. Filled pin = pinned.
function PinButton({ id, name }: { id: string; name: string }) {
  const pinned = usePinned(id)
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-pressed={pinned}
      aria-label={pinned ? `Unpin ${name} from the sidebar` : `Pin ${name} to the sidebar`}
      title={pinned ? 'Unpin from the sidebar' : 'Pin to the sidebar'}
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
const VIEW_KEY = 'whyspace.projects-view'

export function Projects() {
  useDataVersion()
  const { current, setNewProjectOpen } = useStore()
  const projects = MY_PROJECTS
  // The latest archived first.
  const archived = PROJECTS.filter((p) => p.archived).sort((a, b) =>
    (b.archivedAt ?? '').localeCompare(a.archivedAt ?? '')
  )
  const canStart = !current?.limited
  // Grid or list, remembered on this computer.
  const [view, setView] = useState(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'
    } catch {
      return 'grid'
    }
  })
  const pickView = (v: string) => {
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      // Without storage it still switches, just for now.
    }
  }

  return (
    <AppShell crumbs={[{ label: current?.name ?? '' }, { label: 'All projects' }]}>
      {/* Its top clears the window's buttons with the nav shown or hidden, so nothing moves down when you hide it. */}
      <div className="flex flex-1 flex-col gap-6 p-6 sm:px-8 sm:pt-12 sm:pb-8">
        <PageHeader
          title="All projects"
          actions={
            <>
              <ToggleGroup
                variant="outline"
                size="sm"
                value={[view]}
                onValueChange={([v]) => v && pickView(v)}
                aria-label="View"
              >
                <ToggleGroupItem value="grid" aria-label="Grid" className="px-2.5">
                  <LayoutGrid />
                </ToggleGroupItem>
                <ToggleGroupItem value="list" aria-label="List" className="px-2.5">
                  <List />
                </ToggleGroupItem>
              </ToggleGroup>
              {canStart && (
                <Button onClick={() => setNewProjectOpen(true)}>
                  <Plus />
                  New project
                </Button>
              )}
            </>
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
        ) : view === 'list' ? (
          <ProjectList projects={projects} />
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,380px),1fr))] items-start gap-6">
            {projects.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        )}
        {archived.length > 0 && (
          <ArchivedProjects projects={archived} canBringBack={!current?.limited} />
        )}
      </div>
    </AppShell>
  )
}

// Archived projects fold away under the rest, each with who archived it (Keller, Nov 24). Its name opens it, and
// members of the workspace can bring it back.
export function ArchivedProjects({
  projects,
  canBringBack,
  defaultOpen
}: {
  projects: Project[]
  canBringBack: boolean
  defaultOpen?: boolean
}) {
  return (
    <Collapsible defaultOpen={defaultOpen}>
      <CollapsibleTrigger className="group flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronRight className="size-4 transition-transform group-data-panel-open:rotate-90" />
        Archived<span className="tabular-nums">{projects.length}</span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-2 flex flex-col divide-y rounded-lg border">
          {projects.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <a href={`#/p/${p.id}/home`} className="block truncate text-sm hover:underline">
                  {p.name}
                </a>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">{archivedLine(p)}</p>
              </div>
              {canBringBack && (
                <Button size="sm" variant="outline" onClick={() => bringBackProject(p.id, p.name)}>
                  Bring back
                </Button>
              )}
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

// All projects as a list (Keller, Dec 4): a row per project with its painted cover, its name and when it changed,
// what needs you, and its pin.
function ProjectList({ projects }: { projects: Project[] }) {
  return (
    <div className="flex flex-col gap-2">
      {projects.map((p) => (
        <ProjectRow key={p.id} project={p} />
      ))}
    </div>
  )
}

export function ProjectRow({ project }: { project: Project }) {
  const waiting = useNeedsYou(project.id).length
  const ask = `#/p/${project.id}/home`
  return (
    <div className="flex items-center gap-4 rounded-xl border bg-card p-2 pr-4 text-sm">
      {/* Its corners sit 8px inside the row's, so they take the row's radius minus that. */}
      <a
        href={ask}
        aria-label={`Open ${project.name}`}
        className="block w-28 shrink-0 overflow-hidden rounded-sm focus-ring"
      >
        <ProjectCover id={project.id} name={project.name} className="h-16" />
      </a>
      <div className="min-w-0 flex-1">
        <a href={ask} className="block truncate type-heading hover:underline">
          {project.name}
        </a>
        {project.updated && (
          <p className="text-xs text-muted-foreground">Updated {project.updated}</p>
        )}
      </div>
      <a
        href={ask}
        className={cn(
          'shrink-0',
          waiting ? 'font-medium hover:underline' : 'text-muted-foreground'
        )}
      >
        {waiting ? `${waiting} need you` : 'All clear'}
      </a>
      <PinButton id={project.id} name={project.name} />
    </div>
  )
}

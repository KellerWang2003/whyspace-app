import { ImageUp, LayoutGrid, List, Pin, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { PinTip } from '@/app/onboarding-tips'
import { markSeen } from '@/app/onboarding'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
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
import { ProjectCover } from '@/components/app/project-cover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useCoverPicker } from '@/app/cover-picker'
import { archivedLine, bringBackProject } from '@/app/project-archive'

// A project on All projects (Keller, Dec 6, picked B): its cover 6px inside a bordered card, as artifacts are, then
// its name, when it last changed, and Pin. Nothing else.
export function ProjectCard({ project, tip }: { project: Project; tip?: boolean }) {
  const ask = `#/p/${project.id}/home`
  return (
    <div className="group/card min-w-0 rounded-card border p-(--artifact-card-pad)">
      <div className="relative">
        <a
          href={ask}
          aria-label={`Open ${project.name}`}
          className="block overflow-hidden rounded-artifact-preview bg-muted focus-ring"
        >
          <ProjectCover id={project.id} name={project.name} />
        </a>
        <CoverButton project={project} />
      </div>
      <div className="flex items-center justify-between gap-3 py-2 pr-2 pl-2.5">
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
        <PinButton id={project.id} name={project.name} tip={tip} />
      </div>
    </div>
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

// Pinned projects sit in the nav. An icon toggle on its own (Keller, Dec 8): ink when pinned, paper when not.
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
              variant="outline"
              size="sm"
              pressed={pinned}
              onPressedChange={(on) => {
                markSeen('pin')
                setPinned(id, on)
              }}
              aria-label={pinned ? `Unpin ${name} from sidebar` : `Pin ${name} to sidebar`}
              className="shrink-0 bg-background px-0 data-pressed:border-foreground data-pressed:bg-foreground data-pressed:text-background data-pressed:hover:bg-foreground/90 data-pressed:hover:text-background"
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
        {/* Your projects and the archived ones are tabs (Keller, Dec 6). Grid or list sits beside them. */}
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
            {tab === 'yours' && projects.length > 0 && (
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
            )}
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
            ) : view === 'list' ? (
              <ProjectList projects={projects} />
            ) : (
              // Cards fill the row and never get narrower than their least width (Keller, Dec 6).
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,var(--project-card-min)),1fr))] items-start gap-6">
                {projects.map((project, i) => (
                  <ProjectCard key={project.id} project={project} tip={i === 0} />
                ))}
              </div>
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
// with its cover in gray. Its name opens it, and members of the workspace can bring it back.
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
    <div className="flex flex-col gap-2">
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

// All projects as a list (Keller, Dec 4): a row per project with its cover, its name and when it changed, and Pin.
function ProjectList({ projects }: { projects: Project[] }) {
  return (
    <div className="flex flex-col gap-2">
      {projects.map((p, i) => (
        <ProjectRow key={p.id} project={p} tip={i === 0} />
      ))}
    </div>
  )
}

export function ProjectRow({ project, tip }: { project: Project; tip?: boolean }) {
  return (
    <RowShell project={project} line={project.updated && `Updated ${project.updated}`}>
      <PinButton id={project.id} name={project.name} tip={tip} />
    </RowShell>
  )
}

// A bordered row with the cover 6px in, as artifact rows are: the cover, the name with one line under it, and what
// goes at its end.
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
    <div className="flex items-center gap-4 rounded-artifact-row border p-(--artifact-card-pad) pr-3 text-sm">
      <a
        href={ask}
        aria-label={`Open ${project.name}`}
        className={cn(
          'block w-28 shrink-0 overflow-hidden rounded-picture focus-ring',
          gray && 'grayscale'
        )}
      >
        <ProjectCover id={project.id} name={project.name} className="h-16" />
      </a>
      <div className="min-w-0 flex-1">
        <a href={ask} className="block truncate type-heading hover:underline">
          {project.name}
        </a>
        {line && <p className="truncate text-xs text-muted-foreground">{line}</p>}
      </div>
      {children}
    </div>
  )
}

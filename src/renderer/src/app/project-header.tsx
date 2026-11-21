import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MoreHorizontal, Plus } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { ProjectIconButton } from '@/components/app/project-icon-picker'
import { cn } from '@/lib/utils'
import type { Project } from '@/lib/workspace'
import { LibraryButton } from './content-bar'
import { NewThreadDialog, ThreadMenu } from './thread-ui'
import { useHidden, useThreads, type Thread } from './threads'

// The top of a project's Home and of each of its threads (Keller, Nov 21, IA refresh, mockup B "title then tabs"):
// the project's icon and name, then a row of tabs, "All" (Home) and one per thread, instead of the threads sitting
// under the project in the nav. No breadcrumb bar above it. `children` (a thread's intent) sits right under the row.
export function ProjectHeader({
  project,
  thread,
  children
}: {
  project: Project
  thread?: Thread
  children?: ReactNode
}) {
  // The threads the nav used to list: hidden ones stay out, unless you're on one.
  const off = useHidden(project.id)
  const threads = useThreads(project.id).filter((t) => !off.includes(t.id) || t.id === thread?.id)
  return (
    <div className="flex flex-col gap-3">
      <header className="flex items-center gap-3">
        <ProjectIconButton id={project.id} className="size-9 rounded-lg" />
        <h1 className="min-w-0 truncate type-title">{project.name}</h1>
      </header>
      <ProjectTabRow
        projectId={project.id}
        threads={threads}
        openId={thread?.id}
        actions={<LibraryButton />}
      />
      {children}
    </div>
  )
}

// The tab row, in the design system's line-tab look (ViewTabs, components/app/view-tabs.tsx): quiet text, the open
// tab underlined, a hairline under the row. It scrolls sideways when the threads don't fit, keeping the open tab in
// view. + starts a thread; `actions` (Library) sits at the right. The open thread's ⋯ holds its options.
export function ProjectTabRow({
  projectId,
  threads,
  openId,
  actions
}: {
  projectId: string
  threads: Thread[]
  openId?: string
  actions?: ReactNode
}) {
  const [creating, setCreating] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = scroller.current
    const tab = row?.querySelector<HTMLElement>('[aria-selected="true"]')?.parentElement
    if (!row || !tab) return
    // The row is the tabs' offset parent (relative), so offsetLeft is within it.
    const left = tab.offsetLeft
    if (left < row.scrollLeft) row.scrollLeft = left
    else if (left + tab.offsetWidth > row.scrollLeft + row.clientWidth)
      row.scrollLeft = left + tab.offsetWidth - row.clientWidth
  }, [openId, threads.length])
  return (
    <div className="flex items-end gap-x-3 border-b">
      <div
        ref={scroller}
        role="tablist"
        aria-label="Threads"
        className="relative -mb-px flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]"
      >
        <Tab href={`#/p/${projectId}/home`} open={!openId}>
          All
        </Tab>
        {threads.map((t) => {
          const open = t.id === openId
          return (
            <Tab
              key={t.id}
              href={`#/p/${projectId}/t/${t.id}`}
              open={open}
              options={
                open && (
                  <ThreadMenu
                    projectId={projectId}
                    thread={t}
                    trigger={
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        className="text-muted-foreground"
                        aria-label={`${t.name} options`}
                      >
                        <MoreHorizontal />
                      </Button>
                    }
                  />
                )
              }
            >
              {t.name}
            </Tab>
          )
        })}
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        className="mb-1.5 -ml-2 shrink-0 text-muted-foreground"
        aria-label="New thread"
        title="New thread"
        onClick={() => setCreating(true)}
      >
        <Plus />
      </Button>
      <span className="flex-1" />
      {actions && <div className="flex shrink-0 items-center gap-2 pb-1.5">{actions}</div>}
      <NewThreadDialog projectId={projectId} open={creating} onOpenChange={setCreating} />
    </div>
  )
}

// One tab: a link, underlined while open, with the open thread's ⋯ beside its label like a saved view's options.
function Tab({
  href,
  open,
  options,
  children
}: {
  href: string
  open: boolean
  options?: ReactNode
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'flex shrink-0 items-center border-b-2 pb-1',
        open ? 'border-foreground' : 'border-transparent'
      )}
    >
      <a
        href={href}
        role="tab"
        aria-selected={open}
        className={cn(
          buttonVariants({ variant: 'ghost', size: 'sm' }),
          !open && 'text-muted-foreground'
        )}
      >
        {children}
      </a>
      {options}
    </div>
  )
}

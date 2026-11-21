import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MoreHorizontal, Plus } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { ProjectMark } from '@/components/app/project-mark'
import { cn } from '@/lib/utils'
import type { Project } from '@/lib/workspace'
import { LibraryButton } from './content-bar'
import { GLIDE, useRoomForFloatingTrigger, useRoomForTitleBarButtons } from './title-bar-room'
import { NewThreadDialog, ThreadMenu } from './thread-ui'
import { useHidden, useThreads, type Thread } from './threads'

// The top bar of a project's Home and of each of its threads (Keller, Nov 21, IA refresh, mockup A "tabs in the top
// bar"): "Whiskr | All · Research · Brand · App · Marketing +", Library at the right. The threads are tabs here
// instead of rows under the project in the nav, and there's no big title: the page starts right at its content.
// Like every page's top bar it moves the desktop window and leaves room for the window's buttons while the nav is
// hidden. `threads` replaces the project's own list (the design system page).
export function ProjectBar({
  project,
  thread,
  threads: given
}: {
  project: Project
  thread?: Thread
  threads?: Thread[]
}) {
  const roomForButtons = useRoomForTitleBarButtons()
  const roomForTrigger = useRoomForFloatingTrigger()
  // The threads the nav used to list: hidden ones stay out, unless you're on one.
  const off = useHidden(project.id)
  const own = useThreads(project.id).filter((t) => !off.includes(t.id) || t.id === thread?.id)
  const threads = given ?? own
  const [creating, setCreating] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const openId = thread?.id
  // Keep the open tab in view when the threads don't all fit.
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
    <div
      data-title-bar
      data-page-bar
      className={cn(
        'flex h-(--content-bar-h) shrink-0 items-stretch gap-2 border-b border-border pr-1 pl-5 text-sm',
        GLIDE,
        roomForButtons && 'pl-(--titlebar-controls-w)',
        roomForTrigger && 'pl-13'
      )}
    >
      {/* The project's name isn't a link: All is its Home. */}
      <span className="my-auto flex shrink-0 items-center gap-1.5 px-1">
        <ProjectMark project={project.id} look="tile" className="size-5" />
        <span className="max-w-40 truncate">{project.name}</span>
      </span>
      <span aria-hidden className="my-auto h-4 w-px shrink-0 bg-border" />
      {/* The tabs scroll sideways, so this part doesn't move the window (the rest of the bar does). */}
      <div
        ref={scroller}
        role="tablist"
        aria-label="Threads"
        data-no-drag
        className="relative -mb-px flex min-w-0 items-stretch gap-1 overflow-x-auto [scrollbar-width:none]"
      >
        <Tab href={`#/p/${project.id}/home`} open={!openId}>
          All
        </Tab>
        {threads.map((t) => {
          const open = t.id === openId
          return (
            <Tab
              key={t.id}
              href={`#/p/${project.id}/t/${t.id}`}
              open={open}
              options={
                open && (
                  <ThreadMenu
                    projectId={project.id}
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
        className="my-auto -ml-1 shrink-0 text-muted-foreground"
        aria-label="New thread"
        title="New thread"
        onClick={() => setCreating(true)}
      >
        <Plus />
      </Button>
      <div className="my-auto ml-auto flex shrink-0 items-center gap-2 pl-2">
        <LibraryButton />
      </div>
      <NewThreadDialog projectId={project.id} open={creating} onOpenChange={setCreating} />
    </div>
  )
}

// One tab, in the design system's line-tab look (ViewTabs, components/app/view-tabs.tsx): a link in quiet text,
// underlined on the bar's hairline while open, with the open thread's ⋯ beside its label like a saved view's options.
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
    // The row hangs 1px over the bar's hairline (-mb-px), so the underline sits on it. A 1px clear top border
    // balances the 2px underline, keeping the label on the same center line as the project's name and Library.
    <div
      className={cn(
        'flex shrink-0 items-center border-t border-b-2 border-t-transparent',
        open ? 'border-b-foreground' : 'border-b-transparent'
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

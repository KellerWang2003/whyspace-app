import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Check, ChevronDown, ChevronRight, MoreHorizontal, Plus } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { ProjectIconButton } from '@/components/app/project-icon-picker'
import { ProjectMark } from '@/components/app/project-mark'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import type { Project } from '@/lib/workspace'
import { LibraryButton } from './content-bar'
import { pigmentOf } from './hifi-model'
import { ProjectMenu } from './main-nav'
import { GLIDE, useRoomForFloatingTrigger, useRoomForTitleBarButtons } from './title-bar-room'
import { NewThreadDialog, ThreadIcon, ThreadMenu } from './thread-ui'
import { intentOf, updateThread, useHidden, useThreads, type Thread } from './threads'

// The top bar of a project's Home and of each of its threads (Keller, Nov 29, breadcrumbs option A2): it says where
// you are, so the page under it has no title. A thread is Home with its Thread filter on (Keller: "threads dont need
// sub navs. it should behave the same as in home. but with filters pre-selected"), so only the bar changes:
// "Whiskr › All threads ⌄" on all of the project, and "Whiskr › Marketing ⌄" in a thread, with what the thread is for
// after it. The thread's step is a menu of the project's threads. The ⋯ on the right, by Decisions and artifacts, holds
// the options of what you're looking at: the project's on Home, the thread's in a thread.
// Like every page's top bar it moves the desktop window and leaves room for the window's buttons while the nav is
// hidden. `threads` replaces the project's own list (the design system page).
export function ProjectBar({
  project,
  thread,
  threads
}: {
  project: Project
  thread?: Thread
  threads?: Thread[]
}) {
  const roomForButtons = useRoomForTitleBarButtons()
  const roomForTrigger = useRoomForFloatingTrigger()
  return (
    <div
      data-title-bar
      data-page-bar
      // The hairline under the bar multiplies into what's behind it (Keller, Dec 4), so over the project's bloom it
      // deepens the bloom's own color instead of laying a gray line on it. On paper it looks the same as a border.
      className={cn(
        'relative flex h-(--content-bar-h) shrink-0 items-center gap-1 pr-1 pl-5 text-sm after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-border after:mix-blend-multiply',
        GLIDE,
        roomForButtons && 'pl-(--titlebar-controls-w)',
        roomForTrigger && 'pl-13'
      )}
    >
      {/* Pulled left by the steps' own padding, so the mark starts where the bar's padding ends. */}
      <nav aria-label="Breadcrumb" className="-ml-1.5 flex min-w-0 items-center gap-1">
        <ProjectStep project={project} link={!!thread} />
        <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <ThreadStep project={project} thread={thread} threads={threads} />
      </nav>
      {/* It takes the room that's left, and gives it up first when the bar is narrow. */}
      {thread && (
        <div className="flex min-w-0 flex-1">
          <ThreadIntent projectId={project.id} thread={thread} />
        </div>
      )}
      <div className="my-auto ml-auto flex shrink-0 items-center gap-1 pl-2">
        <Options project={project} thread={thread} />
        <LibraryButton />
      </div>
    </div>
  )
}

// The project's step: its mark and name. On Home the mark changes the project's icon, as it did beside Home's title;
// in a thread the step is a link back to all of the project.
function ProjectStep({ project, link }: { project: Project; link: boolean }) {
  const look = 'flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1'
  const name = <span className="max-w-40 truncate">{project.name}</span>
  if (link)
    return (
      <a
        href={`#/p/${project.id}/home`}
        className={cn(
          look,
          'text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-ring'
        )}
      >
        <ProjectMark project={project.id} look="tile" className="size-5" />
        {name}
      </a>
    )
  return (
    <span aria-current="page" className={look}>
      <ProjectIconButton id={project.id} className="size-5" />
      {name}
    </span>
  )
}

// The thread's step: "All threads ⌄" on all of the project, or the thread that's on. Its menu has all of the project,
// then each thread with what it's for, then New thread. Hidden threads stay out, unless you're on one.
function ThreadStep({
  project,
  thread,
  threads: given
}: {
  project: Project
  thread?: Thread
  threads?: Thread[]
}) {
  const off = useHidden(project.id)
  const own = useThreads(project.id).filter((t) => !off.includes(t.id) || t.id === thread?.id)
  const threads = given ?? own
  const [creating, setCreating] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              className={cn(
                buttonVariants({ variant: 'ghost', size: 'sm' }),
                'min-w-0 shrink gap-1.5 px-1.5',
                !thread && 'text-muted-foreground'
              )}
            >
              {thread && (
                <ThreadIcon
                  thread={thread}
                  className="size-4"
                  style={{ color: pigmentOf(thread) }}
                />
              )}
              <span className="max-w-48 truncate">{thread ? thread.name : 'All threads'}</span>
              <ChevronDown className="size-3.5 text-muted-foreground" />
            </button>
          }
        />
        <DropdownMenuContent align="start" className="w-80">
          <DropdownMenuItem
            onClick={() => navigate(`/p/${project.id}/home`)}
            className="gap-2.5 py-2"
          >
            <ProjectMark project={project.id} look="tile" className="size-4" />
            <span className="min-w-0 flex-1 truncate">All of {project.name}</span>
            {!thread && <Check className="size-4 text-foreground" />}
          </DropdownMenuItem>
          {threads.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <Label>Threads</Label>
            </>
          )}
          {threads.map((t) => (
            <DropdownMenuItem
              key={t.id}
              onClick={() => navigate(`/p/${project.id}/t/${t.id}`)}
              className="items-start gap-2.5 py-2"
            >
              <ThreadIcon thread={t} className="mt-0.5 size-4" style={{ color: pigmentOf(t) }} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate">{t.name}</span>
                {intentOf(t) && (
                  <span className="truncate text-xs text-muted-foreground">{intentOf(t)}</span>
                )}
              </span>
              {t.id === thread?.id && <Check className="mt-0.5 size-4 text-foreground" />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setCreating(true)}>
            <Plus />
            New thread
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <NewThreadDialog projectId={project.id} open={creating} onOpenChange={setCreating} />
    </>
  )
}

function Label({ children }: { children: ReactNode }) {
  return (
    <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
      {children}
    </DropdownMenuLabel>
  )
}

// What the thread is for, in one sentence the team wrote (read by AI tools too), after its name. Click to change it;
// Enter or leaving the field saves, Escape puts it back.
function ThreadIntent({ projectId, thread }: { projectId: string; thread: Thread }) {
  const intent = intentOf(thread)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(intent ?? '')
  const save = () => {
    const next = draft.trim()
    if (next !== (intent ?? '')) {
      updateThread(projectId, thread.id, { intent: next })
      toast('Intent saved')
    }
    setEditing(false)
  }
  if (editing)
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            save()
          }
          if (e.key === 'Escape') {
            setDraft(intent ?? '')
            setEditing(false)
          }
        }}
        aria-label="Intent"
        placeholder="What is this thread for?"
        className="min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 outline-none placeholder:text-muted-foreground focus-ring"
      />
    )
  return (
    <button
      type="button"
      onClick={() => {
        setDraft(intent ?? '')
        setEditing(true)
      }}
      title="Edit"
      className={cn(
        'min-w-0 truncate rounded-md px-1.5 py-1 text-left text-muted-foreground outline-none hover:bg-muted/60 focus-ring',
        !intent && 'opacity-70'
      )}
    >
      {intent ?? 'What is this thread for?'}
    </button>
  )
}

// The ⋯ for what you're looking at: the thread's options while one is on (rename, icon, order, archive), the
// project's on all of it (settings, pin, copy link, archive).
function Options({ project, thread }: { project: Project; thread?: Thread }) {
  const trigger = (label: string) => (
    <Button
      variant="ghost"
      size="icon-sm"
      className="shrink-0 text-muted-foreground"
      aria-label={label}
    >
      <MoreHorizontal />
    </Button>
  )
  if (thread)
    return (
      <ThreadMenu
        projectId={project.id}
        thread={thread}
        side="bottom"
        align="end"
        trigger={trigger(`${thread.name} options`)}
      />
    )
  return (
    <ProjectMenu
      id={project.id}
      name={project.name}
      side="bottom"
      trigger={trigger(`${project.name} options`)}
    />
  )
}

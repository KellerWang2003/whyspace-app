import { useState } from 'react'
import { ChevronRight, MoreHorizontal, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ProjectIconButton } from '@/components/app/project-icon-picker'
import { ProjectMark } from '@/components/app/project-mark'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import type { Project } from '@/lib/workspace'
import { LibraryButton } from './content-bar'
import { DecisionsHint } from './onboarding-tips'
import { ProjectTour } from './project-tour'
import { pigmentOf } from './hifi-model'
import { ProjectMenu } from './main-nav'
import { GLIDE, useRoomForFloatingTrigger, useRoomForTitleBarButtons } from './title-bar-room'
import { ThreadIcon, ThreadMenu } from './thread-ui'
import type { Thread } from './threads'

// The top bar of a project's Home and of each of its threads (Keller, Nov 29, breadcrumbs option A2): it says where
// you are, so the page under it has no title. A thread is Home with its Thread filter on, so only the bar changes:
// "Whiskr" on Home and "Whiskr › Marketing" in a thread. The nav already switches threads, so the thread's step is
// only a breadcrumb, not a menu (Keller, Dec 6), and the project's step always goes to its Home. On the right: the ⋯
// with the options of what you're looking at (the project's on Home, the thread's in a thread), then Invite, then
// Decisions and artifacts. Invite sits here so people find it (Keller, Dec 10, option A with the ⋯ on its left and no
// faces); with limited access there is none, since only members invite.
// Like every page's top bar it moves the desktop window and leaves room for the window's buttons while the nav is
// hidden.
export function ProjectBar({ project, thread }: { project: Project; thread?: Thread }) {
  const roomForButtons = useRoomForTitleBarButtons()
  const roomForTrigger = useRoomForFloatingTrigger()
  // Decisions and artifacts, for the hint that points at it once Start here is over (Keller, Dec 6).
  const [library, setLibrary] = useState<HTMLSpanElement | null>(null)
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
        {thread && (
          <>
            <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
            <span aria-current="page" className="flex min-w-0 items-center gap-1.5 px-1.5 py-1">
              <ThreadIcon thread={thread} className="size-4" style={{ color: pigmentOf(thread) }} />
              <span className="max-w-48 truncate">{thread.name}</span>
            </span>
          </>
        )}
      </nav>
      <div className="my-auto ml-auto flex shrink-0 items-center gap-1 pl-2">
        <Options project={project} thread={thread} />
        <InviteButton />
        <span ref={setLibrary} className="flex">
          <LibraryButton />
        </span>
        <DecisionsHint project={project} anchor={library} />
        {!thread && <ProjectTour project={project.id} library={library} />}
      </div>
    </div>
  )
}

// Opens Invite people, on the whole workspace like the account menu's: a member's teammates join every project.
function InviteButton() {
  const { current, setInviteOpen } = useStore()
  if (!current || current.limited) return null
  return (
    <Button variant="secondary" size="sm" className="shrink-0" onClick={() => setInviteOpen(true)}>
      <UserPlus />
      Invite
    </Button>
  )
}

// The project's step: its mark and name. On Home the mark changes the project's icon, as it did beside Home's title;
// in a thread the step is a link back to the project's Home.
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

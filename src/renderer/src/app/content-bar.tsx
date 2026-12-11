import { Fragment, type ReactNode } from 'react'
import { PageWash } from './page-wash'
import { useNavVersion } from './nav-version'
import { ChevronRight } from 'lucide-react'
import { ProjectMark } from '@/components/app/project-mark'
import { cn } from '@/lib/utils'
import type { Project } from '@/lib/workspace'
import { pigmentOf } from './hifi-model'
import { GLIDE, useRoomForFloatingTrigger, useRoomForTitleBarButtons } from './title-bar-room'
import { ThreadIcon } from './thread-ui'
import { ProjectBar } from './project-header'
import type { Thread } from './threads'

// A project page's own top bar, like Claude's (Keller, Nov 21): there's no bar across the window, so the page says
// where you are at its top left, "Whiskr" on Home and "Whiskr › Marketing" on a thread, with a hairline under it.
// The bar moves the window in the desktop app, like the nav's top strip.
// `onClick` runs as well as the link goes there.
export type BarCrumb = { label: string; to?: string; icon?: ReactNode; onClick?: () => void }

// `children` goes after the crumbs, as the bar's last step, for a page whose name is a control (the Duet's chat
// picker, app/duet-page.tsx).
export function ContentBar({
  crumbs,
  actions,
  children
}: {
  crumbs: BarCrumb[]
  actions?: ReactNode
  children?: ReactNode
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
        'relative flex h-(--content-bar-h) shrink-0 items-center gap-2 pr-1 pl-5 text-sm after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-border after:mix-blend-multiply',
        GLIDE,
        roomForButtons && 'pl-(--titlebar-controls-w)',
        roomForTrigger && 'pl-13'
      )}
    >
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1 && !children
          const inner = (
            <>
              {c.icon}
              <span className="truncate">{c.label}</span>
            </>
          )
          return (
            <Fragment key={i}>
              {i > 0 && (
                <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              )}
              {c.to && !last ? (
                <a
                  href={`#${c.to}`}
                  onClick={c.onClick}
                  className="flex min-w-0 items-center gap-1.5 rounded-md px-1 text-muted-foreground outline-none hover:text-foreground focus-ring"
                >
                  {inner}
                </a>
              ) : (
                <span
                  aria-current={last ? 'page' : undefined}
                  className="flex min-w-0 items-center gap-1.5 px-1"
                >
                  {inner}
                </span>
              )}
            </Fragment>
          )
        })}
        {children && (
          <>
            {crumbs.length > 0 && (
              <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
            )}
            {children}
          </>
        )}
      </nav>
      {actions && <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}

// A project page in its frame: the top bar and the page. Home and a thread, which is Home with its Thread filter on,
// have the project's bar (Keller, Nov 29, app/project-header.tsx). Pages with a `crumb` (settings, Tasks, Artifacts,
// Decisions) keep the breadcrumb bar. Artifacts and decisions are pages in the nav since Dec 10 (Keller), where a
// panel docked at the page's right used to hold them.
export function ProjectFrame({
  project,
  thread,
  crumb,
  children
}: {
  project: Project
  thread?: Thread
  crumb?: string
  children: ReactNode
}) {
  const classic = useNavVersion() === 'classic'
  const crumbs: BarCrumb[] = [
    {
      label: project.name,
      to: `/p/${project.id}/home`,
      icon: <ProjectMark project={project.id} look="tile" className="size-5" />
    }
  ]
  if (thread)
    crumbs.push({
      label: thread.name,
      to: crumb ? `/p/${project.id}/t/${thread.id}` : undefined,
      icon: <ThreadIcon thread={thread} style={{ color: pigmentOf(thread) }} />
    })
  if (crumb) crumbs.push({ label: crumb })
  return (
    <div className="relative isolate flex min-h-0 min-w-0 flex-1 flex-col">
      {/* With Active projects, the project's color is in the window's backdrop instead (Keller, Dec 5). */}
      {classic && <PageWash project={project.id} />}
      {crumb ? <ContentBar crumbs={crumbs} /> : <ProjectBar project={project} thread={thread} />}
      {/* The `page` container, so the page goes by its own width (app/project-side.tsx). */}
      <div className="@container/page flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  )
}

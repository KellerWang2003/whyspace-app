import type { ComponentProps } from 'react'
import { ChevronRight } from 'lucide-react'
import { ProjectMark } from '@/components/app/project-mark'
import { MarkIcon } from '@/components/app/status-badge'
import { WhyspaceMark } from '@/components/brand/logo'
import { ThreadChip } from '@/app/hifi-kit'
import { cn } from '@/lib/utils'

// The pieces of the overlay's header, so it follows the design system: the logo mark from the rail,
// then where it saves, as the project's mark and name and the thread's chip.

// The Whyspace mark, same as the rail's: the bare forest mark. Given `onClick`, it opens Whyspace.
export function OverlayLogo({ onClick }: { onClick?: () => void }) {
  const mark = <WhyspaceMark title={null} className="w-[22px]" />
  if (!onClick)
    return (
      <span className="shrink-0" role="img" aria-label="Whyspace">
        {mark}
      </span>
    )
  return (
    <button
      type="button"
      onClick={onClick}
      title="Open Whyspace"
      aria-label="Open Whyspace"
      className="shrink-0 rounded-sm px-0.5 outline-none hover:bg-foreground/5 focus-ring"
    >
      {mark}
    </button>
  )
}

// Where the overlay saves: the project's mark and name, then the thread's chip in its pigment.
export function OverlayWhere({
  project,
  name,
  part
}: {
  project: string
  name?: string
  part: string
}) {
  return (
    <>
      <ProjectMark project={project} className="size-4" />
      <span className="truncate font-medium">{name}</span>
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground opacity-60" aria-hidden />
      <ThreadChip projectId={project} part={part} className="text-muted-foreground" />
    </>
  )
}

// The folded pill's inside (Nov 13): upright on the screen's edge. On top, the mark of the project where
// something waits. When several projects have something, their marks stack, the first two in front, then
// "+1" for the rest. Under them, how many things wait, or ▲ while a clash waits, until it's answered.
// Nothing waiting: the mark alone. With no project to show yet, the Whyspace mark.
export function OverlayFold({
  projects,
  count,
  clash
}: {
  projects: string[]
  count: number
  clash?: boolean
}) {
  const shown = projects.slice(0, 2)
  const extra = projects.length - shown.length
  return (
    <span className="flex flex-col items-center gap-2">
      {shown.length === 0 ? (
        <WhyspaceMark title={null} className="w-6" />
      ) : shown.length === 1 ? (
        <ProjectMark project={shown[0]} look="tile" className="size-7" />
      ) : (
        <span className="flex flex-col items-center">
          {shown.map((p, i) => (
            <span
              key={p}
              style={{ zIndex: shown.length - i }}
              className={cn('relative rounded-lg bg-layer p-0.5', i > 0 && '-mt-2.5')}
            >
              <ProjectMark project={p} look="tile" className="size-6" />
            </span>
          ))}
          {extra > 0 && (
            <span className="relative -mt-2.5 grid size-7 place-items-center rounded-lg border-2 border-layer bg-muted text-xs font-semibold text-muted-foreground tabular-nums">
              +{extra}
            </span>
          )}
        </span>
      )}
      {clash ? (
        <MarkIcon mark="triangle" className="size-4" />
      ) : (
        count > 0 && (
          <span className="text-sm leading-none font-semibold tabular-nums">
            {count > 99 ? '99+' : count}
          </span>
        )
      )}
    </span>
  )
}

// The folded pill over other apps (screens/overlay-window.tsx makes it a button you click and drag along the
// screen's edges): what OverlayFold shows, on the overlay's layer.
export function OverlayPill({
  projects,
  count,
  clash,
  className,
  ...props
}: ComponentProps<'button'> & { projects: string[]; count: number; clash?: boolean }) {
  return (
    <button
      type="button"
      data-overlay="pill"
      className={cn(
        'flex w-12 touch-none flex-col items-center rounded-overlay py-3 outline-none select-none focus-ring',
        className
      )}
      {...props}
    >
      <OverlayFold projects={projects} count={count} clash={clash} />
    </button>
  )
}

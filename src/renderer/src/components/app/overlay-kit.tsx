import type { ComponentProps } from 'react'
import { ChevronRight } from 'lucide-react'
import { MarkTile, ProjectMark } from '@/components/app/project-mark'
import type { PillMark } from '@/components/app/project-icon'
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

// The folded pill's inside (Nov 13): upright on the screen's edge. On top, the mark of the project you're working
// in (Dec 6; where something waits when you're working in none). With several, two smaller marks share one mark's
// footprint on a diagonal (Nov 24), the second cut out of the first in the pill's color; past two, "+1" takes the
// second spot.
// Under them, how many things wait, a clash among them (Nov 25: no clash mark).
// Nothing waiting: the mark alone. With no project to show yet, the Whyspace mark.
export function OverlayFold({ marks, count }: { marks: PillMark[]; count: number }) {
  const [first, second] = marks
  const extra = marks.length - 1
  return (
    <span className="flex flex-col items-center gap-2">
      {!first ? (
        <WhyspaceMark title={null} className="w-6" />
      ) : !second ? (
        <MarkTile {...first} look="tile" className="size-7" />
      ) : (
        <span className="relative size-8">
          <MarkTile {...first} look="tile" className="absolute top-0 left-0 size-5" />
          <span data-pill-cut className="absolute right-0 bottom-0 flex rounded-md p-0.5">
            {extra === 1 ? (
              <MarkTile {...second} look="tile" className="size-5" />
            ) : (
              <span className="grid size-5 place-items-center rounded-full bg-muted text-xs font-semibold tracking-tight text-muted-foreground tabular-nums">
                +{extra}
              </span>
            )}
          </span>
        </span>
      )}
      {count > 0 && (
        <span className="text-sm leading-none font-semibold tabular-nums">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </span>
  )
}

// The folded pill over other apps (screens/overlay-window.tsx makes it a button you click and drag along the
// screen's edges): what OverlayFold shows, on the overlay's layer.
export function OverlayPill({
  marks,
  count,
  className,
  ...props
}: ComponentProps<'button'> & { marks: PillMark[]; count: number }) {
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
      <OverlayFold marks={marks} count={count} />
    </button>
  )
}

import { ChevronRight } from 'lucide-react'
import { ProjectMark } from '@/components/app/project-mark'
import { WhyspaceMark } from '@/components/brand/logo'
import { ThreadChip } from '@/app/hifi-kit'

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
      className="shrink-0 rounded-sm px-0.5 outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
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

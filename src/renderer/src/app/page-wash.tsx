import { projectWash, useProjectIcon } from '@/components/app/project-icon'
import { PaintedFill } from '@/components/brand/painted-fill'

// The project's watercolor on its own pages (Keller, Dec 4, option C): a bloom of its color behind its name in the
// top left corner, fading out toward the page, painted like its card in Active projects. It's how you tell one
// project's pages from another's at a glance; nothing else on the page takes the project's color. A hairline traces
// the page's corner where the color is and fades out with it, so the bloom and the nav's gray don't run into mud
// (Keller, Dec 4).
export function PageWash({ project }: { project: string }) {
  const { color } = useProjectIcon(project)
  const seed = (project.charCodeAt(0) % 5) + 3
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 z-10 h-60 w-160 rounded-tl-sheet border-t border-l border-foreground/12 mask-radial-farthest-side mask-radial-at-top-left mask-radial-from-50%"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 -z-10 h-60 w-160 mask-radial-farthest-side mask-radial-at-top-left mask-radial-from-50%"
      >
        <PaintedFill color={projectWash(color)} seed={seed} radius={24} wobble={5} bleed={40} />
      </div>
    </>
  )
}

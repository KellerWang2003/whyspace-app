import { useLayoutEffect, useRef, useState } from 'react'
import { projectWash, useProjectIcon } from '@/components/app/project-icon'
import { Paint } from '@/components/brand/paint'
import { handPath } from '@/components/brand/hand'

// The project's watercolor on its own pages (Keller, Dec 4, option C): a bloom of its color behind its name in the
// top left corner, fading out toward the page, painted like its card in Active projects. It's how you tell one
// project's pages from another's at a glance; nothing else on the page takes the project's color. A hairline traces
// the page's corner where the color is and fades out with it, so the bloom and the nav's gray don't run into mud
// (Keller, Dec 4).
export function PageWash({ project }: { project: string }) {
  const { color } = useProjectIcon(project)
  const box = useRef<HTMLDivElement>(null)
  const [[w, h], setSize] = useState<[number, number]>([0, 0])
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) =>
      setSize([Math.round(e.contentRect.width), Math.round(e.contentRect.height)])
    )
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const seed = (project.charCodeAt(0) % 5) + 3
  const id = `page-wash-${project}`
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 z-10 h-60 w-160 rounded-tl-sheet border-t border-l border-foreground/12 mask-radial-farthest-side mask-radial-at-top-left mask-radial-from-50%"
      />
      <div
        ref={box}
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 -z-10 h-60 w-160 mask-radial-farthest-side mask-radial-at-top-left mask-radial-from-50%"
      >
        {w > 0 && (
          <svg width={w} height={h} className="absolute inset-0">
            <defs>
              <Paint id={id} level="painted" seed={seed} />
            </defs>
            <path
              fill={projectWash(color)}
              filter={`url(#${id})`}
              d={handPath(
                [
                  [-40, -40],
                  [w + 40, -40],
                  [w + 40, h + 40],
                  [-40, h + 40]
                ],
                { seed, radius: 24, wobble: 5 }
              )}
            />
          </svg>
        )}
      </div>
    </>
  )
}

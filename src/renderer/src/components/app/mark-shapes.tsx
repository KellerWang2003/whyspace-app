import type { Mark } from '@/lib/marks'
import { cn } from '@/lib/utils'

// The high-fi drawing of the two decision marks. Each mark is one SVG on a 16px grid, so its lines grow with
// its size the way Lucide's icons do, and the ring is about as heavy as an icon's line. The shapes carry the
// meaning, and Forest backs them: a decided decision is filled Forest, like a checked box; an open question
// stays a gray ring.
const RING = { r: 4.45, w: 1.1 }

export function HifiMark({ mark, className }: { mark: Mark; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className={cn('size-4 shrink-0', className)}>
      {mark === 'filled' ? (
        <circle cx={8} cy={8} r={RING.r + RING.w / 2} fill="var(--primary)" />
      ) : (
        <circle cx={8} cy={8} r={RING.r} fill="none" stroke="currentColor" strokeWidth={RING.w} />
      )}
    </svg>
  )
}

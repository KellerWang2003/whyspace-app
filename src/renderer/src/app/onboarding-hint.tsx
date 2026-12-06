import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

// A one-time tip (Keller, Dec 6, app/onboarding.ts): Quick start's look, the gray tray's edge around a paper card, with
// a small nub toward what it's about, and one main action. It floats over the page beside the thing it points at,
// never over it, and takes no focus, so typing and clicking go on as before. It follows the thing as the page moves,
// and steps aside while something covers it (a dialog, a panel, the Projects overview) or it's off the screen.

// Space between the tip and what it points at, the least space to the window's edges, and how close the nub comes
// to the tip's corners.
const GAP = 10
const EDGE = 8
const NUB_EDGE = 18

type Place = { left: number; top: number; nub: number; wide?: number; ring?: DOMRect }
// How far the ring around what a tip points at stands off it.
const RING_X = 6
const RING_Y = 5

export function Hint({
  anchor,
  nubTo,
  span,
  ring,
  side = 'bottom',
  align = 'center',
  className,
  step,
  actions,
  children
}: {
  /** What the tip is about. It sits below it (`side` bottom) or above it (top). */
  anchor: HTMLElement | null
  /** Where the nub points, when that isn't the middle of `anchor`. */
  nubTo?: HTMLElement | null
  /** A column the tip lines up with and takes the width of, like the nav's, instead of `align`. */
  span?: HTMLElement | null
  /** Draws a ring around where the nub points, for the one thing to press or swipe to. */
  ring?: boolean
  side?: 'top' | 'bottom'
  align?: 'start' | 'center' | 'end'
  /** Its width, w-60 when nothing says. */
  className?: string
  /** "1 of 2", for a moment with steps. */
  step?: string
  actions: ReactNode
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<Place | null>(null)
  // Read where the thing is every frame while the tip shows: the nav's dots slide with a swipe, and pages scroll.
  useLayoutEffect(() => {
    if (!anchor) return
    let frame = 0
    let was = ''
    const read = (): void => {
      const el = box.current
      const a = anchor.getBoundingClientRect()
      const hit = anchor.isConnected
        ? document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2)
        : null
      if (!hit || !anchor.contains(hit)) {
        if (was !== 'covered') {
          was = 'covered'
          setPlace(null)
        }
      } else if (el) {
        const n = (nubTo ?? anchor).getBoundingClientRect()
        const s = span?.getBoundingClientRect()
        const wide = s ? s.width : el.offsetWidth
        const left = s
          ? s.left
          : Math.max(
              EDGE,
              Math.min(
                window.innerWidth - EDGE - wide,
                align === 'start'
                  ? a.left
                  : align === 'end'
                    ? a.right - wide
                    : a.left + (a.width - wide) / 2
              )
            )
        const top = side === 'bottom' ? a.bottom + GAP : a.top - GAP - el.offsetHeight
        const nub = Math.max(NUB_EDGE, Math.min(wide - NUB_EDGE, n.left + n.width / 2 - left))
        const now = [left, top, nub, s?.width, ring && n.left, ring && n.top, ring && n.width]
          .map((v) => Math.round(Number(v) || 0))
          .join(' ')
        if (now !== was) {
          was = now
          setPlace({
            left: Math.round(left),
            top: Math.round(top),
            nub: Math.round(nub),
            wide: s ? Math.round(s.width) : undefined,
            ring: ring ? n : undefined
          })
        }
      }
      frame = requestAnimationFrame(read)
    }
    read()
    return () => cancelAnimationFrame(frame)
  }, [anchor, nubTo, span, ring, side, align])
  if (!anchor) return null
  return createPortal(
    <>
      {place?.ring && (
        <span
          aria-hidden
          style={{
            left: place.ring.left - RING_X,
            top: place.ring.top - RING_Y,
            width: place.ring.width + RING_X * 2,
            height: place.ring.height + RING_Y * 2
          }}
          className="pointer-events-none fixed z-40 hifi-fade rounded-md ring-2 ring-foreground/25"
        />
      )}
      <div
        ref={box}
        role="status"
        style={
          place
            ? { left: place.left, top: place.top, width: place.wide }
            : { left: 0, top: 0, visibility: 'hidden' }
        }
        className={cn(
          'fixed z-40 w-60 rounded-tray bg-tray p-(--tray-pad) inset-ring inset-ring-foreground/10',
          place && 'hifi-fade',
          className
        )}
      >
        <span
          aria-hidden
          style={{ left: place?.nub }}
          className={cn(
            'absolute size-3 -translate-x-1/2 rotate-45 rounded-xs border-foreground/10 bg-tray',
            side === 'bottom' ? '-top-1.5 border-t border-l' : '-bottom-1.5 border-r border-b'
          )}
        />
        <div className="relative flex flex-col gap-3 rounded-tray-inner bg-background p-4">
          <p className="text-sm text-pretty">{children}</p>
          <div className="flex items-center justify-end gap-2">
            {step && (
              <span className="mr-auto text-xs text-muted-foreground tabular-nums">{step}</span>
            )}
            {actions}
          </div>
        </div>
      </div>
    </>,
    document.body
  )
}

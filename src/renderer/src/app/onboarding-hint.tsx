import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

// A one-time tip (Keller, Dec 6, app/onboarding.ts): Quick start's look, the gray tray's edge around a paper card, with
// a small nub toward what it's about, and one main action. It floats over the page beside the thing it points at,
// never over it. While it shows, the page dims and that thing stays lit, so the tip is hard to miss (Keller, Dec 6).
// It takes no focus and the dim lets everything through, so swiping, scrolling and clicking go on as before, but a
// press anywhere else, or Esc, puts it away for good, as its own button does. It follows the thing as the page moves,
// and steps aside while something covers it (a dialog, a panel, the Projects overview) or it's off the screen.

// Space between the tip and what it points at, the least space to the window's edges, and how close the nub comes
// to the tip's corners.
const GAP = 10
const EDGE = 8
const NUB_EDGE = 18

type Place = { left: number; top: number; nub: number; wide?: number; lit: DOMRect }
// How far the lit space around what a tip points at stands off it. A tip that lights the whole of something, like
// the nav's pages, lights it edge to edge with a sheet's corners instead (`lit` whole).
const LIT_X = 6
const LIT_Y = 5

export function Hint({
  anchor,
  nubTo,
  litTo,
  span,
  side = 'bottom',
  align = 'center',
  className,
  step,
  lit = 'around',
  actions,
  media,
  onDismiss,
  children
}: {
  /** What the tip is about. It sits below it (`side` bottom), above it (top) or beside it (left, right). */
  anchor: HTMLElement | null
  /** Where the nub points and what stays lit, when that isn't `anchor`. */
  nubTo?: HTMLElement | null
  /** What stays lit, when that's more than where the nub points, like the whole of the nav's threads. */
  litTo?: HTMLElement | null
  /** A column the tip lines up with and takes the width of, like the nav's, instead of `align`. */
  span?: HTMLElement | null
  side?: 'top' | 'bottom' | 'left' | 'right'
  align?: 'start' | 'center' | 'end'
  /** Its width, w-60 when nothing says. */
  className?: string
  /** "1 of 2", for a moment with steps. */
  step?: string
  /** Light a little space around what the tip is about (around), or the whole of it, edge to edge (whole). */
  lit?: 'around' | 'whole'
  actions: ReactNode
  /** A small picture of how the thing behaves, above the words (the first project's walkthrough, Keller, Dec 9). */
  media?: ReactNode
  /** A press outside the tip and what's lit, or Esc: the tip goes, as with its own button. */
  onDismiss: () => void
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
      // Looked for in the middle of the part of it that's on the screen, for something wider than the window.
      const hit = anchor.isConnected
        ? document.elementFromPoint(
            (Math.max(a.left, 0) + Math.min(a.right, window.innerWidth)) / 2,
            (Math.max(a.top, 0) + Math.min(a.bottom, window.innerHeight)) / 2
          )
        : null
      if (!hit || !anchor.contains(hit)) {
        if (was !== 'covered') {
          was = 'covered'
          setPlace(null)
        }
      } else if (el) {
        const n = (nubTo ?? anchor).getBoundingClientRect()
        const l = litTo ? litTo.getBoundingClientRect() : n
        const s = span?.getBoundingClientRect()
        const wide = s ? s.width : el.offsetWidth
        const beside = side === 'left' || side === 'right'
        const tall = el.offsetHeight
        const left = s
          ? s.left
          : side === 'right'
            ? a.right + GAP
            : side === 'left'
              ? a.left - GAP - wide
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
        const top = beside
          ? Math.max(
              EDGE,
              Math.min(window.innerHeight - EDGE - tall, n.top + n.height / 2 - tall / 2)
            )
          : side === 'bottom'
            ? a.bottom + GAP
            : a.top - GAP - tall
        const nub = beside
          ? Math.max(NUB_EDGE, Math.min(tall - NUB_EDGE, n.top + n.height / 2 - top))
          : Math.max(NUB_EDGE, Math.min(wide - NUB_EDGE, n.left + n.width / 2 - left))
        const now = [
          left,
          top,
          nub,
          s?.width,
          n.left,
          n.top,
          n.width,
          n.height,
          l.left,
          l.top,
          l.width,
          l.height
        ]
          .map((v) => Math.round(Number(v) || 0))
          .join(' ')
        if (now !== was) {
          was = now
          setPlace({
            left: Math.round(left),
            top: Math.round(top),
            nub: Math.round(nub),
            wide: s ? Math.round(s.width) : undefined,
            lit: l
          })
        }
      }
      frame = requestAnimationFrame(read)
    }
    read()
    return () => cancelAnimationFrame(frame)
  }, [anchor, nubTo, litTo, span, side, align])
  const litX = lit === 'whole' ? 0 : LIT_X
  const litY = lit === 'whole' ? 0 : LIT_Y
  // While it shows, a press outside it and what's lit, or Esc, puts it away. The press still goes on to what it's on.
  const outside = useEffectEvent((e: PointerEvent) => {
    const at = place?.lit
    if (!at || (e.target instanceof Node && box.current?.contains(e.target))) return
    const inLit =
      e.clientX >= at.left - litX &&
      e.clientX <= at.right + litX &&
      e.clientY >= at.top - litY &&
      e.clientY <= at.bottom + litY
    if (!inLit) onDismiss()
  })
  // The Esc is taken, so it doesn't also close what's under the tip, like the Projects overview.
  const escape = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return
    e.preventDefault()
    onDismiss()
  })
  const showing = !!place
  useEffect(() => {
    if (!showing) return
    const press = (e: PointerEvent): void => outside(e)
    const key = (e: KeyboardEvent): void => escape(e)
    document.addEventListener('pointerdown', press, true)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', press, true)
      document.removeEventListener('keydown', key)
    }
  }, [showing])
  if (!anchor) return null
  return createPortal(
    <>
      {/* The dim: this box is the lit space around what the tip is about, and the dim is its spread. */}
      {place && (
        <span
          aria-hidden
          style={{
            left: place.lit.left - litX,
            top: place.lit.top - litY,
            width: place.lit.width + litX * 2,
            height: place.lit.height + litY * 2
          }}
          className={cn(
            'pointer-events-none fixed z-40 hifi-fade tip-dim',
            lit === 'whole' ? 'rounded-sheet' : 'rounded-md'
          )}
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
          style={side === 'left' || side === 'right' ? { top: place?.nub } : { left: place?.nub }}
          className={cn(
            'absolute size-3 rotate-45 rounded-xs border-foreground/10 bg-tray',
            side === 'left' || side === 'right' ? '-translate-y-1/2' : '-translate-x-1/2',
            side === 'right' && '-left-1.5 border-b border-l',
            side === 'left' && '-right-1.5 border-t border-r',
            side === 'bottom' && '-top-1.5 border-t border-l',
            side === 'top' && '-bottom-1.5 border-r border-b'
          )}
        />
        <div
          className={cn(
            'relative flex flex-col gap-3 rounded-tray-inner bg-background',
            media ? 'p-2' : 'p-4'
          )}
        >
          {media}
          <div className={cn('flex flex-col gap-3', media && 'px-2 pb-2')}>
            <p className="text-sm text-pretty">{children}</p>
            <div className="flex items-center justify-end gap-2">
              {step && (
                <span className="mr-auto text-xs text-muted-foreground tabular-nums">{step}</span>
              )}
              {actions}
            </div>
          </div>
        </div>
      </div>
    </>,
    document.body
  )
}

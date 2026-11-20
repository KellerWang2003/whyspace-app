import { useEffect, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

// One floating peek for the whole rail: a tab's name, or (while no panel is open beside the rail) the panel that
// tab opens, floating over the page. Hover waits a moment the first time; once a peek is open, sliding to another
// tab moves it there at once, with no new wait. Clicking the tab opens its panel for good, in the same spot.

export type PeekKind = 'tip' | 'panel'
type Peek = { key: string; el: HTMLElement; kind: PeekKind; content: ReactNode; width?: number }
type State = { peek: Peek | null; moved: boolean; seq: number }

const OPEN_DELAY = 400
const CLOSE_DELAY = 150
// Just closed counts as still open, so a quick slide over a gap doesn't restart the wait.
const WARM = 300

let state: State = { peek: null, moved: false, seq: 0 }
let openTimer: ReturnType<typeof setTimeout> | undefined
let closeTimer: ReturnType<typeof setTimeout> | undefined
let closedAt = 0
const listeners = new Set<() => void>()

function set(next: State) {
  state = next
  for (const listener of listeners) listener()
}

export function enterPeek(next: Peek) {
  clearTimeout(closeTimer)
  clearTimeout(openTimer)
  if (state.peek || Date.now() - closedAt < WARM) {
    set({ peek: next, moved: !!state.peek, seq: state.peek ? state.seq : state.seq + 1 })
    return
  }
  openTimer = setTimeout(() => set({ peek: next, moved: false, seq: state.seq + 1 }), OPEN_DELAY)
}

export function leavePeek() {
  clearTimeout(openTimer)
  clearTimeout(closeTimer)
  closeTimer = setTimeout(closePeek, CLOSE_DELAY)
}

function holdPeek() {
  clearTimeout(closeTimer)
}

export function closePeek() {
  clearTimeout(openTimer)
  clearTimeout(closeTimer)
  if (!state.peek) return
  closedAt = Date.now()
  set({ peek: null, moved: false, seq: state.seq })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function usePeekKey() {
  return useSyncExternalStore(subscribe, () => state.peek?.key ?? null)
}

// A menu opened from inside the floating panel lives outside it (a portal), so leaving the panel for it, or
// clicking in it, keeps the panel open.
const inPopup = (el: Element | null) =>
  !!el?.closest('[role="menu"], [role="dialog"], [role="listbox"], [data-slot$="-content"]')

// Drawn once per rail, for peeks that belong to that rail.
export function RailPeekLayer({ rail }: { rail: RefObject<HTMLElement | null> }) {
  const { peek, moved, seq } = useSyncExternalStore(subscribe, () => state)
  useEffect(() => {
    const close = () => closePeek()
    // Scrolling inside the floating panel keeps it; scrolling the page closes it.
    const scroll = (e: Event) => {
      if (!(e.target instanceof Element && e.target.closest('[data-rail-peek]'))) closePeek()
    }
    const down = (e: PointerEvent) => {
      const t = e.target instanceof Element ? e.target : null
      if (!t?.closest('[data-rail-peek]') && !inPopup(t) && !rail.current?.contains(t)) closePeek()
    }
    window.addEventListener('scroll', scroll, true)
    window.addEventListener('hashchange', close)
    window.addEventListener('pointerdown', down, true)
    return () => {
      window.removeEventListener('scroll', scroll, true)
      window.removeEventListener('hashchange', close)
      window.removeEventListener('pointerdown', down, true)
    }
  }, [rail])
  if (!peek || !rail.current?.contains(peek.el)) return null

  if (peek.kind === 'panel') {
    // 4px inside the paper sheet on every side, so its corners are the sheet's less those 4px (globals.css).
    const sheet = document.querySelector('[data-slot="sidebar-inset"]')?.getBoundingClientRect()
    if (!sheet) return null
    return createPortal(
      <div
        data-rail-peek
        onPointerEnter={holdPeek}
        onPointerLeave={(e) => {
          if (!e.currentTarget.querySelector('[data-popup-open]')) leavePeek()
        }}
        className="fixed z-40 flex flex-col overflow-hidden text-sidebar-foreground"
        style={{
          left: sheet.left + 4,
          top: sheet.top + 4,
          height: sheet.height - 8,
          width: peek.width
        }}
      >
        <div
          key={peek.key}
          className="min-h-0 flex-1 animate-in overflow-y-auto duration-150 fade-in-0"
        >
          {peek.content}
        </div>
      </div>,
      document.body
    )
  }

  const r = peek.el.getBoundingClientRect()
  return createPortal(
    <div
      onPointerEnter={holdPeek}
      onPointerLeave={leavePeek}
      className="pointer-events-none fixed top-0 left-0 z-50"
      style={{
        transform: `translate(${r.right + 10}px, ${r.top + r.height / 2}px)`,
        transition: moved ? 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none'
      }}
    >
      <div key={seq} className="animate-in duration-150 fade-in-0">
        <div
          role="tooltip"
          data-rail-tip
          className="-translate-y-1/2 rounded-md px-3 py-1.5 text-xs whitespace-nowrap"
        >
          {peek.content}
        </div>
      </div>
    </div>,
    document.body
  )
}

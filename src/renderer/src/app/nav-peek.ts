import { useSyncExternalStore } from 'react'

// The hidden nav's peek (Keller, Nov 21): hovering the show-sidebar button (the title bar's in the desktop app, the
// floating toggle on the web) slides the whole nav in over the page as a card, without pushing the page. It stays
// while the pointer is on the button or on the nav and goes a moment after it has left both, so moving from one to
// the other never closes it. Clicking the button docks it; Escape or going anywhere closes it. Never from the
// screen's edge, and never on touch.

const GRACE_MS = 250
let peeking = false
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function set(next: boolean) {
  clearTimeout(timer)
  timer = undefined
  if (peeking === next) return
  peeking = next
  listeners.forEach((l) => l())
}

export const peek = {
  // The pointer reached the button or the nav (a mouse, not a finger), or the button got keyboard focus.
  show: () => set(true),
  // It's still there: cancel a close on its way.
  keep: () => {
    clearTimeout(timer)
    timer = undefined
  },
  // It left: close after the grace delay, unless it comes back.
  leave: () => {
    if (!peeking) return
    clearTimeout(timer)
    timer = setTimeout(() => set(false), GRACE_MS)
  },
  close: () => set(false)
}

export function usePeeking() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => peeking
  )
}

// Hover and keyboard focus on a show-sidebar button, for while the nav is hidden.
export function peekTriggerProps(hidden: boolean) {
  if (!hidden) return {}
  return {
    onPointerEnter: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse') peek.show()
    },
    onPointerLeave: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse') peek.leave()
    },
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      if (e.currentTarget.matches(':focus-visible')) peek.show()
    },
    onBlur: () => peek.leave()
  }
}

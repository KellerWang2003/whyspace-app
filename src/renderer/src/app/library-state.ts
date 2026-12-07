import { useSyncExternalStore } from 'react'

export type LibraryTab = 'decisions' | 'artifacts'

// Whether the Library is open, whether it fills the page (its expand button, Keller, Nov 23), and on which tab. It
// stays open as you move between pages. Kept per browser.
// v2 (Dec 7): Artifacts became the first tab and the default, so everyone starts on it once.
const KEY = 'whyspace.library.v2'
let state: { open: boolean; full: boolean; tab: LibraryTab } = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as typeof state | null
    if (saved && typeof saved.open === 'boolean') return { ...saved, full: !!saved.full }
  } catch {
    /* storage blocked */
  }
  return { open: false, full: false, tab: 'artifacts' }
})()
const listeners = new Set<() => void>()
export function setLibrary(next: Partial<typeof state>) {
  state = { ...state, ...next }
  // Closing it also leaves the full view, so it opens at the side next time.
  if (next.open === false) state.full = false
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* storage blocked */
  }
  listeners.forEach((l) => l())
}
export function useLibrary() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state
  )
}

import { useSyncExternalStore } from 'react'

export type LibraryTab = 'decisions' | 'artifacts'

// Whether the Library is open, and on which tab. It stays open as you move between pages. Kept per browser.
const KEY = 'whyspace.library'
let state: { open: boolean; tab: LibraryTab } = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as typeof state | null
    if (saved && typeof saved.open === 'boolean') return saved
  } catch {
    /* storage blocked */
  }
  return { open: false, tab: 'decisions' }
})()
const listeners = new Set<() => void>()
export function setLibrary(next: Partial<typeof state>) {
  state = { ...state, ...next }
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

import { useSyncExternalStore } from 'react'

// Whether Decided for you is open beside your Duet chats (Keller, Nov 23: docked at the right like the Library, open
// to start with). It stays as you left it. Kept per browser.
const KEY = 'whyspace.duet-decided'
let state: { open: boolean } = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as typeof state | null
    if (saved && typeof saved.open === 'boolean') return saved
  } catch {
    /* storage blocked */
  }
  return { open: true }
})()
const listeners = new Set<() => void>()
export function setDecidedOpen(open: boolean) {
  state = { open }
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* storage blocked */
  }
  listeners.forEach((l) => l())
}
export function useDecidedOpen() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state.open
  )
}

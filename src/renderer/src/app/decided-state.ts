import { useSyncExternalStore } from 'react'
import type { Touch } from './done-model'

// Done for you beside your Duet chats (Keller, Nov 23: docked at the right like the Library, open to start with):
// whether it's open, whether it fills the page (its expand button), and which touch point it shows. It stays as you
// left it, kept per browser. `because`: the item whose Because drawer is open (not kept).
export type DoneTab = 'all' | Touch
type State = { open: boolean; full: boolean; tab: DoneTab; because?: string }
const KEY = 'whyspace.duet-decided'
let state: State = (() => {
  const start: State = { open: true, full: false, tab: 'all' }
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<State> | null
    if (saved && typeof saved.open === 'boolean')
      return { ...start, open: saved.open, full: !!saved.full, tab: saved.tab ?? 'all' }
  } catch {
    /* storage blocked */
  }
  return start
})()
const listeners = new Set<() => void>()
export function setDone(next: Partial<State>) {
  state = { ...state, ...next }
  // Closing it also leaves the full view, so it opens at the side next time.
  if (next.open === false) state.full = false
  try {
    const { open, full, tab } = state
    localStorage.setItem(KEY, JSON.stringify({ open, full, tab }))
  } catch {
    /* storage blocked */
  }
  listeners.forEach((l) => l())
}
export const setDecidedOpen = (open: boolean) => setDone({ open })
export function useDone(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state
  )
}
export const useDecidedOpen = () => useDone().open

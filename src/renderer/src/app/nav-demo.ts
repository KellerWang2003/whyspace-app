import { useSyncExternalStore } from 'react'

// The active-projects nav is a demo (Keller, Dec 3): the debug tab switches it on for this browser, and only
// `npm run dev` has the debug tab, so the web and desktop builds always show the usual nav.
const KEY = 'whyspace.nav-demo'
const listeners = new Set<() => void>()

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on'
  } catch {
    return false
  }
}

let on = import.meta.env.DEV && read()

export function setNavDemo(next: boolean): void {
  on = next
  try {
    if (next) localStorage.setItem(KEY, 'on')
    else localStorage.removeItem(KEY)
  } catch {
    // Storage blocked: the switch still works until the app reloads.
  }
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void): (() => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useNavDemo = (): boolean => useSyncExternalStore(subscribe, () => on)

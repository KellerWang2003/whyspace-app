import { useSyncExternalStore } from 'react'

// The active-projects nav is a demo (Keller, Dec 3): the debug tab switches it on for this browser, and only
// `npm run dev` has the debug tab. A preview build of a branch (on a *.vercel.app address) starts with it on, so it
// can be tried on a phone (Keller, Dec 4). app.whyspace.app and the desktop app always show the usual nav.
const KEY = 'whyspace.nav-demo'
const listeners = new Set<() => void>()
const preview = typeof location !== 'undefined' && location.hostname.endsWith('.vercel.app')

function read(): boolean {
  try {
    const saved = localStorage.getItem(KEY)
    return saved === 'on' || (preview && saved !== 'off')
  } catch {
    return preview
  }
}

let on = (import.meta.env.DEV || preview) && read()

export function setNavDemo(next: boolean): void {
  on = next
  try {
    localStorage.setItem(KEY, next ? 'on' : 'off')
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

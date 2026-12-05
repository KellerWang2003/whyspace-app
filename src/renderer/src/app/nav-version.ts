import { useSyncExternalStore } from 'react'

// Two versions of the navigation (Keller, Dec 5): Active projects, the main one, and the classic list, kept for now
// behind Settings › Navigation. The choice belongs to this computer (this browser on the web).
export type NavVersion = 'active' | 'classic'
const KEY = 'whyspace.nav'
const listeners = new Set<() => void>()

function read(): NavVersion {
  try {
    return localStorage.getItem(KEY) === 'classic' ? 'classic' : 'active'
  } catch {
    return 'active'
  }
}

let version = read()

export function setNavVersion(next: NavVersion): void {
  version = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // Storage blocked: the choice still holds until the app reloads.
  }
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void): (() => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useNavVersion = (): NavVersion => useSyncExternalStore(subscribe, () => version)

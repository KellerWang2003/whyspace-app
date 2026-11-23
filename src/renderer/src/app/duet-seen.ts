import { useEffect, useState, useSyncExternalStore } from 'react'
import { WORKSPACE } from '@/lib/workspace'

// What's new from your Duet since you last looked (Keller, Nov 23): Done for you's button says "3 new" while its panel
// is closed, Replied for you's row in Chats has a count, and inside, what's new has a dot until you've seen it. Each
// place remembers the newest thing you saw there, per workspace and per browser. Until you've looked once, what
// happened today counts as new.
export type SeenPlace = 'done' | 'replied'
type Item = { at: string; day: string }

const key = (place: SeenPlace) => `whyspace.duet-seen.${WORKSPACE.id}.${place}`
const listeners = new Set<() => void>()
let version = 0
function read(place: SeenPlace): string | undefined {
  try {
    return localStorage.getItem(key(place)) ?? undefined
  } catch {
    return undefined
  }
}
function write(place: SeenPlace, at: string) {
  try {
    localStorage.setItem(key(place), at)
  } catch {
    /* storage blocked: it counts again next time */
  }
  version++
  listeners.forEach((l) => l())
}
function useSeenVersion() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => version
  )
}

const isNew = (x: Item, seen: string | undefined) => (seen ? x.at > seen : x.day === 'today')

// How many are new in a place: for its button or row.
export function useNewCount(place: SeenPlace, items: Item[]): number {
  useSeenVersion()
  const seen = read(place)
  return items.filter((x) => isNew(x, seen)).length
}

// While a place is showing: everything in it counts as seen (now, and as more arrives), and it returns what was new
// when you opened it, so those keep their dot until you leave.
export function useMarkSeen(place: SeenPlace, items: Item[]): (x: Item) => boolean {
  const [before] = useState(() => read(place))
  const newest = items.reduce((m, x) => (x.at > m ? x.at : m), '')
  useEffect(() => {
    const seen = read(place)
    if (newest && (!seen || newest > seen)) write(place, newest)
  }, [place, newest])
  return (x) => isNew(x, before)
}

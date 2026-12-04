import { useSyncExternalStore } from 'react'
import { OpeningSkeleton } from '@/app/opening-skeleton'
import { cn } from '@/lib/utils'

/* The opening cover: the painted skeleton of the page you're opening, up the moment Whyspace starts (Keller, Dec 3).
   It's there to look at while the app itself arrives, not only while your workspace loads: main.tsx puts it up from
   the first small file, before the rest of the app's code has downloaded, and it stays one skeleton throughout, so its
   paint carries on. The workspace (App.tsx) lifts it off once it's loaded, while the page settles in under it, and
   takes it down at once when something else shows instead, like signing in. */

type Cover = 'off' | 'up' | 'lifting'
let cover: Cover = 'off'
const heard = new Set<() => void>()

function setCover(next: Cover): void {
  if (next === cover) return
  cover = next
  heard.forEach((hear) => hear())
}

export const useCover = (): Cover =>
  useSyncExternalStore(
    (hear) => {
      heard.add(hear)
      return () => heard.delete(hear)
    },
    () => cover
  )

// While something loads: the cover goes up, or stays up.
export const coverUp = (): void => setCover('up')
// Loaded: the cover lifts off, if it's up.
export const liftCover = (): void => setCover(cover === 'up' ? 'lifting' : cover)
// Something else shows (signing in, an error): the cover goes at once.
export const dropCover = (): void => setCover('off')

// Whether someone was signed in here last time, from the session Supabase saved (lib/supabase.ts), without loading
// Supabase. Signed out, the app opens on sign in, so nothing goes up.
export function savedSession(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++)
      if (/^sb-.+-auth-token$/.test(localStorage.key(i) ?? '')) return true
  } catch {
    // No storage, as in a private window: the app shows what it would without the cover.
  }
  return false
}

export function OpeningCover() {
  const state = useCover()
  if (state === 'off') return null
  return (
    <div
      className={cn('fixed inset-0 z-50', state === 'lifting' && 'bloom-lift pointer-events-none')}
      onAnimationEnd={(e) => e.target === e.currentTarget && dropCover()}
    >
      <OpeningSkeleton />
    </div>
  )
}

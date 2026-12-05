import { useEffect } from 'react'
import { touchProject } from '@/lib/data'
import { MY_PROJECTS, redrawData, workedHere } from '@/lib/workspace'
import { ACTIVE_FOR_MS, MARKS_CHANGED, MARKS_KEY, activeSince } from './active-model'

// Working in a project in the app (Keller, Dec 5): being on one of its pages and using them. Opening a project's
// page notes it, and so does using the page again, at most every few minutes, while Whyspace is in front. Active
// projects reads the time (app/active-model.ts), and AI tools note theirs through the connector.

const AGAIN_MS = 5 * 60_000
// What counts as using the page.
const USING = ['pointerdown', 'keydown', 'wheel'] as const

/** Notes your work in the project the page shows, and draws Active projects again as a project's 2 hours end. */
export function useWorkHere(route: string[]): void {
  const projectId =
    route[0] === 'p' && route[1] && MY_PROJECTS.some((p) => p.id === route[1]) ? route[1] : ''

  useEffect(() => {
    if (!projectId) return
    let last = 0
    const note = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < AGAIN_MS) return
      last = Date.now()
      workedHere(projectId, last)
      void touchProject(projectId).catch(() => undefined)
    }
    note()
    for (const e of USING) window.addEventListener(e, note, { passive: true, capture: true })
    document.addEventListener('visibilitychange', note)
    return () => {
      for (const e of USING) window.removeEventListener(e, note, { capture: true })
      document.removeEventListener('visibilitychange', note)
    }
  }, [projectId])

  // Marks from the Debug panel, in this window or the other one (they share this computer's storage).
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === MARKS_KEY) redrawData()
    }
    window.addEventListener(MARKS_CHANGED, redrawData)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(MARKS_CHANGED, redrawData)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  // When the next active project's 2 hours end, draw again so it leaves. Checked again every minute, since new work
  // and marks move the times.
  useEffect(() => {
    let timer = 0
    const plan = () => {
      window.clearTimeout(timer)
      const now = Date.now()
      const ends = MY_PROJECTS.map((p) => activeSince(p.id, now))
        .filter(Boolean)
        .map((since) => since + ACTIVE_FOR_MS - now)
      const next = Math.min(60_000, ...ends.map((ms) => ms + 250))
      timer = window.setTimeout(() => {
        if (ends.some((ms) => ms + 250 <= next)) redrawData()
        plan()
      }, next)
    }
    plan()
    return () => window.clearTimeout(timer)
  }, [])
}

import { useSyncExternalStore } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ME, useDataVersion, type Project } from '@/lib/workspace'
import { isNewToMe, useSeen } from './caught-model'
import { ContextCard } from './context-card'
import { useContextDoc } from './context-docs'
import { LatestUpdates } from './latest-updates'

// Where it stands (Keller, Dec 8): the project's context doc in full. It takes Latest updates' place on a project's
// Home only when the project is new to you (you were just added to it, app/caught-model.ts), since all of it is news,
// and the two never show together. Marking a project as seen never brings it up: Latest updates stays and says you're
// all caught up (Keller, Dec 11). The project's decisions are a page of their own in the nav, so it doesn't list them.
// Its X puts it away until Whyspace writes the doc again, and Latest updates takes the spot back. It never counts
// anything as seen: only Mark as seen does.

const KEY = 'whyspace.where-it-stands'
// The doc version you put away, per project, for the person signed in on this computer.
let cache: { id: string; away: Record<string, number> } | null = null
let version = 0
const watchers = new Set<() => void>()
const subscribe = (w: () => void): (() => void) => {
  watchers.add(w)
  return () => watchers.delete(w)
}

function awayOf(): Record<string, number> {
  if (!ME.id) return {}
  if (cache?.id !== ME.id) {
    let away: Record<string, number> = {}
    try {
      const v = JSON.parse(localStorage.getItem(`${KEY}.${ME.id}`) ?? 'null')
      if (v && typeof v === 'object') away = v as Record<string, number>
    } catch {
      // Unreadable: nothing was put away.
    }
    cache = { id: ME.id, away }
  }
  return cache.away
}

/** Puts a project's Where it stands away until its doc is written again. */
export function putAway(projectId: string, docNumber: number): void {
  if (!ME.id) return
  const away = { ...awayOf(), [projectId]: docNumber }
  cache = { id: ME.id, away }
  try {
    localStorage.setItem(`${KEY}.${ME.id}`, JSON.stringify(away))
  } catch {
    // Storage blocked: it stays away until the page reloads.
  }
  version += 1
  watchers.forEach((w) => w())
}

/** Whether you put a project's Where it stands away, at any version of its doc. */
export const wasPutAway = (projectId: string): boolean => projectId in awayOf()

export const usePutAway = (): Record<string, number> => {
  useSyncExternalStore(subscribe, () => version)
  return awayOf()
}

/**
 * What leads a project's Home: where it stands, when the project is new to you, otherwise Latest updates. A thread's
 * Home (its Thread filter on) always shows that thread's Latest updates.
 */
export function HomeLead({ project, part }: { project: Project; part?: string }) {
  useDataVersion()
  useSeen()
  const { doc } = useContextDoc(project.id)
  const away = usePutAway()
  const number = doc?.body ? doc.number : 0
  if (!part && number > 0 && away[project.id] !== number && isNewToMe(project.id))
    return <WhereItStands project={project} onDismiss={() => putAway(project.id, number)} />
  return <LatestUpdates project={project} part={part} />
}

/** The section: its heading and the context doc in full. */
export function WhereItStands({
  project,
  onDismiss
}: {
  project: Project
  onDismiss?: () => void
}) {
  return (
    <section aria-labelledby="where-it-stands" className="flex flex-col gap-3">
      <div className="flex min-h-8 items-center gap-3">
        <h2 id="where-it-stands" className="type-section">
          Where it stands
        </h2>
        {onDismiss && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="-mr-2 ml-auto shrink-0 text-muted-foreground"
            aria-label="Close where it stands"
            onClick={onDismiss}
          >
            <X />
          </Button>
        )}
      </div>
      <ContextCard project={project} />
    </section>
  )
}
